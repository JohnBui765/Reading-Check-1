/* Tests and results. Pure: the chapters and the run are passed in. */
import { after, isDue } from './schedule.js';

/* pairs: [chapter, idea]. Each idea takes its next wording, so the owner recalls the idea and not the question. */
const newRun = (kind, chapter, title, stage, pairs) => ({
  kind, chapter, title,
  items: pairs.map(([c, x]) => ({ ch: c.id, idea: x.id, q: x.ask[x.seen % x.ask.length] })),
  stage, i: 0, free: '',
  answers: pairs.map(() => ''), got: pairs.map(([, x]) => x.points.map(() => false)), wrong: pairs.map(() => false)
});

const dueIdeas = (chapters, day) => chapters.flatMap(c => c.ideas.filter(x => isDue(x, day)).map(x => [c, x]));

export const newTest = chapter => newRun('test', chapter.id, chapter.title, 'free', chapter.ideas.map(x => [chapter, x]));

/* the ideas that have waited longest come first */
export function newReview(chapters, day, max = 10) {
  const due = dueIdeas(chapters, day).sort((a, b) => a[1].due.localeCompare(b[1].due)).slice(0, max);
  return due.length ? newRun('review', null, 'Ready to check again', 'ask', due) : null;
}

export const dueCount = (chapters, day) => dueIdeas(chapters, day).length;

export function levelOf(got, wrong) {
  const ticks = got.filter(Boolean).length;
  return wrong ? 'wrong' : !ticks ? 'notyet' : ticks === got.length ? 'learnt' : 'partly';
}

const findIdea = (chapters, item) => {
  const chapter = chapters.find(c => c.id === item.ch);
  return { chapter, idea: chapter && chapter.ideas.find(x => x.id === item.idea) };
};

/* A result copies the idea's words, so this report stays whole when the idea is removed or replaced later. */
export function finish(run, chapters, day, nowISO) {
  const test = { at: nowISO, kind: run.kind, free: run.kind === 'test' ? run.free : '', results: [] };
  const mine = new Map();   /* chapter → its own results */
  /* what was written about a chapter is kept even when all of its ideas have been removed */
  const own = test.free.trim() && chapters.find(c => c.id === run.chapter);
  if (own) mine.set(own, []);
  run.items.forEach((item, n) => {
    const { chapter, idea } = findIdea(chapters, item);
    if (!idea) return;   /* removed since the test began */
    const got = idea.points.map((_, p) => !!(run.got[n] || [])[p]), wrong = !!run.wrong[n], level = levelOf(got, wrong);
    const result = {
      ch: chapter.id, idea: idea.id, text: idea.idea, points: [...idea.points], quote: idea.quote, note: idea.note,
      q: item.q, answer: run.answers[n] || '', got, wrong, level
    };
    Object.assign(idea, after(idea, level, day), { seen: idea.seen + 1 });
    test.results.push(result);
    mine.set(chapter, (mine.get(chapter) || []).concat(result));
  });
  mine.forEach((results, chapter) => chapter.tests.push({ ...test, results }));
  return test;
}

export const standing = chapter => chapter.ideas.map(({ id, idea, due }) => {
  const last = chapter.tests.flatMap(t => t.results).filter(r => r.idea === id).pop();
  return { id, idea, due, level: last ? last.level : null };
});

export function dropIdea(run, chapters, i) {
  const { chapter, idea } = findIdea(chapters, run.items[i]);
  if (idea) chapter.ideas = chapter.ideas.filter(x => x !== idea);
  [run.items, run.answers, run.got, run.wrong].forEach(list => list.splice(i, 1));
  if (run.i > i) run.i--;   /* the run stays on the same question */
}
