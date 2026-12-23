/* How the database changes from one format to the next.
   steps[0] builds format 1, steps[1] turns format 1 into format 2, and so on. A phone that skipped a few releases goes through
   every step it missed. The browser runs all of it as one piece: if anything goes wrong, the old data stays as it was.
   Never change a step that has been released. Add a new one at the end. */
import { readChapter, readOldState } from './shapes.js';

export const steps = [
  /* 1: Recall 1 and 2 kept all chapters as one long text under one key */
  db => { db.createObjectStore('kv'); },

  /* 2: Recall 3 keeps every chapter in records of its own, so a big library doesn't make saving slower.
        The old store stays as a safety copy. */
  (db, transaction) => {
    for (const name of ['chapters', 'study', 'pages', 'tests', 'state']) db.createObjectStore(name, { keyPath: 'id' });
    transaction.objectStore('tests').createIndex('ch', 'ch');
    transaction.objectStore('tests').createIndex('at', 'at');
    moveOldData(transaction);
  }
];

/* ---------- from format 1 to format 2 ---------- */
const OLD_KEYS = ['recall.chapters', 'recall.run', 'recall.cfg'];
const OLD_NOTE = 'reading-check-1:unsaved:';   /* a change the old database had not received yet: newer than what it holds */

function fromLocalStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function parse(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function moveOldData(transaction) {
  const old = {};
  OLD_KEYS.forEach(key => {
    transaction.objectStore('kv').get(key).onsuccess = event => {
      old[key] = parse(fromLocalStorage(OLD_NOTE + key) ?? event.target.result ?? fromLocalStorage(key));
      if (Object.keys(old).length < OLD_KEYS.length) return;
      const records = convert(old['recall.chapters'], old['recall.run'], old['recall.cfg']);
      for (const [store, list] of Object.entries(records)) list.forEach(record => transaction.objectStore(store).put(record));
    };
  });
  transaction.addEventListener('complete', () => {
    try { OLD_KEYS.forEach(key => localStorage.removeItem(OLD_NOTE + key)); } catch (e) { /* blocked: they do no harm */ }
  });
}

/* The three old values as records for the new stores. Pure. */
export function convert(chapters, run, cfg) {
  const read = (Array.isArray(chapters) ? chapters : []).map(readChapter).filter(Boolean);
  return {
    chapters: read.map(x => x.chapter),
    study: read.map(x => x.study),
    pages: read.map(x => x.pages),
    tests: read.flatMap(x => x.tests),
    state: Object.entries(readOldState(run, cfg)).map(([id, value]) => ({ id, value }))
  };
}
