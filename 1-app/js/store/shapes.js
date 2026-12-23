/* The shape of everything that is saved. Pure.
   A backup file can be old, damaged or changed by hand. Whatever is missing or of the wrong kind gets the blank value shown
   here, and whatever makes no sense is left out, so a bad file can't break a screen later. */
import { isObject } from '../engine/json.js';
import { newProgress } from '../engine/schedule.js';

/* ---------- blank values: '' stands for a text, 0 for a number, [''] for a list of texts ---------- */
const IDEA = { id: '', idea: '', points: [''], quote: '', ask: [''], note: '' };
const CHOICE = { q: '', right: '', wrong: [''], why: '' };
const FACT = { id: '', type: '', q: '', right: '', wrong: [''], quote: '', note: '' };
const PROGRESS = { seen: 0, box: 0 };
const PICKED = { q: '', right: '', why: '', picked: '' };
const RESULT = {
  ch: '', idea: '', text: '', points: [''], quote: '', note: '', q: '', answer: '', got: [false], wrong: false, level: 'notyet'
};
const TEST = { kind: 'review', free: '' };
const RUN = {
  kind: '', title: '', items: [{ ch: '', idea: '', q: '' }], stage: '', i: 0, free: '', answers: [''], got: [[false]], wrong: [false]
};
const NEW_CHOICE = { q: '', options: [''], right: '', why: '' };
const FORM = { book: '', title: '', text: '' };

const ID = /^[\w-]{1,40}$/;
const DRAFT = /^draft-[\w-]{1,40}$/;
const DAY = /^\d{4}-\d\d-\d\d$/;
const LEVEL = /^(learnt|partly|notyet|wrong)$/;

const kindOf = v => {
  if (Array.isArray(v)) return 'list';
  return isObject(v) ? 'object' : typeof v;   /* null is "object" for typeof, but not for isObject */
};

/* v in the shape of blank: only the parts that blank has, each of the right kind */
function fit(v, blank) {
  if (Array.isArray(blank)) {
    const [part] = blank;
    return Array.isArray(v) ? v.filter(x => x !== null && kindOf(x) === kindOf(part)).map(x => fit(x, part)) : [];
  }
  if (!isObject(blank)) return typeof v === typeof blank ? v : blank;
  const from = isObject(v) ? v : {};
  return Object.fromEntries(Object.entries(blank).map(([name, part]) => [name, fit(from[name], part)]));
}

const list = v => (Array.isArray(v) ? v.filter(isObject) : []);
const text = v => (typeof v === 'string' ? v : '');
const trueFalseOrNull = v => (typeof v === 'boolean' ? v : null);
const time = v => (typeof v === 'string' && Date.parse(v) ? new Date(v).toISOString() : '');

/* ---------- reading ---------- */
function readChoice(raw) {
  const c = fit(raw, CHOICE);
  return isObject(raw) && c.q && c.right && c.wrong.length ? c : null;
}
function readPicked(raw) {
  const c = fit(raw, PICKED);
  return isObject(raw) && c.q && c.right ? c : null;
}

function readIdea(raw) {
  const x = fit(raw, IDEA);
  if (!ID.test(x.id) || !x.idea || !x.points.length || !x.ask.length) return null;
  return { ...x, quoteOk: trueFalseOrNull(raw.quoteOk), choice: readChoice(raw.choice) };
}
function readFact(raw) {
  const x = fit(raw, FACT);
  if (!ID.test(x.id) || !x.q || !x.right || x.wrong.length < 2) return null;
  return { ...x, quoteOk: trueFalseOrNull(raw.quoteOk) };
}
function readProgress(raw) {
  const { seen, box } = fit(raw, PROGRESS);
  return {
    ...newProgress(raw.id), seen, box,
    level: LEVEL.test(raw.level) ? raw.level : null,
    due: DAY.test(raw.due) ? raw.due : null
  };
}

function readTest(raw, ch) {
  const t = fit(raw, TEST), at = time(raw.at);
  if (!at) return null;
  const results = list(raw.results).map(r => {
    const result = fit(r, RESULT);
    return { ...result, choice: readPicked(r.choice), level: LEVEL.test(result.level) ? result.level : 'notyet' };
  });
  return { id: `${ch}-${at}`, ch, at, kind: t.kind, free: t.free, results };
}

