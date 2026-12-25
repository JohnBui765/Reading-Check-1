/* The rules of Recall, without a screen: node --test tests/engine.test.mjs
   The sample texts were written for these tests: never put a real book's pages here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, chapterFacts, dropFact, isAskedByHeart, isByHeart, newRound, optionsOf, readyFacts, typeOf } from '../js/engine/facts.js';
import { joinPages, pageOrder, pageText, stopsEarly, wordCount } from '../js/engine/pages.js';
import { buildPrompt, fileName, marksOf } from '../js/engine/prompt.js';
import { indexPages, isInPages, isProven } from '../js/engine/quotes.js';
import { checkQuotes, readReply } from '../js/engine/reply.js';
import { INTERVALS, addDays, after, isDue, mark, newProgress, today, whenText } from '../js/engine/schedule.js';
import { dueIdeas, finish, levelOf, newReview, newTest, place, withoutIdea } from '../js/engine/session.js';

const PAGES = `Dough rises because yeast is alive. It feeds on the sugar in the flour and gives off a gas, and the stretchy dough
traps that gas in thousands of small bubbles. A cold kitchen slows the yeast down, but it doesn't kill it.

"Time is an ingredient," the baker says. A slow rise gives the yeast hours to make acids, and those acids are what a
well-made loaf tastes of. Bakers who hurry the dough with extra yeast get a tall loaf with very little flavour.

Salt does two jobs. It tightens the dough so that it holds its shape, and it keeps the yeast from racing ahead.

Ines Moreau started her jar of old dough on 6 March 1987, and she calls it the mother. It has raised 40,000 loaves.`;
const QUOTES = ['traps that gas in thousands of small bubbles', 'A slow rise gives the yeast hours to make acids', 'it keeps the yeast from racing ahead'];
const STARTED = 'Ines Moreau started her jar of old dough on 6 March 1987, and she calls it the mother.';

const words = JSON.parse(readFileSync(new URL('../data/prompt.json', import.meta.url)));
const types = JSON.parse(readFileSync(new URL('../data/fact-types.json', import.meta.url)));
const CHAPTER = { id: 'bread2', book: 'A Small Baking Book', title: 'Why dough rises' };
const promptFor = more => buildPrompt({ words, types, chapter: CHAPTER, text: PAGES, ...more });

/* Everything called SECRET may never show before the owner has answered */
const fact = (k, more) => ({
  type: 'person', q: `Fact ${k}?`, right: 'Ines Moreau', wrong: [`SECRET wrong ${k}a`, `SECRET wrong ${k}b`, `SECRET wrong ${k}c`], quote: STARTED, note: '', ...more
});
function makeFile(n = 3, id = 'bread2') {
  const each = make => Array.from({ length: n }, (_, i) => make(i + 1));
  return {
    app: 'recall', id,
    questions: each(k => ({ n: k, ask: [1, 2, 3].map(w => `Question ${k}, wording ${w}?`) })),
    answers: each(k => ({ n: k, idea: `SECRET idea ${k}`, points: [`SECRET point ${k}a`, `SECRET point ${k}b`], quote: QUOTES[(k - 1) % 3], note: '' })),
    choices: each(k => ({ n: k, q: `SECRET situation ${k}?`, right: `SECRET right ${k}`, wrong: [`SECRET wrong ${k}a`, `SECRET wrong ${k}b`], why: `SECRET why ${k}` })),
    facts: [fact(1), fact(2, { type: 'number', q: 'When did Ines Moreau start her jar?', right: '6 March 1987' })],
    warning: ''
  };
}
const read = (reply, more) => readReply(typeof reply === 'string' ? reply : JSON.stringify(reply), { id: 'bread2', text: PAGES, marks: marksOf(words), types, ...more });
const reading = (reply, more) => () => read(reply, more);

/* A chapter with its questions, as library.js gives it to a screen */
function folderOf(id, n = 3) {
  const { ideas, facts } = read(makeFile(n, id), { id });
  const known = list => list.map(x => newProgress(x.id));
  return { chapter: { ...CHAPTER, id, ideas: known(ideas), facts: known(facts) }, study: { id, ideas, facts } };
}
const shelf = (...folders) => new Map(folders.map(f => [f.chapter.id, f]));
const NOW = '2026-03-10T09:00:00.000Z';

