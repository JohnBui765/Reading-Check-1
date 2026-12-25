/* The saved data, without a browser: node --test tests/store.test.mjs
   There is no database here, so db.js keeps everything in memory. The real database is tested in tests/browser/. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { today } from '../js/engine/schedule.js';
import { finish, newTest } from '../js/engine/session.js';
import { backupFile, restore } from '../js/store/backup.js';
import * as db from '../js/store/db.js';
import * as library from '../js/store/library.js';
import { convert } from '../js/store/migrate.js';
import { readChapter, readRun, wholeChapter } from '../js/store/shapes.js';
import * as store from '../js/store/state.js';

const { state } = store;

/* What Recall 1 and 2 saved: one object for each chapter, with everything in it */
const oldIdea = (k, more) => ({
  id: `bread2-idea${k}`, idea: `Idea ${k}`, points: ['a', 'b'], quote: `Quote ${k}`, quoteOk: true, ask: ['One?', 'Two?', 'Three?'],
  choice: { q: 'Q?', right: 'Right', wrong: ['No', 'Never'], why: 'Because' }, note: '', seen: 1, box: 2, due: '2026-03-14', ...more
});
const oldResult = (k, level) => ({
  ch: 'bread2', idea: `bread2-idea${k}`, text: `Idea ${k}`, points: ['a', 'b'], quote: `Quote ${k}`, note: '', q: 'One?', answer: `My words ${k}`,
  choice: { q: 'Q?', right: 'Right', why: 'Because', picked: 'No' }, got: [true, false], wrong: false, level
});
const oldChapter = more => ({
  id: 'bread2', book: 'A Small Baking Book', title: 'Why dough rises', text: 'Dough rises.', added: '2026-03-01', warning: 'The pages stop early.',
  ideas: [oldIdea(1), oldIdea(2, { choice: null })],
  tests: [
    { at: '2026-03-10T09:00:00.000Z', kind: 'test', free: 'All I know', results: [oldResult(1, 'notyet'), oldResult(2, 'partly')] },
    { at: '2026-03-11T09:00:00.000Z', kind: 'review', free: '', results: [oldResult(1, 'learnt')] }
  ],
  ...more
});
const newFacts = ['x', 'y'].map(k => ({ id: `fact-${k}`, type: 'person', q: `Who ${k}?`, right: `R${k}`, wrong: ['1', '2', '3'], quote: 'Q', quoteOk: true, note: '' }));

beforeEach(async () => {
  await db.open();   /* an empty one: every time a new memory */
  await library.open();
  await store.open();
});
const fileText = async () => (await backupFile()).text();
const importFile = file => restore(JSON.stringify(file));

/* ---------- from versions 1 and 2 ---------- */
test('old data: every word, result and day arrives in the new records', () => {
  const run = { kind: 'test', chapter: 'bread2', title: 'T', items: [{ ch: 'bread2', idea: 'bread2-idea1', q: 'One?' }], stage: 'ask', i: 0, free: 'f', answers: ['half an ans'], got: [[false, false]], wrong: [false] };
  const form = { id: null, book: 'B', title: 'New one', text: 'typed' }, other = { id: 'bread2', book: 'B', title: 'Edited', text: 'x' };
  const out = convert([oldChapter(), oldChapter({ id: 'second' })], run, { draft: form, left: [other] });

  const [c, second] = out.chapters;
  assert.deepEqual([c.id, c.book, c.title, c.changed], ['bread2', 'A Small Baking Book', 'Why dough rises', '2026-03-11T09:00:00.000Z']);
  assert.ok(c.added < second.added && c.added.startsWith('2026-03-01'), 'two chapters of one day stay in order');
  assert.deepEqual(c.ideas, [
    { id: 'bread2-idea1', level: 'learnt', seen: 1, box: 2, due: '2026-03-14' },
    { id: 'bread2-idea2', level: 'partly', seen: 1, box: 2, due: '2026-03-14' }
  ]);
  assert.deepEqual([c.facts, out.study[0].facts, out.study[0].notes, out.pages[0].text], [[], [], ['The pages stop early.'], 'Dough rises.']);
  const words = oldIdea(1);
  for (const name of ['seen', 'box', 'due']) delete words[name];
  assert.deepEqual(out.study[0].ideas[0], words);
  assert.deepEqual(out.tests.filter(t => t.ch === 'bread2').map(({ at, kind, free, results }) => ({ at, kind, free, results })), oldChapter().tests);
  const kept = Object.fromEntries(out.state.map(x => [x.id, x.value]));
  assert.deepEqual([kept.run.answers, kept.run.choices], [['half an ans'], [null]], 'a test that began in version 1 has no multiple choice');
  assert.deepEqual([kept['draft-new'], kept['draft-bread2']], [{ book: 'B', title: 'New one', text: 'typed' }, { book: 'B', title: 'Edited', text: 'x' }]);
});

