import { h, setChildren } from './dom.js';

// Resolves with 'booth', 'counting' or 'create'.
export function chooseRole(root) {
  return new Promise((resolve) => {
    const pick = (role) => () => resolve(role);
    setChildren(root, 
      h('main', { class: 'screen' },
        h('h1', {}, 'What is this device?'),
        h('p', {}, 'Ask the returning officer if unsure.'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-booth', onclick: pick('booth') }, 'Booth unit'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-counting', onclick: pick('counting') }, 'Counting station'),
        h('h2', {}, 'Returning officer'),
        h('button', { class: 'btn', type: 'button', testid: 'role-create', onclick: pick('create') }, 'Create election file'),
      ),
    );
  });
}
