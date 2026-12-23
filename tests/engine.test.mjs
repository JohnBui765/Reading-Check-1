/* node --test tests/engine.test.mjs
   The sample chapter was written for these tests: never put a real book's pages here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PROMPT_MARK, buildPrompt, fileName } from '../js/engine/prompt.js';
import { quoteFound, readReply } from '../js/engine/reply.js';
import { INTERVALS, addDays, after, isDue, today, whenText } from '../js/engine/schedule.js';
import { dropIdea, dueCount, finish, levelOf, newReview, newTest, place, standing } from '../js/engine/session.js';
import { joinPages, pageOrder, pageText, stopsEarly, wordCount } from '../js/engine/pages.js';
import * as core from '../js/engine/core.js';

const PAGES = `Dough rises because yeast is alive. It feeds on the sugar in the flour and gives off a gas, and the stretchy dough
traps that gas in thousands of small bubbles. A cold kitchen slows the yeast down, but it doesn't kill it.

"Time is an ingredient," the baker says. A slow rise gives the yeast hours to make acids, and those acids are what a
well-made loaf tastes of. Bakers who hurry the dough with extra yeast get a tall loaf with very little flavour.

Salt does two jobs. It tightens the dough so that it holds its shape, and it keeps the yeast from racing ahead.`;
const chapter = (id = 'bread2', text = PAGES) => ({ id, book: 'A Small Baking Book', title: 'Why dough rises', text, added: '2026-03-01', warning: '', ideas: [], tests: [] });
const QUOTES = ['traps that gas in thousands of small bubbles', 'A slow rise gives the yeast hours to make acids', 'it keeps the yeast from racing ahead'];
const makeFile = (n = 3, id = 'bread2') => {
  const each = make => Array.from({ length: n }, (_, i) => make(i + 1));
  return {
    app: 'recall', id,
    questions: each(k => ({ n: k, ask: [1, 2, 3].map(w => `Question ${k}, wording ${w}?`) })),
    answers: each(k => ({ n: k, idea: `SECRET idea ${k}`, points: [`SECRET point ${k}a`, `SECRET point ${k}b`], quote: QUOTES[(k - 1) % 3], note: '' })),
    choices: each(k => ({ n: k, q: `SECRET situation ${k}?`, right: `SECRET right ${k}`, wrong: [`SECRET wrong ${k}a`, `SECRET wrong ${k}b`], why: `SECRET why ${k}` })),
    warning: ''
  };
};
const withIdeas = (id, n = 3) => Object.assign(chapter(id), { ideas: readReply(JSON.stringify(makeFile(n, id)), chapter(id)).ideas });
const reading = (value, c = chapter()) => () => readReply(typeof value === 'string' ? value : JSON.stringify(value), c);

/* ---------- prompt.js ---------- */
test('prompt: carries the pages and the file name, or asks for the attached screenshots', () => {
  const full = buildPrompt(chapter()), bare = buildPrompt(chapter('bread2', ''));
  assert.ok(full.includes(PAGES) && full.includes(fileName(chapter())) && full.includes(PROMPT_MARK));
  assert.ok(bare.includes('attached as screenshots') && !bare.includes('MY PAGES START'));
});

test('prompt: the sample in it is a file the app can read', () => {
  const text = buildPrompt(chapter()), sample = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  assert.deepEqual(Object.keys(sample), ['app', 'id', 'questions', 'answers', 'choices', 'warning']);
  const { ideas, problems } = reading(sample)();
  assert.deepEqual([ideas.length, ideas[0].ask.length, ideas[0].points.length, ideas[0].choice.wrong.length, problems], [1, 3, 2, 2, []]);
});

/* ---------- reply.js ---------- */
test('reply: a clean file becomes ideas that are ready to test', () => {
  const { ideas, warning, problems } = reading({ ...makeFile(), warning: ' The pages  stop early. ' })();
  assert.deepEqual([ideas.length, warning, problems], [3, 'The pages stop early.', []]);
  const { id, ...first } = ideas[0];
  assert.match(id, /^bread2-\w{6}$/);
  assert.deepEqual(first, {
    idea: 'SECRET idea 1', points: ['SECRET point 1a', 'SECRET point 1b'], quote: QUOTES[0], quoteOk: true,
    ask: ['Question 1, wording 1?', 'Question 1, wording 2?', 'Question 1, wording 3?'],
    choice: { q: 'SECRET situation 1?', right: 'SECRET right 1', wrong: ['SECRET wrong 1a', 'SECRET wrong 1b'], why: 'SECRET why 1' },
    note: '', seen: 0, box: 0, due: null
  });
});

