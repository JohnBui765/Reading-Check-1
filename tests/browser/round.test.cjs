/* The quick round: facts with options, then by heart, over many days */
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEVICES, FILE, TITLE, addChapter, factNow, openApp, sampleChapter, takeTest } = require('./tools.cjs');

const facts = FILE.facts.slice(0, 4);
const known = (chapter, change) => ({ ...chapter, facts: chapter.facts.map(f => ({ ...f, ...change })) });
const TESTED = { level: 'learnt', seen: 1, box: 1, due: '2026-04-30' };
const tested = (more = {}) => { const c = sampleChapter(more); return { ...c, ideas: c.ideas.map(x => ({ ...x, ...TESTED })) }; };

/* After a right answer the next question, or the end, comes without a tap */
async function goesOn(app, from) {
  await app.skip(1000);
  await app.until(async () => await app.$('#done').count() || await app.text('#ask') !== from);
}
const option = (app, text) => app.$('#options .option').filter({ hasText: text });

for (const device of DEVICES) {
  test(`${device}: a round after the test: right goes on by itself, wrong shows the book and comes back`, async t => {
    const app = await openApp(t, { device });
    const id = await addChapter(app);
    assert.equal(await app.$('#round').count(), 0, 'the facts wait for the test, because they give hints');
    await takeTest(app);
    assert.match(await app.text('.dock'), /Practise 4 facts/);
    await app.click('#round');
    await app.on('round');

    /* step 1: only the question */
    const first = await factNow(app);
    assert.match(await app.text('.bar'), /Towns by the Water[\s\S]*1\/4/);
    for (const text of [first.right, ...first.wrong, first.quote]) assert.ok(!(await app.text()).includes(text), `${text} shows too early`);
    /* step 2: one tap answers. A wrong one shows both, and the sentence from the book. */
    await app.click('#next');
    assert.equal(await app.$('.option').count(), 3);
    const wrong = (await app.$('.option').allInnerTexts()).find(text => text !== first.right);
    await app.click(option(app, wrong));
    assert.match(await app.$('.option.no').innerText(), /Your answer/);
    assert.match(await app.$('.option.yes').innerText(), /Right answer/);
    assert.ok((await app.text('.option.yes')).includes(first.right) && (await app.text('#verdict')).includes(first.quote));
    assert.match(await app.text('#verdict'), /see this one again in a moment/);
    assert.deepEqual((await app.chapter()).facts.filter(f => f.level).map(f => [f.level, f.box, f.due]), [['notyet', 0, '2026-03-11']], 'saved at once');
    await app.click('#next');

    /* the three others are right, and the next question comes without a tap */
    const seen = [first.q];
    for (let i = 0; i < 3; i++) {
      const fact = await factNow(app);
      assert.ok(!seen.includes(fact.q));
      seen.push(fact.q);
      await app.click('#next');
      await app.click(option(app, fact.right));
      assert.equal(await app.$('.option.yes').count(), 1);
      await goesOn(app, fact.q);
    }
    assert.equal(await app.text('#ask'), first.q, 'the missed one is back');
    await app.click('#next');
    await app.click(option(app, first.right));
    await app.$('#done').waitFor();
    const end = await app.text();
    assert.match(end, /3 of 4 right/);
    assert.match(end, /0 of 4 facts by heart. The next ones come back tomorrow/);
    assert.ok(end.includes(first.q) && end.includes(first.right));
    const chapter = await app.chapter();
    assert.deepEqual(chapter.facts.map(f => [f.seen, f.due]), Array(4).fill([1, '2026-03-11']));
    assert.deepEqual(chapter.facts.map(f => f.box).sort(), [0, 1, 1, 1], 'only the first answer counts');
    assert.ok(chapter.ideas.every(x => x.level === 'learnt'), 'the ideas have a result of their own');
    await app.click('#done');
    await app.on('home');
    assert.match(await app.text(), /3 of 3 learnt · 0 of 4 by heart/);
    assert.equal(id, chapter.id);

    /* nothing is ready any more, and practising once more is still possible */
    await app.click('.row');
    await app.on('chapter');
    assert.match(await app.text(), /See the facts\s+Next ones tomorrow/);
    assert.match(await app.text('.dock'), /Practise again/);
    app.done();
  });

  test(`${device}: after a week the options go, and a fact that was said is known by heart`, async t => {
    const app = await openApp(t, { device, isQuick: true }), two = tested();
    two.facts = two.facts.slice(0, 2);
    await app.seed([two]);
    for (const [day, isByHeart] of [['2026-03-10', false], ['2026-03-11', false], ['2026-03-14', false], ['2026-03-21', true]]) {
      await app.day(day);
      await app.reopen();
      await app.on('home');
      assert.match(await app.text('.dock'), /Ready today\s+Practise 2 facts/);
      await app.click('#round');
      await app.on('round');
      for (let i = 0; i < 2; i++) {
        const fact = await factNow(app);
        if (isByHeart) {
          assert.match(await app.text(), /No options this time/);
          await app.click('#next');
          assert.equal(await app.$('.option').count(), 0);
          assert.equal(await app.text('#answer'), fact.right);
          assert.ok((await app.text('#verdict')).includes(fact.quote));
          await app.click(i ? '#knew' : '#missed');
        } else {
          await app.click('#next');
          await app.click(option(app, fact.right));
        }
        await goesOn(app, fact.q);
      }
      if (!isByHeart) await app.$('#done').waitFor();
    }
    /* the one that was forgotten has options again */
    await app.click('#next');
    assert.equal(await app.$('.option').count(), 3);
    await app.click(option(app, (await factNow(app)).right));
    await app.$('#done').waitFor();
    assert.match(await app.text(), /1 of 2 right[\s\S]*1 of 2 facts by heart. The next ones come back tomorrow/);
    assert.deepEqual((await app.chapter()).facts.map(f => `${f.box} ${f.due}`).sort(), ['0 2026-03-22', '4 2026-04-04']);
    await app.click('#done');
    await app.on('home');
    assert.match(await app.text(), /1 of 2 by heart/);
    app.done();
  });

  test(`${device}: the list of facts, by type, keeps new ones secret and can remove one`, async t => {
    const app = await openApp(t, { device });
    const chapter = tested(), asked = { level: 'learnt', seen: 4, box: 4, due: '2026-03-24' };
    chapter.facts = chapter.facts.map((f, i) => (i < 2 ? { ...f, ...asked } : f));
    const other = { ...chapter, id: 'other', title: 'Other', facts: chapter.facts.slice(0, 1).map(f => ({ ...f, type: 'gone' })) };
    await app.seed([other, chapter]);
    await app.page.goto(`${app.site.address}#/chapter/other/facts`);
    await app.on('facts');
    assert.match(await app.text(), /stories\s+who counted/i, 'a fact stays when its type is no longer in data/fact-types.json');
    await app.page.goto(`${app.site.address}#/`);
    await app.on('home');
    await app.$('.row').filter({ hasText: TITLE }).click();
    await app.on('chapter');
    assert.match(await app.text(), /2 of 4\s+facts by heart/);
    await app.click('text=See the facts');
    await app.on('facts');
    const text = await app.text();
    assert.match(text, /people[\s\S]*dates and numbers/i);
    assert.match(text, /2 facts not asked yet/);
    assert.ok(text.includes(facts[0].q) && !text.includes(facts[2].q) && !text.includes(facts[0].right), 'an answer shows when it is opened');
    await app.$('summary').first().click();
    assert.ok((await app.text()).includes(facts[0].right) && (await app.text()).includes(facts[0].quote));
    await app.click('[data-remove="fact-1"]');
    await app.until(async () => !(await app.text()).includes(facts[0].q));
    assert.match(app.said[0], /Remove this fact/);
    assert.deepEqual([(await app.chapter()).facts.length, (await app.saved('study')).find(s => s.id === 'sample').facts.length], [3, 3]);
    app.done();
  });
}