/* ---------- prompt.js and its words in data/ ---------- */
test('prompt: carries the pages and the file name, or asks for the attached screenshots', () => {
  const bare = promptFor({ text: ' ' });
  assert.ok(promptFor().includes(PAGES) && promptFor().includes(fileName('bread2')) && promptFor().includes('A Small Baking Book'));
  assert.ok(bare.includes('attached as screenshots') && !bare.includes('MY PAGES START'));
});

test('prompt: every blank is filled, and curly brackets in the pages stay as they are', () => {
  for (const kind of Object.keys(words.kinds)) {
    for (const text of ['', 'The sign said {file}.']) {
      const left = promptFor({ kind, text }).match(/\{\w+\}/g) || [];
      assert.deepEqual(left, text ? ['{file}'] : [], kind);
    }
  }
});

test('prompt: the sample in it is a file the app can read', () => {
  const sample = kind => { const text = promptFor({ kind }); return JSON.parse(text.slice(text.indexOf('\n{'), text.indexOf('\n}') + 2)); };
  assert.deepEqual(Object.keys(sample('all')), ['app', 'id', 'questions', 'answers', 'choices', 'facts', 'warning']);
  assert.deepEqual(Object.keys(sample('facts')), ['app', 'id', 'facts']);
  const { ideas, facts, notes } = read(sample('all'), { text: '' });
  assert.deepEqual([ideas.length, ideas[0].ask.length, ideas[0].points.length, ideas[0].choice.wrong.length, facts.length, facts[0].wrong.length, notes], [1, 3, 2, 2, 1, 3, []]);
});

test('prompt: every fact type is explained, and facts that are already there are named', () => {
  for (const t of types) assert.ok(promptFor().includes(`- ${t.id}: ${t.asks}. Example: ${t.example}`));
  assert.ok(promptFor({ kind: 'facts', known: ['When was it?'] }).includes(`${words.known}\n- When was it?`));
  assert.ok(!promptFor({ kind: 'facts' }).includes(words.known));
});

/* ---------- reply.js: ideas ---------- */
test('reply: a clean file becomes ideas that are ready to test', () => {
  const { ideas, notes } = read({ ...makeFile(), warning: ' The pages  stop early. ' });
  assert.deepEqual([ideas.length, notes], [3, ['The pages stop early.']]);
  const { id, ...first } = ideas[0];
  assert.match(id, /^bread2-\w{6}$/);
  assert.deepEqual(first, {
    idea: 'SECRET idea 1', points: ['SECRET point 1a', 'SECRET point 1b'], quote: QUOTES[0], quoteOk: true,
    ask: ['Question 1, wording 1?', 'Question 1, wording 2?', 'Question 1, wording 3?'],
    choice: { q: 'SECRET situation 1?', right: 'SECRET right 1', wrong: ['SECRET wrong 1a', 'SECRET wrong 1b'], why: 'SECRET why 1' }, note: ''
  });
});

test('reply: a code block with curly quotes, trailing commas and words around it', () => {
  const json = JSON.stringify(makeFile(), null, 2).replace('SECRET idea 2', 'He says "wait", and then waits').replace(/"\n/g, '",\n')
    .replace(/"([^"\n]*)"(?=[:,\]}\n])/g, '“$1”');
  const { ideas, facts } = read('Here is your {test}:\n```json\n' + json + '\n```\nGood luck!');
  assert.deepEqual([ideas.length, facts.length, ideas[0].quoteOk], [3, 2, true]);
  assert.match(ideas[1].idea, /^He says .wait., and then waits$/);
});

test('reply: the prompt pasted back is noticed, although it holds a sample of the JSON', () => {
  for (const kind of Object.keys(words.kinds)) {
    assert.throws(reading(promptFor({ kind })), /the prompt itself/);
    assert.throws(reading('> ' + promptFor({ kind }).replace(/ /g, '\n')), /the prompt itself/);
  }
});

test('reply: cut off before the answers', () => {
  const json = JSON.stringify(makeFile(), null, 2);
  assert.throws(reading('```json\n' + json.slice(0, json.indexOf('"answers"') + 20)), /cut off.*make the file again/);
  assert.throws(reading(json.slice(0, json.indexOf('wording 2'))), /cut off/);
  assert.throws(reading({ ...makeFile(), answers: [] }), /cut off/);
});

