// Counting station controller: loads the election, collects booth results, shows live results.
// The tally (and expected session codes) are persisted after every change.

import { h, setChildren, warnIcon, statusTag } from './dom.js';
import { showSnack, clearSnack } from './snackbar.js';
import { configLoader } from './config-loader.js';
import { addForm } from './counting-screens/add.js';
import { boothList, resultsView } from './counting-screens/results.js';
import { parseConfig, configId } from '../config.js';
import {
  newTally, addResult, resolveFlag, finalResults, markUnitLost, normalizeSessionCode, expectedKey, CountError, declareFinal,
} from '../counting-logic.js';
import { decodeResult, verifyResult, ResultError } from '../result.js';

const INT_RE = /^\d+$/;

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
const SESSION_MESSAGE = "First type the session code from the agents' sheet for this booth unit (like K7P-42Q).";
const MANUAL_HEADER_MESSAGE = "Type the booth number, unit number and the session code from the agents' sheet.";
const MANUAL_SESSION_MESSAGE = 'Type the session code shown on the booth screen (like K7P-42Q).';
const CLASH_MESSAGE = (r) => `Booth ${r.booth} unit ${r.unit} already has a result with a different session code. `
  + 'Two devices may have been sealed with the same unit number. Resolve in front of agents.';
const MISMATCH_MESSAGE = (r) => `Session code doesn't match what agents recorded for Booth ${r.booth} unit ${r.unit}: possible reset. `
  + `First check the code was typed from the Booth ${r.booth} unit ${r.unit} row of the agents' sheet. Resolve in front of agents.`;

