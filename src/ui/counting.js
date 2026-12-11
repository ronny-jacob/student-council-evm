// Counting station controller: loads the election, collects booth results, shows live results.
// The tally (and expected session codes) are persisted after every change.

import { h } from './dom.js';
import { configLoader } from './config-loader.js';
import { addForm } from './counting-screens/add.js';
import { boothList, resultsView } from './counting-screens/results.js';
import { parseConfig, configId } from '../config.js';
import {
  newTally, addResult, resolveFlag, finalResults, markUnitLost, normalizeSessionCode, CountError,
} from '../counting-logic.js';
import { decodeResult, verifyResult, ResultError } from '../result.js';

const INT_RE = /^\d+$/;
// Expected session codes are kept per entry: booth + unit + session code (normalised).
const key = (booth, unit, session) => `${booth}-${unit}-${normalizeSessionCode(session) ?? session}`;

const COUNT_MESSAGES = {
  'wrong-election': 'This result is from a different election. Check the config ID matches the booth.',
  duplicate: (r) => `Booth ${r.booth} unit ${r.unit} has already been added.`,
  'bad-counts': "The numbers in this result are not valid (booth number, or votes don't add up to ballots cast).",
};
const RESULT_MESSAGES = {
  format: "That code isn't an EVM result. Try again, or type the numbers instead.",
  checksum: 'The scanned code is damaged (checksum mismatch). Scan again, or type the numbers instead.',
  'not-closed': 'That booth has not been closed yet.',
};
const SAVE_FAILED = 'Could not save this result. Do not reload. Call the returning officer.';
const SESSION_MESSAGE = "Enter the session code the agents recorded for this unit (like K7P-42Q) before adding it.";
const MANUAL_SESSION_MESSAGE = 'Type the session code shown on the booth screen (like K7P-42Q).';
const CLASH_MESSAGE = (r) => `Booth ${r.booth} unit ${r.unit} already has a result with a different session code. `
  + 'Two devices may have been sealed with the same unit number. Resolve in front of agents.';
const MISMATCH_MESSAGE = "Session code doesn't match what agents recorded: possible reset. Resolve in front of agents.";