test('reply: cut off later keeps everything that is whole', () => {
  const json = JSON.stringify(makeFile()), until = text => read(json.slice(0, json.indexOf(text)));
  const answers = until('SECRET point 3b'), facts = until('When did Ines');
  assert.deepEqual([answers.ideas.length, answers.facts.length, answers.notes], [2, 0, ['Question 3 had no answer, so it was left out.']]);
  assert.deepEqual([facts.ideas.length, facts.facts.length, facts.ideas.every(x => x.choice)], [3, 1, true]);
});

test('reply: other text and other files get a plain message, never a parser error', () => {
  for (const text of ['', 'Sure, I can help!', '{ "a": 1 }', '[1, 2', '{}', '"hello"', '```json\n\n```']) assert.throws(reading(text), /no questions in that/, text);
  assert.throws(reading(makeFile(3, 'other7')), /another chapter.*recall-bread2\.json/);
  assert.equal(read({ ...makeFile(), id: undefined }).ideas.length, 3);
});

test('reply: answers are matched by number, else by order', () => {
  const shuffled = makeFile(), plain = makeFile();
  shuffled.answers.reverse();
  plain.questions.forEach(q => { delete q.n; });
  plain.answers.forEach(a => { a.n = 1; });
  for (const file of [shuffled, plain]) assert.deepEqual(read(file).ideas.map(x => x.idea.slice(-1) + x.ask[0][9]), ['11', '22', '33']);
});

test('reply: multiple choice goes to its idea; a missing or broken one is only counted', () => {
  const rights = file => { const { ideas, notes } = read(file); return [ideas.map(x => x.choice && x.choice.right.slice(-1)), notes]; };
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
});

test('reply: broken questions are left out and named only by number, and 7 is the most', () => {
  const file = makeFile(5);
  file.answers.splice(2, 1);
  file.answers[0].points = [' '];
  file.questions[1].ask = '';
  file.answers.push({ ...file.answers[0], n: 9 });
  const { ideas, notes } = read(file);
  assert.deepEqual(ideas.map(x => x.idea), ['SECRET idea 4', 'SECRET idea 5']);
  assert.deepEqual(notes.map(p => p.slice(0, 10)), ['Question 1', 'Question 2', 'Question 3', 'Answer 9 h']);
  assert.ok(!/SECRET|wording \d/.test(notes.join()));
  const many = read(makeFile(9));
  assert.deepEqual([many.ideas.length, many.notes], [7, ['Only the first 7 questions were kept.']]);
  assert.throws(reading({ ...makeFile(), questions: [{ n: 1 }], facts: [] }), /None of the questions/);
});

/* ---------- reply.js: facts ---------- */
test('facts: a clean file, and a file with facts only', () => {
  const { facts } = read(makeFile()), { id, ...first } = facts[0];
  assert.match(id, /^bread2-\w{6}$/);
  assert.deepEqual(first, { type: 'person', q: 'Fact 1?', right: 'Ines Moreau', wrong: ['SECRET wrong 1a', 'SECRET wrong 1b', 'SECRET wrong 1c'], quote: STARTED, quoteOk: true, note: '' });
  const only = read({ app: 'recall', id: 'bread2', facts: makeFile().facts });
  assert.deepEqual([only.ideas.length, only.facts.length, only.notes], [0, 2, []]);
});

test('facts: whatever the pages do not prove is left out and only counted', () => {
  const lies = [
    fact(1, { quote: 'Ines Moreau won a prize for her bread in Paris.' }),                             /* an invented sentence */
    fact(2, { type: 'number', right: '6 March 1988' }),                                                /* not the quote's number */
    fact(3, { type: 'number', right: '1988', quote: STARTED.replace('1987', '1988') }),                /* a quote with its number changed */
    fact(4, { right: 'Marie Curie' }),                                                                 /* a name that is nowhere in the pages */
    fact(5, { quote: 'the mother' })                                                                   /* too short to prove anything */
  ];
  const { facts, notes } = read({ ...makeFile(), facts: [...lies, fact(6)] });
  assert.deepEqual(facts.map(f => f.q), ['Fact 6?']);
  assert.deepEqual(notes, ['5 facts were left out, because your pages don’t prove them.']);
  assert.throws(reading({ facts: [lies[0]] }), /No new facts could be added. 1 fact was left out/);
  assert.deepEqual(read({ facts: lies }, { text: '' }).facts.map(f => f.quoteOk), [null, null, null, null, null], 'without pages there is nothing to compare with');
});