test('old data: nothing saved yet, or something broken, still starts', () => {
  for (const args of [[null, null, null], [undefined], ['x', 5, []], [[null, 7, { id: '<b>' }], {}, { draft: 3, left: [{}] }]]) {
    const out = convert(...args);
    assert.deepEqual([out.chapters, out.tests, out.state.filter(x => x.id === 'run')], [[], [], []]);
  }
});

/* ---------- library.js ---------- */
test('library: a chapter is saved in its four drawers and deleted from all of them', async () => {
  const id = await library.addChapter({ book: 'B', title: 'T', text: 'Some pages' });
  await library.addQuestions(id, { ideas: [oldIdea(1)], facts: newFacts, notes: ['A note'] });
  await library.open();   /* as after closing the app */
  const c = library.chapter(id), s = await library.study(id);
  assert.deepEqual([c.ideas.length, c.facts.length, s.facts.length, s.notes, await library.pages(id)], [1, 2, 2, ['A note'], 'Some pages']);
  const [test1] = finish(newTest({ chapter: c, study: s }), new Map([[id, { chapter: c, study: s }]]), today(), '2026-03-10T09:00:00.000Z');
  await library.save({ chapters: [c], tests: [test1] });
  assert.equal((await library.testsOf(id)).length, 1);
  assert.equal((await library.testsAt('2026-03-10T09:00:00.000Z')).length, 1);
  await library.removeChapter(id);
  await library.open();
  for (const name of ['chapters', 'study', 'pages', 'tests']) assert.deepEqual(await db.all(name), [], name);
  assert.throws(() => library.chapter(id), /no longer on this device/);
});

test('library: new ideas replace the old ones, new facts are added to them', async () => {
  const id = await library.addChapter({ book: '', title: 'T', text: '' });
  await library.addQuestions(id, { ideas: [oldIdea(1)], facts: [newFacts[0]], notes: [] });
  const copy = library.chapter(id), now = () => library.chapter(id);
  Object.assign(copy.facts[0], { box: 4, level: 'learnt' });
  assert.equal(now().facts[0].box, 0, 'a change counts when it is saved, not before');
  await library.save({ chapters: [copy] });
  await library.addQuestions(id, { ideas: [oldIdea(2)], facts: [newFacts[1]], notes: [] });
  assert.deepEqual([now().ideas.map(p => p.id), now().facts.map(p => [p.id, p.box])], [['bread2-idea2'], [['fact-x', 4], ['fact-y', 0]]]);
  await library.addQuestions(id, { ideas: [], facts: [{ ...newFacts[1], id: 'fact-z' }], notes: [] });
  assert.deepEqual([now().ideas.length, now().facts.length], [1, 3], 'a file with facts only leaves the ideas alone');
  const folder = (await library.folders([id])).get(id);
  await library.removeFact(folder, 'fact-x');
  for (const part of [now(), await library.study(id), folder.chapter, folder.study]) assert.deepEqual(part.facts.map(f => f.id), ['fact-y', 'fact-z']);
});

