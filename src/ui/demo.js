import { h, setChildren } from './dom.js';

// Stub until the real demo lands: stores nothing, offers a way back to the welcome page.
export async function mountDemo(root, { onLeave }) {
  setChildren(root,
    h('main', { class: 'screen' },
      h('h1', {}, 'Demo'),
      h('p', {}, 'Demo coming soon.'),
      h('button', { class: 'btn', type: 'button', testid: 'demo-exit', onclick: () => onLeave() }, 'Exit demo'),
    ),
  );
}
