// Minimal IndexedDB key-value store. update() does read + write in ONE readwrite
// transaction, so fn must be synchronous (awaiting would auto-commit the transaction).

const STORE = 'kv';

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function openStore(dbName = 'evm') {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    globalThis.navigator?.storage?.persist?.();
  } catch {
    // best effort only
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    });
  }

  return {
    async get(key) {
      const tx = db.transaction(STORE, 'readonly');
      return reqPromise(tx.objectStore(STORE).get(key));
    },
    async put(key, value) {
      const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
      tx.objectStore(STORE).put(value, key);
      await txDone(tx);
    },
    // Deletes one or more keys in a single strict readwrite transaction.
    async delete(...keys) {
      const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
      const os = tx.objectStore(STORE);
      for (const key of keys) os.delete(key);
      await txDone(tx);
    },
    update(key, fn) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
        const os = tx.objectStore(STORE);
        let next;
        tx.oncomplete = () => resolve(next);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
        const getReq = os.get(key);
        getReq.onsuccess = () => {
          try {
            next = fn(getReq.result);
            os.put(next, key);
          } catch (err) {
            reject(err);
            try {
              tx.abort();
            } catch {
              // already finished
            }
          }
        };
      });
    },
  };
}
