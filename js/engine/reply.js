/* Reads the file, or the pasted reply, that the AI made. Pure. */
import { PROMPT_MARK, fileName } from './prompt.js';
import { uid } from './core.js';

const MAX_IDEAS = 7;

/* ---------- JSON that a phone or a chat has bent out of shape (from English Practice's json.js) ---------- */
const CURLY = /[“”„‟″]/g;
/* what follows a closing quote: : } ] the end, or a comma and the next value ("He said "no", then left." keeps its inner quotes) */
const CLOSES = /\s*(?:[:}\]]|,\s*(?:["{[\]}\d-]|true\b|false\b|null\b|$)|$)/y;
const LAST_COMMA = /\s*[}\]]/y;
const ODD_SPACE = /[\u00A0\u200B\u2028\u2029\uFEFF]/;
const follows = (re, s, i) => { re.lastIndex = i; return re.test(s); };

/* drops trailing commas, turns raw line breaks inside strings into spaces and escapes stray inner quotes */
function mend(s) {
  let out = '', inString = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === '\\') out += c + (s[++i] ?? '');
      else if (c !== '"') out += c < ' ' ? ' ' : c;
      else if (follows(CLOSES, s, i + 1)) { inString = false; out += c; }
      else out += '\\"';
    } else if (c !== ',' || !follows(LAST_COMMA, s, i + 1)) {
      if (c === '"') inString = true;
      out += ODD_SPACE.test(c) ? ' ' : c;
    }
  }
  return out;
}

