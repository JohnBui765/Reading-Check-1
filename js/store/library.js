/* The owner's chapters. Each one is kept in four drawers, so a screen reads only what it needs:
     chapters   what it is, and how well its ideas and facts are known. Small, and always in memory.
     study      its ideas and facts, as the AI wrote them, with notes about what was left out and the time they came
     pages      the text of its pages
     tests      every test of it, with the owner's own words

   A chapter in memory is only replaced when the database has saved its new version. So what chapter() and folders() give is a
   copy, free to change: when a change can't be saved, the app still shows what is really there. */
import { newProgress } from '../engine/schedule.js';
import { newId } from '../engine/new-id.js';
import { PlainError } from '../engine/plain-error.js';
import * as db from './db.js';

let shelf = new Map();   /* chapter id → its record in "chapters" */

export async function open() {
  const records = await db.all('chapters');
  records.sort((a, b) => a.added.localeCompare(b.added));
  shelf = new Map(records.map(c => [c.id, c]));
}

/* ---------- reading ---------- */
export const chapters = () => [...shelf.values()];   /* in the order they were added. Only for reading: these are not copies. */

export function chapter(id) {
  const found = shelf.get(id);
  if (!found) throw new PlainError('This chapter is no longer on this device.');
  return structuredClone(found);
}

const blankStudy = id => ({ id, at: '', notes: [], ideas: [], facts: [] });
export const study = async id => await db.get('study', id) || blankStudy(id);
export const pages = async id => (await db.get('pages', id))?.text || '';

const oldestFirst = tests => tests.sort((a, b) => a.at.localeCompare(b.at));
export const testsOf = async id => oldestFirst(await db.where('tests', 'ch', id));
export const testsAt = async at => db.where('tests', 'at', at);   /* one review can belong to several chapters */

/* Chapters together with their questions: Map of id → { chapter, study }. Chapters that were deleted are left out. */
export async function folders(ids) {
  const found = [...new Set(ids)].filter(id => shelf.has(id));
  const list = await Promise.all(found.map(async id => [id, { chapter: chapter(id), study: await study(id) }]));
  return new Map(list);
}

/* ---------- writing ---------- */
/* Saves chapters, together with whatever else belongs to the same change: all of it, or nothing */
export async function save(put, remove = {}) {
  const now = new Date().toISOString();
  (put.chapters || []).forEach(c => { c.changed = now; });
  await db.write(put, remove);
  (put.chapters || []).forEach(c => shelf.set(c.id, structuredClone(c)));   /* a copy: a screen may go on changing its own */
}

export async function addChapter({ book, title, text }, remove = {}) {
  const id = newId(), added = new Date().toISOString();
  await save({
    chapters: [{ id, book, title, added, changed: added, ideas: [], facts: [] }],
    study: [blankStudy(id)],
    pages: [{ id, text }]
  }, remove);
  return id;
}

/* Puts the ideas and facts of a reply (js/engine/reply.js) into a chapter. New ideas take the place of the old ones. New facts
   are added to the old ones, so nothing that was learnt by heart is lost. */
export async function addQuestions(id, { ideas, facts, notes }, remove = {}) {
  const c = chapter(id), s = await study(id);
  if (ideas.length) {
    s.ideas = ideas;
    c.ideas = ideas.map(x => newProgress(x.id));
  }
  s.facts.push(...facts);
  c.facts.push(...facts.map(x => newProgress(x.id)));
  s.notes = notes;
  s.at = new Date().toISOString();
  await save({ chapters: [c], study: [s] }, remove);
}

/* Saves a folder with something changed in it. The folder itself follows when that is done. */
export async function saveFolder(folder, { chapter: c, study: s }, more = {}) {
  await save({ chapters: [c], study: [s], ...more });
  Object.assign(folder, { chapter: c, study: s });
}

export function removeFact(folder, id) {
  const without = part => ({ ...part, facts: part.facts.filter(x => x.id !== id) });
  return saveFolder(folder, { chapter: without(folder.chapter), study: without(folder.study) });
}

export async function removeChapter(id, remove = {}) {
  const tests = await db.where('tests', 'ch', id);
  await db.write({}, { ...remove, chapters: [id], study: [id], pages: [id], tests: tests.map(t => t.id) });
  shelf.delete(id);
}