test('facts: broken ones and ones that give the answer away are left out', () => {
  const bad = [fact(1, { q: '' }), fact(2, { right: ' ' }), fact(3, { wrong: ['Ines Moreau', 'ines  moreau!', 'One'] }), fact(4, { q: 'Who is Ines Moreau?' })];
  const { facts, notes } = read({ ...makeFile(), facts: [...bad, fact(5)] });
  assert.deepEqual([facts.length, notes], [1, ['4 facts were incomplete or gave the answer away, so they were left out.']]);
  assert.ok(!/SECRET|Moreau/.test(notes.join()));
});

test('facts: types are forgiving, and one that nobody knows becomes the last', () => {
  const typesOf = names => read({ facts: names.map((type, i) => fact(i, { type })) }).facts.map(f => f.type);
  assert.deepEqual(typesOf(['person', 'People', ' DATE ', 'Dates and numbers', 'term', 'event']), ['person', 'person', 'number', 'number', 'word', 'story']);
  assert.deepEqual(typesOf(['banana', undefined, 7]), Array(3).fill(types.at(-1).id));
});

test('facts: the same fact is not added twice, but two facts may share a sentence', () => {
  const known = read(makeFile()).facts;
  const more = [fact(1), fact(7, { q: 'Whose jar of dough is so old?' }), fact(8, { q: 'What does she call the jar?', right: 'The mother' })];
  assert.deepEqual(read({ facts: more }, { known }).facts.map(f => f.q), ['What does she call the jar?']);
  assert.deepEqual(read({ facts: more }).facts.length, 3);
  assert.throws(reading({ facts: [fact(1)] }, { known }), /You already have all of them/);
});

/* ---------- quotes.js ---------- */
const pages = indexPages(PAGES);
test('quotes: case, quote marks, dashes, spacing and one recognition slip are forgiven, invention is not', () => {
  for (const q of ['“TIME is an ingredient”', 'what a well – made loaf tastes of', 'it doesn’t kill it', 'holds its\nshape', 'the yeast hours to rnake acids, and those acids', 'It has raised 40000 loaves']) assert.ok(isInPages(q, pages), q);
  for (const q of ['', 'Warm water wakes the yeast and doubles its speed', 'the gas makes the yeast alive because dough rises in flour', 'Bakers who hurry the dough with extra yeast get a tall loaf that everybody loves to eat']) assert.ok(!isInPages(q, pages), q);
});

test('quotes: a number is never forgiven, not even in a long sentence', () => {
  assert.ok(isInPages(STARTED.replace('jar', 'jam'), pages));
  assert.ok(!isInPages(STARTED.replace('1987', '1986'), pages));
  assert.ok(!isInPages('It has raised 41,000 loaves', pages));
});

test('quotes: a proof holds the numbers of its answer', () => {
  assert.ok(isProven('6 March 1987', STARTED, pages) && isProven('40,000', 'It has raised 40000 loaves', pages) && isProven('Ines Moreau', STARTED, pages));
  assert.ok(!isProven('40,000', STARTED, pages) && !isProven('Ana Costa', STARTED, pages));
  assert.ok(!isProven('the mother', 'the mother', pages), 'too short');
  const chinese = indexPages('面包师在1987年3月6日开始养酵母。它已经做了四万个面包。');   /* no spaces between the words */
  assert.ok(isProven('1987年3月6日', '面包师在1987年3月6日开始养酵母', chinese) && !isProven('1988年', '面包师在1987年3月6日开始养酵母', chinese));
});

test('quotes: a 10,000-word chapter is searched quickly', () => {
  const long = Array.from({ length: 10000 }, (_, i) => ['the', 'yeast', 'gives', 'gas', 'to', 'a', 'loaf' + i % 97][i * 7 % 11 % 7]).join(' ');
  const start = process.cpuUsage(), index = indexPages(long);   /* processor time: a busy computer must not fail this */
  for (let i = 0; i < 20; i++) assert.ok(!isInPages('the yeast gives the gas to a slow loaf and to the baker who waits', index));
  assert.ok(process.cpuUsage(start).user / 1000 < 1000);
});

