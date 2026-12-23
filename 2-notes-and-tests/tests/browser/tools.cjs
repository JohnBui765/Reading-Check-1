/* What the browser tests share. Every test gets an empty browser profile and a web server of its own, so no test can spoil
   another one. Playwright drives Chromium: how Safari on an iPhone behaves has to be tried on an iPhone. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after } = require('node:test');
const { chromium } = require('playwright');
const { startSite } = require('./site.cjs');

const DEVICES = {
  iPhone: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true },
  PC: { viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' }   /* so both settings for movement are tested */
};
exports.DEVICES = Object.keys(DEVICES);

/* The sample chapter, written for these tests. One of its facts is invented: "the harbour closed in 1871" is not in the pages. */
const fixture = name => fs.readFileSync(path.join(__dirname, '..', 'fixtures', name), 'utf8').trim();
const PAGES = fixture('chapter.txt');
const FILE = JSON.parse(fixture('file.json'));
const TITLE = 'Towns by the Water';
const BOOK = 'A Reader of Towns';
Object.assign(exports, { PAGES, FILE, TITLE, BOOK });

let browser = null;
after(() => browser?.close());

/* Opens the app. Everything the tests need is in the returned object.
   now: the time it is there, or null for the real clock.  before: a function that runs in the page before the app does.
   isQuick: doesn't sit through the app's short pauses. app.skip() jumps over them, and so does every click.
   keepsFiles: the browser keeps files for 10 minutes, as it does with GitHub Pages. Playwright switches that off while it
   watches for requests to other sites, so such a test doesn't watch. */
