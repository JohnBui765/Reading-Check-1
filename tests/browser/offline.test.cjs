/* Without internet: everything that is on the device works */
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEVICES, PAGES, addChapter, factNow, fileFor, openApp, takeTest } = require('./tools.cjs');

const cacheNames = app => app.page.evaluate(() => caches.keys());

for (const device of DEVICES) {
  test(`${device}: after one visit the whole app works without internet, also screens that were never opened`, async t => {
    const app = await openApp(t, { device, isQuick: true });
    const id = await addChapter(app);   /* this uses data/prompt.json, perhaps before the service worker was ready */
    await app.isInstalled();
    await app.until(() => app.page.evaluate(async () => Boolean(await caches.match('./data/prompt.json')) && Boolean(await caches.match('./data/fact-types.json'))));
    await app.goOffline();
    app.site.asked.length = 0;
    await app.reopen();
    await app.on('home');
    await app.click('.row');
    await app.on('chapter');
    await takeTest(app);
    await app.click('#round');
    await app.on('round');
    const fact = await factNow(app);
    await app.click('#next');
    await app.click(app.$('.option').filter({ hasText: fact.right }));
    for (const [address, name] of [['settings', 'settings'], ['add', 'form'], [`chapter/${id}/facts`, 'facts'], [`chapter/${id}/ask/facts`, 'ask']]) {
      await app.page.goto(`${app.site.address}#/${address}`);
      await app.on(name);
    }
    await app.page.reload();
    await app.on('ask');
    await app.page.goto(`${app.site.address}an/address/nobody/knows`);   /* an old bookmark: the app opens */
    await app.on('home');
    assert.deepEqual(app.site.asked, []);
  });
}

test('content that was never used says that it needs the internet, and works when that is back', async t => {
  const app = await openApp(t);
  await app.page.goto(`${app.site.address}#/add`);
  await app.isInstalled();
  await app.on('form');
  await app.goOffline();
  await app.fill('#title', 'Written on a train');
  await app.click('#save');
  await app.on('trouble');
  assert.match(await app.text(), /needs the internet the first time you open it[\s\S]*Everything you have saved is safe/);
  await app.click('[aria-label=Back]');
  await app.on('home');
  await app.click('.row');
  await app.on('chapter');
  await app.goOffline(false);
  await app.click('#get');
  await app.on('ask');
  assert.equal((await app.saved('chapters')).length, 1);
});

test('screenshots can be read without internet when it was done once before', async t => {
  const app = await openApp(t);
  const picture = await app.context.newPage();
  await picture.setViewportSize({ width: 900, height: 700 });
  await picture.setContent(`<body style="margin:40px;font:34px/1.5 Georgia;background:#fff">${PAGES.split('. ').slice(0, 2).join('. ')}.</body>`);
  const buffer = await picture.screenshot();
  await picture.close();
  await app.isInstalled();
  const read = async () => {
    await app.page.goto(`${app.site.address}#/add`);
    await app.on('form');
    await app.page.setInputFiles('#shotsIn', { name: 'page.png', mimeType: 'image/png', buffer });
    await app.until(async () => (await app.$('#text').inputValue()).length > 100 || await app.$('#shotsMsg').isVisible(), 60);
    return app.$('#text').inputValue();
  };
  await app.goOffline();
  assert.equal(await read(), '');
  assert.match(await app.text('#shotsMsg'), /needs the internet the first time/);
  await app.goOffline(false);
  const text = await read();
  assert.ok(text.length > 100);
  await app.until(async () => (await cacheNames(app)).includes('reading-check-1-ocr-7.0.0'));
  await app.fill('#text', '');
  await app.wait(400);
  await app.goOffline();
  await app.reopen();
  assert.equal(await read(), text);
});

test('the app opens only its own caches, and other apps on the site keep theirs', async t => {
  const app = await openApp(t);
  const others = ['arithmetic-training-1-drill-v25', 'english-practice-1-abc', 'reading-check-10-v1'];
  await app.page.evaluate(names => Promise.all(names.map(async name => {
    await (await caches.open(name)).put('./index.html', new Response('belongs to another app'));
    await (await caches.open(name)).put('./js/screens/settings.js', new Response('belongs to another app'));
  })), others);
  await app.isInstalled();
  await app.reopen('#/settings');
  await app.on('settings');
  const names = await cacheNames(app);
  assert.ok(others.every(name => names.includes(name)));
  assert.ok(names.filter(name => !others.includes(name)).every(name => name.startsWith('reading-check-1-')));
  app.done();
});

test('a file for the chapter can come in without internet', async t => {
  const app = await openApp(t);
  await app.page.goto(`${app.site.address}#/add`);
  await app.on('form');
  await app.fill('#title', 'T');
  await app.click('#save');
  await app.on('ask');
  await app.isInstalled();
  await app.goOffline();
  await app.page.setInputFiles('#fileIn', fileFor(app.page.url().match(/chapter\/(\w+)/)[1]));
  await app.on('chapter');
  assert.match(await app.text(), /3 ideas and 5 facts are ready/);   /* without pages, no fact can be proven wrong */
});