test('reply: a code block with curly quotes, trailing commas and words around it', () => {
  const json = JSON.stringify(makeFile(), null, 2).replace('SECRET idea 2', 'He says "wait", and then waits').replace(/"\n/g, '",\n')
    .replace(/"([^"\n]*)"(?=[:,\]}\n])/g, '“$1”');
  const { ideas } = reading('Here is your {test}:\n```json\n' + json + '\n```\nGood luck!')();
  assert.equal(ideas.length, 3);
  assert.equal(ideas[0].quoteOk, true);
  assert.match(ideas[1].idea, /^He says .wait., and then waits$/);
});

test('reply: the prompt pasted back is noticed, although it holds a sample of the JSON', () => {
  assert.throws(reading(buildPrompt(chapter())), /the prompt itself/);
  assert.throws(reading('> ' + buildPrompt(chapter()).replace(/ /g, '\n')), /the prompt itself/);
});

test('reply: cut off before the answers', () => {
  const json = JSON.stringify(makeFile(), null, 2);
  assert.throws(reading('```json\n' + json.slice(0, json.indexOf('"answers"') + 20)), /cut off.*make the file again/);
  assert.throws(reading(json.slice(0, json.indexOf('wording 2'))), /cut off/);
  assert.throws(reading({ ...makeFile(), answers: [] }), /cut off/);
});

test('reply: cut off inside the answers keeps the whole ones', () => {
  const json = JSON.stringify(makeFile());
  const { ideas, problems } = reading(json.slice(0, json.indexOf('SECRET point 3b')))();
  assert.deepEqual([ideas.length, problems], [2, ['Question 3 had no answer, so it was left out.']]);
});

test('reply: other text and other files get a plain message, never a parser error', () => {
  for (const text of ['', 'Sure, I can help!', '{ "a": 1 }', '[1, 2', '{}', '"hello"', '```json\n\n```']) assert.throws(reading(text), /no questions in that/, text);
  assert.throws(reading(makeFile(3, 'other7')), /another chapter.*recall-bread2\.json/);
  assert.equal(reading({ ...makeFile(), id: undefined })().ideas.length, 3);
});

test('reply: answers are matched by number, else by order', () => {
  const shuffled = makeFile(), plain = makeFile();
  shuffled.answers.reverse();
  plain.questions.forEach(q => { delete q.n; });
  plain.answers.forEach(a => { a.n = 1; });
  for (const file of [shuffled, plain]) assert.deepEqual(reading(file)().ideas.map(x => x.idea.slice(-1) + x.ask[0][9]), ['11', '22', '33']);
});

test('reply: multiple choice goes to its idea; a missing or broken one is only counted', () => {
  const rights = file => { const { ideas, problems } = reading(file)(); return [ideas.map(x => x.choice && x.choice.right.slice(-1)), problems]; };
  const file = makeFile(), plain = makeFile(), none = makeFile();
  file.choices.reverse();
  assert.deepEqual(rights(file), [['1', '2', '3'], []]);
  plain.choices.forEach(c => { delete c.n; });
  assert.deepEqual(rights(plain), [['1', '2', '3'], []]);
  file.choices = file.choices.filter(c => c.n !== 3);
  assert.deepEqual(rights(file), [['1', '2', null], ['1 of the multiple-choice questions was missing or incomplete.']]);
  file.choices.find(c => c.n === 1).wrong = ['secret RIGHT 1', ' '];   /* no wrong option left */
  assert.deepEqual(rights(file), [[null, '2', null], ['2 of the multiple-choice questions were missing or incomplete.']]);
  delete none.choices;
  assert.deepEqual(rights(none), [[null, null, null], []]);
  const json = JSON.stringify(makeFile());
  assert.deepEqual(rights(json.slice(0, json.indexOf('SECRET wrong 2b'))), [['1', null, null], ['2 of the multiple-choice questions were missing or incomplete.']]);
});

