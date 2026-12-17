import { versionLabel } from '../version.js';

// Tiny DOM helper: h('button', { class: 'big', testid: 'x', onclick }, 'Label', child)
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'testid') el.setAttribute('data-testid', value);
    else if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'disabled' || key === 'checked') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (Array.isArray(child)) append(el, child);
    else if (child === null || child === undefined || child === false) continue;
    else el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

// Use instead of el.replaceChildren(...): native replaceChildren/append print null as the text "null".
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

// A small grey "Version N" line, so every device can be checked at a glance.
export function versionLine() {
  return h('p', { class: 'version no-print', testid: 'app-version' }, versionLabel());
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// Small warning triangle for outlined danger buttons. Decorative: the button's text says it.
export function warnIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 2 1 21h22L12 2Zm1 15h-2v-2h2v2Zm0-4h-2V9h2v4Z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

// A session-code panel: small label above a large monospace code. The code element carries `testid`.
export function codePanel({ label, code, testid }) {
  return h('div', { class: 'code-panel' },
    h('div', { class: 'code-panel-label' }, label),
    h('div', { class: 'code-panel-code', testid }, code));
}

// Short status under the red title (place it directly after the h1).
export function statusTag(text, testid) {
  return h('p', { class: 'status-tag', testid }, text);
}