/* JSON.parse with repairs; undefined when nothing works */
function parse(s) {
  /* curly quotes that stand where JSON needs straight ones: next to { [ , : or before : , } ] */
  const nearSigns = s.replace(/([{[,:]\s*)[“”„‟″]/g, '$1"').replace(/[“”„‟″](\s*[:,}\]])/g, '"$1');
  for (const attempt of [s, nearSigns, s.replace(CURLY, '"')]) {
    try { return JSON.parse(mend(attempt)); } catch (e) { /* try the next repair */ }
  }
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const records = v => [].concat(v).filter(isObject);

/* The file, out of whatever surrounds it: a code block, a sentence before or after. A reply that was cut off or is broken
   somewhere is searched for its whole records: each question and each answer is one {...} with no braces inside. */
function findFile(text) {
  for (const s of [...text.matchAll(/```[^\n`]*\n?([\s\S]*?)```/g)].map(m => m[1]).concat(text)) {
    const file = parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    if (isObject(file) && (file.questions || file.answers)) return file;
  }
  const found = records([...text.matchAll(/\{[^{}]*\}/g)].map(m => parse(m[0])));
  const field = name => (text.match(new RegExp('["“”]' + name + '["“”]\\s*:\\s*["“”]([^"“”]*)')) || [])[1];
  return { id: field('id'), questions: found.filter(r => r.ask), answers: found.filter(r => r.idea || r.points), choices: found.filter(r => r.right), warning: field('warning') };
}

const tidy = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim();
const texts = v => [].concat(v).map(tidy).filter(Boolean);
const num = r => Number(r.n) || 0;
const numbered = list => list.every(num) && new Set(list.map(num)).size === list.length;

/* A multiple-choice question needs its text, the right option and a wrong one that differs from it */
function choiceOf(r) {
  const q = tidy(r.q), right = tidy(r.right), same = w => w.toLowerCase() === right.toLowerCase();
  const wrong = [...new Set(texts(r.wrong))].filter(w => !same(w)).slice(0, 3);
  return q && right && wrong.length ? { q, right, wrong, why: tidy(r.why) } : null;
}

/* Problems name an idea only by its number: they are shown before the test, and must not give an answer away. */
export function readReply(text, chapter) {
  const raw = String(text);
  if (tidy(raw).includes(PROMPT_MARK)) throw new Error('That is the prompt itself. Send it to Claude or ChatGPT, then bring back only the file or the reply it gives you.');
  const file = findFile(raw), questions = records(file.questions), answers = records(file.answers), choices = records(file.choices);
  const id = tidy(file.id);
  if (id && id.toLowerCase() !== chapter.id.toLowerCase()) throw new Error('This file was made for another chapter. The one for this chapter is called ' + fileName(chapter) + '.');
  if (!answers.length && (questions.length || /["“”]questions["“”]/.test(raw))) throw new Error('The answers are missing, so the reply was probably cut off. Ask the AI to make the file again.');
  if (!questions.length && !answers.length) throw new Error('There are no questions in that. Bring back the file the AI made, or copy its whole reply.');

  /* an answer belongs to the question with its number, or with its place when numbers are missing or repeated */
  const byNumber = numbered(questions) && numbered(answers), nameOf = (r, i) => (byNumber ? num(r) : i + 1);
  const choiceFor = name => choices.find((r, i) => (numbered(choices) ? num(r) : i + 1) === name);
  const ideas = [], problems = [];
  questions.forEach((q, i) => {
    const a = byNumber ? answers.find(r => num(r) === num(q)) : answers[i];
    const ask = texts(q.ask), idea = a && tidy(a.idea), points = a ? texts(a.points) : [], quote = a ? tidy(a.quote) : '';
    const fault = !ask.length ? 'had no wording' : !a ? 'had no answer' : !idea || !points.length ? 'had only part of its answer' : '';
    if (fault) problems.push('Question ' + nameOf(q, i) + ' ' + fault + ', so it was left out.');
    else ideas.push({
      id: chapter.id + '-' + uid(), idea, points, quote, quoteOk: tidy(chapter.text) ? quoteFound(quote, chapter.text) : null,
      ask, choice: choiceOf(choiceFor(nameOf(q, i)) || {}), note: tidy(a.note), seen: 0, box: 0, due: null
    });
  });
  answers.forEach((a, i) => {
    if (byNumber ? !questions.some(q => num(q) === num(a)) : i >= questions.length) problems.push('Answer ' + nameOf(a, i) + ' had no question, so it was left out.');
  });
  if (!ideas.length) throw new Error('None of the questions in that can be used. Ask the AI to make the file again.');
  if (ideas.length > MAX_IDEAS) problems.push('Only the first ' + MAX_IDEAS + ' questions were kept.');
  /* none at all: an older prompt, or the reply was cut off. The screen says so for as long as it is true. */
  const lost = ideas.filter(x => !x.choice).length;
  if (lost && lost < ideas.length) problems.push(lost + ' of the multiple-choice questions ' + (lost === 1 ? 'was' : 'were') + ' missing or incomplete.');
  return { ideas: ideas.slice(0, MAX_IDEAS), warning: tidy(file.warning), problems };
}

/* ---------- is a quote really in the pages? ---------- */
/* accents and joined letters (fi) are made plain, because recognition and copying often change them */
const words = s => s.normalize('NFKD').replace(/[\p{M}'‘’"“”`]/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/* how many words of a appear in b in the same order (longest common subsequence) */
function inOrder(a, b) {
  let row = new Array(b.length + 1).fill(0);
  for (const w of a) {
    const next = [0];
    b.forEach((x, i) => next.push(x === w ? row[i] + 1 : Math.max(row[i + 1], next[i])));
    row = next;
  }
  return row[b.length];
}

/* Word for word, or at least 85% of the words in order inside a stretch of about the quote's length: recognition slips.
   The words are only compared in order where enough of them are close together, so a long chapter stays fast. */
export function quoteFound(quote, text) {
  const q = words(quote), t = words(text);
  if (!q.length) return false;
  if (t.join('').includes(q.join(''))) return true;   /* without spaces: "well-known", "well known" and "wellknown" are the same */
  const need = Math.ceil(q.length * 0.85), size = 2 * q.length - need, wanted = new Set(q);
  let near = 0;
  for (let i = 0; i < t.length; i++) {
    if (wanted.has(t[i])) near++;
    if (i >= size && wanted.has(t[i - size])) near--;
    if (near >= need && inOrder(q, t.slice(Math.max(0, i + 1 - size), i + 1)) >= need) return true;
  }
  return false;
}
