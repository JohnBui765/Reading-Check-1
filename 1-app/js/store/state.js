/* What the owner is in the middle of. Each part has a name:
     run            the unfinished test
     draft-new      the form for a new chapter, as far as it is typed
     draft-k7m2xq   the same for changes to the chapter with this id
   A part that isn't there is finished. Each part is a record of its own, so two windows can work on two different forms.

   Every letter changes something here. The database needs a moment to save, and a phone can close the app at any time. So each
   change is first noted in localStorage, which saves at once, and the note goes when the database has the change. A note that is
   still there at the next start is newer than the database, so it wins. */
import * as db from './db.js';

const NOTE = 'reading-check-1:note:';
const NOTE_MAX = 1000000;   /* letters: all apps on this site share about 5 MB of localStorage */

export const state = {};
export const draftOf = id => `draft-${id || 'new'}`;

/* ---------- notes. localStorage can be blocked or full: then there are none. ---------- */
function noted() {
  try { return Object.keys(localStorage).filter(key => key.startsWith(NOTE)).map(key => key.slice(NOTE.length)); } catch (e) { return []; }
}
function readNote(name) {
  try { return localStorage.getItem(NOTE + name); } catch (e) { return null; }
}
function writeNote(name, text) {
  try { if (text.length < NOTE_MAX) localStorage.setItem(NOTE + name, text); } catch (e) { /* no note */ }
}
function removeNote(name) {
  try { localStorage.removeItem(NOTE + name); } catch (e) { /* there is none */ }
}
function parse(text) {
  try { return JSON.parse(text); } catch (e) { return undefined; }   /* a damaged note must not stop the app from starting */
}

/* ---------- reading ---------- */
/* Everything as the database has it, except what still waits to be saved here: that is newer */
export async function reread() {
  const records = await db.all('state');
  for (const name of Object.keys(state)) if (!waiting.has(name)) delete state[name];
  for (const { id, value } of records) if (!waiting.has(id)) state[id] = value;
}

/* At start-up */
export async function open() {
  await reread();
  for (const name of noted()) {
    const value = parse(readNote(name));
    if (value === undefined) { removeNote(name); continue; }
    if (value) state[name] = value; else delete state[name];
    await save(name);
  }
}

/* ---------- saving ---------- */
/* A part that isn't there any more is noted as null, and its record goes */
async function save(name) {
  const value = state[name], text = JSON.stringify(value ?? null);
  writeNote(name, text);
  await (value ? db.write({ state: [{ id: name, value }] }) : db.write({}, { state: [name] }));
  if (readNote(name) === text) removeNote(name);   /* unless something newer was typed meanwhile */
}

/* Saves within 0.3 seconds, so fast typing is saved once and not at every letter */
const waiting = new Set();
let timer = 0;
export function keep(name) {
  waiting.add(name);
  timer ||= setTimeout(flush, 300);
}

/* Saves at once: when a screen closes, and when the owner goes to another app or window */
export function flush() {
  clearTimeout(timer);
  timer = 0;
  const names = [...waiting];
  waiting.clear();
  return Promise.all(names.map(save));
}

/* Does the work that finishes some parts, for example saving a chapter finishes its form. work gets { state: names }, which the
   database must remove in the same step. When the work can't be saved, the parts stay: nothing that was written is lost. */
export async function finishing(names, work) {
  names.forEach(name => waiting.delete(name));
  try {
    const result = await work({ state: names });
    for (const name of names) { delete state[name]; removeNote(name); }
    return result;
  } catch (error) {
    names.forEach(keep);
    throw error;
  }
}
