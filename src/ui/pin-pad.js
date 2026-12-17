import { h } from './dom.js';

const MAX = 6;
const MIN = 4;

// 3x4 keypad: 1-9, backspace, 0, OK. Masked dots only; the PIN lives in this closure.
// `initial` starts the pad with digits already entered (the demo fills in the officer's PIN).
export function pinPad({ label, onSubmit, allowRecovery = false, initial = '', locked = false }) {
  let pin = String(initial).replace(/\D/g, '').slice(0, MAX);
  const dots = h('div', { class: 'pin-dots', testid: 'pin-dots', 'aria-live': 'polite' });
  const ok = h('button', { class: 'key key-ok', type: 'button', testid: 'pin-ok', disabled: true, onclick: submit }, 'OK');

  function refresh() {
    dots.textContent = pin ? '●'.repeat(pin.length) : ' ';
    dots.setAttribute('aria-label', `${pin.length} digits entered`);
    ok.disabled = pin.length < MIN;
  }
  function submit() {
    if (pin.length < MIN) return;
    const value = pin;
    pin = '';
    refresh();
    onSubmit(value);
  }
  const digit = (d) =>
    h('button', {
      class: 'key', type: 'button', testid: `pin-${d}`,
      onclick: () => { if (pin.length < MAX) { pin += d; refresh(); } },
    }, d);

  // Recovery code entry: text input (alphabet 2-9, A-Z, dash), same onSubmit as the PIN.
  const recoveryInput = h('input', {
    type: 'text', testid: 'recovery-input', maxlength: 9, autocapitalize: 'characters', autocomplete: 'off',
    autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Recovery code',
    oninput: () => {
      recoveryInput.value = recoveryInput.value.replace(/[^A-Za-z2-9-]/g, '').toUpperCase().slice(0, 9);
      recoverySubmit.disabled = recoveryInput.value.length < 8;
    },
  });
  const recoverySubmit = h('button', {
    class: 'btn big', type: 'button', testid: 'recovery-submit', disabled: true,
    onclick: () => { const v = recoveryInput.value; recoveryInput.value = ''; recoverySubmit.disabled = true; onSubmit(v); },
  }, 'OK');
  const recoveryBox = h('div', { class: 'recovery-box', hidden: true },
    h('p', { class: 'pin-label' }, 'Recovery Code'), recoveryInput, recoverySubmit,
    h('button', { class: 'btn small', type: 'button', testid: 'use-pin', onclick: () => toggle(false) }, 'Use PIN Instead'));
  const pinBox = h('div', { class: 'pin-box' });
  function toggle(recovery) {
    pinBox.hidden = recovery;
    recoveryBox.hidden = !recovery;
    if (recovery) recoveryInput.focus();
  }

  refresh();
  pinBox.append(
    h('p', { class: 'pin-label' }, label),
    dots,
    h('div', { class: 'keys' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit),
      h('button', {
        class: 'key', type: 'button', testid: 'pin-back', 'aria-label': 'Delete last digit',
        onclick: () => { pin = pin.slice(0, -1); refresh(); },
      }, '⌫'),
      digit('0'),
      ok,
    ),
    // Native append() would print a null child as the text "null", so add the button only when wanted.
    ...(allowRecovery
      ? [h('button', { class: 'btn small', type: 'button', testid: 'use-recovery', onclick: () => toggle(true) }, 'Use Recovery Code')]
      : []),
  );
  return h('div', { class: locked ? 'pin-pad locked' : 'pin-pad' }, pinBox, allowRecovery ? recoveryBox : null);
}
