import { h, warnIcon, statusTag, codePanel } from '../dom.js';
import { pinPad } from '../pin-pad.js';
import { tallyTable } from './tally.js';

export function promptScreen(ctx) {
  const p = ctx.ui.prompt;
  const locked = Boolean(ctx.service.lockedUntil);
  return h('main', { class: 'screen' },
    h('h1', {}, p.title),
    p.message ? h('p', { class: locked ? 'error lock-msg' : 'error', role: 'alert', testid: 'pin-error' }, p.message) : null,
    p.note ? h('p', { class: 'help', testid: 'pin-note' }, p.note) : null,
    pinPad({ label: p.label, onSubmit: p.onSubmit, allowRecovery: p.recovery, initial: p.initial, locked }),
    h('button', { class: 'btn', type: 'button', testid: 'pin-cancel', onclick: p.onCancel }, 'Cancel'),
  );
}

export function mockScreen(ctx) {
  const { service, ui, go, askPin } = ctx;
  const flash = ui.flash;
  ui.flash = null;
  return h('main', { class: 'screen' },
    h('div', { class: 'banner', role: 'status' }, 'MOCK POLL: test votes only'),
    h('h1', {}, service.state.config.electionName),
    statusTag('Mock Poll'),
    flash ? h('p', { class: 'notice', role: 'status', testid: 'flash' }, flash) : null,
    h('div', { class: 'card' },
      h('strong', {}, 'Before polling, with the agents watching:'),
      h('ol', { class: 'steps', testid: 'mock-steps' },
        h('li', {}, 'Officer: start a vote, and cast one test vote.'),
        h('li', {}, 'Show mock tally: the test vote is there.'),
        h('li', {}, 'Reset mock votes: every count is back to zero.'),
        h('li', {}, 'Seal booth and start real poll.'))),
    h('button', { class: 'btn big', type: 'button', testid: 'officer-unlock', onclick: ctx.unlockFlow }, 'Officer: start a vote'),
    h('button', { class: 'btn', type: 'button', testid: 'show-mock-tally', onclick: () =>
      askPin({ title: 'Mock tally', label: 'Close PIN', recovery: true, verifyOnly: true, onOk: () => go({ name: 'tally' }) }) }, 'Show mock tally'),
    h('button', { class: 'btn', type: 'button', testid: 'reset-mock', onclick: () =>
      askPin({ title: 'Reset mock votes', label: 'Close PIN', recovery: true, run: (pin) => service.resetMock(pin),
        onOk: () => { ui.snack = 'All counts are zero'; go(null); } }) }, 'Reset mock votes'),
    h('button', { class: 'btn big', type: 'button', testid: 'seal', onclick: () => go({ name: 'seal-form' }) }, 'Seal booth and start real poll'),
    h('button', { class: 'btn danger-text apart', type: 'button', testid: 'erase-device', onclick: ctx.eraseFlow }, warnIcon(), 'Erase this device'),
  );
}

// Typed confirmation before erasing. Reached only after the close PIN / recovery code was verified.
export function eraseScreen(ctx) {
  const { service, ui, go } = ctx;
  const closed = service.state.phase === 'closed';
  const text = h('input', {
    type: 'text', id: 'erase-text', testid: 'erase-text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    oninput: () => { confirm.disabled = text.value.trim().toUpperCase() !== 'ERASE'; },
  });
  const confirm = h('button', { class: 'btn big danger', type: 'button', testid: 'erase-confirm', disabled: true, onclick: () => {
    confirm.disabled = true;
    ctx.doErase();
  } }, 'Erase this device');
  return h('main', { class: 'screen' },
    h('h1', {}, 'Erase this device?'),
    h('p', {}, 'This deletes the election file, both PINs and every vote on this device, then returns it to the first screen. It cannot be undone.'),
    closed ? h('p', { class: 'error' }, 'Only erase a closed booth after its result has been counted and the printed record signed.') : null,
    h('label', { for: 'erase-text' }, 'Type ERASE to confirm'), text,
    confirm,
    h('button', { class: 'btn', type: 'button', testid: 'erase-back', onclick: () => { ui.officerPin = null; go(null); } }, 'Cancel'),
  );
}

export function tallyScreen(ctx) {
  const { service, go } = ctx;
  return h('main', { class: 'screen' },
    h('div', { class: 'banner', role: 'status' }, 'MOCK POLL: test votes only'),
    h('h1', {}, 'Mock tally'),
    tallyTable(service.state.config, service.state.counts),
    h('button', { class: 'btn', type: 'button', testid: 'tally-back', onclick: () => go(null) }, 'Back'),
  );
}