exports.openApp = async function openApp(t, {
  device = 'iPhone', site = null, now = '2026-03-10T09:00:00', start = '', before = null, isQuick = false, keepsFiles = false, ...options
} = {}) {
  browser ||= await chromium.launch();
  if (!site) {
    site = await startSite();
    t.after(site.stop);
  }
  const context = await browser.newContext({
    ...DEVICES[device], locale: 'en-GB', timezoneId: 'Europe/London', permissions: ['clipboard-read', 'clipboard-write'], ...options
  });
  context.setDefaultTimeout(8000);
  t.after(() => context.close());
  if (isQuick) await context.clock.install({ time: new Date(now) });
  if (now) await context.clock.setFixedTime(new Date(now));

  const app = { site, context, page: null, errors: [], outside: [], said: [], agree: true };
  if (!keepsFiles) {
    await context.route(url => /^https?:/.test(url.href) && !url.href.startsWith(new URL(site.address).origin), route => {
      app.outside.push(route.request().url());
      return route.abort();
    });
  }
  if (before) await context.addInitScript(before);

  /* a new window, as after closing the app and opening it again */
  app.open = async (address = start) => {
    const page = await context.newPage();
    page.on('pageerror', error => app.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') app.errors.push(message.text()); });
    page.on('dialog', dialog => {
      app.said.push(dialog.message());
      return app.agree ? dialog.accept() : dialog.dismiss();
    });
    await page.goto(site.address + address);
    app.page = page;
    return page;
  };
  app.reopen = async address => { await app.page.close(); return app.open(address); };

  const $ = selector => app.page.locator(selector);
  app.$ = $;
  app.on = name => app.page.waitForSelector(`#app > #${name}`);
  app.skip = async milliseconds => { if (isQuick) await context.clock.fastForward(milliseconds); };
  app.click = async selector => {
    await app.skip(300);
    await (typeof selector === 'string' ? $(selector) : selector).click();
  };
  app.fill = (selector, text) => $(selector).fill(text);
  app.press = key => app.page.keyboard.press(key);
  app.text = (selector = '#app > .screen') => $(selector).innerText();
  app.wait = milliseconds => app.page.waitForTimeout(milliseconds);
  /* waits until check() is true, for something that takes a moment */
  app.until = async (check, seconds = 8) => {
    for (const end = Date.now() + seconds * 1000; !await check();) {
      if (Date.now() > end) assert.fail(`waited ${seconds} seconds for: ${check}`);
      await app.wait(50);
    }
  };
  app.day = day => context.clock.setFixedTime(new Date(`${day}T09:00:00`));

  /* until the whole app is saved on the device and its service worker answers */
  app.isInstalled = () => app.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  app.goOffline = async (isOffline = true) => {
    site.isOnline = !isOffline;
    await context.setOffline(isOffline);
  };

  /* what is in the database, read with the app's own module */
  app.saved = store => app.page.evaluate(async name => (await import('./js/store/db.js')).all(name), store);
  app.state = async name => (await app.saved('state')).find(x => x.id === name)?.value;
  app.chapter = async (title = TITLE) => (await app.saved('chapters')).find(c => c.title === title);

  /* puts chapters on the device in the way a backup does */
  app.seed = async (chapters, more = {}) => {
    const file = JSON.stringify({ app: 'recall', v: 2, chapters, ...more });
    await app.page.evaluate(async text => (await import('./js/store/backup.js')).restore(text), file);
    await app.page.reload();
    await app.page.waitForSelector('#app > .screen');
  };

  /* at the end of a test: nothing went wrong on the way, and nothing was sent to another site */
  app.done = () => {
    assert.deepEqual(app.errors, [], 'errors on the page');
    assert.deepEqual(app.outside, [], 'requests to other sites');
  };
  await app.open();
  return app;
};

/* ---------- things that many tests do ---------- */
exports.fileFor = (id, change = {}) => ({ name: `recall-${id}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...FILE, id, ...change })) });
exports.idIn = address => address.match(/#\/chapter\/(\w+)/)[1];

/* From home: the sample chapter with its questions. Ends on the chapter's page and returns its id. */
exports.addChapter = async function addChapter(app, { title = TITLE, book = BOOK, text = PAGES, change } = {}) {
  await app.page.goto(`${app.site.address}#/add`);
  await app.on('form');
  await app.fill('#book', book);
  await app.fill('#title', title);
  await app.fill('#text', text);
  await app.click('#save');
  await app.on('ask');
  const id = exports.idIn(app.page.url());
  await app.page.setInputFiles('#fileIn', exports.fileFor(id, change));
  await app.on('chapter');
  return id;
};

/* From the chapter's page: the whole written test. ticks: how many points to tick for each idea. */
exports.takeTest = async function takeTest(app, { ticks = [2, 2, 2] } = {}) {
  await app.click('#test');
  await app.on('write');
  for (let i = 0; i <= ticks.length; i++) {
    await app.fill('#answer', `Answer ${i}`);
    await app.click('#next');
  }
  await app.on('choose');
  for (const { right } of FILE.choices.slice(0, ticks.length)) {
    await app.$('.option').filter({ hasText: right }).click();
    await app.click('#next');
    await app.click('#next');
  }
  await app.on('check');
  for (const n of ticks) {
    for (let k = 0; k < n; k++) await app.$('#points label').nth(k).click();
    await app.click('#next');
  }
  await app.on('report');
};

/* The fact that is asked now */
exports.factNow = async function factNow(app) {
  const q = await app.text('#ask');
  return FILE.facts.find(f => f.q === q);
};

/* A chapter as a backup has it, with ids that are easy to read: idea-1, fact-1 … */
exports.sampleChapter = function sampleChapter(more = {}) {
  const { questions, answers, choices, facts } = FILE;
  const ideas = answers.map((a, i) => ({
    id: `idea-${i + 1}`, idea: a.idea, points: a.points, quote: a.quote, quoteOk: true, ask: questions[i].ask,
    choice: { q: choices[i].q, right: choices[i].right, wrong: choices[i].wrong, why: choices[i].why }, note: '', level: null, seen: 0, box: 0, due: null
  }));
  return {
    id: 'sample', book: BOOK, title: TITLE, text: PAGES, added: '2026-03-01T09:00:00.000Z', notes: [], ideas,
    facts: facts.slice(0, 4).map((f, i) => ({ ...f, id: `fact-${i + 1}`, quoteOk: true, level: null, seen: 0, box: 0, due: null })),
    tests: [], ...more
  };
};
