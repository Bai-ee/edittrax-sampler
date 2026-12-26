// SP-16 virtual unit, USB mode: keeps the picked folder's handle in IndexedDB, so the next visit reconnects with one press
// (the browser asks again through requestPermission). FORGET removes it. Only the handle is stored: no file data, no paths.
const DB_NAME = 'loop-sp16-usb';
const STORE = 'handles';
const KEY = 'stick';

function openDb(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn, idb) {
  const db = await openDb(idb);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const idbOf = () => (typeof indexedDB !== 'undefined' ? indexedDB : null);

/** The stored handle, or null (no IndexedDB, nothing stored, or a read error). Never throws. */
export async function loadUsbHandle(idb = idbOf()) {
  if (!idb) return null;
  try { return (await run('readonly', (s) => s.get(KEY), idb)) || null; } catch { return null; }
}

/** Stores the handle. Never throws; false when it could not be stored. */
export async function saveUsbHandle(handle, idb = idbOf()) {
  if (!idb || !handle) return false;
  try { await run('readwrite', (s) => s.put(handle, KEY), idb); return true; } catch { return false; }
}

/** Forgets the stored handle (the stick itself is never touched). Never throws. */
export async function forgetUsbHandle(idb = idbOf()) {
  if (!idb) return false;
  try { await run('readwrite', (s) => s.delete(KEY), idb); return true; } catch { return false; }
}
