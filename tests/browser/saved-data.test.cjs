/* The saved data: nothing gets lost, whatever happens to the app, the phone or the database */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { DEVICES, FILE, PAGES, TITLE, addChapter, openApp, sampleChapter } = require('./tools.cjs');

/* A chapter as versions 1 and 2 saved it: everything in one piece. The database had one store, "kv", with JSON texts. */
function oldChapter({ hasChoices = true } = {}) {
  const { ideas, id, book, title, text } = sampleChapter();
  const result = (x, level) => ({ ch: id, idea: x.id, text: x.idea, points: x.points, quote: x.quote, note: '', q: x.ask[0], answer: 'My old words', got: [true, false], wrong: false, level });
  return {
    id, book, title, text, added: '2026-03-01', warning: 'The pages stop early.',
    ideas: ideas.map(({ choice, ...x }) => ({ ...x, ...(hasChoices && { choice }), level: undefined, seen: 2, box: 2, due: '2026-03-10' })),   /* an idea didn't know its level */
    tests: [{ at: '2026-03-07T09:00:00.000Z', kind: 'test', free: 'All I knew', results: ideas.map((x, i) => result(x, ['learnt', 'partly', 'notyet'][i])) }]
  };
}
const oldRun = { kind: 'test', chapter: 'sample', title: TITLE, items: [1, 2, 3].map(k => ({ ch: 'sample', idea: `idea-${k}`, q: FILE.questions[k - 1].ask[2] })), stage: 'ask', i: 1, free: 'Free words', answers: ['One', 'Half an ans', ''], got: [[], [], []], wrong: [false, false, false] };

