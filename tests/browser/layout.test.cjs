/* How every screen looks and works, measured: nothing sticks out, everything is big enough to tap, has a name, and can be read.
   At three widths, in light and in dark. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { FILE, openApp, sampleChapter } = require('./tools.cjs');

/* Runs in the page. Returns what is wrong with the screen as it is now. */
function inspect(colorScheme) {
  const problems = [], tell = (what, element) => problems.push(`${what}: <${element.tagName.toLowerCase()} id="${element.id}" class="${element.className}"> ${(element.innerText || '').slice(0, 40)}`);
  const isSeen = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('.hide') && el.getBoundingClientRect().width > 0;
  const app = document.getElementById('app'), all = [...app.querySelectorAll('*')].filter(isSeen);

  /* ---------- nothing sticks out ---------- */
  for (const part of [document.documentElement, ...app.querySelectorAll('.bar, .body, .dock')]) {
    if (part.scrollWidth > part.clientWidth) tell('can be moved sideways', part);
  }
  for (const el of all) {
    const { left, right } = el.getBoundingClientRect();
    if (left < -0.5 || right > innerWidth + 0.5) tell('sticks out', el);
  }
  const dock = app.querySelector('.dock');
  if (dock && Math.abs(dock.getBoundingClientRect().bottom - innerHeight) > 1) tell('is not at the bottom', dock);

  /* ---------- everything to tap: big enough, not covered, with a name ---------- */
  const body = app.querySelector('.body').getBoundingClientRect();
  for (const el of all.filter(x => x.matches('a[href], button, summary, textarea, input, label.row'))) {
    const label = el.closest('label.row') || el, { left, top, width, height } = label.getBoundingClientRect();
    if (width < 43.5 || height < 43.5) tell(`is only ${Math.round(width)} × ${Math.round(height)}`, el);
    const x = left + width / 2, y = top + height / 2, isInBody = Boolean(el.closest('.body'));
    if (!el.disabled && y > 0 && y < innerHeight && (!isInBody || (y > body.top && y < body.bottom))) {
      const there = document.elementFromPoint(x, y);
      if (!label.contains(there)) tell('is covered', el);
    }
    const named = el.getAttribute('aria-labelledby') || el.id;
    const name = el.getAttribute('aria-label') || el.innerText || el.closest('label')?.innerText
      || document.getElementById(named)?.innerText || document.querySelector(`label[for="${el.id}"]`)?.innerText;
    if (!name?.trim()) tell('has no name', el);
  }
  if (all.filter(el => el.matches('h1')).length !== 1) problems.push('there must be one h1');

  /* ---------- everything can be read ---------- */
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = colour => {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = colour;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a));
  const behind = el => (el ? over(rgba(getComputedStyle(el).backgroundColor), behind(el.parentElement)) : [255, 255, 255]);
  const light = rgb => {
    const [r, g, b] = rgb.map(c => c / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ground = light(behind(document.body));
  if (colorScheme === 'dark' ? ground > 0.02 : ground < 0.8) problems.push(`the page is not ${colorScheme}`);
  const opacityOf = el => (el ? getComputedStyle(el).opacity * opacityOf(el.parentElement) : 1);
  function check(el, style, what) {
    const ground = behind(el), [r, g, b0, alpha] = rgba(style.color);
    const [a, b] = [light(over([r, g, b0, alpha * opacityOf(el)], ground)), light(ground)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05), size = parseFloat(style.fontSize);
    const isLarge = size >= 24 || (size >= 18.66 && style.fontWeight >= 700);
    if (ratio < (isLarge ? 3 : 4.5)) tell(`${what} has contrast ${ratio.toFixed(2)}`, el);
  }
  for (const el of all) {
    const hasText = [...el.childNodes].some(node => node.nodeType === 3 && node.data.trim());
    if (hasText && !el.closest(':disabled, [aria-hidden=true]')) check(el, getComputedStyle(el), 'text');
    if (el.placeholder && !el.value) check(el, getComputedStyle(el, '::placeholder'), 'placeholder');
  }
  return problems;
}

const WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
const LONG = `A chapter with a rather long name that never seems to come to an end, and ${WORD}`;
const LEVELS = ['learnt', 'partly', 'notyet'];
/* The same data with a word that is wider than any phone in front of every text. "0" is the first text of a list, and what
   has no space is an id. */
const TEXTS = /^(book|idea|quote|q|right|why|note|answer|free|picked|0)$/;
const withLongWords = data => JSON.parse(JSON.stringify(data), (name, value) => (TEXTS.test(name) && / /.test(value) && typeof value === 'string' ? `${WORD} ${value}` : value));

/* A library in which every screen has something to show */
function library() {
  const tested = sampleChapter({ title: LONG, notes: ['A note about the pages.'] });
  tested.ideas = tested.ideas.map((x, i) => ({ ...x, level: LEVELS[i], seen: 1, box: 1, due: '2026-03-10', quoteOk: i !== 1, note: 'Newer research says more.' }));
  tested.facts = tested.facts.map((x, i) => ({ ...x, level: i ? 'learnt' : null, seen: i, box: i + 1, due: i ? '2026-03-10' : null }));
  const results = tested.ideas.map((x, i) => ({
    ch: 'sample', idea: x.id, text: x.idea, points: x.points, quote: x.quote, note: x.note, q: x.ask[0], answer: 'My words', got: [true, i === 0], wrong: false,
    choice: { q: x.choice.q, right: x.choice.right, why: x.choice.why, picked: x.choice.wrong[0] }, level: ['learnt', 'partly', 'wrong'][i]
  }));
  tested.tests = [{ at: '2026-03-09T09:00:00.000Z', kind: 'test', free: 'Everything I knew', results }];
  const empty = { id: 'empty1', book: '', title: 'No questions yet', text: '', added: '2026-03-02T09:00:00.000Z', ideas: [], facts: [], tests: [] };
  return withLongWords([tested, sampleChapter({ id: 'fresh1', title: 'Fresh', added: '2026-03-03T09:00:00.000Z' }), empty]);
}
const run = () => withLongWords({
  kind: 'test', chapter: 'sample', title: LONG, items: [1, 2, 3].map(k => ({ ch: 'sample', idea: `idea-${k}`, q: FILE.questions[k - 1].ask[0] })), i: 1, stage: 'ask',
  free: 'All I know', answers: ['One', '', ''], got: [[], [], []], wrong: [], choices: FILE.choices.map(c => ({ q: c.q, options: [c.right, ...c.wrong], right: c.right, why: c.why, picked: null }))
});

for (const [width, height] of [[320, 568], [375, 812], [1366, 768]]) {
  test(`${width} × ${height}: every screen fits, can be tapped and can be read, in light and dark`, async t => {
    const app = await openApp(t, { device: width > 1000 ? 'PC' : 'iPhone', viewport: { width, height }, isQuick: true });
    const { page } = app, problems = [];
    async function look(name) {
      await app.skip(400);
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
        problems.push(...(await page.evaluate(inspect, colorScheme)).map(p => `${name}, ${colorScheme}: ${p}`));
      }
    }
    const open = async (address, name, title = name) => {
      await page.goto(`${app.site.address}#/${address}`);
      await app.on(name);
      await look(title);
    };
    await app.on('home');
    await look('home without chapters');
    await app.seed(library(), { state: { run: run(), 'draft-sample': { book: 'B', title: '', text: 'It stops in the' } } });
    await look('home');
    await open('add', 'form');
    await open('chapter/sample/edit', 'form', 'form with a draft');
    await open('chapter/empty1/ask/all', 'ask');
    await page.evaluate(() => { document.getElementById('replyBox').hidden = false; });
    await app.fill('#reply', 'nothing');
    await app.click('#use');
    await app.$('#message').waitFor();
    await look('ask with a message');
    for (const id of ['sample', 'fresh1', 'empty1']) await open(`chapter/${id}`, 'chapter', `chapter ${id}`);
    await open('chapter/sample/facts', 'facts');
    await app.$('summary').last().click();
    await look('facts, one open');
    await open('report/2026-03-09T09:00:00.000Z', 'report');
    await open('settings', 'settings');
    await open('chapter/gone42', 'trouble');

    await open('test', 'write');
    await app.fill('#answer', 'x');
    await app.click('#next');
    await app.click('#skip');
    await app.on('choose');
    await look('choose');
    await app.click('.option >> nth=1');
    await app.click('#next');
    await look('choose, checked');
    for (let i = 0; i < 2; i++) { await app.click('#next'); await app.click('#unknown'); }
    await app.click('#next');
    await app.on('check');
    await app.click('#points label >> nth=0');
    await look('check');

    await open('round/fresh1', 'round');
    const hues = await page.evaluate(async () => (await (await fetch('./data/fact-types.json')).json()).map(type => type.hue));
    for (const hue of hues) {
      await app.$('.fact-card').evaluate((card, value) => card.style.setProperty('--hue', value), hue);
      await look(`round, hue ${hue}`);
    }
    await app.click('#next');
    await look('round, options');
    await app.click('#unknown');
    await look('round, missed');
    await page.evaluate(() => { for (const bar of ['update', 'problem']) document.getElementById(bar).hidden = false; });
    await look('both bars');
    assert.deepEqual([...new Set(problems)], []);
    app.done();
  });
}