// `demo` (optional, the demo only): { onChange({ final, complete, booths }) } follows every refresh, and the camera
// button is left out. Returns { unmount, submitResult(result, expectedSessionCode) }: unmount stops the scanner and
// listeners without calling onLeave; submitResult adds a result by the same path as a scan.
export async function mountCounting(root, store, { onLeave = () => {}, demo = null } = {}) {
  const ui = { config: null, id: null, tally: null, expected: {}, pending: null };
  clearSnack();

  const message = h('div', { class: 'notice no-print', role: 'status', testid: 'add-message' });
  const flags = h('div', { class: 'flags' });
  const missingBox = h('div', { class: 'missing-units' });
  const listBox = h('div');
  const resultsBox = h('div');
  const controls = h('div', { class: 'row no-print bottom-controls' });
  const printHeader = h('div', { class: 'print-only', testid: 'print-header' });
  const signatures = h('section', { class: 'print-only signatures', testid: 'signatures' },
    h('p', { class: 'signature' }, 'Returning officer: name and signature'),
    h('p', { class: 'signature' }, 'Candidate agents: names and signatures'),
    h('p', { class: 'signature' }, ' '),
    h('p', { class: 'signature' }, ' '),
    h('p', { class: 'signature' }, ' '),
  );
  const workArea = h('div', { class: 'work', hidden: true });
  const loadedBar = h('div', { class: 'card loaded-bar no-print', hidden: true });
  const finalTag = statusTag('Final · Declared');
  finalTag.hidden = true;
  const finalNotice = h('p', { class: 'notice no-print', hidden: true }, 'Final result declared. Print it and have it signed.');
  const addToggle = h('button', { class: 'btn no-print', type: 'button', testid: 'add-another', hidden: true, onclick: () => { addOpen = true; layout(); } }, 'Add another booth result');
  let addOpen = false; // once declared, the add form stays folded away until the officer asks for it
  let isFinal = false;
  let loaderBox; // set once the loader exists, below
  let form = null;

  // Print-only header. The date is rendered at print time only and never stored.
  function updatePrintHeader() {
    if (!ui.config) return setChildren(printHeader);
    const final = ui.tally ? finalResults(ui.tally, ui.config).final : false;
    signatures.hidden = !final;
    setChildren(printHeader,
      demo ? h('p', { class: 'tie', testid: 'print-demo-mark' }, 'DEMO – not a real vote') : null,
      final ? null : h('p', { class: 'tie' }, 'PROVISIONAL: not the official result. Do not sign.'),
      h('h1', {}, `Election results: ${ui.config.electionName}`),
      h('p', {}, `Config ID: ${ui.id}`),
      h('p', {}, `Printed on: ${new Date().toLocaleDateString()}`),
    );
  }
  window.addEventListener('beforeprint', updatePrintHeader);

  let unmounted = false;
  function unmount() {
    unmounted = true;
    clearSnack();
    form?.stopScan();
    window.removeEventListener('beforeprint', updatePrintHeader);
    if (location.hostname === 'localhost') {
      delete window.__evmTestScan;
      delete window.__evmTestFailNextSave;
    }
  }

  function leave() {
    unmount();
    onLeave();
  }

  // "Change role" only while nothing has been counted; "Start a new count" once an election is loaded.
  function renderControls() {
    const empty = !ui.tally || (ui.tally.entries.length === 0 && (ui.tally.lostUnits ?? []).length === 0);
    setChildren(controls, 
      ui.tally && !demo ? h('button', { class: 'btn danger-text', type: 'button', testid: 'new-count', onclick: askNewCount }, warnIcon(), 'Start a new count') : null,
      empty && !demo ? h('button', { class: 'btn small', type: 'button', testid: 'change-role', onclick: changeRole }, 'Change role') : null,
    );
  }

  async function changeRole() {
    try {
      await store.delete('role', 'tally', 'expected-sessions', 'counting-config');
    } catch {
      warn(SAVE_FAILED);
      return;
    }
    leave();
  }

  function askNewCount() {
    const n = ui.tally.entries.length;
    warn(`This clears ${n} booth result(s) and all expected session codes. Continue?`,
      h('button', { class: 'btn danger', type: 'button', testid: 'confirm-new-count', onclick: async () => {
        if (!(await save(newTally(ui.config, ui.id), {}))) return;
        ui.pending = null;
        ok('New count started. The election file is still loaded.');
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
        warn(`This will clear ${n} booth result(s) already entered. Continue?`,
          h('button', { class: 'btn danger-text', type: 'button', testid: 'confirm-replace-config', onclick: async () => {
            loader.showConfig(config, id);
            await applyConfig(config, id, raw);
            ok('Election replaced. Tally cleared.');
          } }, warnIcon(), 'Clear and load'),
          h('button', { class: 'btn small', type: 'button', testid: 'cancel-replace-config', onclick: () => { loaderBox.hidden = true; say('Kept the current election and results.'); } }, 'Cancel'));
        return;
      }
      await applyConfig(config, id, raw);
    },
  });

  loaderBox = h('div', { class: 'no-print' }, ...loader.nodes);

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
      warn(SAVE_FAILED);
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
      warn(SAVE_FAILED);
      return false;
    }
  }

  // say: neutral news (green). warn: something needs attention or a decision (amber).
  function say(text, ...extra) {
    if (!text) clearSnack(); // clearing the news also drops a stale slide-up
    message.className = 'notice no-print';
    setChildren(message, text, ...extra);
  }
  // ok: a short success with nothing to do next slides up instead of sitting in the page.
  function ok(text) {
    say('');
    showSnack(text);
  }
  function warn(text, ...extra) {
    message.className = 'alert-box no-print';
    setChildren(message, text, ...extra);
    // A question can sit far above the button that asked it: bring it into view.
    if (extra.length) {
      message.scrollIntoView?.({ block: 'center' });
      message.querySelector('button')?.focus();
    }
  }

  function showWork() {
    form?.stopScan();
    form = addForm(ui.config, ui.id, { say, warn, checkCode, submit, submitManual, submitScanned }, { camera: !demo });
    loaderBox.hidden = true;
    setChildren(loadedBar,
      h('p', {}, 'Election: ', h('strong', {}, ui.config.electionName), ' · Config ID: ', h('strong', { testid: 'loaded-config-id' }, ui.id)),
      demo ? null : h('button', { class: 'btn small', type: 'button', testid: 'change-election', onclick: () => { loaderBox.hidden = false; } }, 'Change election file'));
    loadedBar.hidden = false;
    form.root.classList.add('no-print');
    workArea.hidden = false;
    refresh();
  }

  // Normally the add form leads. Once the result is declared, the final result leads and the form folds behind a button.
  function layout() {
    if (!form) return;
    const folded = isFinal && !addOpen;
    form.root.hidden = folded;
    addToggle.hidden = !(isFinal && !addOpen);
    finalNotice.hidden = !isFinal;
    finalTag.hidden = !isFinal;
    const booths = [h('h2', {}, 'Booths added'), listBox];
    if (isFinal) {
      setChildren(workArea, printHeader, finalNotice, message, resultsBox, addToggle, form.root, flags, missingBox, ...booths, signatures);
    } else {
      setChildren(workArea, printHeader, form.root, message, flags, missingBox, ...booths, resultsBox, signatures);
    }
  }

  function refresh() {
    const { tally, config } = ui;
    const found = finalResults(tally, config);
    // While a result waits for "Add as extra unit", nothing can be declared, shown as final or printed.
    const res = ui.pending ? { ...found, complete: false, final: false } : found;
    if (res.final !== isFinal) {
      isFinal = res.final;
      addOpen = false;
    }
    layout();
    updatePrintHeader();
    renderControls();
    setChildren(listBox, boothList(tally));
    setChildren(resultsBox, resultsView(res, tally.entries.some((e) => e.status === 'counted'), () => {
      updatePrintHeader();
      window.print();
    }, askDeclare));
    setChildren(flags, ...tally.entries.filter((e) => e.status === 'flagged').map((e) => h('div', { class: 'card flag', testid: 'flag-card' },
      h('p', {}, `Booth ${e.booth} unit ${e.unit} is flagged.`),
      e.flag === 'unit-clash' ? h('p', {}, CLASH_MESSAGE(e)) : null,
      h('p', {}, 'Session code typed from the agents\' sheet: ',
        h('strong', { testid: 'flag-expected' }, ui.expected[expectedKey(e.booth, e.unit, e.sessionCode)] ?? 'not recorded')),
      h('p', {}, 'Session code in the result: ', h('strong', { testid: 'flag-received' }, e.sessionCode)),
      h('div', { class: 'flag-actions' },
        h('button', { class: 'btn flag-accept', type: 'button', testid: 'accept-flag', onclick: () => resolve(e, true) }, 'Accept'),
        h('button', { class: 'btn danger-text', type: 'button', testid: 'reject-flag', onclick: () => resolve(e, false) }, warnIcon(), 'Reject')),
    )));
    setChildren(missingBox, ...res.missingUnits.map(({ booth, unit }) => {
      const flagged = tally.entries.some((e) => e.booth === booth && e.unit === unit);
      return h('div', { class: 'card missing', testid: 'missing-unit' },
        h('p', {}, `Booth ${booth} unit ${unit} has no counted result. Final results need every unit, or the unit marked lost.`),
        flagged
          ? h('p', {}, 'Resolve its flag above first.')
          : h('button', { class: 'btn', type: 'button', testid: `mark-lost-${booth}-${unit}`, onclick: () => askMarkLost(booth, unit) },
            'Mark unit lost (in front of agents)'));
    }));
    demo?.onChange?.({ final: res.final, complete: res.complete, booths: tally.entries.map((e) => e.booth) });
  }

  function askDeclare() {
    if (ui.pending) {
      warn('First decide on the waiting extra unit above.');
      return;
    }
    warn('Declare the final result? Do this in front of the candidate agents.',
      h('button', { class: 'btn primary', type: 'button', testid: 'confirm-declare', onclick: async () => {
        let next;
        try {
          next = declareFinal(ui.tally, ui.config);
        } catch {
          warn('Some results are still missing or flagged.');
          return;
        }
        if (!(await save(next))) return;
        say(''); // the persistent notice above the result says it
        refresh();
      } }, 'Declare final result'),
      h('button', { class: 'btn small', type: 'button', testid: 'cancel-declare', onclick: () => say('Not declared. The result stays provisional.') }, 'Cancel'));
  }

  function askMarkLost(booth, unit) {
    warn(`Mark booth ${booth} unit ${unit} as lost? Do this only in front of the candidate agents. Its votes will not be counted.`,
      h('button', { class: 'btn danger-text', type: 'button', testid: 'confirm-mark-lost', onclick: async () => {
        let next;
        try {
          next = markUnitLost(ui.tally, booth, unit);
        } catch {
          warn('This unit cannot be marked lost.');
          return;
        }
        if (!(await save(next))) return;
        ok(`Booth ${booth} unit ${unit} marked lost.`);
        refresh();
      } }, warnIcon(), 'Mark lost'),
      h('button', { class: 'btn small', type: 'button', testid: 'cancel-mark-lost', onclick: () => say('Not marked.') }, 'Cancel'));
  }

  async function resolve(e, accept) {
    if (!(await save(resolveFlag(ui.tally, e.booth, e.unit, e.sessionCode, accept)))) return;
    ok(accept ? `Booth ${e.booth} unit ${e.unit} accepted and counted.` : `Booth ${e.booth} unit ${e.unit} rejected and removed.`);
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
      warn(typeof m === 'function' ? m(result) : m ?? 'This result could not be added.');
      return;
    }
    if (out.outcome === 'needs-confirmation') {
      ui.pending = { result, expectedSessionCode };
      // A result waiting for "Add as extra unit" means the count is not finished: undo any declaration.
      if (ui.tally.declared) {
        const { declared, ...undeclared } = ui.tally;
        if (!(await save(undeclared))) return;
      }
      refresh();
      warn(`Booth ${result.booth} already has a unit. Add this as an extra unit?`,
        h('button', { class: 'btn', type: 'button', testid: 'confirm-extra', onclick: () => submit(ui.pending.result, ui.pending.expectedSessionCode, true) }, 'Add as extra unit'),
        h('button', { class: 'btn small', type: 'button', testid: 'cancel-extra', onclick: () => { ui.pending = null; say('Not added.'); refresh(); } }, 'Cancel'));
      return;
    }
    const entryKey = expectedKey(result.booth, result.unit, result.sessionCode);
    if (!(await save(out.tally, { ...ui.expected, [entryKey]: expectedSessionCode }))) return;
    if (out.outcome === 'flagged') {
      warn(out.reason === 'unit-clash' ? CLASH_MESSAGE(result) : MISMATCH_MESSAGE(result));
    } else {
      ok(`Added booth ${result.booth} unit ${result.unit}.`);
    }
    form.clearManual();
    refresh();
  }

  // The agents' session code must be typed before any result is decoded or added.
  function checkCode(value) {
    const code = normalizeSessionCode(value);
    if (!code) warn(SESSION_MESSAGE);
    return code;
  }

  // Typed results also need the booth and unit; scanned ones carry them in the QR code.
  function checkHeader(f) {
    const code = normalizeSessionCode(f.expected);
    if (!INT_RE.test(f.booth.trim()) || !INT_RE.test(f.unit.trim()) || !code) {
      warn(MANUAL_HEADER_MESSAGE);
      return null;
    }
    return { booth: Number(f.booth), unit: Number(f.unit), code };
  }

  async function submitScanned(text, header) {
    say('');
    const code = checkCode(header.expected);
    if (!code) return;
    try {
      const result = await decodeResult(text);
      await submit(result, code);
    } catch (err) {
      if (!(err instanceof ResultError)) throw err;
      warn(RESULT_MESSAGES[err.code] ?? RESULT_MESSAGES.format);
    }
  }

  async function submitManual(f) {
    say(''); // a stale message must not look like this submission's outcome
    const head = checkHeader(f);
    if (!head) return;
    const nums = [f.booth, f.unit, f.ballots, ...Object.values(f.counts)].map((s) => s.trim());
    if (nums.some((s) => !INT_RE.test(s))) {
      warn('Fill in every number (booth, unit, ballots and each count) using digits only.');
      return;
    }
    const session = normalizeSessionCode(f.session);
    if (!session) {
      warn(MANUAL_SESSION_MESSAGE);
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
      warn(`Numbers don't match the checksum. Re-check what you typed. Also check that the Config ID on the booth screen is ${ui.id}; `
        + 'if it is different, the booth and this laptop have different election files.');
      return;
    }
    await submit(result, head.code);
  }

  setChildren(root, 
    h('main', { class: 'screen surface counting' },
      h('h1', { class: 'no-print' }, 'Counting station'),
      finalTag,
      loadedBar,
      loaderBox,
      workArea,
      controls,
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

  // The demo's one-tap handover: the same path as a scan once the agents' code is typed.
  async function submitResult(result, expectedSessionCode) {
    if (unmounted || !ui.config) return;
    say('');
    await submit(result, normalizeSessionCode(expectedSessionCode));
  }

  return { unmount, submitResult };
}
