/* Version, saved data and backups. No DOM. */
import { today } from './schedule.js';

export const VERSION = 'recall-v2';   /* keep in step with VERSION in sw.js */

/* ---------- storage ----------
   Saved data lives in IndexedDB (database "reading-check-1", store "kv"), and Recall asks the browser to keep it
   (navigator.storage.persist). Every value is kept as JSON text under its recall.* key. Store.open() runs once at
   start-up, before anything reads: it copies the whole database into memory, so get() and set() stay instant.
   A database write finishes a moment after set() returns, so words typed just before the app closes could be lost:
   each change is also noted in localStorage under UNSAVED + key until the database has it, and open() saves any note
   left over. If IndexedDB can't be opened, Recall uses localStorage, and memory only if that is blocked too (what is
   written then does not survive a reload). */
export let Store;   /* set in init() */

/* ---------- app state, read once Store.open() has finished (main.js calls loadState) ---------- */
export const S = { chapters: [], run: null, cfg: {} };
const KEYS = Object.keys(S);
export function loadState() { KEYS.forEach(k => { S[k] = Store.get('recall.' + k, S[k]); }); }
/* save('run') writes one key, save() writes them all: a typed letter must not write every chapter again */
export function save(...which) { (which.length ? which : KEYS).forEach(k => Store.set('recall.' + k, S[k])); }

/* ids are part of a file's name, so they leave out the letters that look alike: i, l, 1, o and 0 */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => LETTERS[n % LETTERS.length]).join('');

/* ---------- backup ---------- */
export const backup = () => JSON.stringify({ app: 'recall', v: 1, at: new Date().toISOString(), chapters: S.chapters, cfg: S.cfg });

/* The shape of a chapter. In a backup, whatever is missing or of the wrong type takes the blank value shown here, so a
   damaged file can't break a screen later. */
const IDEA = { id: '', idea: '', points: [''], quote: '', ask: [''], note: '', seen: 0, box: 0 };
const RESULT = { ch: '', idea: '', text: '', points: [''], quote: '', note: '', q: '', answer: '', got: [false], wrong: false, level: 'notyet' };
const TEST = { at: '', kind: 'review', free: '', results: [RESULT] };
const CHAPTER = { id: '', book: '', title: '', text: '', added: '', warning: '', ideas: [IDEA], tests: [TEST] };
const CHOICE = { q: '', right: '', wrong: [''], why: '' }, PICKED = { q: '', right: '', why: '', picked: '' };   /* or null */
const ID = /^[\w-]{1,40}$/, DAY = /^\d{4}-\d\d-\d\d$/, LEVEL = /^(learnt|partly|notyet|wrong)$/;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function fit(v, blank) {
  if (Array.isArray(blank)) return Array.isArray(v) ? v.filter(x => typeof x === typeof blank[0] && x !== null).map(x => fit(x, blank[0])) : [];
  if (!isObject(blank)) return typeof v === typeof blank ? v : blank;
  const out = { ...v };
  for (const k in blank) out[k] = fit(out[k], blank[k]);
  return out;
}

function choiceOr(v, blank) {
  const c = isObject(v) ? fit(v, blank) : null;
  return c && c.q && c.right && (!c.wrong || c.wrong.length) ? c : null;
}

function readChapter(raw) {
  const c = fit(raw, CHAPTER);
  if (!DAY.test(c.added)) c.added = today();
  c.ideas = c.ideas.filter(x => ID.test(x.id) && x.idea && x.points.length && x.ask.length)
    .map(x => ({ ...x, choice: choiceOr(x.choice, CHOICE), quoteOk: typeof x.quoteOk === 'boolean' ? x.quoteOk : null, due: DAY.test(x.due) ? x.due : null }));
  c.tests = c.tests.filter(t => Date.parse(t.at));
  c.tests.forEach(t => t.results.forEach(r => { r.choice = choiceOr(r.choice, PICKED); if (!LEVEL.test(r.level)) r.level = 'notyet'; }));
  return c;
}

/* Adds what this device lacks. Of a chapter that is in both places, the copy with more tests stays. */
export function restore(text) {
  let file = null;
  try { file = JSON.parse(text); } catch (e) { /* not JSON: file stays null */ }
  if (!file || file.app !== 'recall' || !Array.isArray(file.chapters)) throw new Error('That file is not a Recall backup.');
  if (file.v > 1) throw new Error('That backup comes from a newer version of Recall. Update the app, then try again.');
  const read = file.chapters.filter(c => isObject(c) && ID.test(c.id)).map(readChapter);
  if (file.chapters.length && !read.length) throw new Error('That backup is damaged: none of its chapters can be read.');
  read.forEach(c => {
    const i = S.chapters.findIndex(x => x.id === c.id);
    if (i < 0) S.chapters.push(c); else if (c.tests.length > S.chapters[i].tests.length) S.chapters[i] = c;
  });
  S.cfg = { ...(isObject(file.cfg) ? file.cfg : {}), ...S.cfg };
  save('chapters', 'cfg');
  return read.length;
}

