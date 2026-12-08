// A crash-safe copy of research sessions in IndexedDB. Chrome writes localStorage to disk in batches, and
// throttles them: a killed browser lost the last 9 of 30 turns in our test. An IndexedDB transaction with
// durability 'strict' is on disk when it completes. Same data as the localStorage copy (src/lib/session.js),
// the last KEEP_SESSIONS sessions. Never throws: every function resolves, to false / [] on failure.

import { KEEP_SESSIONS } from './session.js';

const DB = 'bolform';
const STORE = 'sessions';

function open(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(idb, mode, work) {
  return open(idb).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode, { durability: 'strict' });
        const out = work(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(out.result ?? true);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

const idbOf = (idb) => idb ?? (typeof indexedDB === 'undefined' ? null : indexedDB);

/** Store (or replace) one session, then drop all but the newest KEEP_SESSIONS. */
export async function putSessionDb(session, idb) {
  const db = idbOf(idb);
  if (!db || !session?.id) return false;
  try {
    // Turns come fast and each write opens its own transaction: never let an older copy replace a newer one.
    await run(db, 'readwrite', (store) => {
      const had = store.get(session.id);
      had.onsuccess = () => {
        if ((had.result?.turns?.length ?? -1) <= (session.turns?.length ?? 0)) store.put(session);
      };
      return {};
    });
    const all = await loadSessionsDb(db);
    const extra = all.slice(0, Math.max(0, all.length - KEEP_SESSIONS));
    if (extra.length) await run(db, 'readwrite', (store) => (extra.forEach((s) => store.delete(s.id)), {}));
    return true;
  } catch {
    return false;
  }
}

/** Every stored session, oldest first. */
export async function loadSessionsDb(idb) {
  const db = idbOf(idb);
  if (!db) return [];
  try {
    const req = { result: null };
    await run(db, 'readonly', (store) => {
      const r = store.getAll();
      r.onsuccess = () => (req.result = r.result);
      return {};
    });
    return (req.result || []).sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  } catch {
    return [];
  }
}

export async function clearSessionsDb(idb) {
  const db = idbOf(idb);
  if (!db) return false;
  try {
    await run(db, 'readwrite', (store) => (store.clear(), {}));
    return true;
  } catch {
    return false;
  }
}

/** Two copies of the same sessions (localStorage, IndexedDB): one per id, the one with more turns. */
export function mergeSessions(...lists) {
  const byId = new Map();
  for (const s of lists.flat()) {
    if (!s?.id) continue;
    const had = byId.get(s.id);
    if (!had || (s.turns?.length ?? 0) > (had.turns?.length ?? 0)) byId.set(s.id, s);
  }
  return [...byId.values()].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).slice(-KEEP_SESSIONS);
}