test('library: the app shows what is saved, not what a screen has changed since or what could not be saved', async () => {
  const id = await library.addChapter({ book: '', title: 'Old', text: '' }), title = () => library.chapter(id).title;
  const copy = library.chapter(id);
  await assert.rejects(library.save({ chapters: [{ ...copy, title: 'Not saved', cannot: () => 'be saved' }] }));
  assert.equal(title(), 'Old');
  Object.assign(copy, { title: 'Saved', changed: 'long ago' });
  await library.save({ chapters: [copy] });
  copy.title = 'Changed since';
  assert.equal(title(), 'Saved');
  assert.match(library.chapter(id).changed, /^\d{4}-/, 'and it knows when that was, for backups');
});

test('library: chapters stay in the order they were added', async () => {
  const at = day => ({ id: `c${day}`, book: '', title: '', added: `2026-03-0${day}T10:00:00.000Z`, changed: '', ideas: [], facts: [] });
  await db.write({ chapters: [at(3), at(1), at(2)] });
  await library.open();
  assert.deepEqual(library.chapters().map(c => c.id), ['c1', 'c2', 'c3']);
});

/* ---------- state.js ---------- */
test('state: what is typed is saved, and what is finished leaves no trace', async () => {
  Object.assign(state, { run: { items: [1] }, 'draft-new': { title: 'x' } });
  store.keep('run');
  store.keep(store.draftOf());
  await store.flush();
  await store.open();
  assert.deepEqual({ ...state }, { run: { items: [1] }, 'draft-new': { title: 'x' } });
  assert.equal(await store.finishing(['run'], async gone => { await db.write({}, gone); return 'done'; }), 'done');
  await store.open();
  assert.deepEqual({ ...state }, { 'draft-new': { title: 'x' } });
  delete state['draft-new'];
  store.keep('draft-new');
  await store.flush();
  assert.deepEqual(await db.all('state'), []);
});

test('state: when the work can not be saved, what was written stays, also the last letters', async () => {
  state['draft-new'] = { title: 'Just typed' };
  store.keep('draft-new');
  await assert.rejects(store.finishing(['draft-new'], async () => { throw new Error('full'); }), /full/);
  await store.flush();
  await store.open();
  assert.deepEqual(state['draft-new'], { title: 'Just typed' });
});

test('state: when another window saved something, only what waits here is newer', async () => {
  Object.assign(state, { run: { from: 'here' }, 'draft-a': { from: 'here' }, 'draft-gone': { from: 'here' } });
  store.keep('run');   /* typed a moment ago */
  await db.write({ state: [{ id: 'run', value: { from: 'there' } }, { id: 'draft-a', value: { from: 'there' } }, { id: 'draft-b', value: { from: 'there' } }] });
  await store.reread();
  assert.deepEqual({ ...state }, { run: { from: 'here' }, 'draft-a': { from: 'there' }, 'draft-b': { from: 'there' } });
  await store.flush();
  assert.deepEqual((await db.get('state', 'run')).value, { from: 'here' });
});

/* ---------- backup.js ---------- */
test('backup: a file brings everything back on an empty device', async () => {
  const whole = readChapter({ ...oldChapter(), facts: newFacts.map(f => ({ ...f, seen: 3, box: 4, level: 'learnt', due: '2026-04-01' })) });
  await db.write({ chapters: [whole.chapter], study: [whole.study], pages: [whole.pages], tests: whole.tests });
  await library.open();
  state['draft-new'] = { book: '', title: 'Open form', text: 'x' };
  state.run = readRun({ kind: 'test', chapter: 'bread2', title: 'T', items: [{ ch: 'bread2', idea: 'bread2-idea1', q: 'One?' }], stage: 'check', i: 0, free: 'f', answers: ['a'], choices: [{ q: 'Q', options: ['1', '2'], right: '1', why: '', picked: '2' }], got: [[true, false]], wrong: [true] });
  const before = { ...state }, text = await fileText();
  assert.equal(JSON.parse(text).v, 2);

  await db.open(); await library.open(); await store.open();   /* another device */
  assert.equal(await restore(text), 1);
  await store.open();
  assert.deepEqual({ ...state }, before);
  assert.deepEqual([library.chapter('bread2'), await library.study('bread2'), await library.pages('bread2'), await library.testsOf('bread2')], [whole.chapter, whole.study, whole.pages.text, whole.tests]);
});

