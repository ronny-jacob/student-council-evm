import { h } from '../dom.js';
import { configLoader } from '../config-loader.js';

const PIN_RE = /^\d{4,6}$/;

export function setupScreen(ctx) {
  const { service, ui, go } = ctx;
  let config = null;

  const unlockPin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: 6, testid: 'unlock-pin', id: 'unlock-pin' });
  const closePin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: 6, testid: 'close-pin', id: 'close-pin' });
  const pinError = h('p', { class: 'error', role: 'alert', testid: 'setup-error' });
  const doSetup = h('button', { class: 'btn big', type: 'button', testid: 'do-setup', onclick: submit }, 'Set up this booth');
  const pinSection = h('section', { hidden: true },
    h('h2', {}, 'Choose two PINs (4 to 6 digits)'),
    h('label', { for: 'unlock-pin' }, 'Unlock PIN (volunteers use this for each voter)'), unlockPin,
    h('label', { for: 'close-pin' }, 'Close PIN (officer only; must be different)'), closePin,
    pinError, doSetup,
  );

  const loader = configLoader({
    extraSummary: ['Check that this ID matches the one given by the returning officer.'],
    onCleared: () => { config = null; pinSection.hidden = true; },
    onLoaded: (cfg) => { config = cfg; pinSection.hidden = false; },
  });

  async function submit() {
    pinError.textContent = '';
    if (!PIN_RE.test(unlockPin.value) || !PIN_RE.test(closePin.value)) {
      pinError.textContent = 'Both PINs must be 4 to 6 digits.';
      return;
    }
    if (unlockPin.value === closePin.value) {
      pinError.textContent = 'The two PINs must be different.';
      return;
    }
    doSetup.disabled = true;
    try {
      const { recoveryCode } = await service.setup(config, { unlockPin: unlockPin.value, closePin: closePin.value });
      go({ name: 'recovery', code: recoveryCode });
    } catch (err) {
      doSetup.disabled = false;
      pinError.textContent = 'Setup failed. Call the returning officer.';
    }
  }

  return h('main', { class: 'screen' },
    h('h1', {}, 'Booth setup'),
    h('p', {}, 'Load the election file.'),
    ...loader.nodes, pinSection,
    h('button', { class: 'btn small', type: 'button', testid: 'change-role', onclick: ctx.changeRole }, 'Change role'),
  );
}

export function recoveryScreen(ctx, code) {
  const done = h('button', { class: 'btn big', type: 'button', testid: 'recovery-done', disabled: true, onclick: () => ctx.go(null) }, 'Continue');
  const ack = h('input', { type: 'checkbox', id: 'recovery-ack', testid: 'recovery-ack', onchange: () => { done.disabled = !ack.checked; } });
  return h('main', { class: 'screen' },
    h('h1', {}, 'Recovery code'),
    h('p', { class: 'code', testid: 'recovery-code' }, code),
    h('p', {}, 'Write this on a slip and seal it in an envelope for the returning officer. It will not be shown again.'),
    h('label', { class: 'check', for: 'recovery-ack' }, ack, 'I have written the recovery code down'),
    done,
  );
}
