// Counting station controller: loads the election, collects booth results, shows live results.
// The tally (and expected session codes) are persisted after every change.

import { h } from './dom.js';
import { configLoader } from './config-loader.js';
import { addForm } from './counting-screens/add.js';
import { boothList, resultsView } from './counting-screens/results.js';
import { parseConfig, configId } from '../config.js';
import { newTally, addResult, resolveFlag, finalResults, CountError } from '../counting-logic.js';
import { decodeResult, verifyResult, ResultError } from '../result.js';

const SESSION_RE = /^[A-Za-z2-9]{3}-?[A-Za-z2-9]{3}$/;
const INT_RE = /^\d+$/;
const key = (booth, unit) => `${booth}-${unit}`;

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

export async function mountCounting(root, store) {
  const ui = { config: null, id: null, tally: null, expected: {}, pending: null };

  const message = h('div', { class: 'notice', role: 'status', testid: 'add-message' });
  const flags = h('div', { class: 'flags' });
  const listBox = h('div');
  const resultsBox = h('div');
  const workArea = h('div', { class: 'work', hidden: true });
  let form = null;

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
    form = addForm(ui.config, { say, submit, submitManual, submitScanned });
    workArea.replaceChildren(
      form.root, message, flags,
      h('h2', {}, 'Booths added'), listBox,
      resultsBox,
    );
    workArea.hidden = false;
    refresh();
  }

  function refresh() {
    const { tally, config } = ui;
    listBox.replaceChildren(boothList(tally));
    resultsBox.replaceChildren(resultsView(finalResults(tally, config), tally.entries.some((e) => e.status === 'counted')));
    flags.replaceChildren(...tally.entries.filter((e) => e.status === 'flagged').map((e) => h('div', { class: 'card flag' },
      h('p', {}, `Booth ${e.booth} unit ${e.unit} is flagged: session code ${e.sessionCode}.`),
      h('button', { class: 'btn primary', type: 'button', testid: 'accept-flag', onclick: () => resolve(e, true) }, 'Accept'),
      h('button', { class: 'btn danger', type: 'button', testid: 'reject-flag', onclick: () => resolve(e, false) }, 'Reject'),
    )));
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
    if (!(await save(out.tally, { ...ui.expected, [key(result.booth, result.unit)]: expectedSessionCode.toUpperCase() }))) return;
    if (out.outcome === 'flagged') {
      say("Session code doesn't match what agents recorded: possible reset. Resolve in front of agents.");
    } else {
      say(`Added booth ${result.booth} unit ${result.unit}.`);
    }
    form.clearManual();
    refresh();
  }

  // Booth, unit and expected session code must be valid before any result is decoded or added.
  function checkHeader(f) {
    const code = f.expected.trim();
    if (!INT_RE.test(f.booth.trim()) || !INT_RE.test(f.unit.trim()) || !SESSION_RE.test(code)) {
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
    const counts = {};
    for (const post of ui.config.posts) {
      counts[post.id] = {};
      for (const c of post.candidates) counts[post.id][c.id] = Number(f.counts[`${post.id}\u0000${c.id}`].trim());
    }
    const result = {
      v: 1, configId: ui.id, booth: Number(f.booth), unit: Number(f.unit),
      sessionCode: f.session.trim(), ballotsCast: Number(f.ballots), counts,
      checksum: f.checksum.trim().toUpperCase(),
    };
    if (!(await verifyResult(result))) {
      say("Numbers don't match the checksum. Re-check what you typed.");
      return;
    }
    await submit(result, head.code);
  }

  root.replaceChildren(
    h('main', { class: 'screen counting' },
      h('h1', {}, 'Counting station'),
      h('div', { class: 'no-print' }, h('p', {}, 'Load the election file.'), ...loader.nodes),
      workArea,
    ),
  );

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
