import './styles.css';
import { openStore } from './store.js';
import { chooseRole } from './ui/role.js';
import { mountBooth } from './ui/booth.js';
import { mountCounting } from './ui/counting.js';

async function start() {
  const root = document.getElementById('app');
  const store = await openStore();
  let role = await store.get('role');
  if (!role) {
    role = await chooseRole(root);
    await store.put('role', role);
  }
  if (role === 'booth') await mountBooth(root, store);
  else await mountCounting(root, store);
}

start().catch((err) => {
  document.getElementById('app').textContent = 'This device could not start. Call the returning officer.';
  console.error(err.name);
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
