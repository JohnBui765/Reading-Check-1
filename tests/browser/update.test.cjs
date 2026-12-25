/* New releases: nothing changes before the owner says so, and nothing is lost */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startSite } = require('./site.cjs');
const { DEVICES, addChapter, openApp } = require('./tools.cjs');

const VERSION = /const VERSION = (\d+);/;
const NEW = 'Recall, a newer one';

/* Puts a new release on the site: one more in sw.js, and another title on home */
function release(site, title = NEW) {
  site.change('sw.js', text => text.replace(VERSION, (_, n) => `const VERSION = ${Number(n) + 1};`));
  site.change('js/screens/home.js', text => text.replace(/title: '[^']+'/, `title: '${title}'`));
  return Number(VERSION.exec(site.changes.get('sw.js'))[1]);
}
/* The app looks for a new release when it comes back to the front */
const comeBack = app => app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const title = app => app.page.locator('#home h1').innerText();
const names = app => app.page.evaluate(async () => (await caches.keys()).sort()).catch(() => []);   /* none while the page reloads */
const barIsThere = (app, isIt = true) => app.until(async () => await app.$('#update').isVisible() === isIt);

for (const device of DEVICES) {
  test(`${device}: "Update ready" waits for the owner, also after closing the app, and Update loses nothing`, async t => {
    const app = await openApp(t, { device });
    await addChapter(app);
    await app.isInstalled();
    await app.page.goto(`${app.site.address}#/`);
    const now = release(app.site), before = now - 1;
    await comeBack(app);
    await barIsThere(app);
    assert.match(await app.text('#update'), /Update ready/);
    assert.equal(await title(app), 'Recall');
    await app.click('#updateLater');
    await barIsThere(app, false);

    await app.reopen();   /* no window was open for a moment: the old version still runs, and it asks again */
    await app.on('home');
    assert.equal(await title(app), 'Recall');
    await barIsThere(app);
    await app.page.reload();
    await app.on('home');
    assert.equal(await title(app), 'Recall');
    await barIsThere(app);

    await app.page.goto(`${app.site.address}#/add`);
    await app.on('form');
    await app.fill('#title', 'Half a title');
    assert.ok(await app.$('#update').isVisible(), 'the bar stands on every screen');
    await app.click('#updateNow');
    await app.until(async () => (await names(app)).includes(`reading-check-1-v${now}`) && !(await names(app)).includes(`reading-check-1-v${before}`));
    await app.until(async () => await app.$('#title').inputValue().catch(() => '') === 'Half a title');
    await barIsThere(app, false);
    await app.click('[aria-label=Back]');
    await app.on('home');
    assert.equal(await title(app), NEW);
    assert.equal((await app.saved('chapters')).length, 1);
    await app.click('[aria-label=Settings]');
    await app.on('settings');
    assert.ok((await app.text()).includes(String(now)));

    /* the content that was used came along, so it works without internet */
    assert.deepEqual(await names(app), [`reading-check-1-v${now}`, `reading-check-1-v${now}-data`]);
    await app.goOffline();
    await app.reopen();
    await app.on('home');
    await app.click('.row');
    await app.click('text=Get new questions');
    await app.on('ask');
    app.done();
  });
}

test('an update chosen in one window reaches the other one', async t => {
  const app = await openApp(t);
  await app.isInstalled();
  const first = app.page, second = await app.open();
  release(app.site);
  await comeBack(app);
  await barIsThere(app);
  await app.click('#updateNow');
  for (const page of [first, second]) await app.until(async () => await page.locator('#home h1').innerText().catch(() => '') === NEW);
  app.done();
});

test('two releases while the app was away: one Update brings the newest', async t => {
  const app = await openApp(t);
  await app.isInstalled();
  release(app.site, 'Never seen');
  await comeBack(app);
  await barIsThere(app);
  const now = release(app.site);
  await app.reopen();
  await barIsThere(app);
  await app.until(async () => (await names(app)).includes(`reading-check-1-v${now}`));
  await app.until(() => app.page.evaluate(v => document.getElementById('update').dataset.newest === String(v), now));
  assert.equal(await title(app), 'Recall');
  await app.click('#updateNow');
  await app.until(async () => await title(app).catch(() => '') === NEW);
  assert.deepEqual(await names(app), [`reading-check-1-v${now}`]);
  app.done();
});

test('a release with a file missing is left alone: the old version goes on, and the next release arrives', async t => {
  const app = await openApp(t);
  await app.isInstalled();
  const old = await names(app);
  release(app.site);
  app.site.change('js/screens/facts.js', null);
  await comeBack(app);
  await app.until(() => app.site.asked.filter(file => file === 'js/screens/facts.js').length > 1);
  await app.wait(300);
  assert.ok(!await app.$('#update').isVisible());
  assert.deepEqual(await names(app), old, 'no half-saved version stays behind');
  await app.reopen();
  await app.on('home');
  assert.equal(await title(app), 'Recall');
  app.site.changes.delete('js/screens/facts.js');
  await comeBack(app);
  await barIsThere(app);
  await app.click('#updateNow');
  await app.until(async () => await title(app).catch(() => '') === NEW);
});

test('a new release never gets old files that the browser has kept', async t => {
  const app = await openApp(t, { keepsFiles: true });
  await app.isInstalled();
  await app.reopen('#/settings');
  release(app.site);
  await comeBack(app);
  await barIsThere(app);
  await app.click('#updateNow');
  await app.until(async () => /Version\s+\d/.test(await app.text('#settings').catch(() => '')) && !await app.$('#update').isVisible());
  await app.click('[aria-label=Back]');
  await app.on('home');
  assert.equal(await title(app), NEW);
});

test('changed content comes with the new release, not before, and the text recognition stays', async t => {
  const app = await openApp(t);
  await addChapter(app);
  await app.isInstalled();
  const ocr = './lib/tesseract/worker.min.js', load = () => app.page.evaluate(async file => (await (await fetch(file)).text()).length, ocr);
  await load();
  await app.until(async () => (await names(app)).filter(name => /-data$|-ocr-/.test(name)).length === 2);
  app.site.change('data/fact-types.json', text => text.replace('"People"', '"Persons"'));
  const now = release(app.site);
  await comeBack(app);
  await barIsThere(app);
  const typeName = () => app.page.evaluate(async () => (await (await fetch('./data/fact-types.json')).json())[0].name);
  assert.equal(await typeName(), 'People');
  await app.click('#updateNow');
  await app.until(() => app.page.evaluate(async () => (await import('./js/update.js')).version).then(version => version === now, () => false));
  assert.equal(await typeName(), 'Persons');
  await app.goOffline();
  assert.ok(await load() > 1000, 'the 7 MB are not needed again');
  app.done();
});

/* What mattered in version 2: its own cache, an app that only knows the word "skipWaiting", and no answer to other messages */
const OLD_PAGE = '<!DOCTYPE html><title>Old</title><h1>Version 2</h1><script>navigator.serviceWorker.register("./sw.js")</script>';
const OLD_WORKER = `
  const CACHE = 'reading-check-1-recall-v2';
  self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(['./', './index.html']))));
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  self.addEventListener('message', event => { if (event.data === 'skipWaiting') self.skipWaiting(); });
  self.addEventListener('fetch', event => event.respondWith(caches.match(event.request, { cacheName: CACHE }).then(saved => saved || fetch(event.request))));`;

test('from version 2: every open window moves to the new version, because the old one can’t save any more', async t => {
  const site = await startSite();
  t.after(site.stop);
  site.change('index.html', () => OLD_PAGE);
  site.change('sw.js', () => OLD_WORKER);
  const app = await openApp(t, { site }), first = app.page;
  await app.isInstalled();
  const second = await app.open();
  assert.equal(await second.locator('h1').innerText(), 'Version 2');
  site.changes.clear();
  await second.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    while (!registration.waiting) await new Promise(resolve => { setTimeout(resolve, 50); });
    registration.waiting.postMessage('skipWaiting');
  });
  for (const page of [first, second]) await page.waitForSelector('#app > #home');
  assert.ok((await names(app)).every(name => /^reading-check-1-v\d+(-data)?$/.test(name)), 'the old cache is gone');
  app.done();
});