test('reply: broken questions are left out and named only by number, and 7 is the most', () => {
  const file = makeFile(5);
  file.answers.splice(2, 1);
  file.answers[0].points = [' '];
  file.questions[1].ask = '';
  file.answers.push({ ...file.answers[0], n: 9 });
  const { ideas, problems } = reading(file)();
  assert.deepEqual(ideas.map(x => x.idea), ['SECRET idea 4', 'SECRET idea 5']);
  assert.deepEqual(problems.map(p => p.slice(0, 10)), ['Question 1', 'Question 2', 'Question 3', 'Answer 9 h']);
  assert.ok(!/SECRET|wording \d/.test(problems.join()));
  const many = reading(makeFile(9))();
  assert.deepEqual([many.ideas.length, many.problems], [7, ['Only the first 7 questions were kept.']]);
  assert.throws(reading({ ...makeFile(), questions: [{ n: 1 }] }), /None of the questions/);
});

test('quotes: case, quote marks, dashes, spacing and one recognition slip are forgiven, invention is not', () => {
  for (const q of ['“TIME is an ingredient”', 'what a well – made loaf tastes of', 'it doesn’t kill it', 'holds its\nshape', 'the yeast hours to rnake acids, and those acids']) assert.ok(quoteFound(q, PAGES), q);
  for (const q of ['', 'Warm water wakes the yeast and doubles its speed', 'the gas makes the yeast alive because dough rises in flour']) assert.ok(!quoteFound(q, PAGES), q);
  assert.equal(reading(makeFile(), chapter('bread2', ' '))().ideas[0].quoteOk, null);
});

test('quotes: a 10,000-word chapter is searched quickly', () => {
  const long = Array.from({ length: 10000 }, (_, i) => ['the', 'yeast', 'gives', 'gas', 'to', 'a', 'loaf' + i % 97][i * 7 % 11 % 7]).join(' ');
  const start = process.cpuUsage();   /* processor time: a busy computer must not fail this */
  for (let i = 0; i < 7; i++) assert.ok(!quoteFound('the yeast gives the gas to a slow loaf and to the baker who waits', long));
  assert.ok(process.cpuUsage(start).user / 1000 < 1000);
});

/* ---------- schedule.js ---------- */
test('days: sums cross months, years and both clock changes, and today is the local day', t => {
  const zone = process.env.TZ;
  for (const tz of ['Europe/London', 'America/New_York', 'Pacific/Auckland']) {
    process.env.TZ = tz;
    let day = '2026-01-01';
    for (let i = 0; i < 365; i++) { assert.equal(addDays(addDays(day, 1), -1), day); day = addDays(day, 1); }
    assert.equal(day, '2027-01-01');
  }
  process.env.TZ = 'America/New_York';
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-09T03:30:00Z') });
  assert.equal(today(), '2026-03-08');
  if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
});

test('days: what is due, and how it is said', () => {
  assert.deepEqual([null, '2026-03-04', '2026-03-05', '2026-03-06'].map(due => isDue({ due }, '2026-03-05')), [false, true, true, false]);
  assert.deepEqual([null, '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-10'].map(due => whenText(due, '2026-03-05')), ['', 'today', 'today', 'tomorrow', 'in 5 days']);
});

test('schedule: learnt waits 1, 3, 7, 14, 30 and again 30 days', () => {
  let idea = { box: 0, due: null }, day = '2026-03-01';
  const waits = [];
  for (let i = 0; i < 6; i++) { idea = after(idea, 'learnt', day); waits.push(whenText(idea.due, day)); day = idea.due; }
  assert.deepEqual(waits, ['tomorrow', 'in 3 days', 'in 7 days', 'in 14 days', 'in 30 days', 'in 30 days']);
  assert.equal(idea.box, INTERVALS.length);
});

test('schedule: learnt before the due day moves nothing; a weaker level comes back tomorrow', () => {
  const idea = { box: 3, due: '2026-03-10' }, soon = '2026-03-11';
  assert.deepEqual(after(idea, 'learnt', '2026-03-09'), idea);
  assert.deepEqual(after(idea, 'learnt', '2026-03-12'), { box: 4, due: '2026-03-26' });
  assert.deepEqual(['partly', 'notyet', 'wrong'].map(l => after(idea, l, '2026-03-10')), [{ box: 3, due: soon }, { box: 0, due: soon }, { box: 0, due: soon }]);
  assert.equal(after({ box: 0, due: null }, 'partly', '2026-03-10').box, 1);
});