test('VoiceOver hears where it is: the focus goes to the new heading or question', async t => {
  const app = await openApp(t);
  await app.seed(library());
  const focused = () => app.page.evaluate(() => `${document.activeElement.tagName} ${document.activeElement.innerText}`);
  await app.click('[aria-label=Settings]');
  await app.on('settings');
  assert.equal(await focused(), 'H1 Settings');
  await app.page.goto(`${app.site.address}#/round/fresh1`);
  await app.on('round');
  assert.equal(await focused(), `H2 ${await app.text('#ask')}`);
  assert.equal(await app.page.title(), 'Quick round · Recall');
  app.done();
});

/* Runs in the page. What the Tab key can reach without showing where it is. */
function withoutFocusRing() {
  const looks = el => [el, el.closest('.row')].filter(Boolean).map(getComputedStyle)
    .map(({ outlineStyle, outlineWidth, borderColor }) => `${outlineStyle !== 'none' && outlineWidth} ${borderColor}`).join();
  const wrong = [];
  for (const el of document.querySelectorAll('#app :is(a, button, summary, input, textarea):not(:disabled)')) {
    if (!el.checkVisibility()) continue;
    document.activeElement.blur();
    const before = looks(el);
    el.focus();
    if (looks(el) === before) wrong.push(el.outerHTML.slice(0, 80));
  }
  return wrong;
}