test('quotes: they are looked up again when the pages change', () => {
  const { ideas, facts } = read(makeFile(), { text: '' }), study = { ideas, facts };
  const states = () => [...ideas, ...facts].map(x => x.quoteOk);
  assert.deepEqual(states(), [null, null, null, null, null]);
  checkQuotes(study, PAGES);
  assert.deepEqual(states(), [true, true, true, true, true]);
  checkQuotes(study, PAGES.replace('from racing ahead', 'calm').replace('1987', '1988'));
  assert.deepEqual(states(), [true, true, false, false, false]);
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
  const idea = newProgress('x'), waits = [];
  let day = '2026-03-01';
  for (let i = 0; i < 6; i++) { mark(idea, 'learnt', day); waits.push(whenText(idea.due, day)); day = idea.due; }
  assert.deepEqual(waits, ['tomorrow', 'in 3 days', 'in 7 days', 'in 14 days', 'in 30 days', 'in 30 days']);
  assert.deepEqual([idea.box, idea.seen, idea.level], [INTERVALS.length, 6, 'learnt']);
});

test('schedule: learnt before the due day moves nothing; a weaker level comes back tomorrow', () => {
  const idea = { box: 3, due: '2026-03-10' }, soon = '2026-03-11';
  assert.deepEqual(after(idea, 'learnt', '2026-03-09'), idea);
  assert.deepEqual(after(idea, 'learnt', '2026-03-12'), { box: 4, due: '2026-03-26' });
  assert.deepEqual(['partly', 'notyet', 'wrong'].map(l => after(idea, l, '2026-03-10')), [{ box: 3, due: soon }, { box: 0, due: soon }, { box: 0, due: soon }]);
  assert.equal(after({ box: 0, due: null }, 'partly', '2026-03-10').box, 1);
});

/* ---------- facts.js ---------- */
test('round: options for a week, then by heart, and a miss brings the options back', () => {
  const p = newProgress('x'), asked = [];
  let day = '2026-03-01';
  const go = right => { asked.push(isAskedByHeart(p) ? 'say' : 'choose'); answer(newRound([{ id: 'x' }]), right, p, day); day = p.due; };
  for (let i = 0; i < 3; i++) go(true);
  assert.ok(!isByHeart(p), 'three right choices are not enough: it has not been said yet');
  go(true);
  assert.deepEqual([asked.join(), p.box, isByHeart(p), whenText(p.due, '2026-03-12')], ['choose,choose,choose,say', 4, true, 'in 14 days']);
  go(false);
  assert.deepEqual([asked.at(-1), isByHeart(p), isAskedByHeart(p), p.box], ['say', false, false, 0]);
});

test('round: three options, another pair of wrong ones and another order each time', () => {
  const seen = new Set(), f = fact(1);
  for (let i = 0; i < 400; i++) {
    const options = optionsOf(f);
    assert.ok(options.length === 3 && options.includes(f.right) && new Set(options).size === 3);
    seen.add(options.join());
  }
  assert.equal(seen.size, 18);   /* 3 pairs of wrong ones, 6 orders each */
});

test('round: a missed fact comes back after three others until it is right, and only its first answer counts', () => {
  const facts = ['a', 'b', 'c', 'd', 'e'].map(id => ({ ch: 'x', id })), round = newRound(facts, () => 0.999), day = '2026-03-10';
  const progress = Object.fromEntries(facts.map(f => [f.id, newProgress(f.id)])), order = [];
  while (round.queue.length) {
    const { id } = round.queue[0], times = order.filter(x => x === id).length;
    order.push(id);
    answer(round, id === 'a' ? times === 2 : true, progress[id], day);   /* "a" is wrong twice */
  }
  assert.deepEqual([order.join(''), round.total, round.missed.map(f => f.id)], ['abcdaea', 5, ['a']]);
  assert.deepEqual([progress.a, progress.b].map(p => [p.level, p.box, p.seen, p.due]), [['notyet', 0, 1, '2026-03-11'], ['learnt', 1, 1, '2026-03-11']]);
});

