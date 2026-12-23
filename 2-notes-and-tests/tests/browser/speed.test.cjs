/* A big library must not make the app slow. The processor is slowed down four times, to be nearer to an older phone. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./tools.cjs');

const CHAPTERS = 1000;

/* Runs in the page: writes the chapters straight into the database, each with 8 ideas, 10 facts, 4 tests and 6 pages of text */
async function fillLibrary(chapters) {
  const db = await import('./js/store/db.js');
  const text = 'Cheap transport meant that farmers further away could sell their grain in the town. '.repeat(120);
  const list = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  const progress = id => ({ id, level: 'learnt', seen: 3, box: 3, due: '2999-01-01' });
  for (let from = 0; from < chapters; from += 100) {
    const ids = list(100, i => `c${from + i}`), at = i => new Date(Date.UTC(2025, 0, 1) + (from + i) * 3600000).toISOString();
    await db.write({
      chapters: ids.map((id, i) => ({ id, book: `Book ${Math.floor((from + i) / 20)}`, title: `Chapter ${from + i}`, added: at(i), changed: at(i), ideas: list(8, k => progress(`${id}i${k}`)), facts: list(10, k => progress(`${id}f${k}`)) })),
      study: ids.map(id => ({
        id, at: '', notes: [],
        ideas: list(8, k => ({ id: `${id}i${k}`, idea: `Idea ${k}`, points: ['One', 'Two'], quote: '', quoteOk: null, ask: ['Why?', 'How?', 'When?'], choice: null, note: '' })),
        facts: list(10, k => ({ id: `${id}f${k}`, type: 'word', q: `Fact ${k}?`, right: 'Yes', wrong: ['No', 'Never', 'Maybe'], quote: '', quoteOk: null, note: '' }))
      })),
      pages: ids.map(id => ({ id, text })),
      tests: ids.flatMap((id, i) => list(4, k => ({ id: `${id}-${k}`, ch: id, at: at(i + k), kind: 'test', free: 'Words', results: [] })))
    });
  }
}

/* Runs before the app: notes when a screen appears, and every moment the page was stuck for longer than 50 milliseconds */
function watch() {
  window.seen = {};
  window.stuck = [];
  new MutationObserver(() => {
    const id = document.querySelector('#app > .screen')?.id;
    if (id) window.seen[id] ??= performance.now();
  }).observe(document, { childList: true, subtree: true });
  new PerformanceObserver(list => window.stuck.push(...list.getEntries().map(e => Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
}

test(`${CHAPTERS} chapters: the first screen within a second, and nothing gets stuck`, async t => {
  const app = await openApp(t, { before: watch, now: null });   /* the real clock: this test measures time */
  await app.isInstalled();
  await app.page.evaluate(fillLibrary, CHAPTERS);
  await (await app.context.newCDPSession(app.page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const starts = [];
  for (let i = 0; i < 3; i++) {
    await app.page.goto(`${app.site.address}manifest.json`);   /* away from the app, so that it starts from nothing */
    await app.page.goto(app.site.address);
    await app.on('home');
    starts.push(Math.round(await app.page.evaluate(() => window.seen.home)));
  }
  const best = Math.min(...starts);
  t.diagnostic(`first screen after ${starts.join(', ')} ms; stuck for ${await app.page.evaluate(() => window.stuck.join(', ') || 0)} ms`);
  assert.ok(best < 1000, `the first screen took ${best} ms`);
  assert.equal(await app.$('.book').count(), CHAPTERS / 20);

  /* opening a chapter, and saving one answer, doesn't depend on the size of the library */
  await app.page.evaluate(() => { window.stuck.length = 0; });
  const opened = await app.page.evaluate(async () => {
    const start = performance.now();
    document.querySelector('.row').click();
    while (!document.querySelector('#app > #chapter')) await new Promise(resolve => { setTimeout(resolve, 5); });
    return Math.round(performance.now() - start);
  });
  const saved = await app.page.evaluate(async () => {
    const library = await import('./js/store/library.js'), start = performance.now();
    await library.save({ chapters: [library.chapter('c500')] });
    return Math.round(performance.now() - start);
  });
  const stuck = await app.page.evaluate(() => Math.max(0, ...window.stuck));
  t.diagnostic(`a chapter opens in ${opened} ms, one answer is saved in ${saved} ms, stuck for ${stuck} ms at the most`);
  assert.ok(opened < 500 && saved < 200 && stuck < 250, `${opened} ${saved} ${stuck}`);
  app.done();
});