export function sealFormScreen(ctx) {
  const { service, ui, go, askPin } = ctx;
  const booths = service.state.config.booths;
  const booth = h('select', { testid: 'seal-booth', id: 'seal-booth' },
    Array.from({ length: booths }, (_, i) => h('option', { value: String(i + 1) }, `Booth ${i + 1}`)));
  const unit = h('input', {
    type: 'number', min: 1, step: 1, value: '1', testid: 'seal-unit', id: 'seal-unit', inputmode: 'numeric', 'aria-describedby': 'seal-unit-help',
  });
  const error = h('p', { class: 'error', role: 'alert' });
  // Sealing erases the mock votes. If any are still there, the officer must confirm (sealing may have been forgotten).
  const n = service.state.ballotsCast;
  const eraseOk = n > 0 ? h('input', { type: 'checkbox', id: 'seal-erase-ok', testid: 'seal-erase-ok' }) : null;
  return h('main', { class: 'screen' },
    h('div', { class: 'banner', role: 'status' }, 'This starts the real poll. Mock votes are erased.'),
    h('h1', {}, 'Seal booth'),
    h('p', { class: n > 0 ? 'error' : null, testid: 'seal-test-votes' }, `${n} test vote(s) will be erased.`),
    eraseOk ? h('label', { class: 'check', for: 'seal-erase-ok' }, eraseOk, `Yes, erase the ${n} test vote(s). No real voter has used this device yet.`) : null,
    h('label', { for: 'seal-booth' }, 'Booth number'), booth,
    h('label', { for: 'seal-unit' }, 'Unit number'), unit,
    h('p', { id: 'seal-unit-help', class: 'help' }, 'Use 1 for the main device. A spare uses the next unused number.'),
    error,
    h('button', { class: 'btn big', type: 'button', testid: 'seal-next', onclick: () => {
      const u = Number(unit.value);
      if (!Number.isInteger(u) || u < 1) { error.textContent = 'Unit must be a whole number, 1 or more.'; return; }
      if (eraseOk && !eraseOk.checked) { error.textContent = `Tick the box to confirm the ${n} test vote(s) may be erased.`; return; }
      askPin({ title: 'Seal booth', label: 'Close PIN', recovery: true, run: (pin) => service.seal(pin, { booth: Number(booth.value), unit: u }),
        onOk: () => go(null), onCancel: () => go({ name: 'seal-form' }) });
    } }, 'Continue'),
    h('button', { class: 'btn', type: 'button', onclick: () => go(null) }, 'Back'),
  );
}

export function idleScreen(ctx) {
  const { service, ui, go } = ctx;
  const s = service.state;
  const flash = ui.flash;
  ui.flash = null;
  return h('main', { class: 'screen idle' },
    h('h1', {}, `Booth ${s.booth} · Unit ${s.unit}`),
    statusTag('Polling Open'),
    codePanel({ label: 'Session code (agents: write this down)', code: s.sessionCode, testid: 'session-code' }),
    h('p', {}, 'Ballots cast: ', h('strong', { testid: 'ballots-cast' }, String(s.ballotsCast))),
    flash ? h('p', { class: 'notice', role: 'status', testid: 'flash' }, flash) : null,
    h('p', { class: 'wait' }, 'Please wait for the officer.'),
    h('button', { class: 'btn big', type: 'button', testid: 'officer-unlock', onclick: ctx.unlockFlow }, 'Officer: start a vote'),
    h('button', { class: 'btn small', type: 'button', testid: 'officer-menu', onclick: () =>
      ctx.askPin({ title: 'Officer menu', label: 'Close PIN', recovery: true, verifyOnly: true, gate: true, onOk: (pin) => { ui.officerPin = pin; go({ name: 'menu' }); } }) }, 'Officer menu'),
  );
}

export function menuScreen(ctx) {
  const { ui, go, askPin, service } = ctx;
  const leave = () => { ui.officerPin = null; go(null); };
  return h('main', { class: 'screen' },
    h('h1', {}, 'Officer menu'),
    h('button', { class: 'btn big', type: 'button', testid: 'change-pin', onclick: () =>
      askPin({ title: 'Change unlock PIN', label: 'New unlock PIN (4 to 6 digits)', gate: true, newPin: true,
        onOk: async (newPin) => {
          const ok = await service.changeUnlockPin(ui.officerPin, newPin);
          if (ok) ui.snack = 'Unlock PIN changed';
          else ui.flash = 'Wrong close PIN. Nothing was changed.';
          leave();
        }, onCancel: () => go({ name: 'menu' }) }) }, 'Change unlock PIN'),
    h('button', { class: 'btn big danger-text', type: 'button', testid: 'close-poll', onclick: () => go({ name: 'confirm-close' }) }, warnIcon(), 'Close poll'),
    h('button', { class: 'btn', type: 'button', testid: 'menu-back', onclick: leave }, 'Back'),
  );
}

export function confirmCloseScreen(ctx) {
  const { ui, go } = ctx;
  return h('main', { class: 'screen' },
    h('h1', {}, 'Close the poll? This cannot be undone.'),
    h('button', { class: 'btn big danger', type: 'button', testid: 'confirm-close', onclick: ctx.doClose }, 'Confirm'),
    h('button', { class: 'btn big', type: 'button', testid: 'confirm-back', onclick: () => go({ name: 'menu' }) }, 'Go back'),
  );
}