export async function mountCounting(root, store, { onLeave = () => {} } = {}) {
  const ui = { config: null, id: null, tally: null, expected: {}, pending: null };

  const message = h('div', { class: 'notice no-print', role: 'status', testid: 'add-message' });
  const flags = h('div', { class: 'flags' });
  const missingBox = h('div', { class: 'missing-units' });
  const listBox = h('div');
  const resultsBox = h('div');
  const controls = h('div', { class: 'row no-print' });
  const printHeader = h('div', { class: 'print-only', testid: 'print-header' });
  const signatures = h('section', { class: 'print-only signatures', testid: 'signatures' },
    h('p', { class: 'signature' }, 'Returning officer: name and signature'),
    h('p', { class: 'signature' }, 'Candidate agents: names and signatures'),
    h('p', { class: 'signature' }, ' '),
    h('p', { class: 'signature' }, ' '),
    h('p', { class: 'signature' }, ' '),
  );
  const workArea = h('div', { class: 'work', hidden: true });
  let form = null;

  // Print-only header. The date is rendered at print time only and never stored.
  function updatePrintHeader() {
    if (!ui.config) return printHeader.replaceChildren();
    printHeader.replaceChildren(
      h('h1', {}, `Election results: ${ui.config.electionName}`),
      h('p', {}, `Config ID: ${ui.id}`),
      h('p', {}, `Printed on: ${new Date().toLocaleDateString()}`),
    );
  }
  window.addEventListener('beforeprint', updatePrintHeader);

  function leave() {
    form?.stopScan();
    window.removeEventListener('beforeprint', updatePrintHeader);
    if (location.hostname === 'localhost') {
      delete window.__evmTestScan;
      delete window.__evmTestFailNextSave;
    }
    onLeave();
  }

  // "Change role" only while nothing has been counted; "Start a new count" once an election is loaded.
  function renderControls() {
    const empty = !ui.tally || (ui.tally.entries.length === 0 && (ui.tally.lostUnits ?? []).length === 0);
    controls.replaceChildren(
      ui.tally ? h('button', { class: 'btn', type: 'button', testid: 'new-count', onclick: askNewCount }, 'Start a new count') : null,
      empty ? h('button', { class: 'btn small', type: 'button', testid: 'change-role', onclick: changeRole }, 'Change role') : null,
    );
  }

  async function changeRole() {
    try {
      await store.delete('role', 'tally', 'expected-sessions', 'counting-config');
    } catch {
      say(SAVE_FAILED);
      return;
    }
    leave();
  }

  function askNewCount() {
    const n = ui.tally.entries.length;
    say(`This clears ${n} booth result(s) and all expected session codes. Continue?`,
      h('button', { class: 'btn danger', type: 'button', testid: 'confirm-new-count', onclick: async () => {
        if (!(await save(newTally(ui.config, ui.id), {}))) return;
        ui.pending = null;
        say('New count started. The election file is still loaded.');
        refresh();
      } }, 'Clear and start again'),
      h('button', { class: 'btn small', type: 'button', testid: 'cancel-new-count', onclick: () => say('Nothing was cleared.') }, 'Cancel'));
  }

  const loader = configLoader({
    onCleared: () => {},
    onLoaded: async (config, id, raw) => {
      const n = ui.tally?.entries.length ?? 0;
      if (ui.id !== id && n > 0) {
        const old = { config: ui.config, id: ui.id };
        loader.showConfig(old.config, old.id);
        say(`This will clear ${n} booth result(s) already entered. Continue?`,
          h('button', { class: 'btn danger', type: 'button', testid: 'confirm-replace-config', onclick: async () => {
            loader.showConfig(config, id);
            await applyConfig(config, id, raw);
            say('Election replaced. Tally cleared.');
          } }, 'Clear and load'),
          h('button', { class: 'btn small', type: 'button', testid: 'cancel-replace-config', onclick: () => say('Kept the current election and results.') }, 'Cancel'));
        return;
      }
      await applyConfig(config, id, raw);
    },
  });

  async function applyConfig(config, id, raw) {
    const prev = { tally: ui.tally, expected: ui.expected, config: ui.config, id: ui.id };
    try {
      if (ui.id !== id) {
        ui.tally = newTally(config, id);
        ui.expected = {};
        await persist();
      }
      ui.config = config;
      ui.id = id;
      await store.put('counting-config', raw);
    } catch {
      Object.assign(ui, prev);
      if (prev.config) {
        loader.showConfig(prev.config, prev.id);
        refresh();
      } else {
        workArea.hidden = true;
      }
      say(SAVE_FAILED);
      return;
    }
    showWork();
  }

  let failNextSave = false; // test hook only
  const persist = async () => {
    if (failNextSave) {
      failNextSave = false;
      throw new Error('save failed');
    }
    await store.put('tally', ui.tally);
    await store.put('expected-sessions', ui.expected);
  };

  // Applies a change to the tally/expected codes and persists it; rolls back and tells the officer if saving fails.
  async function save(tally, expected = ui.expected) {
    const prev = { tally: ui.tally, expected: ui.expected };
    ui.tally = tally;
    ui.expected = expected;
    try {
      await persist();
      return true;
    } catch {
      ui.tally = prev.tally;
      ui.expected = prev.expected;
      refresh();
      say(SAVE_FAILED);
      return false;
    }
  }

  function say(text, ...extra) {
    message.replaceChildren(text, ...extra);
  }

  function showWork() {
    form?.stopScan();
    form = addForm(ui.config, ui.id, { say, submit, submitManual, submitScanned });
    form.root.classList.add('no-print');
    workArea.replaceChildren(
      printHeader,
      form.root, message, flags, missingBox,
      h('h2', {}, 'Booths added'), listBox,
      resultsBox,
      signatures,
    );
    workArea.hidden = false;
    refresh();
  }

  function refresh() {
    const { tally, config } = ui;
    const res = finalResults(tally, config);
    updatePrintHeader();
    renderControls();
    listBox.replaceChildren(boothList(tally));
    resultsBox.replaceChildren(resultsView(res, tally.entries.some((e) => e.status === 'counted'), () => {
      updatePrintHeader();
      window.print();
    }));
    flags.replaceChildren(...tally.entries.filter((e) => e.status === 'flagged').map((e) => h('div', { class: 'card flag', testid: 'flag-card' },
      h('p', {}, `Booth ${e.booth} unit ${e.unit} is flagged.`),
      e.flag === 'unit-clash' ? h('p', {}, CLASH_MESSAGE(e)) : null,
      h('p', {}, 'Session code the agents recorded: ',
        h('strong', { testid: 'flag-expected' }, ui.expected[key(e.booth, e.unit, e.sessionCode)] ?? 'not recorded')),
      h('p', {}, 'Session code in the result: ', h('strong', { testid: 'flag-received' }, e.sessionCode)),
      h('button', { class: 'btn primary', type: 'button', testid: 'accept-flag', onclick: () => resolve(e, true) }, 'Accept'),
      h('button', { class: 'btn danger', type: 'button', testid: 'reject-flag', onclick: () => resolve(e, false) }, 'Reject'),
    )));
    missingBox.replaceChildren(...res.missingUnits.map(({ booth, unit }) => {
      const flagged = tally.entries.some((e) => e.booth === booth && e.unit === unit);
      return h('div', { class: 'card missing', testid: 'missing-unit' },
        h('p', {}, `Booth ${booth} unit ${unit} has no counted result. Final results need every unit, or the unit marked lost.`),
        flagged
          ? h('p', {}, 'Resolve its flag above first.')
          : h('button', { class: 'btn', type: 'button', testid: `mark-lost-${booth}-${unit}`, onclick: () => askMarkLost(booth, unit) },
            'Mark unit lost (in front of agents)'));
    }));
  }

  function askMarkLost(booth, unit) {
    say(`Mark booth ${booth} unit ${unit} as lost? Do this only in front of the candidate agents. Its votes will not be counted.`,
      h('button', { class: 'btn danger', type: 'button', testid: 'confirm-mark-lost', onclick: async () => {
        let next;
        try {
          next = markUnitLost(ui.tally, booth, unit);
        } catch {
          say('This unit cannot be marked lost.');
          return;
        }
        if (!(await save(next))) return;
        say(`Booth ${booth} unit ${unit} marked lost.`);
        refresh();
      } }, 'Mark lost'),
      h('button', { class: 'btn small', type: 'button', testid: 'cancel-mark-lost', onclick: () => say('Not marked.') }, 'Cancel'));
  }

  async function resolve(e, accept) {
    if (!(await save(resolveFlag(ui.tally, e.booth, e.unit, e.sessionCode, accept)))) return;
    say(accept ? `Booth ${e.booth} unit ${e.unit} accepted and counted.` : `Booth ${e.booth} unit ${e.unit} rejected and removed.`);
    refresh();
  }

  // expectedSessionCode is the code typed for this exact booth/unit (already validated by the caller).
  async function submit(result, expectedSessionCode, pendingConfirm = false) {
    ui.pending = null;
    let out;
    try {
      out = addResult(ui.tally, ui.config, result, { expectedSessionCode, confirmExtraUnit: pendingConfirm });
    } catch (err) {
      if (!(err instanceof CountError)) throw err;
      const m = COUNT_MESSAGES[err.code];
      say(typeof m === 'function' ? m(result) : m ?? 'This result could not be added.');
      return;
    }
    if (out.outcome === 'needs-confirmation') {
      ui.pending = { result, expectedSessionCode };
      say(`Booth ${result.booth} already has a unit. Add this as an extra unit?`,
        h('button', { class: 'btn', type: 'button', testid: 'confirm-extra', onclick: () => submit(ui.pending.result, ui.pending.expectedSessionCode, true) }, 'Add as extra unit'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { ui.pending = null; say('Not added.'); } }, 'Cancel'));
      return;
    }
    const expectedKey = key(result.booth, result.unit, result.sessionCode);
    if (!(await save(out.tally, { ...ui.expected, [expectedKey]: expectedSessionCode }))) return;
    if (out.outcome === 'flagged') {
      say(out.reason === 'unit-clash' ? CLASH_MESSAGE(result) : MISMATCH_MESSAGE);
    } else {
      say(`Added booth ${result.booth} unit ${result.unit}.`);
    }
    form.clearManual();
    refresh();
  }

  // Booth, unit and expected session code must be valid before any result is decoded or added.
  function checkHeader(f) {
    const code = normalizeSessionCode(f.expected);
    if (!INT_RE.test(f.booth.trim()) || !INT_RE.test(f.unit.trim()) || !code) {
      say(SESSION_MESSAGE);
      return null;
    }
    return { booth: Number(f.booth), unit: Number(f.unit), code };
  }

  async function submitScanned(text, header) {
    const head = checkHeader(header);
    if (!head) return;
    try {
      const result = await decodeResult(text);
      if (result.booth !== head.booth || result.unit !== head.unit) {
        say(`This QR is for Booth ${result.booth} unit ${result.unit}, but you entered Booth ${head.booth} unit ${head.unit}.`);
        return;
      }
      await submit(result, head.code);
    } catch (err) {
      if (!(err instanceof ResultError)) throw err;
      say(RESULT_MESSAGES[err.code] ?? RESULT_MESSAGES.format);
    }
  }

  async function submitManual(f) {
    const head = checkHeader(f);
    if (!head) return;
    const nums = [f.booth, f.unit, f.ballots, ...Object.values(f.counts)].map((s) => s.trim());
    if (nums.some((s) => !INT_RE.test(s))) {
      say('Fill in every number (booth, unit, ballots and each count) using digits only.');
      return;
    }
    const session = normalizeSessionCode(f.session);
    if (!session) {
      say(MANUAL_SESSION_MESSAGE);
      return;
    }
    const counts = {};
    for (const post of ui.config.posts) {
      counts[post.id] = {};
      for (const c of post.candidates) counts[post.id][c.id] = Number(f.counts[`${post.id}\u0000${c.id}`].trim());
    }
    const result = {
      v: 1, configId: ui.id, booth: Number(f.booth), unit: Number(f.unit),
      sessionCode: session, ballotsCast: Number(f.ballots), counts,
      checksum: f.checksum.trim().toUpperCase(),
    };
    if (!(await verifyResult(result))) {
      say(`Numbers don't match the checksum. Re-check what you typed. Also check that the Config ID on the booth screen is ${ui.id}; `
        + 'if it is different, the booth and this laptop have different election files.');
      return;
    }
    await submit(result, head.code);
  }

  root.replaceChildren(
    h('main', { class: 'screen counting' },
      h('h1', { class: 'no-print' }, 'Counting station'),
      h('div', { class: 'no-print' }, h('p', {}, 'Load the election file.'), ...loader.nodes),
      controls,
      workArea,
    ),
  );
  renderControls();

  // Test hooks (no camera needed). Installed only on localhost.
  if (location.hostname === 'localhost') {
    window.__evmTestScan = (text) => form && submitScanned(text, form.header());
    window.__evmTestFailNextSave = () => { failNextSave = true; };
  }

  // Restore a saved session.
  const raw = await store.get('counting-config');
  if (raw) {
    try {
      const config = parseConfig(raw);
      const id = await configId(config);
      const saved = await store.get('tally');
      ui.config = config;
      ui.id = id;
      ui.tally = saved && saved.configId === id ? saved : newTally(config, id);
      ui.expected = (await store.get('expected-sessions')) ?? {};
      loader.showConfig(config, id);
      showWork();
    } catch {
      // Saved election file unreadable: start from the load screen.
    }
  }
}
