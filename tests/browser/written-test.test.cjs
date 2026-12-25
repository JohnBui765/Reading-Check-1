/* The written test: writing, multiple choice, checking, the report, and the reviews on later days */
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEVICES, FILE, addChapter, openApp, sampleChapter, takeTest } = require('./tools.cjs');

const { answers, choices } = FILE;
const asks = FILE.questions.map(q => q.ask);
const FIRST = 'Boats made towns bigger & <i>richer</i>.';
const CHEAP = 'Boats were cheap, so food came from far away.';

for (const device of DEVICES) {
  test(`${device}: a whole test, left and continued at every part`, async t => {
    const app = await openApp(t, { device });
    await addChapter(app);
    await app.click('#test');
    await app.on('write');
    assert.match(await app.text('#ask'), /worth keeping/, 'the first question gives no hints');
    assert.ok(await app.$('#next').isDisabled());
    await app.fill('#answer', FIRST);
    await app.click('#next');
    assert.equal(await app.text('#ask'), asks[0][0]);
    assert.equal(await app.$('#answer').inputValue(), '');
    await app.fill('#answer', CHEAP);

    await app.reopen();   /* closed in the middle of an answer */
    await app.on('home');
    assert.match(await app.text(), /Question 1 of 3/);
    await app.$('.row').first().click();
    await app.on('write');
    assert.equal(await app.$('#answer').inputValue(), CHEAP);
    await app.click('#next');
    await app.click('#skip');
    assert.equal(await app.text('#ask'), asks[2][0]);
    await app.fill('#answer', 'They depended on one route. It never changed.');
    await app.click('#next');

    /* multiple choice */
    const option = text => app.$('.option').filter({ hasText: text });
    const marks = () => app.$('.yes, .no').count();
    await app.on('choose');
    assert.ok((await app.text()).includes(choices[0].q) && !(await app.text()).includes(choices[0].why));
    assert.deepEqual([await app.$('.option').count(), await marks(), await app.$('#next').isDisabled()], [3, 0, true]);
    await option(choices[0].wrong[0]).click();
    await option(choices[0].right).click();
    assert.equal(await marks(), 0, 'the choice can change until the check');
    await app.click('#next');
    assert.match(await app.text('#verdict'), /you are right/i);
    assert.ok((await app.text('#verdict')).includes(choices[0].why));
    await app.click('#next');
    await app.click('#unknown');
    assert.match(await app.text('#verdict'), /the answer/i);
    assert.match(await option(choices[1].right).innerText(), /right answer/i);
    await app.click('#next');
    await option(choices[2].wrong[1]).click();
    await app.click('#next');
    assert.equal(await marks(), 2);
    assert.match(await option(choices[2].wrong[1]).innerText(), /your answer/i);
    await app.reopen();
    assert.match(await app.text(), /Multiple choice 3 of 3/);
    await app.$('.row').first().click();
    await app.on('choose');
    assert.deepEqual([await marks(), await app.$('.option input:not(:disabled)').count()], [2, 0], 'what is checked stays checked');
    await app.click('#next');

    /* the check */
    await app.on('check');
    const text = await app.text();
    for (const part of [asks[0][0], CHEAP, answers[0].idea, ...answers[0].points, answers[0].quote, '<i>richer</i>']) assert.ok(text.includes(part), part);
    assert.equal(await app.text('#next'), 'I wrote none of these');
    await app.$('#points label').nth(0).click();
    await app.$('#points label').nth(1).click();
    assert.equal(await app.text('#next'), 'Next');
    await app.click('#next');
    assert.equal(await app.text('#said'), 'Nothing');
    await app.click('#next');
    await app.$('#points label').nth(0).click();
    await app.$('label', { has: app.page.locator('#wrong') }).last().click();
    await app.reopen();
    assert.match(await app.text(), /Checking 3 of 3/);
    await app.$('.row').first().click();
    await app.on('check');
    assert.deepEqual([await app.$('#points input').nth(0).isChecked(), await app.$('#wrong').isChecked()], [true, true]);
    assert.equal(await app.text('#next'), 'See what I’ve learnt');
    await app.click('#next');

    /* the report */
    await app.on('report');
    const report = await app.text();
    assert.match(report, /1 of 3 ideas learnt/);
    assert.match(report, /Multiple choice: 1 of 3 right/);
    for (const part of [CHEAP, choices[1].q, choices[2].wrong[1], choices[2].right]) assert.ok(report.includes(part), part);
    assert.ok(!report.includes(choices[0].q), 'a right choice says nothing new');
    assert.match(report, /learnt[\s\S]*not learnt yet[\s\S]*misunderstood/i);
    assert.match(report, /Next check tomorrow/);
    assert.equal(await app.state('run'), undefined, 'the unfinished test is gone');
    const { ideas } = await app.chapter(), [saved] = await app.saved('tests');
    assert.deepEqual(ideas.map(x => [x.level, x.due]), [['learnt', '2026-03-11'], ['notyet', '2026-03-11'], ['wrong', '2026-03-11']]);
    assert.deepEqual([saved.free, saved.results.length], [FIRST, 3]);

    await app.click('#done');
    await app.on('home');
    assert.match(await app.text(), /1 of 3 learnt/);
    await app.click('.row');
    await app.on('chapter');
    assert.match(await app.text(), /1 of 3\s+ideas learnt/);
    assert.ok((await app.text()).includes(answers[1].idea));
    await app.click('text=10 Mar 2026');
    await app.on('report');
    assert.match(await app.text(), /1 of 3 ideas learnt/);
    await app.click('[aria-label=Back]');
    await app.on('chapter');
    app.done();
  });

  test(`${device}: a review on the next days asks in other words, and what is learnt waits longer`, async t => {
    const app = await openApp(t, { device });
    await addChapter(app);
    await takeTest(app);
    assert.match(await app.text(), /3 of 3 ideas learnt/);
    await app.day('2026-03-11');
    await app.reopen();
    await app.on('home');
    assert.match(await app.text('.dock'), /ready today[\s\S]*check 3 ideas[\s\S]*4 facts/i);
    await app.click('#review');
    await app.on('write');
    for (let i = 0; i < 3; i++) {
      const q = await app.text('#ask');
      assert.ok(asks.some(a => a[1] === q), `the second wording, not ${q}`);
      assert.match(await app.text('.bar'), /Towns by the Water\s+A Reader of Towns/);
      await app.fill('#answer', 'My words');
      await app.click('#next');
    }
    await app.on('check');   /* a review goes from writing straight to checking */
    for (const ticks of [2, 1, 0]) {
      for (let k = 0; k < ticks; k++) await app.$('#points label').nth(k).click();
      await app.click('#next');
    }
    await app.on('report');
    assert.match(await app.text(), /1 of 3 ideas learnt[\s\S]*partly learnt[\s\S]*missing:/i);
    assert.deepEqual((await app.chapter()).ideas.map(x => x.box).sort(), [0, 1, 2]);
    await app.click('#done');
    await app.on('home');
    assert.ok(!(await app.$('#review').count()), 'nothing more to check today');
    app.done();
  });
}

