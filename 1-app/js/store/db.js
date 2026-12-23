/* The only module that touches the database.
   Recall saves in IndexedDB, the browser's own database. All apps on this site share one storage, so the name of the database
   is the name of the app. Inside are stores, like the drawers of a cabinet, and every record in a drawer has an "id". */
import { PlainError } from '../engine/plain-error.js';
import { steps } from './migrate.js';

const NAME = 'reading-check-1';
const PATIENCE = 3000;       /* milliseconds: iPhones sometimes don't answer at all, but do when asked again */

let database = null;         /* the open connection */
let memory = null;           /* takes its place when nothing can be saved: Map of store → Map of id → record */

/* Another window of Recall hears about every change (see js/main.js) */
const radio = 'BroadcastChannel' in globalThis && 'document' in globalThis ? new BroadcastChannel(NAME) : null;
export const onOtherWindow = listener => { if (radio) radio.onmessage = listener; };

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, steps.length);
    const timer = setTimeout(reject, PATIENCE, new Error('the database did not answer'));
    const fail = error => { clearTimeout(timer); reject(error); };
    request.onupgradeneeded = event => {
      clearTimeout(timer);   /* it does answer, and moving many chapters can take a while */
      for (let i = event.oldVersion; i < steps.length; i++) steps[i](request.result, request.transaction);
    };
    request.onblocked = () => fail(new PlainError('Recall is still open in another window, in an older version. Close that window, then try again.'));
    request.onerror = () => fail(request.error.name === 'VersionError'
      ? new PlainError('A newer version of Recall has saved your data. Tap Update below, or connect to the internet and try again.')
      : request.error);
    request.onsuccess = () => {
      clearTimeout(timer);
      const connection = request.result;
      /* a newer version of Recall runs in another window and needs the database: this window loads that version too */
      connection.onversionchange = () => { connection.close(); location.reload(); };
      connection.onclose = () => { if (database === connection) database = null; };
      database = connection;
      resolve();
    };
  });
}

/* Opens the database, once, at start-up. Where nothing can be saved, everything stays in memory, and isSaving() says so. */
export async function open() {
  const unlessPlain = next => error => { if (error instanceof PlainError) throw error; return next(); };
  await connect().catch(unlessPlain(connect)).catch(unlessPlain(() => { memory = new Map(); }));
  navigator.storage?.persist?.().catch(() => {});   /* asks the browser not to clear it when space runs low */
}

export const isSaving = () => !memory;

/* Runs work in one transaction: either all of it is saved, or nothing.
   Phones sometimes close the connection while the app is in the background, so it tries again once with a new one. */
async function transact(stores, mode, work, again = true) {
  try {
    if (!database) await connect();
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(stores, mode);
      let request = null;
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error);
      try { request = work(transaction); } catch (e) { transaction.abort(); reject(e); }
    });
  } catch (e) {
    if (!again) throw e;
    database?.close();
    database = null;
    return transact(stores, mode, work, false);
  }
}

const drawer = store => {
  if (!memory.has(store)) memory.set(store, new Map());
  return memory.get(store);
};
const copy = value => structuredClone(value);

/* ---------- reading ---------- */
export async function get(store, id) {
  if (memory) return copy(drawer(store).get(id));
  return transact([store], 'readonly', t => t.objectStore(store).get(id));
}

export async function all(store) {
  if (memory) return copy([...drawer(store).values()]);
  return transact([store], 'readonly', t => t.objectStore(store).getAll());
}

/* The records with this value under one of their names, for example all tests of one chapter */
export async function where(store, name, value) {
  if (memory) return copy([...drawer(store).values()].filter(record => record[name] === value));
  return transact([store], 'readonly', t => t.objectStore(store).index(name).getAll(value));
}

/* ---------- writing ---------- */
/* put: { chapters: [record, …], tests: [record, …] }.  remove: { state: [id, …] }. All of it, or nothing. */
export async function write(put, remove = {}) {
  const stores = [...new Set([...Object.keys(put), ...Object.keys(remove)])];
  if (memory) {
    for (const store of stores) {
      (put[store] || []).forEach(record => drawer(store).set(record.id, copy(record)));
      (remove[store] || []).forEach(id => drawer(store).delete(id));
    }
    return;
  }
  await transact(stores, 'readwrite', t => {
    for (const store of stores) {
      (put[store] || []).forEach(record => t.objectStore(store).put(record));
      (remove[store] || []).forEach(id => t.objectStore(store).delete(id));
    }
  });
  radio?.postMessage('changed');
}