test('round: due facts come first, new ones wait for the chapter\'s test, and 12 is the most', () => {
  const a = folderOf('aaa').chapter, b = folderOf('bbb').chapter, day = '2026-03-10';
  assert.deepEqual(readyFacts([a, b], day), []);
  assert.equal(chapterFacts(a, day).length, 2, 'but one chapter can always be practised');
  a.ideas[0].level = 'partly';
  b.facts[1].due = '2026-03-09';
  assert.deepEqual(readyFacts([a, b], day).map(f => f.id), [b.facts[1].id, a.facts[0].id, a.facts[1].id]);
  b.ideas = [];
  assert.equal(readyFacts([a, b], day).length, 4, 'a chapter with facts only has no test to wait for');
  assert.equal(newRound(Array.from({ length: 30 }, (_, i) => ({ id: String(i) }))).queue.length, 12);
  a.facts.forEach(f => { f.due = '2026-03-20'; });
  assert.equal(chapterFacts(a, day).length, 2, 'nothing is due: all of them, as extra practice');
});

test('round: a fact whose type is no longer in the list counts as the last type', () => {
  assert.deepEqual([typeOf({ type: 'number' }, types).id, typeOf({ type: 'gone' }, types).id], ['number', types.at(-1).id]);
});

test('round: a removed fact leaves the round', () => {
  const round = newRound([{ id: 'a' }, { id: 'b' }, { id: 'c' }], () => 0.999);
  answer(round, false, newProgress('a'), '2026-03-10');
  dropFact(round, 'a');
  assert.deepEqual([round.total, round.queue.map(f => f.id), round.missed], [2, ['b', 'c'], []]);
});

/* ---------- session.js ---------- */
test('session: a test asks every idea, each in its next wording', () => {
  const f = folderOf('bread2');
  f.chapter.ideas[1].seen = 4;
  const run = newTest(f);
  assert.deepEqual([run.kind, run.chapter, run.title, run.stage, run.i, run.free], ['test', 'bread2', 'Why dough rises', 'free', 0, '']);
  assert.deepEqual(run.items.map(x => x.q), ['Question 1, wording 1?', 'Question 2, wording 2?', 'Question 3, wording 1?']);
  assert.deepEqual([run.answers, run.got, run.wrong], [['', '', ''], Array(3).fill([false, false]), [false, false, false]]);
});

test('session: multiple choice comes in a new order, only in a chapter\'s own test', () => {
  const f = folderOf('bread2'), seen = new Set();
  f.study.ideas[1].choice = null;
  for (let i = 0; i < 100; i++) seen.add(newTest(f).choices[0].options.join());
  assert.equal(seen.size, 6);   /* every order of three */
  const run = newTest(f, () => 0), [first, second] = run.choices;
  assert.equal(second, null);
  assert.deepEqual({ ...first, options: [...first.options].sort() }, { q: 'SECRET situation 1?', options: ['SECRET right 1', 'SECRET wrong 1a', 'SECRET wrong 1b'], right: 'SECRET right 1', why: 'SECRET why 1', picked: null });
  assert.deepEqual([place(run), place({ ...run, stage: 'choose' }), place({ ...run, stage: 'choose', i: 2 })], [[1, 3], [1, 2], [2, 2]]);
  f.chapter.ideas.forEach(p => { p.due = '2026-03-01'; });
  assert.deepEqual(newReview(dueIdeas([f.chapter], '2026-03-02'), shelf(f)).choices, [null, null, null]);
});

test('session: levels, and a wrong choice lowers "learnt" while a right one raises nothing', () => {
  assert.deepEqual([levelOf([true, true], false), levelOf([true, false], false), levelOf([false, false], false), levelOf([true, true], true)], ['learnt', 'partly', 'notyet', 'wrong']);
  assert.deepEqual([levelOf([true, true], false, true), levelOf([true, false], false, true), levelOf([false, false], false, true), levelOf([true], true, true)], ['partly', 'partly', 'notyet', 'wrong']);
  const f = folderOf('bread2', 5), run = newTest(f), all = [true, true], no = [false, false];
  run.got = [all, all, all, all, no];
  [0, 1, 2, 4].forEach((n, k) => { run.choices[n].picked = ['SECRET right 1', 'SECRET wrong 2a', '', 'SECRET right 5'][k]; });   /* number 4 was never asked */
  const [{ results }] = finish(run, shelf(f), '2026-03-10', NOW);
  assert.deepEqual(results.map(r => r.level), ['learnt', 'partly', 'partly', 'learnt', 'notyet']);
  assert.deepEqual([results[1].choice, results[3].choice], [{ q: 'SECRET situation 2?', right: 'SECRET right 2', why: 'SECRET why 2', picked: 'SECRET wrong 2a' }, null]);
});