test('an idea that is not a key idea can be removed during the check', async t => {
  const app = await openApp(t);
  const items = [1, 2, 3].map(k => ({ ch: 'sample', idea: `idea-${k}`, q: 'Q?' }));
  await app.seed([sampleChapter()], { state: { run: { kind: 'test', chapter: 'sample', title: 'T', items, stage: 'check', i: 1, free: '', answers: ['a', 'b', 'c'], got: [[true, true], [], []], wrong: [] } } });
  await app.page.goto(`${app.site.address}#/test`);
  await app.on('check');
  assert.ok((await app.text()).includes(answers[1].idea));
  app.agree = false;
  await app.click('#drop');
  assert.deepEqual([app.said, (await app.chapter()).ideas.length], [['Remove this idea? It will not be asked again.'], 3]);
  app.agree = true;
  await app.click('#drop');
  await app.$('#idea').filter({ hasText: answers[2].idea }).waitFor();
  await app.click('#next');
  await app.on('report');
  assert.match(await app.text(), /1 of 2 ideas learnt/);
  assert.deepEqual((await app.saved('study'))[0].ideas.map(x => x.id), ['idea-1', 'idea-3']);
  app.done();
});

test('questions that have nothing to show are passed over: no multiple choice, or an idea that has gone', async t => {
  const app = await openApp(t), chapter = sampleChapter();
  for (const k of [0, 2]) chapter.ideas[k].choice = null;
  await app.seed([chapter]);
  await app.page.goto(`${app.site.address}#/chapter/sample`);
  await app.click('#test');
  await app.on('write');
  for (let i = 0; i < 4; i++) await app.click('#skip');
  await app.on('choose');
  assert.match(await app.text('#askN'), /choice 1 of 1/i);
  assert.equal(await app.text('#ask'), choices[1].q);
  await app.click('#unknown');
  await app.click('#next');
  await app.on('check');
  chapter.ideas.splice(1, 1);   /* a backup with fewer ideas comes in now */
  await app.seed([{ ...chapter, changed: '2027-01-01T00:00:00.000Z' }]);
  await app.on('check');
  await app.click('#next');
  await app.$('#idea').filter({ hasText: answers[2].idea }).waitFor();
  await app.click('#next');
  await app.on('report');
  assert.match(await app.text(), /0 of 2 ideas learnt/);
  app.done();
});

