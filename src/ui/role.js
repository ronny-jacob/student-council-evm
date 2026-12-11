import { h } from './dom.js';

// Resolves with 'booth' or 'counting'.
export function chooseRole(root) {
  return new Promise((resolve) => {
    const pick = (role) => () => resolve(role);
    root.replaceChildren(
      h('main', { class: 'screen' },
        h('h1', {}, 'What is this device?'),
        h('p', {}, 'Choose once. Ask the returning officer if unsure.'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-booth', onclick: pick('booth') }, 'Booth unit'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-counting', onclick: pick('counting') }, 'Counting station'),
      ),
    );
  });
}
