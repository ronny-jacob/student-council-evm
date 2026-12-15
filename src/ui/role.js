import { h, setChildren } from './dom.js';
import { clearSnack } from './snackbar.js';

// First screen on a device with no stored role. Resolves with 'demo' or 'real'.
export function showWelcome(root) {
  return new Promise((resolve) => {
    clearSnack();
    setChildren(root,
      h('main', { class: 'screen' },
        h('h1', {}, 'Student Council Election'),
        h('p', {}, 'Voting for the student council, on phones, without internet.'),
        h('button', { class: 'btn big', type: 'button', testid: 'welcome-demo', onclick: () => resolve('demo') }, 'I want to see how it works'),
        h('button', { class: 'btn', type: 'button', testid: 'welcome-real', onclick: () => resolve('real') }, "I'm running the real election"),
        h('p', { class: 'muted' }, 'Works without internet once opened.'),
      ),
    );
  });
}

// Resolves with 'booth', 'counting', 'create' or 'welcome' (back to the welcome page).
export function chooseRole(root) {
  return new Promise((resolve) => {
    clearSnack();
    const pick = (role) => () => resolve(role);
    setChildren(root, 
      h('main', { class: 'screen' },
        h('h1', {}, 'What is this device?'),
        h('p', {}, 'Ask the returning officer if unsure.'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-booth', onclick: pick('booth') }, 'Booth unit'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-counting', onclick: pick('counting') }, 'Counting station'),
        h('h2', {}, 'Returning officer'),
        h('button', { class: 'btn', type: 'button', testid: 'role-create', onclick: pick('create') }, 'Create election file'),
        h('button', { class: 'btn small', type: 'button', testid: 'role-back', onclick: pick('welcome') }, 'Back'),
      ),
    );
  });
}