test('the Tab key shows where it is, and nothing moves for people who switched movement off', async t => {
  const app = await openApp(t, { device: 'PC' });
  await app.seed(library(), { state: { run: { ...run(), stage: 'choose' } } });
  const moves = () => app.page.evaluate(() => [...document.querySelectorAll('*')].filter(el => parseFloat(getComputedStyle(el).transitionDuration) > 0).length);
  for (const [address, name] of [['', 'home'], ['add', 'form'], ['chapter/sample', 'chapter'], ['chapter/sample/facts', 'facts'], ['settings', 'settings'], ['test', 'choose'], ['round/fresh1', 'round']]) {
    await app.page.goto(`${app.site.address}#/${address}`);
    await app.on(name);
    if (name === 'round') await app.click('#next');
    await app.press('Tab');   /* from now on the browser knows that the keyboard is used */
    assert.deepEqual(await app.page.evaluate(withoutFocusRing), [], name);
    assert.equal(await moves(), 0, name);
  }
  await app.page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.ok(await moves() > 0);
  app.done();
});

test('the size of the screen follows the keyboard of a phone', async t => {
  const app = await openApp(t);
  await app.click('#add');
  await app.on('form');
  await app.page.evaluate(() => {   /* what an iPhone reports when its keyboard opens */
    Object.defineProperty(window.visualViewport, 'height', { value: 400, configurable: true });
    Object.defineProperty(window.visualViewport, 'offsetTop', { value: 30, configurable: true });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await app.until(async () => (await app.$('.dock').boundingBox()).y < 430);
  const dock = await app.$('.dock').boundingBox(), bar = await app.$('.bar').boundingBox();
  assert.deepEqual([Math.round(dock.y + dock.height), Math.round(bar.y)], [430, 30], 'the bar and the main button stay in sight');
  app.done();
});

test('PC: a long page scrolls with the keyboard at once, and the text fields keep their keys', async t => {
  const app = await openApp(t, { device: 'PC', viewport: { width: 1366, height: 400 } });
  await app.seed(library());
  await app.page.goto(`${app.site.address}#/report/2026-03-09T09:00:00.000Z`);
  await app.on('report');
  const scrolled = () => app.$('.body').evaluate(body => Math.round(body.scrollTop));
  await app.press('PageDown');
  assert.ok(await scrolled() > 100);
  await app.press('ArrowUp');
  const before = await scrolled();
  await app.press('End');
  assert.ok(await scrolled() > before);
  await app.press('Home');
  assert.equal(await scrolled(), 0);
  await app.page.goto(`${app.site.address}#/add`);
  await app.on('form');
  await app.$('#title').click();
  await app.page.keyboard.type('Two words');
  assert.equal(await app.$('#title').inputValue(), 'Two words');
  app.done();
});