/* Before version 3 a chapter only knew the day it was added. place: its place in the list, so chapters of one day stay in order */
function addedTime(raw, place) {
  if (DAY.test(raw.added)) return new Date(Date.parse(raw.added) + place).toISOString();
  return time(raw.added) || new Date().toISOString();
}

/* One chapter as a backup has it, in one piece, becomes the four records that library.js keeps. null when it can't be read.
   Before version 3 an idea didn't know its own level: it is the one of its last result. */
export function readChapter(raw, place = 0) {
  if (!isObject(raw) || !ID.test(raw.id)) return null;
  const { id } = raw;
  const tests = list(raw.tests).map(t => readTest(t, id)).filter(Boolean).sort((a, b) => a.at.localeCompare(b.at));
  const lastLevel = idea => tests.flatMap(t => t.results).findLast(r => r.idea === idea)?.level ?? null;
  const ideas = list(raw.ideas).filter(readIdea), facts = list(raw.facts).filter(readFact);
  const added = addedTime(raw, place);
  const notes = Array.isArray(raw.notes) ? raw.notes.filter(n => typeof n === 'string') : [text(raw.warning)].filter(Boolean);
  return {
    chapter: {
      id, book: text(raw.book), title: text(raw.title), added,
      changed: time(raw.changed) || tests.at(-1)?.at || added,
      ideas: ideas.map(readProgress).map(p => ({ ...p, level: p.level ?? lastLevel(p.id) })),
      facts: facts.map(readProgress)
    },
    study: { id, at: time(raw.notesAt), notes, ideas: ideas.map(readIdea), facts: facts.map(readFact) },
    pages: { id, text: text(raw.text) },
    tests
  };
}

/* The other way round: the four records in one piece, for a backup */
export function wholeChapter({ chapter, study, pages, tests }) {
  const merge = (content, progress) => content.map(x => ({ ...x, ...progress.find(p => p.id === x.id) }));
  return {
    ...chapter,
    text: pages.text,
    notes: study.notes,
    notesAt: study.at,
    ideas: merge(study.ideas, chapter.ideas),
    facts: merge(study.facts, chapter.facts),
    tests: tests.map(({ at, kind, free, results }) => ({ at, kind, free, results }))
  };
}

/* The unfinished test. A run that began in version 1 has no multiple choice. */
export function readRun(raw) {
  if (!isObject(raw)) return null;
  const run = fit(raw, RUN), n = run.items.length;
  if (!n || !['free', 'ask', 'choose', 'check'].includes(run.stage)) return null;
  const choices = Array.isArray(raw.choices) ? raw.choices : [];
  return {
    ...run,
    chapter: ID.test(raw.chapter) ? raw.chapter : null,
    answers: run.items.map((_, k) => run.answers[k] || ''),
    got: run.items.map((_, k) => run.got[k] || []),
    wrong: run.items.map((_, k) => Boolean(run.wrong[k])),
    choices: run.items.map((_, k) => {
      const c = fit(choices[k], NEW_CHOICE);
      return c.q && c.options.length > 1 ? { ...c, picked: typeof choices[k].picked === 'string' ? choices[k].picked : null } : null;
    })
  };
}

/* What the owner was in the middle of (js/store/state.js): { run, 'draft-new': Form, 'draft-k7m2xq': Form } */
export function readState(raw) {
  const state = {};
  if (!isObject(raw)) return state;
  const run = readRun(raw.run);
  if (run) state.run = run;
  for (const [name, form] of Object.entries(raw)) {
    if (DRAFT.test(name) && isObject(form)) state[name] = fit(form, FORM);
  }
  return state;
}

/* The same from versions 1 and 2. cfg was { draft: Form, left: Form[] }: the open form, and others that were left open.
   A form knew the id of its chapter, or null for a new one. */
export function readOldState(run, cfg) {
  const forms = [...list(cfg?.left), ...list([cfg?.draft])];
  const drafts = forms.map(form => [`draft-${form.id || 'new'}`, form]);
  return readState({ run, ...Object.fromEntries(drafts) });
}
