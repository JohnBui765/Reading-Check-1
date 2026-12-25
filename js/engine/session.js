/* The written test: what it asks, how it judges, and what stays afterwards. Pure.
   A folder is { chapter, study }: how well a chapter is known, and its questions (see js/store/library.js).
   A run is the unfinished test. Its shape is in CLAUDE.md. */
import { isDue, mark } from './schedule.js';
import { shuffle } from './shuffle.js';

export const REVIEW = 10;   /* the most ideas in one review */

const byId = (list, id) => list.find(x => x.id === id);

/* Every option in a new order for each test: the file always names the right one first.
   picked: the option's text, '' for "I don't know", null until then. */
function newChoice(choice, random) {
  if (!choice) return null;
  const { q, right, wrong, why } = choice;
  return { q, options: shuffle([right, ...wrong], random), right, why, picked: null };
}

/* asked: [chapter, idea] pairs. An idea takes its next wording each time, so the owner recalls the idea and not the question. */
function newRun(head, asked, choices) {
  return {
    ...head,
    items: asked.map(([chapter, idea]) => {
      const { seen } = byId(chapter.ideas, idea.id);
      return { ch: chapter.id, idea: idea.id, q: idea.ask[seen % idea.ask.length] };
    }),
    i: 0,
    free: '',
    answers: asked.map(() => ''),
    choices,
    got: asked.map(([, idea]) => idea.points.map(() => false)),
    wrong: asked.map(() => false)
  };
}

/* A chapter's own test: everything it knows, starting with an open question. */
export function newTest({ chapter, study }, random = Math.random) {
  const head = { kind: 'test', chapter: chapter.id, title: chapter.title, stage: 'free' };
  return newRun(head, study.ideas.map(idea => [chapter, idea]), study.ideas.map(idea => newChoice(idea.choice, random)));
}

/* The ideas that are due, the one that has waited longest first: [{ ch, id, due }] */
export function dueIdeas(chapters, day) {
  return chapters
    .flatMap(c => c.ideas.filter(p => isDue(p, day)).map(p => ({ ch: c.id, id: p.id, due: p.due })))
    .sort((a, b) => a.due.localeCompare(b.due));
}

/* A review mixes the due ideas of many chapters. It is only writing: options would give the ideas away. */
export function newReview(due, folders) {
  const asked = due.map(({ ch, id }) => [folders.get(ch).chapter, byId(folders.get(ch).study.ideas, id)]);
  const head = { kind: 'review', chapter: null, title: 'Ready to check again', stage: 'ask' };
  return newRun(head, asked, asked.map(() => null));
}

/* Where the run is in its stage: [2, 5]. Some ideas have no multiple-choice question. */
export function place(run) {
  const asks = run.stage === 'choose' ? run.choices : run.items;
  return [asks.slice(0, run.i + 1).filter(Boolean).length, asks.filter(Boolean).length];
}

export const isMissed = choice => Boolean(choice) && choice.picked !== choice.right;

/* got: one tick for each point.  wrong: part of the answer contradicts the book.
   missed: the right option was not chosen, so the idea can be repeated but not used yet. A right choice raises nothing,
   because it can be a guess. */
export function levelOf(got, wrong, missed = false) {
  const ticks = got.filter(Boolean).length;
  if (wrong) return 'wrong';
  if (!ticks) return 'notyet';
  return ticks === got.length && !missed ? 'learnt' : 'partly';
}

/* The idea of one question, with its progress, or null when it was removed after the test began */
export function findIdea(folders, item) {
  const folder = folders.get(item.ch);
  const idea = folder && byId(folder.study.ideas, item.idea);
  return idea ? { idea, progress: byId(folder.chapter.ideas, item.idea) } : null;
}

/* A result copies the idea's words, so an old report stays whole when the idea is removed later. */
function resultOf(run, n, idea) {
  const { ch, q } = run.items[n];
  const choice = run.choices[n];
  const answered = choice && choice.picked !== null ? { q: choice.q, right: choice.right, why: choice.why, picked: choice.picked } : null;
  const got = idea.points.map((_, k) => Boolean((run.got[n] || [])[k]));
  const wrong = Boolean(run.wrong[n]);
  return {
    ch, idea: idea.id, text: idea.idea, points: [...idea.points], quote: idea.quote, note: idea.note,
    q, answer: run.answers[n] || '', choice: answered, got, wrong, level: levelOf(got, wrong, isMissed(answered))
  };
}

/* Ends a run: moves the progress of its ideas on and returns the tests to keep, one for each chapter.
   at: the time in ISO form. All parts of one test share it. */
export function finish(run, folders, day, at) {
  const tests = new Map();
  const free = run.kind === 'test' ? run.free : '';
  const testOf = ch => {
    if (!tests.has(ch)) tests.set(ch, { id: `${ch}-${at}`, ch, at, kind: run.kind, free, results: [] });
    return tests.get(ch);
  };
  /* what was written about a chapter is kept even when all of its ideas have been removed */
  if (free.trim() && folders.has(run.chapter)) testOf(run.chapter);
  run.items.forEach((item, n) => {
    const found = findIdea(folders, item);
    if (!found) return;
    const result = resultOf(run, n, found.idea);
    mark(found.progress, result.level, day);
    testOf(item.ch).results.push(result);
  });
  return [...tests.values()];
}

/* The run without question n, and its folder without that idea: { run, chapter, study } */
export function withoutIdea(run, { chapter, study }, n) {
  const { idea } = run.items[n];
  const others = part => ({ ...part, ideas: part.ideas.filter(x => x.id !== idea) });
  const lists = ['items', 'answers', 'choices', 'got', 'wrong'].map(name => [name, run[name].filter((_, k) => k !== n)]);
  return { run: { ...run, ...Object.fromEntries(lists) }, chapter: others(chapter), study: others(study) };
}
