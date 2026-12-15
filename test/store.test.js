import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { openStore, deleteStore } from '../src/store.js';

describe('store', () => {
  it('deleteStore removes a database so it opens empty', async () => {
    const s = await openStore('t1');
    await s.put('x', 1);
    s.close();
    await deleteStore('t1');
    const again = await openStore('t1');
    expect(await again.get('x')).toBeUndefined();
    again.close();
  });
});