test('a round can be left at any time, and a fact can be removed in it', async t => {
  const app = await openApp(t, { isQuick: true });
  await app.seed([tested()]);
  await app.click('#round');
  await app.on('round');
  const first = await factNow(app);
  await app.click('#next');
  await app.click('#unknown');
  app.agree = false;
  await app.click('#remove');
  assert.deepEqual([app.said, (await app.chapter()).facts.length], [['Remove this fact? It will not be asked again.'], 4]);
  app.agree = true;
  await app.click('#remove');
  await goesOn(app, first.q);
  assert.match(await app.text('.bar'), /1\/3/);
  assert.equal((await app.chapter()).facts.length, 3);
  const second = await factNow(app);
  await app.click('#next');
  await app.click(option(app, second.right));
  await app.click('[aria-label^=Leave]');
  await app.on('home');
  assert.match(await app.text('.dock'), /Practise 2 facts/, 'the answered one is done for today');
  await app.skip(1000);
  await app.wait(50);
  await app.on('home');   /* the next question doesn't come any more */
  app.done();
});

test('a round mixes chapters, names them, and has 12 facts at the most', async t => {
  const app = await openApp(t, { isQuick: true });
  const many = tested({ id: 'many', title: 'Many facts', book: 'Another book' });
  many.facts = Array.from({ length: 11 }, (_, i) => ({ ...many.facts[0], id: `many-${i}`, q: `Question ${i}?`, right: `Right ${i}` }));
  await app.seed([tested(), many]);
  assert.match(await app.text('.dock'), /Practise 12 facts/);
  await app.click('#round');
  await app.on('round');
  const titles = new Set();
  for (let i = 1; i <= 12; i++) {
    assert.match(await app.text('.count'), new RegExp(`^${i}/12$`));
    titles.add(await app.text('.mid'));
    const q = await app.text('#ask');
    await app.click('#next');
    await app.click(option(app, facts.find(f => f.q === q)?.right || q.replace('Question', 'Right').replace('?', '')));
    await goesOn(app, q);
  }
  assert.deepEqual([...titles].sort(), ['Many facts\nAnother book', 'Towns by the Water\nA Reader of Towns']);
  assert.match(await app.text('.dock'), /3 more facts/);
  await app.click('#more');
  await app.until(async () => await app.text('.count') === '1/3');
  app.done();
});

