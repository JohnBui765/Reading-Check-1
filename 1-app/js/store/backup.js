/* A backup is one JSON file with everything Recall has saved: to keep it safe, or to move it to another device. */
import { isObject } from '../engine/json.js';
import { PlainError } from '../engine/plain-error.js';
import { today } from '../engine/schedule.js';
import * as db from './db.js';
import * as library from './library.js';
import { readChapter, readOldState, readState, wholeChapter } from './shapes.js';
import { flush, keep, state } from './state.js';

const FORMAT = 2;    /* 1: before version 3 */

/* Long work in one go would freeze the page. Await what this returns after every chapter: it lets the page breathe when 30 ms
   have gone. Not each time, because a browser makes every pause last 4 ms, and with 1,000 chapters that is 4 seconds. */
function breather() {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 30) return;
    await new Promise(resolve => { setTimeout(resolve); });
    last = performance.now();
  };
}

/* Written piece by piece, one chapter at a time */
export async function backupFile() {
  const head = { app: 'recall', v: FORMAT, at: new Date().toISOString(), state };
  const pieces = [JSON.stringify(head).slice(0, -1), ',"chapters":['], breathe = breather();
  for (const chapter of library.chapters()) {
    const { id } = chapter;
    const [study, text, tests] = await Promise.all([library.study(id), library.pages(id), library.testsOf(id)]);
    if (pieces.length > 2) pieces.push(',');
    pieces.push(JSON.stringify(wholeChapter({ chapter, study, pages: { text }, tests })));
    await breathe();
  }
  pieces.push(']}');
  return new File(pieces, `recall-backup-${today()}.json`, { type: 'application/json' });
}

function readFile(text) {
  let file = null;
  try { file = JSON.parse(text); } catch (e) { /* not JSON: file stays null */ }
  if (!isObject(file) || file.app !== 'recall' || !Array.isArray(file.chapters)) {
    throw new PlainError('That file is not a Recall backup.');
  }
  if (file.v > FORMAT) {
    throw new PlainError('That backup comes from a newer version of Recall. Update the app, then try again.');
  }
  return file;
}

/* Adds what this device lacks and never deletes. Of a chapter that is in both places, the one that was changed last stays,
   with the tests of both. Returns the number of chapters in the file. */
export async function restore(text) {
  const file = readFile(text);
  const read = [], breathe = breather();
  for (const [place, raw] of file.chapters.entries()) {
    const whole = readChapter(raw, place);
    if (whole) read.push(whole);
    await breathe();
  }
  if (file.chapters.length && !read.length) {
    throw new PlainError('That backup is damaged: none of its chapters can be read.');
  }
  const mine = new Map(library.chapters().map(c => [c.id, c]));
  const newer = read.filter(({ chapter }) => !mine.has(chapter.id) || chapter.changed > mine.get(chapter.id).changed);
  await db.write({
    chapters: newer.map(x => x.chapter),
    study: newer.map(x => x.study),
    pages: newer.map(x => x.pages),
    tests: read.flatMap(x => x.tests)
  });
  await library.open();

  const theirs = file.v === FORMAT ? readState(file.state) : readOldState(null, file.cfg);
  for (const [name, value] of Object.entries(theirs)) {
    if (state[name]) continue;
    state[name] = value;
    keep(name);
  }
  await flush();
  return read.length;
}