/* ---------- session.js ---------- */
test('session: a test asks every idea, each in its next wording', () => {
  const c = withIdeas('bread2');
  c.ideas[1].seen = 4;
  const run = newTest(c);
  assert.deepEqual([run.kind, run.chapter, run.title, run.stage, run.i, run.free], ['test', 'bread2', 'Why dough rises', 'free', 0, '']);
  assert.deepEqual(run.items.map(x => x.q), ['Question 1, wording 1?', 'Question 2, wording 2?', 'Question 3, wording 1?']);
  assert.deepEqual([run.answers, run.got, run.wrong], [['', '', ''], Array(3).fill([false, false]), [false, false, false]]);
});

test('session: multiple choice comes in a new order, only in a chapter\'s own test', () => {
  const c = withIdeas('bread2'), seen = new Set();
  c.ideas[1].choice = null;
  for (let i = 0; i < 60; i++) seen.add(newTest(c).choices[0].options.join());
  assert.equal(seen.size, 6);   /* every order of three */
  const run = newTest(c, () => 0), [first, second] = run.choices;
  assert.equal(second, null);
  assert.deepEqual({ ...first, options: [...first.options].sort() }, { q: 'SECRET situation 1?', options: ['SECRET right 1', 'SECRET wrong 1a', 'SECRET wrong 1b'], right: 'SECRET right 1', why: 'SECRET why 1', picked: null });
  assert.deepEqual([place(run), place({ ...run, stage: 'choose' }), place({ ...run, stage: 'choose', i: 2 })], [[1, 3], [1, 2], [2, 2]]);
  c.ideas.forEach(x => { x.due = '2026-03-01'; });
  assert.deepEqual(newReview([c], '2026-03-02').choices, [null, null, null]);
});

test('session: a wrong choice lowers "learnt", a right one raises nothing', () => {
  assert.deepEqual([levelOf([true, true], false, true), levelOf([true, false], false, true), levelOf([false, false], false, true), levelOf([true], true, true)], ['partly', 'partly', 'notyet', 'wrong']);
  const c = withIdeas('bread2', 5), run = newTest(c), all = [true, true], no = [false, false];
  run.got = [all, all, all, all, no];
  [0, 1, 2, 4].forEach((n, k) => { run.choices[n].picked = ['SECRET right 1', 'SECRET wrong 2a', '', 'SECRET right 5'][k]; });   /* number 4 was never asked */
  const { results } = finish(run, [c], '2026-03-10', '2026-03-10T09:00:00.000Z');
  assert.deepEqual(results.map(r => r.level), ['learnt', 'partly', 'partly', 'learnt', 'notyet']);
  assert.deepEqual([results[1].choice, results[3].choice], [{ q: 'SECRET situation 2?', right: 'SECRET right 2', why: 'SECRET why 2', picked: 'SECRET wrong 2a' }, null]);
});

test('session: a test begun in version 1 can be finished', () => {
  const c = withIdeas('bread2'), run = newTest(c);
  c.ideas.forEach(x => { delete x.choice; });
  delete run.choices;
  assert.deepEqual(place({ ...run, stage: 'choose' }), [0, 0]);
  dropIdea(run, [c], 0);
  assert.deepEqual(finish(run, [c], '2026-03-10', '2026-03-10T09:00:00.000Z').results.map(r => [r.level, r.choice]), [['notyet', null], ['notyet', null]]);
  assert.deepEqual(newTest(c).choices, [null, null]);
});

test('session: a review takes the due ideas of all chapters, the oldest first', () => {
  const a = withIdeas('aaa'), b = withIdeas('bbb'), day = '2026-03-10';
  assert.equal(newReview([a, b], day), null);
  a.ideas[0].due = '2026-03-10'; a.ideas[1].due = '2026-03-11'; a.ideas[2].due = '2026-02-28'; b.ideas[0].due = '2026-03-02';
  const run = newReview([a, b], day);
  assert.deepEqual(run.items.map(x => x.idea), [a.ideas[2].id, b.ideas[0].id, a.ideas[0].id]);
  assert.deepEqual([run.kind, run.chapter, run.title, run.stage], ['review', null, 'Ready to check again', 'ask']);
  assert.deepEqual([dueCount([a, b], day), newReview([a, b], day, 2).items.length], [3, 2]);
});

test('session: levels', () => {
  assert.deepEqual([levelOf([true, true], false), levelOf([true, false], false), levelOf([false, false], false), levelOf([true, true], true)], ['learnt', 'partly', 'notyet', 'wrong']);
});

