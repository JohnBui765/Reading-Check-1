/* The written test. It opens the part where the owner is: writing, multiple choice or checking.
   state.run is the unfinished test; js/engine/session.js has its rules. Every change to it is saved, so it can be left at any time. */
import { today } from '../engine/schedule.js';
import { findIdea, finish } from '../engine/session.js';
import * as library from '../store/library.js';
import { finishing, keep, state } from '../store/state.js';
import check from './test-check.js';
import choose from './test-choose.js';
import write from './test-write.js';

export default async function test() {
  const { run } = state;
  if (!run) return '/';
  const folders = await library.folders(run.items.map(item => item.ch));

  if (run.stage === 'free' || run.stage === 'ask') return write(run, folders);

  if (run.stage === 'choose') {
    skip(run, n => !run.choices[n]);
    if (run.i < run.items.length) return choose(run, folders);
    Object.assign(run, { stage: 'check', i: 0 });
    keep('run');
  }

  skip(run, n => !findIdea(folders, run.items[n]));   /* a backup can replace ideas during a test: nothing to compare with */
  if (run.i < run.items.length) return check(run, folders);
  return end(run, folders);
}

/* Goes past the questions that have nothing to show in this part */
function skip(run, isEmpty) {
  while (run.i < run.items.length && isEmpty(run.i)) run.i++;
}

/* The results are saved and the unfinished test goes, in one step. Returns the address of the report. */
async function end(run, folders) {
  const at = new Date().toISOString();
  const tests = finish(run, folders, today(), at), chapters = [...folders.values()].map(f => f.chapter);
  await finishing(['run'], gone => library.save({ chapters, tests }, gone));
  return tests.some(t => t.results.length) ? `/report/${at}` : '/';
}
