/* Reads the file, or the pasted reply, that the AI made. Pure.
   AIs slip: a list is cut off, a number is missing, a quote is invented. What can be used is kept, and the rest is reported in
   words that never give an answer away, because the owner reads them before the test. */
import { PlainError } from './plain-error.js';
import { findObject, findValue, isObject, wholeRecords } from './json.js';
import { newId } from './new-id.js';
import { fileName } from './prompt.js';
import { indexPages, isInPages, isProven, wordsOf } from './quotes.js';

const MAX_IDEAS = 7;
const MAX_FACTS = 20;   /* from one file */

const tidy = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim();
const texts = v => [].concat(v).map(tidy).filter(Boolean);
const records = v => [].concat(v).filter(isObject);
const same = (a, b) => wordsOf(a).join(' ') === wordsOf(b).join(' ');
const several = (n, one, more) => (n === 1 ? `1 ${one}` : `${n} ${more}`);

/* ---------- the file ---------- */
/* A reply that is broken somewhere is searched for its whole records, and each one is known by its parts */
function findFile(text) {
  const whole = findObject(text, o => o.questions || o.answers || o.facts);
  if (whole) return whole;
  const found = wholeRecords(text);
  return {
    id: findValue(text, 'id'),
    questions: found.filter(r => r.ask),
    answers: found.filter(r => r.idea || r.points),
    choices: found.filter(r => r.right && !r.type),
    facts: found.filter(r => r.right && r.type),
    warning: findValue(text, 'warning')
  };
}

function checkFile(file, text, id) {
  const madeFor = tidy(file.id);
  if (madeFor && madeFor.toLowerCase() !== id.toLowerCase()) {
    throw new PlainError(`This file was made for another chapter. The one for this chapter is called ${fileName(id)}.`);
  }
  const questions = records(file.questions).length || /["“”]questions["“”]/.test(text);
  if (questions && !records(file.answers).length) {
    throw new PlainError('The answers are missing, so the reply was probably cut off. Ask the AI to make the file again.');
  }
  if (!questions && !records(file.answers).length && !records(file.facts).length) {
    throw new PlainError('There are no questions in that. Bring back the file the AI made, or copy its whole reply.');
  }
}

/* ---------- ideas ---------- */
const numberOf = r => Number(r.n) || 0;
const isNumbered = list => list.every(numberOf) && new Set(list.map(numberOf)).size === list.length;

/* A multiple-choice question needs its text, the right option and a wrong one that differs from it */
function choiceOf(r) {
  const q = tidy(r.q), right = tidy(r.right);
  const wrong = wrongOf(r.wrong, right).slice(0, 3);
  return q && right && wrong.length ? { q, right, wrong, why: tidy(r.why) } : null;
}
function wrongOf(list, right) {
  return texts(list).filter((w, i, all) => !same(w, right) && all.findIndex(x => same(x, w)) === i);
}

/* An answer belongs to the question with its number, or with its place when numbers are missing or repeated */
function readIdeas(file, chapterId, pages, notes) {
  const questions = records(file.questions), answers = records(file.answers), choices = records(file.choices);
  const byNumber = isNumbered(questions) && isNumbered(answers);
  const nameOf = (r, i) => (byNumber ? numberOf(r) : i + 1);
  const partner = (list, name) => {
    const numbered = list === choices ? isNumbered(choices) : byNumber;
    return list.find((r, i) => (numbered ? numberOf(r) : i + 1) === name);
  };
  const ideas = [];
  questions.forEach((question, i) => {
    const name = nameOf(question, i), a = partner(answers, name);
    const ask = texts(question.ask);
    const idea = a ? tidy(a.idea) : '', points = a ? texts(a.points) : [], quote = a ? tidy(a.quote) : '';
    if (!ask.length) notes.push(`Question ${name} had no wording, so it was left out.`);
    else if (!a) notes.push(`Question ${name} had no answer, so it was left out.`);
    else if (!idea || !points.length) notes.push(`Question ${name} had only part of its answer, so it was left out.`);
    else {
      ideas.push({
        id: `${chapterId}-${newId()}`, idea, points, quote, quoteOk: pages ? isInPages(quote, pages) : null,
        ask, choice: choiceOf(partner(choices, name) || {}), note: tidy(a.note)
      });
    }
  });
  answers.forEach((a, i) => {
    const name = nameOf(a, i);
    if (!partner(questions, name)) notes.push(`Answer ${name} had no question, so it was left out.`);
  });
  if (ideas.length > MAX_IDEAS) notes.push(`Only the first ${MAX_IDEAS} questions were kept.`);

  const kept = ideas.slice(0, MAX_IDEAS), lost = kept.filter(x => !x.choice).length;
  if (lost && choices.length) {
    notes.push(`${lost} of the multiple-choice questions ${lost === 1 ? 'was' : 'were'} missing or incomplete.`);
  }
  return kept;
}

