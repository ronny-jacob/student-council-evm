import { h } from './dom.js';

const MAX = 6;
const MIN = 4;

// 3x4 keypad: 1-9, backspace, 0, OK. Masked dots only; the PIN lives in this closure.
export function pinPad({ label, onSubmit }) {
  let pin = '';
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

  refresh();
  return h('div', { class: 'pin-pad' },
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
  );
}
