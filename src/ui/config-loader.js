import { h, setChildren } from './dom.js';
import { parseConfig, configId } from '../config.js';

// Shared "load the election file" controls. Calls onLoaded(config, id, raw) on success, onCleared() on failure/start.
export function configLoader({ onLoaded, onCleared = () => {}, extraSummary = [] }) {
  // Picking a file loads it straight away; pasting the file's text is the fallback.
  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'config-file', id: 'cfg-file',
    onchange: () => { if (file.files[0]) { text.value = ''; load(); } },
    // Cleared as the picker opens, so choosing the same file again still loads it.
    onclick: () => { file.value = ''; } });
  const text = h('textarea', { testid: 'config-text', id: 'cfg-text', rows: 3, placeholder: 'Or paste the election file text here, then tap Load election' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'config-error' });
  const summary = h('div', { class: 'card', testid: 'config-summary' });

  function showConfig(config, id) {
    setChildren(summary, 
      h('p', {}, 'Election: ', h('strong', { testid: 'election-name' }, config.electionName)),
      h('p', {}, 'Config ID: ', h('strong', { testid: 'config-id' }, id)),
      ...extraSummary.map((t) => h('p', {}, t)),
    );
  }

  async function load() {
    error.textContent = '';
    setChildren(summary);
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
  return {
    nodes: [h('label', { for: 'cfg-file' }, 'Choose the election file (it loads at once):'), file, text, button, error, summary],
    showConfig,
  };
}