/* ---------- facts ---------- */
/* The type by its name, or by a name that means the same. A type nobody knows becomes the last one of the list. */
function typeNamed(name, types) {
  const said = tidy(name).toLowerCase();
  const type = types.find(t => [t.id, t.name.toLowerCase(), ...t.also].includes(said));
  return (type || types.at(-1)).id;
}

function factOf(r, chapterId, types) {
  const q = tidy(r.q), right = tidy(r.right), wrong = wrongOf(r.wrong, right).slice(0, 5);
  const answer = wordsOf(right).join(' ');
  const givenAway = answer.length > 3 && ` ${wordsOf(q).join(' ')} `.includes(` ${answer} `);
  if (!q || !answer || wrong.length < 2 || givenAway) return null;
  return { id: `${chapterId}-${newId()}`, type: typeNamed(r.type, types), q, right, wrong, quote: tidy(r.quote), quoteOk: null, note: tidy(r.note) };
}

const isSameQuestion = (a, b) => same(a.q, b.q);
const isSameFact = (a, b) => isSameQuestion(a, b) || Boolean(a.quote && same(a.right, b.right) && same(a.quote, b.quote));

/* known: the facts that the chapter already has. They keep their progress, so the same fact isn't added twice, not even in
   other words. In one file, two facts may share an answer and a sentence. */
function readFacts(file, chapterId, pages, types, known, notes) {
  const facts = [];
  let broken = 0, unproven = 0;
  for (const r of records(file.facts)) {
    const fact = factOf(r, chapterId, types);
    if (!fact) broken++;
    else if (pages && !isProven(fact.right, fact.quote, pages)) unproven++;
    else if (!known.some(x => isSameFact(x, fact)) && !facts.some(x => isSameQuestion(x, fact))) {
      facts.push({ ...fact, quoteOk: pages ? true : null });
    }
  }
  if (broken) notes.push(`${several(broken, 'fact was', 'facts were')} incomplete or gave the answer away, so ${broken === 1 ? 'it was' : 'they were'} left out.`);
  if (unproven) notes.push(`${several(unproven, 'fact was', 'facts were')} left out, because your pages don’t prove ${unproven === 1 ? 'it' : 'them'}.`);
  return facts.slice(0, MAX_FACTS);
}

/* ---------- everything together ---------- */
/* Returns { ideas, facts, notes }, or throws a PlainError.  marks: see prompt.js.  text: the pages, '' when there are none. */
export function readReply(reply, { id, text = '', marks, types, known = [] }) {
  const raw = String(reply), flat = tidy(raw);
  if (marks.some(mark => flat.includes(mark))) {
    throw new PlainError('That is the prompt itself. Send it to Claude or ChatGPT, then bring back only the file or the reply it gives you.');
  }
  const file = findFile(raw);
  checkFile(file, raw, id);
  const pages = text.trim() ? indexPages(text) : null;
  const notes = [tidy(file.warning)].filter(Boolean);
  const ideas = readIdeas(file, id, pages, notes);
  const facts = readFacts(file, id, pages, types, known, notes);
  if (!ideas.length && !facts.length) {
    const why = notes.at(-1) || 'You already have all of them.';
    throw new PlainError(records(file.questions).length
      ? 'None of the questions in that can be used. Ask the AI to make the file again.'
      : `No new facts could be added. ${why}`);
  }
  return { ideas, facts, notes };
}

/* The pages of a saved chapter changed: a quote that was lost may be there now, and the other way round */
export function checkQuotes(study, text) {
  const pages = text.trim() ? indexPages(text) : null;
  for (const idea of study.ideas) idea.quoteOk = pages ? isInPages(idea.quote, pages) : null;
  for (const fact of study.facts) fact.quoteOk = pages ? isProven(fact.right, fact.quote, pages) : null;
}