test('an app that stays open for days notices what has become due', async t => {
  const app = await openApp(t), chapter = sampleChapter();
  chapter.ideas = chapter.ideas.map(x => ({ ...x, level: 'learnt', seen: 1, box: 1, due: '2026-03-12' }));
  await app.seed([{ ...chapter, facts: [] }]);
  assert.match(await app.text('.dock'), /Next check in 2 days/);
  await app.day('2026-03-12');
  await app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await app.$('#review').waitFor();
  assert.match(await app.text('.dock'), /Check 3 ideas/);
  app.done();
});

test('a new test asks before it deletes what is written in an unfinished one', async t => {
  const app = await openApp(t);
  await app.seed([sampleChapter(), sampleChapter({ id: 'second', title: 'Second' })]);
  const start = async title => { await app.page.goto(`${app.site.address}#/`); await app.on('home'); await app.$('.row').filter({ hasText: title }).last().click(); await app.on('chapter'); await app.click('#test'); };
  await start('Towns');
  await app.fill('#answer', 'My words');
  app.agree = false;
  await start('Second');
  await app.until(() => app.said.length);
  assert.match(app.said[0], /Your unfinished test \(“Towns by the Water”\) will be deleted/);
  assert.equal((await app.state('run')).chapter, 'sample');
  app.agree = true;
  await app.click('#test');
  await app.on('write');
  await app.wait(400);
  assert.equal((await app.state('run')).chapter, 'second');
  app.done();
});

test('a double tap never answers or skips the next question', async t => {
  const app = await openApp(t);
  await app.seed([sampleChapter()]);
  const twice = selector => app.page.evaluate(s => { for (let i = 0; i < 2; i++) document.querySelector(s)?.click(); }, selector);
  await app.page.goto(`${app.site.address}#/chapter/sample`);
  await app.on('chapter');
  await twice('#test');
  await app.on('write');
  assert.equal(await app.page.evaluate(() => history.state.from), '/chapter/sample', 'the test was opened once');
  for (let i = 0; i < 4; i++) { await app.fill('#answer', 'x'); await app.$('#next').dblclick(); }
  await app.on('choose');
  for (let i = 0; i < 3; i++) {
    assert.match(await app.text('#askN'), new RegExp(`choice ${i + 1} of 3`, 'i'));
    await app.click('#unknown');
    await app.$('#next').dblclick();
  }
  await app.on('check');
  for (let i = 0; i < 3; i++) { assert.match(await app.text(), new RegExp(`check ${i + 1} of 3`, 'i')); await app.$('#next').dblclick(); }
  await app.on('report');
  assert.equal((await app.saved('tests')).length, 1);
  app.done();
});

test('PC: the whole test with the keyboard alone', async t => {
  const app = await openApp(t, { device: 'PC' });
  await app.seed([sampleChapter()]);
  const { press } = app, type = text => app.page.keyboard.type(text);
  const tabTo = async selector => {
    for (let i = 0; i < 40; i++) {
      if (await app.page.evaluate(s => document.activeElement.matches(s), selector)) return;
      await press('Tab');
    }
    assert.fail(`the Tab key never reaches ${selector}`);
  };
  await tabTo('.row'); await press('Enter');
  await app.on('chapter');
  await tabTo('#test'); await press('Enter');
  await app.on('write');
  for (let i = 0; i < 4; i++) { await type(`Answer ${i}`); await press('Control+Enter'); }   /* the field is ready for typing */
  await app.on('choose');
  await app.wait(100);
  const check = async () => {   /* one Enter checks and shows why, the next one goes on */
    await press('Enter');
    assert.ok((await app.text('#verdict')).length > 20);
    await press('Enter');
  };
  await press('2'); await check();
  await press('1'); await press('3'); await check();
  await press('Tab'); await press('ArrowDown'); await check();   /* arrow keys choose too */
  await app.on('check');
  for (let i = 0; i < 3; i++) { await tabTo('#points input'); await press('Space'); await tabTo('#next'); await press('Enter'); }
  await app.on('report');
  const [saved] = await app.saved('tests');
  assert.deepEqual(saved.results.map(r => [r.answer, r.got.join(), Boolean(r.choice)]), [1, 2, 3].map(i => [`Answer ${i}`, 'true,false', true]));
  await tabTo('#done'); await press('Enter');
  await app.on('home');
  app.done();
});
