import { h, setChildren, versionLine } from './dom.js';
import { clearSnack } from './snackbar.js';

// First screen on a device with no stored role. Resolves with 'demo' or 'real'.
export function showWelcome(root) {
  return new Promise((resolve) => {
    clearSnack();
    setChildren(root,
      h('main', { class: 'screen' },
        h('h1', {}, 'Student Council Election'),
        h('p', {}, 'Voting for the student council, on phones, without internet.'),
        h('button', { class: 'btn big', type: 'button', testid: 'welcome-demo', onclick: () => resolve('demo') }, 'I Want to See How It Works'),
        h('button', { class: 'btn', type: 'button', testid: 'welcome-real', onclick: () => resolve('real') }, "I'm Running the Real Election"),
        h('p', { class: 'muted' }, 'Works without internet once opened.'),
        versionLine(),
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
        h('h1', {}, 'What is This Device?'),
        h('p', {}, 'Ask the returning officer if unsure.'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-booth', onclick: pick('booth') }, 'Booth Unit'),
        h('button', { class: 'btn big', type: 'button', testid: 'role-counting', onclick: pick('counting') }, 'Counting Station'),
        h('h2', {}, 'Returning Officer'),
        h('button', { class: 'btn', type: 'button', testid: 'role-create', onclick: pick('create') }, 'Create Election File'),
        h('button', { class: 'btn small', type: 'button', testid: 'role-back', onclick: pick('welcome') }, 'Back'),
      ),
    );
  });
}