/* Runs once at start-up (main.js) */
export function init() {
  Store = (() => {
    const DB = 'reading-check-1', OS = 'kv', OWN = 'recall.', UNSAVED = 'reading-check-1:unsaved:';
    const GONE = '\u0000removed', NOTE_MAX = 1000000;   /* longer values aren't noted: this site's apps share about 5 MB */
    const mem = {}, late = new Set();                   /* late: keys changed while the database was out of reach */
    let mode = 'memory', db = null, joining = null;
    const lsOk = (() => { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch (e) { return false; } })();
    /* this app's keys only: other apps on this site use the same localStorage */
    const lsKeys = start => {
      const out = [];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(start)) out.push(k); } } catch (e) { /* none */ }
      return out;
    };
    const done = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    function connect() {
      return new Promise((res, rej) => {
        if (typeof indexedDB === 'undefined') { rej(new Error('no IndexedDB')); return; }
        const q = indexedDB.open(DB, 1);
        q.onupgradeneeded = () => q.result.createObjectStore(OS);
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
        q.onblocked = () => rej(new Error('blocked'));
        setTimeout(() => rej(new Error('IndexedDB did not answer')), 4000);
      });
    }
    async function join() {
      db = await connect();
      /* another tab (or a test) wants to delete or upgrade the database: let it, and stop writing */
      db.onversionchange = () => { db.close(); db = null; mode = 'closed'; };
      /* phones sometimes drop the connection while the app is in the background: write() connects again */
      db.onclose = () => { db = null; };
    }
    /* saves key k as it is in memory, noted in localStorage until the database has it */
    function write(k) {
      const s = k in mem ? mem[k] : GONE, note = UNSAVED + k;
      if (lsOk && s.length <= NOTE_MAX) { try { localStorage.setItem(note, s); } catch (e) { /* full: not noted */ } }
      try {
        const t = db.transaction(OS, 'readwrite'), w = t.objectStore(OS);
        if (s === GONE) w.delete(k); else w.put(s, k);
        t.oncomplete = () => { try { if (localStorage.getItem(note) === s) localStorage.removeItem(note); } catch (e) { /* kept: saved again next start */ } };
      } catch (e) {
        late.add(k);
        joining = joining || join().then(() => { const keys = [...late]; late.clear(); keys.forEach(write); }, () => {}).finally(() => { joining = null; });
      }
    }
    return {
      get live() { return mode !== 'memory'; },
      get mode() { return mode; },
      async open() {
        try {
          await join();
          const st = db.transaction(OS, 'readonly').objectStore(OS);
          const [keys, vals] = await Promise.all([done(st.getAllKeys()), done(st.getAll())]);
          keys.forEach((k, i) => { mem[k] = vals[i]; });
          mode = 'idb';
          /* changes the database never received: the app closed too soon */
          lsKeys(UNSAVED).forEach(n => {
            const k = n.slice(UNSAVED.length), s = localStorage.getItem(n);
            if (s === GONE) delete mem[k]; else mem[k] = s;
            write(k);
          });
          /* anything written on a day when the database could not be opened */
          lsKeys(OWN).forEach(k => { if (!(k in mem)) { mem[k] = localStorage.getItem(k); write(k); } });
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        } catch (e) {
          db = null;
          mode = lsOk ? 'local' : 'memory';
          lsKeys(OWN).forEach(k => { mem[k] = localStorage.getItem(k); });
        }
      },
      get(k, d) {
        try { const v = mem[k]; return v == null ? d : JSON.parse(v); }
        catch (e) { return d; }
      },
      set(k, v) {
        mem[k] = JSON.stringify(v ?? null);
        if (mode === 'idb') write(k);
        else if (mode === 'local') try { localStorage.setItem(k, mem[k]); } catch (e) { /* full: kept in memory */ }
      },
      remove(k) {
        delete mem[k];
        try { localStorage.removeItem(k); } catch (e) { /* nothing to do */ }
        if (mode === 'idb') write(k);
      },
      /* what is really saved under k, read back from the database (tests use it) */
      saved(k) {
        if (mode !== 'idb' || !db) return Promise.resolve(mode === 'local' ? localStorage.getItem(k) : null);
        return done(db.transaction(OS, 'readonly').objectStore(OS).get(k)).then(v => (v === undefined ? null : v));
      }
    };
  })();
}
