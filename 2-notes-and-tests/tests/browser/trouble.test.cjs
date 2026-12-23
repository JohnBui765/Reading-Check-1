/* When something is missing or broken: a plain message and a way on, never an empty page */
const test = require('node:test');
const assert = require('node:assert/strict');
const { addChapter, openApp, sampleChapter } = require('./tools.cjs');
const { startSite } = require('./site.cjs');

async function siteWith(t, changes) {
  const site = await startSite();
  t.after(site.stop);
  for (const [file, edit] of Object.entries(changes)) site.change(file, edit);
  return site;
}

test('a screen whose file is missing says so, and works when the file is back', async t => {
  const site = await siteWith(t, { 'js/screens/settings.js': null });
  const app = await openApp(t, { site });
  await app.click('[aria-label=Settings]');
  await app.on('trouble');
  assert.match(await app.text(), /could not be opened. Check your internet connection[\s\S]*Everything you have saved is safe/);
  await app.click('[aria-label=Back]');
  await app.on('home');
  site.changes.clear();
  await app.click('[aria-label=Settings]');
  await app.on('settings');
});

test('Try again loads the page anew, because some browsers remember that a file failed', async t => {
  const site = await siteWith(t, { 'js/screens/form.js': null });
  const app = await openApp(t, { site });
  await app.click('#add');
  await app.on('trouble');
  site.changes.clear();
  await app.click('#again');
  await app.on('form');
});

test('content that is missing or damaged is named, so the owner can repair it', async t => {
  const cases = [['data/prompt.json', null, /missing: data\/prompt\.json/],
    ['data/fact-types.json', text => text.replace(',', ',,'), /can’t be read: data\/fact-types\.json has a mistake in it/]];
  for (const [file, edit, message] of cases) {
    const site = await siteWith(t, { [file]: edit });
    const app = await openApp(t, { site });
    await app.seed([sampleChapter()]);
    await app.page.goto(`${site.address}#/chapter/sample/ask/all`);
    await app.on('trouble');
    assert.match(await app.text(), message);
  }
});

test('when the app can’t start at all, a message comes instead of an empty page', async t => {
  for (const file of ['js/main.js', 'js/store/db.js', 'js/screens/trouble.js']) {
    const site = await siteWith(t, { [file]: null });
    const app = await openApp(t, { site });
    await app.$('#boot').waitFor({ timeout: 5000 });
    assert.match(await app.text('#boot'), /Recall can’t start[\s\S]*Everything you have saved is safe/, file);
    site.changes.clear();
    await app.click('#bootAgain');
    await app.on('home');
  }
});

test('a mistake in the code shows a message, and the app goes on', async t => {
  const app = await openApp(t);
  await app.on('home');
  await app.page.evaluate(() => document.querySelector('h1').addEventListener('click', () => { throw new Error('a mistake'); }));
  await app.click('h1');
  await app.$('#problem').waitFor();
  assert.match(await app.text('#problem'), /Something went wrong. What you wrote before is saved/);
  await app.click('#problem button');
  await app.click('#add');
  await app.on('form');
});

test('addresses that lead nowhere', async t => {
  const app = await openApp(t);
  await app.on('home');
  for (const [address, screen] of [['nonsense', 'home'], ['test', 'home'], ['round', 'home'], ['chapter/gone42', 'trouble'], ['report/2026-01-01', 'trouble'], ['chapter/%E0%A4%A', 'trouble']]) {
    await app.page.goto(`${app.site.address}#/settings`);
    await app.on('settings');
    await app.page.goto(`${app.site.address}#/${address}`);
    await app.on(screen);
    if (address === 'chapter/gone42') assert.match(await app.text(), /This chapter is no longer on this device/);
  }
  app.done();
});

test('the owner is faster than the app: only the last address counts', async t => {
  const app = await openApp(t);
  await app.on('home');
  /* #/test and #/round lead back to home, because there is nothing to do. By then the owner is somewhere else. */
  await app.page.evaluate(() => { for (const address of ['test', 'round', 'add', 'round', 'settings']) location.hash = `#/${address}`; });
  await app.on('settings');
  await app.wait(300);
  await app.on('settings');
  assert.match(app.page.url(), /#\/settings$/);
  app.done();
});

test('Back always leads up, and the browser’s own buttons work', async t => {
  const app = await openApp(t);
  const id = await addChapter(app);
  await app.page.goto(`${app.site.address}#/`);
  await app.on('home');
  await app.click('.row');
  await app.on('chapter');
  await app.click('text=Edit the pages');
  await app.on('form');
  await app.page.goBack();
  await app.on('chapter');
  await app.page.goForward();
  await app.on('form');
  await app.click('[aria-label=Back]');
  await app.on('chapter');
  await app.click('[aria-label=Back]');
  await app.on('home');
  await app.reopen(`#/chapter/${id}/edit`);   /* opened from a link: there is nothing to go back to, but Back still leads up */
  await app.on('form');
  await app.click('[aria-label=Back]');
  await app.on('chapter');
  await app.click('[aria-label=Back]');
  await app.on('home');
  app.done();
});

test('without JavaScript the page says what it needs', async t => {
  const app = await openApp(t, { javaScriptEnabled: false });
  assert.match(await app.page.locator('body').innerText(), /Recall needs JavaScript/);
});