test('session: finishing a test keeps the words, the levels and the next days', () => {
  const c = withIdeas('bread2'), run = newTest(c), at = '2026-03-10T09:00:00.000Z';
  Object.assign(run, { free: 'Dough is alive', answers: ['gas', 'time', ''], got: [[true, true], [true], [false, false]] });
  const all = finish(run, [c], '2026-03-10', at);
  assert.deepEqual(c.tests, [all]);
  assert.deepEqual([all.at, all.kind, all.free, all.results.map(r => r.level)], [at, 'test', 'Dough is alive', ['learnt', 'partly', 'notyet']]);
  assert.deepEqual(all.results[1], {
    ch: 'bread2', idea: c.ideas[1].id, text: 'SECRET idea 2', points: ['SECRET point 2a', 'SECRET point 2b'], quote: QUOTES[1], note: '',
    q: 'Question 2, wording 1?', answer: 'time', choice: null, got: [true, false], wrong: false, level: 'partly'
  });
  assert.deepEqual(c.ideas.map(x => [x.seen, x.box, x.due]), [[1, 1, '2026-03-11'], [1, 1, '2026-03-11'], [1, 0, '2026-03-11']]);
});

test('session: a review gives each chapter its own results and skips what has gone', () => {
  const a = withIdeas('aaa', 1), b = withIdeas('bbb', 2), gone = withIdeas('ccc', 1), day = '2026-03-10';
  [a, b, gone].forEach(c => c.ideas.forEach(x => { x.due = day; }));
  const run = newReview([a, b, gone], day);
  run.free = 'left over';
  b.ideas.pop();
  const all = finish(run, [a, b], day, '2026-03-10T09:00:00.000Z');
  assert.deepEqual(all.results.map(r => r.ch), ['aaa', 'bbb']);
  assert.deepEqual([a, b].map(c => c.tests.map(t => [t.kind, t.free, t.results.map(r => r.ch)])), [[['review', '', ['aaa']]], [['review', '', ['bbb']]]]);
});

test('session: the latest level of each idea, and dropping an idea', () => {
  const c = withIdeas('bread2');
  for (const got of [[true, true], [false, false]]) finish({ ...newTest(c), got: [got] }, [c], '2026-03-10', '2026-03-10T09:00:00.000Z');
  c.ideas.push({ ...c.ideas[0], id: 'bread2-new' });
  assert.deepEqual(standing(c).map(s => s.level), ['notyet', 'notyet', 'notyet', null]);
  const run = newTest(c), kept = [c.ideas[0].id, c.ideas[2].id, 'bread2-new'];
  run.i = 2;
  run.answers = ['a', 'b', 'c', 'd'];
  dropIdea(run, [c], 1);
  assert.deepEqual([run.items.map(x => x.idea), c.ideas.map(x => x.id), run.answers, run.got.length, run.wrong.length, run.i], [kept, kept, ['a', 'c', 'd'], 3, 3, 1]);
});

/* ---------- pages.js ---------- */
const line = (text, y0 = 500, confidence = 90) => ({ text: text + '\n', confidence, bbox: { x0: 0, y0, x1: 900, y1: y0 + 40 } });
test('pages: lines become paragraphs, without the clock and the drawings', () => {
  const data = { blocks: [
    { paragraphs: [{ lines: [line('14:26 Sat 7 March', 40)] }, { lines: [line('~~ |) uu', 200, 31)] }] },
    { paragraphs: [{ lines: [line('A well-'), line('made loaf'), line(' ', 540, 95), line('takes time.')] }, { lines: [line('14:26 was the time.')] }] }
  ] };
  assert.equal(pageText(data, 2000), 'A well-made loaf takes time.\n\n14:26 was the time.');
  assert.equal(pageText({ blocks: null }, 2000), '');
});

test('pages: numbered screenshots go in order, other names stay as they were chosen', () => {
  const order = (...names) => pageOrder(names.map(name => ({ name }))).map(f => f.name).join(' ');
  assert.equal(order('IMG_10.PNG', 'IMG_9.PNG', 'IMG_100.PNG'), 'IMG_9.PNG IMG_10.PNG IMG_100.PNG');
  assert.equal(order('IMG_12.jpeg', 'IMG_11.PNG'), 'IMG_11.PNG IMG_12.jpeg');
  assert.equal(order('image.png', 'image.png'), 'image.png image.png');
  assert.equal(order('9f3c-image.png', '1b77-image.png', '5ad0-image.png'), '9f3c-image.png 1b77-image.png 5ad0-image.png');
});