/* Before the app opens for the first time: writes what an old version left behind */
async function leaveOldData(app, values, notes = {}) {
  await app.page.goto(`${app.site.address}manifest.json`);
  await app.page.evaluate(async ([data, unsaved]) => {
    await new Promise(done => { indexedDB.deleteDatabase('reading-check-1').onsuccess = done; });
    await new Promise(done => {
      const request = indexedDB.open('reading-check-1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('kv');
      request.onsuccess = () => {
        const transaction = request.result.transaction('kv', 'readwrite');
        for (const [key, value] of Object.entries(data)) transaction.objectStore('kv').put(JSON.stringify(value), key);
        transaction.oncomplete = () => { request.result.close(); done(); };
      };
    });
    for (const [key, value] of Object.entries(unsaved)) localStorage.setItem(`reading-check-1:unsaved:${key}`, JSON.stringify(value));
    localStorage.setItem('drill.history', 'belongs to another app');
  }, [values, notes]);
  await app.page.goto(app.site.address);
  await app.on('home');
}

for (const device of DEVICES) {
  test(`${device}: everything from version 2 is still there, also an unfinished test and an open form`, async t => {
    const app = await openApp(t, { device });
    await leaveOldData(app, {
      'recall.chapters': [oldChapter()],
      'recall.run': { ...oldRun, choices: [null, null, null], answers: ['One', 'older', ''] },
      'recall.cfg': { draft: { id: null, book: 'B', title: 'An open form', text: 'Typed' }, left: [] }
    }, { 'recall.run': { ...oldRun, choices: [null, null, null] } });   /* a note is newer than the database */
    const home = await app.text();
    assert.match(home, /Unfinished[\s\S]*Question 2 of 3/i);
    assert.match(home, /1 of 3 learnt/);
    assert.match(home, /Check 3 ideas/);
    await app.$('.row').first().click();
    await app.on('write');
    assert.equal(await app.$('#answer').inputValue(), 'Half an ans');
    await app.reopen('#/chapter/sample');
    await app.on('chapter');
    assert.match(await app.text(), /1 of 3\s+ideas learnt/);
    await app.click('text=7 Mar 2026');
    await app.on('report');
    assert.ok((await app.text()).includes('My old words') && (await app.text()).includes('All I knew'));
    await app.page.goto(`${app.site.address}#/add`);
    await app.on('form');
    assert.equal(await app.$('#title').inputValue(), 'An open form');
    const left = await app.page.evaluate(async () => ({ notes: Object.keys(localStorage), old: (await indexedDB.databases()).map(d => [d.name, d.version]) }));
    assert.deepEqual(left, { notes: ['drill.history'], old: [['reading-check-1', 2]] });
    app.done();
  });

  test(`${device}: a backup goes out, and comes in on another device`, async t => {
    /* a phone without a share sheet. A PC has one, but there the file is simply saved. */
    const app = await openApp(t, { device, before: () => {
      navigator.canShare = matchMedia('(hover: hover)').matches ? () => true : undefined;
      navigator.share = async () => {};
    } });
    await addChapter(app);
    await app.click('#test');
    await app.fill('#answer', 'Half a test');
    await app.click('[aria-label^=Leave]');
    await app.click('[aria-label=Settings]');
    await app.on('settings');
    const [download] = await Promise.all([app.page.waitForEvent('download'), app.click('#save')]);
    assert.equal(download.suggestedFilename(), 'recall-backup-2026-03-10.json');
    const file = await download.path(), content = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([content.app, content.v, content.chapters.length, content.chapters[0].facts.length, content.state.run.free], ['recall', 2, 1, 4, 'Half a test']);

    const other = await openApp(t, { device, start: '#/settings' });
    await other.on('settings');
    const load = async path => { await other.page.setInputFiles('#fileIn', path); await other.$('#message').waitFor(); };
    await load({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nonsense":1}') });
    assert.match(await other.text('#message'), /not a Recall backup/);
    await load(file);
    await other.$('#message').filter({ hasText: '1 chapter brought back.' }).waitFor();
    await other.click('[aria-label=Back]');
    await other.on('home');
    assert.match(await other.text(), /Unfinished[\s\S]*Towns by the Water/i);
    for (const store of ['chapters', 'study', 'pages', 'state']) {
      const [here, there] = [await app.saved(store), await other.saved(store)];
      assert.deepEqual(there, here, store);
    }
    app.done();
    other.done();
  });
}

test('a phone gives the backup to its share sheet, and asks for one more tap when it has to', async t => {
  const app = await openApp(t, {
    start: '#/settings',
    before: () => {
      window.shared = [];
      navigator.canShare = () => true;
      navigator.share = async ({ files }) => {
        window.shared.push(files[0].name);
        if (window.shared.length === 1) throw new DOMException('too late after the tap', 'NotAllowedError');
      };
    }
  });
  await app.on('settings');
  await app.click('#save');
  await app.$('#message').filter({ hasText: 'Tap “Save a backup” once more' }).waitFor();
  await app.click('#save');
  await app.$('#message').waitFor({ state: 'hidden' });
  assert.deepEqual(await app.page.evaluate(() => window.shared), Array(2).fill('recall-backup-2026-03-10.json'));
  app.done();
});

test('a run and its questions from version 1, which had no multiple choice', async t => {
  const app = await openApp(t);
  await leaveOldData(app, { 'recall.chapters': [oldChapter({ hasChoices: false })], 'recall.run': oldRun });
  await app.page.goto(`${app.site.address}#/test`);
  await app.on('write');
  await app.click('#next');
  await app.click('#skip');
  await app.on('check');   /* straight from writing to checking */
  for (let i = 0; i < 3; i++) await app.click('#next');
  await app.on('report');
  assert.equal((await app.saved('tests')).length, 2);
  app.done();
});

test('words typed a moment before the app is closed are kept', async t => {
  const app = await openApp(t);
  await app.seed([sampleChapter()]);
  await app.page.goto(`${app.site.address}#/chapter/sample`);
  await app.click('#test');
  await app.on('write');
  await app.wait(500);
  await app.page.evaluate(() => {   /* typed, then hidden at once: the database is too slow for this */
    const field = document.querySelector('#answer');
    field.value = 'The last words';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    window.dispatchEvent(new Event('pagehide'));
    window.stop();
  });
  await app.page.close();
  await app.open('#/test');
  await app.on('write');
  assert.equal(await app.$('#answer').inputValue(), 'The last words');
  app.done();
});

test('PC: two windows never overwrite each other', async t => {
  const app = await openApp(t, { device: 'PC' }), text = page => page.locator('#app > .screen').innerText();
  await app.seed([sampleChapter()]);
  const first = app.page;
  const second = await app.open('#/chapter/sample/edit');
  await app.on('form');
  await app.fill('#title', 'Changed in the second window');
  await app.click('#save');
  await app.on('chapter');
  await app.until(async () => (await text(first)).includes('Changed in the second window'));

  /* both windows have a form open, and the owner types here and there */
  const typed = { draft: async name => (await app.state(name))?.title };
  await first.goto(`${app.site.address}#/add`);
  await first.waitForSelector('#form');
  await second.goto(`${app.site.address}#/chapter/sample/edit`);
  await second.waitForSelector('#form');
  await first.fill('#title', 'New one');
  await second.fill('#title', 'Old one');
  await app.until(async () => await typed.draft('draft-new') === 'New one' && await typed.draft('draft-sample') === 'Old one');
  await first.locator('#title').pressSequentially(', longer');
  await app.until(async () => await typed.draft('draft-new') === 'New one, longer');
  assert.equal(await typed.draft('draft-sample'), 'Old one', 'the form of the other window is still there');
  assert.deepEqual([await first.inputValue('#title'), await second.inputValue('#title')], ['New one, longer', 'Old one'], 'and no form changes while it is typed in');
  await first.evaluate(() => window.dispatchEvent(new Event('blur')));   /* the owner leaves this window: now it catches up */
  await app.until(() => first.evaluate(async () => (await import('./js/store/state.js')).state['draft-sample']?.title === 'Old one'));
  app.done();
});

test('blocked storage: the app says so in plain words, and still works', async t => {
  const app = await openApp(t, { before: () => { Object.defineProperty(window, 'indexedDB', { get() { throw new Error('blocked'); } }); } });
  await app.on('home');
  assert.match(await app.text('#notSaving'), /nothing you write will be kept/);
  await addChapter(app);
  await app.click('#test');
  await app.on('write');
  app.done();
});

test('a database that never answers does not stop the app', async t => {
  const app = await openApp(t, { before: () => { IDBFactory.prototype.open = () => ({}); } });
  await app.page.waitForSelector('#notSaving', { timeout: 9000 });
  app.done();
});

test('a database from a newer version, or one that an old window holds on to, gets a plain message', async t => {
  const app = await openApp(t);
  await app.on('home');
  await app.page.goto(`${app.site.address}manifest.json`);
  await app.page.evaluate(() => new Promise(done => { indexedDB.open('reading-check-1', 99).onsuccess = event => { event.target.result.close(); done(); }; }));
  await app.page.goto(app.site.address);
  await app.on('trouble');
  assert.match(await app.text(), /A newer version of Recall has saved your data[\s\S]*Everything you have saved is safe/);

  const other = await openApp(t);
  await other.on('home');
  await other.page.goto(`${other.site.address}manifest.json`);
  await other.page.evaluate(() => new Promise(done => {
    indexedDB.deleteDatabase('reading-check-1').onsuccess = () => {
      indexedDB.open('reading-check-1', 1).onsuccess = event => { window.held = event.target.result; done(); };   /* never lets go */
    };
  }));
  await other.open();
  await other.on('trouble');
  assert.match(await other.text(), /still open in another window/);
});

test('a phone that closes the database in the background: it is opened again, and nothing is lost', async t => {
  const app = await openApp(t, { before: () => {
    const { transaction } = IDBDatabase.prototype;
    IDBDatabase.prototype.transaction = function closedOnce(...args) {
      if (window.isClosed) { window.isClosed = false; this.close(); }
      return transaction.apply(this, args);   /* this fails when it is closed */
    };
  } });
  await app.seed([sampleChapter()]);
  const close = () => app.page.evaluate(() => { window.isClosed = true; });
  await close();
  await app.click('.row');   /* reads */
  await app.on('chapter');
  await app.click('#test');
  await app.on('write');
  await app.wait(400);
  await close();
  await app.fill('#answer', 'After the pause');   /* saves */
  await app.until(async () => (await app.state('run'))?.free === 'After the pause');
  assert.equal(await app.page.evaluate(() => window.isClosed), false);
  app.done();
});

test('an open window lets go of the database when a newer version needs it', async t => {
  const app = await openApp(t);
  await app.on('home');
  const other = await app.context.newPage();
  await other.goto(`${app.site.address}manifest.json`);
  const answer = await other.evaluate(() => new Promise(done => {
    const request = indexedDB.open('reading-check-1', 99);
    request.onblocked = () => done('blocked');
    request.onsuccess = () => { request.result.close(); done('open'); };
  }));
  assert.equal(answer, 'open');
  await app.on('trouble');   /* here the newer version of the app would start */
  assert.match(await app.text(), /A newer version of Recall has saved your data/);
});

/* While window.isFull is true, nothing can be saved */
const canBeFull = () => {
  const { put } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = function putUnlessFull(...args) {
    if (window.isFull) throw new DOMException('full', 'QuotaExceededError');
    return put.apply(this, args);
  };
};
const setFull = (app, isFull) => app.page.evaluate(value => { window.isFull = value; }, isFull);

test('a full device: a form that can’t be saved stays as it is, and can be saved later', async t => {
  const app = await openApp(t, { before: canBeFull });
  await app.page.goto(`${app.site.address}#/add`);
  await app.on('form');
  await app.fill('#title', TITLE);
  await app.fill('#text', PAGES);
  await app.wait(400);
  await setFull(app, true);
  await app.click('#save');
  await app.$('#problem').waitFor();
  assert.match(await app.text('#problem'), /device is full, so your last change was not saved/);
  assert.equal(await app.$('#text').inputValue(), PAGES);
  assert.equal((await app.state('draft-new')).text, PAGES);
  await setFull(app, false);
  await app.click('#problem button');
  assert.ok(!await app.$('#problem').isVisible());
  await app.click('#save');
  await app.on('ask');
  assert.deepEqual([(await app.saved('chapters')).length, (await app.saved('state')).length], [1, 0]);
  assert.ok(app.errors.length && app.errors.every(e => /full/.test(e)));
});

test('a full device: the end of a test is not lost, and counts once', async t => {
  const app = await openApp(t, { before: canBeFull });
  const items = [1, 2, 3].map(k => ({ ch: 'sample', idea: `idea-${k}`, q: 'Q?' })), all = [true, true];
  await app.seed([sampleChapter()], { state: { run: { kind: 'test', chapter: 'sample', title: 'T', items, stage: 'check', i: 2, free: '', answers: ['a', 'b', 'c'], got: [all, all, all], wrong: [] } } });
  await app.page.goto(`${app.site.address}#/test`);
  await app.on('check');
  await setFull(app, true);
  await app.click('#next');
  await app.on('trouble');
  assert.match(await app.text(), /This device is full/);
  assert.deepEqual([(await app.saved('tests')).length, (await app.state('run')).answers], [0, ['a', 'b', 'c']]);
  await app.click('#again');
  await app.on('report');
  assert.deepEqual([(await app.chapter()).ideas.map(x => x.box), (await app.saved('tests')).length, await app.saved('state')], [[1, 1, 1], 1, []]);
});

test('a full device: a round goes on, and the next answer saves what was missed', async t => {
  const app = await openApp(t, { before: canBeFull });
  const chapter = sampleChapter();
  chapter.ideas = [];
  await app.seed([chapter]);
  await app.click('#round');
  await app.on('round');
  const wrongAnswer = async () => { await app.click('#next'); await app.click('#unknown'); };
  await setFull(app, true);
  await wrongAnswer();
  await app.$('#problem').waitFor();
  await setFull(app, false);
  await app.click('#problem button');
  await app.click('#next');
  await wrongAnswer();
  await app.until(async () => (await app.chapter()).facts.filter(f => f.seen).length === 2);
});

test('a full device: a backup that can’t be brought back says so, and changes nothing', async t => {
  const app = await openApp(t, { before: canBeFull, start: '#/settings' });
  await app.on('settings');
  const file = { app: 'recall', v: 2, state: {}, chapters: [{ ...sampleChapter(), changed: '2026-03-09T09:00:00.000Z' }] };
  const load = () => app.page.setInputFiles('#fileIn', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await setFull(app, true);
  await load();
  await app.$('#problem').waitFor();
  assert.match(await app.text('#problem'), /This device is full/);
  assert.ok(!await app.$('#message').isVisible(), 'it no longer says that it is busy');
  assert.equal((await app.saved('chapters')).length, 0);
  await setFull(app, false);
  await load();
  await app.$('#message').filter({ hasText: '1 chapter brought back.' }).waitFor();
  assert.equal((await app.chapter()).facts.length, 4);
});
