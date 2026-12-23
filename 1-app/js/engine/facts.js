/* The quick round: small facts, learnt by heart in two steps. Pure.
   First a fact is asked with options: choosing is easy and fast, but it only shows that you recognise the answer.
   After a week of right answers the options go, and you have to say it. Only then is it known by heart. */
import { isDue, mark } from './schedule.js';
import { shuffle } from './shuffle.js';

export const ROUND = 12;      /* the most facts in one round: about two minutes */
const OPTIONS = 3;            /* the right one and two wrong ones */
const NO_OPTIONS_FROM = 3;    /* box 3 is the 7-day wait: after it, a fact is asked without options */
const BACK_AFTER = 3;         /* a missed fact comes back after three others */

export const isAskedByHeart = progress => progress.box >= NO_OPTIONS_FROM;
export const isByHeart = progress => progress.box > NO_OPTIONS_FROM;   /* said without options at least once */

/* The type of a fact (data/fact-types.json). A type that is no longer there becomes the last one, so its facts stay. */
export const typeOf = (fact, types) => types.find(type => type.id === fact.type) || types.at(-1);

const isNew = progress => !progress.due;
const pick = chapter => progress => ({ ch: chapter.id, id: progress.id, due: progress.due });

/* New facts wait until the chapter's test is done, because they would give hints */
const isTested = chapter => !chapter.ideas.length || chapter.ideas.some(p => p.level);

/* Due facts first, the one that has waited longest in front, then the new ones */
const inTurn = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');

/* The facts to practise today, from all chapters: [{ ch, id, due }] */
export function readyFacts(chapters, day) {
  return chapters
    .flatMap(c => c.facts.filter(p => isDue(p, day) || (isNew(p) && isTested(c))).map(pick(c)))
    .sort(inTurn);
}

/* One chapter's facts: what is due or new, or all of them when nothing is, because more practice is always allowed */
export function chapterFacts(chapter, day) {
  const ready = chapter.facts.filter(p => isDue(p, day) || isNew(p));
  return (ready.length ? ready : chapter.facts).map(pick(chapter)).sort(inTurn);
}

/* queue: the facts still to come, the first one is being asked.  missed: the facts that were not right the first time. */
export function newRound(picks, random = Math.random) {
  const queue = shuffle(picks.slice(0, ROUND), random);
  return { queue, total: queue.length, missed: [] };
}

/* A right answer finishes the fact. A wrong one brings it back a little later in the same round, until it is right.
   Only the first answer moves the fact's progress: the second one, a minute later, proves nothing. */
export function answer(round, right, progress, day) {
  const fact = round.queue.shift();
  if (!fact.again) mark(progress, right ? 'learnt' : 'notyet', day);
  if (right) return;
  if (!fact.again) round.missed.push(fact);
  round.queue.splice(BACK_AFTER, 0, { ...fact, again: true });
}

/* Takes a fact that the owner removed out of the round */
export function dropFact(round, id) {
  const others = list => list.filter(f => f.id !== id);
  round.total -= 1;
  round.queue = others(round.queue);
  round.missed = others(round.missed);
}

/* The right answer among two of the wrong ones: other ones, in another place, each time */
export function optionsOf(fact, random = Math.random) {
  const wrong = shuffle(fact.wrong, random).slice(0, OPTIONS - 1);
  return shuffle([fact.right, ...wrong], random);
}