test('session: a review takes the due ideas of all chapters, the oldest first', () => {
  const a = folderOf('aaa'), b = folderOf('bbb'), day = '2026-03-10';
  const chapters = [a.chapter, b.chapter];
  assert.deepEqual(dueIdeas(chapters, day), []);
  a.chapter.ideas[0].due = '2026-03-10'; a.chapter.ideas[1].due = '2026-03-11'; a.chapter.ideas[2].due = '2026-02-28'; b.chapter.ideas[0].due = '2026-03-02';
  const run = newReview(dueIdeas(chapters, day), shelf(a, b));
  assert.deepEqual(run.items.map(x => x.idea), [a.chapter.ideas[2].id, b.chapter.ideas[0].id, a.chapter.ideas[0].id]);
  assert.deepEqual([run.kind, run.chapter, run.title, run.stage], ['review', null, 'Ready to check again', 'ask']);
});

test('session: finishing a test keeps the words, the levels and the next days', () => {
  const f = folderOf('bread2'), run = newTest(f);
  Object.assign(run, { free: 'Dough is alive', answers: ['gas', 'time', ''], got: [[true, true], [true], [false, false]] });
  const tests = finish(run, shelf(f), '2026-03-10', NOW), [{ results, ...head }] = tests;
  assert.deepEqual([tests.length, head], [1, { id: `bread2-${NOW}`, ch: 'bread2', at: NOW, kind: 'test', free: 'Dough is alive' }]);
  assert.deepEqual(results[1], {
    ch: 'bread2', idea: f.chapter.ideas[1].id, text: 'SECRET idea 2', points: ['SECRET point 2a', 'SECRET point 2b'], quote: QUOTES[1], note: '',
    q: 'Question 2, wording 1?', answer: 'time', choice: null, got: [true, false], wrong: false, level: 'partly'
  });
  assert.deepEqual(f.chapter.ideas.map(p => [p.level, p.seen, p.box, p.due]), [['learnt', 1, 1, '2026-03-11'], ['partly', 1, 1, '2026-03-11'], ['notyet', 1, 0, '2026-03-11']]);
});

test('session: a review gives each chapter its own results and skips what has gone', () => {
  const a = folderOf('aaa', 1), b = folderOf('bbb', 2), gone = folderOf('ccc', 1), day = '2026-03-10', all = [a, b, gone];
  all.forEach(f => f.chapter.ideas.forEach(p => { p.due = day; }));
  const run = newReview(dueIdeas(all.map(f => f.chapter), day), shelf(...all));
  run.free = 'left over';
  b.study.ideas.pop();
  const tests = finish(run, shelf(a, b), day, NOW);
  assert.deepEqual(tests.map(t => [t.ch, t.kind, t.free, t.results.length]), [['aaa', 'review', '', 1], ['bbb', 'review', '', 1]]);
});

test('session: dropping an idea, and what was written stays even when all ideas are gone', () => {
  const f = folderOf('bread2'), run = newTest(f), [a, , c] = f.chapter.ideas.map(p => p.id);
  run.i = 1;
  run.free = 'My own words';
  run.answers = ['a', 'b', 'c'];
  let rest = withoutIdea(run, f, 1);
  assert.deepEqual([rest.run.items.map(x => x.idea), rest.study.ideas.map(x => x.id), rest.chapter.ideas.map(x => x.id)], [[a, c], [a, c], [a, c]]);
  assert.deepEqual([rest.run.answers, rest.run.got.length, rest.run.wrong.length, rest.run.choices.length, rest.run.i], [['a', 'c'], 2, 2, 2, 1]);
  assert.deepEqual([run.items.length, f.study.ideas.length, f.chapter.ideas.length], [3, 3, 3], 'the old ones stay as they are until the new ones are saved');
  rest = withoutIdea(rest.run, rest, 0);
  rest = withoutIdea(rest.run, rest, 0);
  assert.deepEqual(finish(rest.run, shelf(rest), '2026-03-10', NOW).map(t => [t.free, t.results]), [['My own words', []]]);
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
