import './styles.css';
import { openStore } from './store.js';
import { showWelcome, chooseRole } from './ui/role.js';
import { mountBooth } from './ui/booth.js';
import { mountCounting } from './ui/counting.js';
import { mountCreate } from './ui/create.js';
import { mountDemo } from './ui/demo.js';

function fail(err) {
  document.getElementById('app').textContent = 'This device could not start. Call the returning officer.';
  console.error(err?.name);
}

// Shows the welcome page (then the role screen) if no role is stored, then mounts that role. A role calls onLeave
// after it has cleared the stored role (erase or "Change role"), which starts over here.
async function boot(root, store) {
  let role = await store.get('role');
  const onLeave = () => boot(root, store).catch(fail);
  while (!role) {
    if ((await showWelcome(root)) === 'demo') {
      await mountDemo(root, { onLeave }); // the demo never stores a role
      return;
    }
    const picked = await chooseRole(root);
    if (picked === 'welcome') continue;
    role = picked;
    await store.put('role', role);
  }
  if (role === 'booth') await mountBooth(root, store, { onLeave });
  else if (role === 'create') await mountCreate(root, store, { onLeave });
  else await mountCounting(root, store, { onLeave });
}

async function start() {
  const root = document.getElementById('app');
  await boot(root, await openStore());
}

start().catch(fail);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