test('pages: a sentence runs on over the page, a finished one ends its paragraph', () => {
  assert.equal(joinPages(['Yeast is', 'alive. (It eats.)', '', '“Wait.”', 'Then well-', 'made bread']), 'Yeast is alive. (It eats.)\n\n“Wait.”\n\nThen well-made bread');
  assert.deepEqual(['Done.', 'Done?”', 'Done…)', 'Not done', 'Not done,', 'Not (done)', ''].map(stopsEarly), [false, false, false, true, true, true, false]);
  assert.equal(wordCount('  A well-made loaf — it’s 2 days old!\n'), 7);
});

/* ---------- core.js (in memory: there is no database here) and sw.js ---------- */
test('backup: restoring adds, never deletes, and refuses other files in plain words', async () => {
  core.init();
  await core.Store.open();
  core.loadState();
  const mine = withIdeas('aaa'), theirs = withIdeas('aaa'), other = withIdeas('bbb');
  finish(newTest(theirs), [theirs], '2026-03-10', '2026-03-10T09:00:00.000Z');
  core.S.chapters = [theirs, other];
  const text = core.backup();
  core.S.chapters = [mine, withIdeas('ccc')];
  assert.equal(core.restore(text), 2);
  assert.deepEqual(core.S.chapters.map(c => [c.id, c.tests.length]), [['aaa', 1], ['ccc', 0], ['bbb', 0]]);
  assert.deepEqual(core.S.chapters[0], theirs);
  assert.deepEqual(core.Store.get('recall.chapters'), core.S.chapters);
  const damaged = { app: 'recall', v: 1, chapters: [{ id: 'ddd', title: 5, ideas: [null, {}, 'x'], tests: [{ at: 'never' }, { at: '2026-03-10', results: [{ level: 'x' }] }] }, { id: '<b>' }, null] };
  assert.equal(core.restore(JSON.stringify(damaged)), 1);
  const { title, ideas, tests, added } = core.S.chapters.find(c => c.id === 'ddd');
  assert.deepEqual([title, ideas, tests.length, tests[0].results[0].level, added], ['', [], 1, 'notyet', today()]);
  for (const bad of ['', 'hello', 'null', '[]', '{"app":"recall"}', JSON.stringify(makeFile())]) assert.throws(() => core.restore(bad), /not a Recall backup/);
});

test('backup: a damaged multiple-choice question is left out, a whole one stays', () => {
  const c = withIdeas('fff');
  Object.assign(c.ideas[0].choice, { wrong: [], why: 7 });
  c.ideas[1].choice = 'x';
  c.tests = [{ at: '2026-03-10', results: [{ choice: { q: 'Q', right: 'R', picked: null } }, { choice: [] }] }];
  const whole = structuredClone(c.ideas[2].choice);
  core.S.chapters = [];
  core.restore(JSON.stringify({ app: 'recall', v: 1, chapters: [c] }));
  assert.deepEqual(core.S.chapters[0].ideas.map(x => x.choice), [null, null, whole]);
  assert.deepEqual(core.S.chapters[0].tests[0].results.map(r => r.choice), [{ q: 'Q', right: 'R', why: '', picked: '' }, null]);
});

test('backup: an old copy never replaces newer results', () => {
  const old = withIdeas('eee'), now = structuredClone(old), tie = structuredClone(old);
  const take = (c, day) => finish(newTest(c), [c], day, day + 'T09:00:00.000Z');
  take(old, '2026-03-10');
  core.S.chapters = [old];
  const text = core.backup();
  take(now, '2026-03-10'); take(now, '2026-03-11');
  core.S.chapters = [now];
  core.restore(text);
  assert.equal(core.S.chapters[0].tests.length, 2);
  take(tie, '2026-03-12');
  core.S.chapters = [tie];
  core.restore(text);
  assert.equal(core.S.chapters[0].tests[0].at, '2026-03-12T09:00:00.000Z');
});

test('release: sw.js has the same version as core.js and lists every script', () => {
  const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');
  assert.equal(/VERSION = '([^']+)'/.exec(sw)[1], core.VERSION);
  const files = ['js/main.js', ...['js/engine/', 'js/ui/'].flatMap(d => readdirSync(new URL(d, root)).map(f => d + f))];
  assert.deepEqual(files.filter(f => !sw.includes(`'./${f}'`)), []);
});
