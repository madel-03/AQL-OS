// Run before React reads preferences. Never replace a newer value.
export function migratePreferences(storage) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (!key) continue;
    // A saved assistant alias should never override the new bilingual wake phrase.
    if (/^(?:aql|locken)-wake-name:[^:]+$/.test(key)) {
      storage.removeItem(key);
      continue;
    }
    const next = key === 'tawazun-lang' ? 'locken-lang'
      : key.replace(/^aql-(?=appearance-v1$|voice(?:-ar|-en)?$|wake-name:|companion-mode$|reminders:|research-|studio-v1:)/, 'locken-');
    if (next === key) continue;
    const old = storage.getItem(key);
    if (old === null) continue;
    if (storage.getItem(next) === null) storage.setItem(next, old);
    if (storage.getItem(next) !== null) storage.removeItem(key);
  }
}
try {
  if (typeof window !== 'undefined') migratePreferences(window.localStorage);
} catch { /* Storage unavailable or full. Keep the old value for a later launch. */ }

// IndexedDB has no rename operation. Import existing records once, atomically
// with a marker. Leave the source intact if the user rolls back or quota is low.
function sourceRows(name, store) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('aql-' + name);
    let absent = false;
    open.onupgradeneeded = () => { absent = true; open.transaction.abort(); };
    open.onerror = event => {
      if (absent) { event.preventDefault(); resolve([]); } else reject(open.error);
    };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (!db.objectStoreNames.contains(store)) return resolve([]);
        const tx = db.transaction(store);
        const records = tx.objectStore(store);
        const keys = records.getAllKeys();
        const values = records.getAll();
        tx.oncomplete = () => resolve(keys.result.map((key, i) => [key, values.result[i]]));
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export async function openLockenDatabase(name, store, create) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('locken-' + name, 1);
    open.onupgradeneeded = () => {
      create(open.result);
      open.result.createObjectStore('migration');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  db.onversionchange = () => db.close();
  try {
    const imported = await new Promise((resolve, reject) => {
      const request = db.transaction('migration').objectStore('migration').get('done');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (imported) return db;
    const rows = await sourceRows(name, store);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['migration', store], 'readwrite');
      const flags = tx.objectStore('migration');
      const check = flags.get('done');
      check.onsuccess = () => {
        if (check.result) return;
        const records = tx.objectStore(store);
        for (const [key, value] of rows) {
          if (records.keyPath === null) records.add(value, key);
          else records.add(value);
        }
        flags.put(true, 'done');
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    return db;
  } catch (error) { db.close(); throw error; }
}
