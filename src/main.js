import './styles.css';
import { openStore } from './store.js';
import { chooseRole } from './ui/role.js';
import { mountBooth } from './ui/booth.js';
import { h } from './ui/dom.js';

function mountCounting(root) {
  root.replaceChildren(h('main', { class: 'screen' }, h('p', {}, 'Counting station — coming soon')));
}

async function start() {
  const root = document.getElementById('app');
  const store = await openStore();
  let role = await store.get('role');
  if (!role) {
    role = await chooseRole(root);
    await store.put('role', role);
  }
  if (role === 'booth') await mountBooth(root, store);
  else mountCounting(root, store);
}

start().catch((err) => {
  document.getElementById('app').textContent = 'This device could not start. Call the returning officer.';
  console.error(err.name);
});
