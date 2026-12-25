/* The unfinished test: starting one, and naming what it asks. The rules of a test are in js/engine/session.js. */
import { today } from '../engine/schedule.js';
import { REVIEW, dueIdeas, newReview, newTest } from '../engine/session.js';
import * as library from '../store/library.js';
import { keep, state } from '../store/state.js';

export const isRunning = id => state.run?.kind === 'test' && state.run.chapter === id;

/* An unfinished test can't go on without the ideas of this chapter */
export const isUsedBy = id => Boolean(state.run?.items.some(item => item.ch === id));

/* There is one test at a time. A new one would delete what is written in the unfinished one, so it asks first. */
function begin(run) {
  const old = state.run;
  const isWritten = old && (old.free || old.answers.some(Boolean));
  if (isWritten && !confirm(`Your unfinished test (“${old.title}”) will be deleted. Start a new one?`)) return false;
  state.run = run;
  keep('run');
  return true;
}

/* Both start a test, unless the right one is running already. True when there is one to go to. */
export async function startTest(id) {
  if (isRunning(id)) return true;
  const folders = await library.folders([id]);
  return begin(newTest(folders.get(id)));
}

export async function startReview() {
  if (state.run?.kind === 'review') return true;
  const due = dueIdeas(library.chapters(), today()).slice(0, REVIEW);
  return begin(newReview(due, await library.folders(due.map(d => d.ch))));
}

/* The bar of a test. A review mixes chapters, so it names the chapter and the book of each question. */
export function nameOf(run, folders) {
  const isReview = run.kind === 'review';
  const chapter = folders.get(isReview ? run.items[run.i].ch : run.chapter)?.chapter;
  return { title: chapter?.title || run.title, book: isReview && chapter ? chapter.book : '' };
}