test('backup: a file from version 1 or 2 can still be read', async () => {
  const form = { id: null, book: 'B', title: 'An open form', text: 'typed' };
  assert.equal(await importFile({ app: 'recall', v: 1, at: '', chapters: [oldChapter()], cfg: { draft: form } }), 1);
  const c = library.chapter('bread2');
  assert.deepEqual([c.ideas.map(p => p.level), (await library.testsOf('bread2')).length], [['learnt', 'partly'], 2]);
  assert.deepEqual({ ...state }, { 'draft-new': { book: 'B', title: 'An open form', text: 'typed' } });
});

test('backup: the copy that was changed last stays, with the tests of both, and nothing is deleted', async () => {
  const at = (changed, title, tests) => ({ ...oldChapter({ title, tests }), changed });
  const [first, second] = oldChapter().tests;
  await importFile({ app: 'recall', v: 2, chapters: [at('2026-03-12T00:00:00.000Z', 'Mine', [first]), oldChapter({ id: 'only-here' })] });
  await importFile({ app: 'recall', v: 2, chapters: [at('2026-03-11T00:00:00.000Z', 'Older', [second])] });
  assert.deepEqual([library.chapter('bread2').title, (await library.testsOf('bread2')).length, library.chapters().length], ['Mine', 2, 2]);
  await importFile({ app: 'recall', v: 2, chapters: [at('2026-03-13T00:00:00.000Z', 'Newer', [])] });
  assert.deepEqual([library.chapter('bread2').title, (await library.testsOf('bread2')).length], ['Newer', 2]);
  const form = title => ({ book: '', title, text: '' });
  state['draft-new'] = form('Typed here');
  await importFile({ app: 'recall', v: 2, chapters: [], state: { 'draft-new': form('Typed there'), 'draft-bread2': form('Only there') } });
  assert.deepEqual({ ...state }, { 'draft-new': form('Typed here'), 'draft-bread2': form('Only there') });
});

test('backup: other files are refused in plain words, and damaged parts are left out', async () => {
  for (const bad of ['', 'hello', 'null', '[]', '{"app":"recall"}', '{"app":"other","chapters":[]}']) await assert.rejects(restore(bad), /not a Recall backup/);
  await assert.rejects(importFile({ app: 'recall', v: 3, chapters: [] }), /newer version/);
  await assert.rejects(importFile({ app: 'recall', v: 2, chapters: [{ id: '<b>' }, null] }), /damaged/);
  const damaged = {
    id: 'ddd', title: 5, added: 'never', ideas: [null, {}, 'x', oldIdea(3, { choice: { q: 'Q', wrong: [] }, points: ['a', 7], box: 'x', due: 'soon' })],
    facts: [{ id: 'f' }, { ...newFacts[0], wrong: ['only one'] }, newFacts[1]],
    tests: [{ at: 'never' }, { at: '2026-03-10', results: [{ level: 'x', choice: [] }, 4] }], extra: 1
  };
  assert.equal(await importFile({ app: 'recall', v: 2, chapters: [damaged, 7], state: { run: { items: 'x' }, 'draft-<b>': {}, other: {}, 'draft-new': { title: 1 } } }), 1);
  const c = library.chapter('ddd'), s = await library.study('ddd'), [t] = await library.testsOf('ddd');
  assert.deepEqual([c.title, c.ideas, s.ideas[0].choice, s.ideas[0].points], ['', [{ id: 'bread2-idea3', level: null, seen: 1, box: 0, due: null }], null, ['a']]);
  assert.deepEqual([c.facts.map(p => p.id), t.results.map(r => [r.level, r.choice]), { ...state }, 'extra' in c], [['fact-y'], [['notyet', null]], { 'draft-new': { book: '', title: '', text: '' } }, false]);
});

test('backup: a chapter comes apart and goes together again without a change', () => {
  const whole = wholeChapter(readChapter({ ...oldChapter(), facts: newFacts }));
  assert.deepEqual(wholeChapter(readChapter(whole)), whole);
});
