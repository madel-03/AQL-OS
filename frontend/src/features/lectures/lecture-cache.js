import { openLockenDatabase } from '../../lib/legacy-storage.js';

// Store analysis outputs only. Never cache the uploaded file or credentials.
export async function lectureCache(owner, action, value) {
  if (!owner) throw new Error('No account');
  const db = await openLockenDatabase('study', 'lectures', database => {
    database.createObjectStore('lectures', { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner');
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('lectures', action === 'list' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('lectures');
      if (action === 'save') store.put({ ...value, owner });
      if (action === 'remove') store.delete([owner, value]);
      const rows = store.index('owner').getAll(owner);
      tx.oncomplete = () => {
        if (action !== 'list' && typeof window !== 'undefined') window.dispatchEvent(new Event('locken-library-change'));
        resolve(rows.result.sort((a,b) => b.time - a.time));
      };
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