test('each type of fact has a colour of its own, in light and in dark', async t => {
  for (const colorScheme of ['light', 'dark']) {
    const app = await openApp(t, { colorScheme, isQuick: true });
    await app.seed([tested()]);
    await app.click('#round');
    const colours = new Map();
    for (let i = 0; i < 4; i++) {
      await app.on('round');
      await app.skip(350);
      await app.$('.fact-card').evaluate(card => Promise.all(card.getAnimations().map(a => a.finished)));
      const q = await app.text('#ask');
      colours.set(await app.text('#type'), await app.$('.fact-card').evaluate(card => getComputedStyle(card).backgroundColor));
      await app.click('#next');
      await app.click(option(app, facts.find(f => f.q === q).right));
      await goesOn(app, q);
    }
    assert.deepEqual([...colours.keys()].map(x => x.toLowerCase()).sort(), ['dates and numbers', 'people', 'stories', 'words']);
    assert.equal(new Set(colours.values()).size, 4);
    app.done();
  }
});

test('PC: a round with the keyboard alone', async t => {
  const app = await openApp(t, { device: 'PC' });
  const chapter = tested();
  chapter.facts[0] = { ...chapter.facts[0], level: 'learnt', seen: 3, box: 3, due: '2026-03-10' };
  await app.seed([chapter]);
  await app.page.goto(`${app.site.address}#/round/sample`);
  await app.on('round');
  for (let i = 0; i < 4; i++) {
    const fact = await factNow(app), isByHeart = /No options/.test(await app.text());
    await app.press('Enter');
    if (isByHeart) await app.press('Enter');
    else await app.press(String(1 + (await app.$('.option').allInnerTexts()).indexOf(fact.right)));
    await goesOn(app, fact.q);
  }
  assert.match(await app.text(), /4 of 4 right[\s\S]*1 of 4 facts by heart/);
  app.done();
});

test('the end of a round never counts the fact that was just answered', async t => {
  const app = await openApp(t, { isQuick: true });
  const byHeart = { level: 'learnt', seen: 3, box: 3, due: '2026-03-10' };
  await app.seed([known(tested(), byHeart), { ...known(tested(), byHeart), id: 'other', title: 'Other' }]);
  await app.page.evaluate(() => {   /* a slow phone: the database has 40 more things to do before each save is finished */
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function slowPut(...args) {
      let left = 40;
      const work = () => { if (left--) this.count().onsuccess = work; };
      work();
      return put.apply(this, args);
    };
  });
  await app.page.goto(`${app.site.address}#/round/sample`);
  await app.on('round');
  for (let i = 0; i < 4; i++) { await app.click('#next'); await app.click('#knew'); }
  await app.$('#done').waitFor();
  assert.match(await app.text('.dock'), /Done\s+4 more facts/);
  app.done();
});

test('a chapter can be practised again when nothing is due, and that moves nothing', async t => {
  const app = await openApp(t, { isQuick: true });
  const later = { level: 'learnt', seen: 2, box: 2, due: '2026-03-13' };
  await app.seed([known(tested(), later)]);
  assert.match(await app.text('.dock'), /Next check in 3 days\s+Add a chapter/);
  await app.click('.row');
  await app.on('chapter');
  await app.click('#round');
  await app.on('round');
  const fact = await factNow(app);
  await app.click('#next');
  await app.click(option(app, fact.right));
  await goesOn(app, fact.q);
  const { facts: saved } = await app.chapter();
  assert.deepEqual(saved.map(f => [f.box, f.due]), Array(4).fill([2, '2026-03-13']));
  app.done();
});
