import { h } from './dom.js';
import { parseConfig, configId } from '../config.js';

// Shared "load the election file" controls. Calls onLoaded(config, id, raw) on success, onCleared() on failure/start.
export function configLoader({ onLoaded, onCleared = () => {}, extraSummary = [] }) {
  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'config-file', id: 'cfg-file' });
  const text = h('textarea', { testid: 'config-text', rows: 6, 'aria-label': 'Or paste the election file here' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'config-error' });
  const summary = h('div', { class: 'card', testid: 'config-summary' });

  function showConfig(config, id) {
    summary.replaceChildren(
      h('p', {}, 'Election: ', h('strong', { testid: 'election-name' }, config.electionName)),
      h('p', {}, 'Config ID: ', h('strong', { testid: 'config-id' }, id)),
      ...extraSummary.map((t) => h('p', {}, t)),
    );
  }

  async function load() {
    error.textContent = '';
    summary.replaceChildren();
    onCleared();
    try {
      let raw = text.value.trim();
      if (!raw && file.files[0]) raw = await file.files[0].text();
      if (!raw) throw new Error('Choose the election file or paste its text first.');
      const config = parseConfig(raw);
      const id = await configId(config);
      showConfig(config, id);
      await onLoaded(config, id, raw);
    } catch (err) {
      error.textContent = err.message;
      onCleared();
    }
  }

  const button = h('button', { class: 'btn', type: 'button', testid: 'load-config', onclick: load }, 'Load election');
  return { nodes: [file, text, button, error, summary], showConfig };
}
