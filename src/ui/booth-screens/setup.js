import { h } from '../dom.js';
import { parseConfig, configId } from '../../config.js';

const PIN_RE = /^\d{4,6}$/;

export function setupScreen(ctx) {
  const { service, ui, go } = ctx;
  let config = null;

  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'config-file', id: 'cfg-file' });
  const text = h('textarea', { testid: 'config-text', rows: 6, 'aria-label': 'Or paste the election file here' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'config-error' });
  const summary = h('div', { class: 'card', testid: 'config-summary' });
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

  async function load() {
    error.textContent = '';
    pinSection.hidden = true;
    summary.replaceChildren();
    try {
      let raw = text.value.trim();
      if (!raw && file.files[0]) raw = await file.files[0].text();
      if (!raw) throw new Error('Choose the election file or paste its text first.');
      config = parseConfig(raw);
      const id = await configId(config);
      summary.replaceChildren(
        h('p', {}, 'Election: ', h('strong', { testid: 'election-name' }, config.electionName)),
        h('p', {}, 'Config ID: ', h('strong', { testid: 'config-id' }, id)),
        h('p', {}, 'Check that this ID matches the one given by the returning officer.'),
      );
      pinSection.hidden = false;
    } catch (err) {
      config = null;
      error.textContent = err.message;
    }
  }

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
    file,
    text,
    h('button', { class: 'btn', type: 'button', testid: 'load-config', onclick: load }, 'Load election'),
    error, summary, pinSection,
  );
}

export function recoveryScreen(ctx, code) {
  return h('main', { class: 'screen' },
    h('h1', {}, 'Recovery code'),
    h('p', { class: 'code', testid: 'recovery-code' }, code),
    h('p', {}, 'Write this on a slip and seal it in an envelope for the returning officer. It will not be shown again.'),
    h('button', { class: 'btn big', type: 'button', testid: 'recovery-done', onclick: () => ctx.go(null) }, 'I have written it down'),
  );
}
