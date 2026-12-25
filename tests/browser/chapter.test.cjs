/* A chapter: adding it, getting its questions from an AI, changing it and deleting it */
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEVICES, FILE, PAGES, TITLE, addChapter, fileFor, idIn, openApp, sampleChapter } = require('./tools.cjs');

/* Whatever would give an answer away before the test */
const SECRETS = [
  ...FILE.answers.flatMap(a => [a.idea, a.quote, ...a.points]),
  ...FILE.choices.flatMap(c => [c.q, c.right, c.why, ...c.wrong]),
  ...FILE.facts.flatMap(f => [f.q, f.quote])
];
async function noSecrets(app, where) {
  const text = await app.text();
  assert.equal(SECRETS.find(s => text.includes(s)), undefined, `an answer is shown ${where}`);
}

for (const device of DEVICES) {
  test(`${device}: a new chapter, from the form to its questions`, async t => {
    const app = await openApp(t, { device });
    await app.on('home');
    assert.match(await app.text(), /find out what you have really learnt/);
    await app.click('#add');
    await app.on('form');
    assert.match(await app.text('.dock'), /needs a title/);
    assert.ok(await app.$('#save').isDisabled());
    await app.fill('#book', 'Sample <b>Reader</b>');
    await app.fill('#title', TITLE);
    assert.match(await app.text('.dock'), /attach the screenshots in the AI chat/);
    await app.fill('#text', PAGES.slice(0, 200));
    assert.match(await app.text(), /middle of a sentence/);
    await app.fill('#text', PAGES);
    assert.ok(!/middle of a sentence/.test(await app.text()));
    assert.ok((await app.text()).includes(`${PAGES.split(/\s+/).length} words`));

    await app.reopen();   /* the form survives closing the app */
    await app.click('#add');
    await app.on('form');
    assert.deepEqual([await app.$('#title').inputValue(), await app.$('#text').inputValue()], [TITLE, PAGES]);
    await app.click('#save');
    await app.on('ask');
    const id = idIn(app.page.url());

    await app.click('#copy');
    await app.until(async () => await app.text('#copy') === 'Copied');
    const prompt = await app.page.evaluate(() => navigator.clipboard.readText());
    for (const part of [PAGES, TITLE, `recall-${id}.json`, 'person: who did']) assert.ok(prompt.includes(part), part);

    const paste = async (reply, message) => {
      await app.page.evaluate(text => navigator.clipboard.writeText(text), reply);
      await app.click('#paste');
      await app.$('#message').filter({ hasText: message }).waitFor({ timeout: 5000 });
    };
    await paste('', 'nothing to paste yet');
    await paste(prompt, 'That is the prompt itself');
    await paste('Sorry, I cannot do that.', 'no questions in that');
    await paste(JSON.stringify(FILE), 'made for another chapter');
    assert.equal((await app.chapter()).ideas.length, 0);

    /* a real reply is messy: a sentence before, a code block, curly quotes */
    const messy = JSON.stringify({ ...FILE, id }, null, 2).replace(/\\"/g, '’').replace(/"([^"\n]*)"/g, '“$1”');
    await app.page.evaluate(text => navigator.clipboard.writeText(text), `Here is your test!\n\`\`\`json\n${messy}\n\`\`\`\nGood luck!`);
    await app.click('#paste');
    await app.on('chapter');
    const text = await app.text();
    assert.match(text, /Ready to test/);
    assert.match(text, /3 ideas and 4 facts are ready/);
    assert.match(text, /they wait until you have done the test/);
    assert.match(text, /1 fact was left out, because your pages don’t prove it/);
    await noSecrets(app, 'on the page of the chapter');

    await app.click('[aria-label=Back]');
    await app.on('home');
    assert.match(await app.text(), /ready to test/i);
    assert.match(await app.text(), /sample <b>reader<\/b>/i, 'the name of the book is text, not markup');
    await noSecrets(app, 'on home');
    app.done();
  });

  test(`${device}: new questions replace the ideas after a warning, and facts are only added`, async t => {
    const app = await openApp(t, { device });
    const id = await addChapter(app);
    await app.page.evaluate(async chapterId => {   /* one fact is already known by heart */
      const library = await import('./js/store/library.js'), chapter = library.chapter(chapterId);
      Object.assign(chapter.facts[0], { level: 'learnt', box: 4, due: '2026-03-30' });
      await library.save({ chapters: [chapter] });
    }, id);

    await app.click('text=Get new questions');
    await app.on('ask');
    app.agree = false;
    await app.page.setInputFiles('#fileIn', fileFor(id, { facts: [] }));
    await app.wait(100);
    assert.deepEqual(app.said, ['Replace the 3 ideas you have now?']);
    assert.equal(await app.$('#fileIn').inputValue(), '', 'the same file can be chosen again');
    app.agree = true;
    const old = (await app.chapter()).ideas.map(x => x.id);
    await app.page.setInputFiles('#fileIn', fileFor(id));
    await app.on('chapter');
    const chapter = await app.chapter();
    assert.ok(chapter.ideas.every(x => !old.includes(x.id)));
    assert.deepEqual(chapter.facts.map(x => x.box), [4, 0, 0, 0], 'the same facts are not added twice');

    await app.click('text=Get more facts');
    await app.on('ask');
    await app.click('#copy');
    const prompt = await app.page.evaluate(() => navigator.clipboard.readText());
    assert.ok(prompt.includes('I already have the facts below') && prompt.includes(`- ${FILE.facts[0].q}`) && !prompt.includes('KEY TAKEAWAYS'));
    const fact = { ...FILE.facts[0], q: 'What was Ada Quill’s job?', right: 'Harbour master', wrong: ['Baker', 'Farmer', 'Sailor'] };
    await app.page.setInputFiles('#fileIn', fileFor(id, { questions: undefined, answers: undefined, choices: undefined, facts: [fact, FILE.facts[1]] }));
    await app.on('chapter');
    assert.deepEqual([(await app.chapter()).facts.length, (await app.chapter()).ideas.length], [5, 3]);
    app.done();
  });

  test(`${device}: changing a chapter is a draft until it is saved`, async t => {
    const app = await openApp(t, { device });
    await app.seed([sampleChapter({ text: PAGES.replace('ruined', 'saved') })]);
    await app.click('.row');
    await app.click('text=Edit the pages');
    await app.on('form');
    await app.fill('#title', 'Oops');
    await app.click('[aria-label=Back]');
    await app.on('chapter');
    assert.match(await app.text(), /changes that are not saved yet/);
    await app.reopen('#/chapter/sample/edit');
    await app.on('form');
    assert.equal(await app.$('#title').inputValue(), 'Oops');
    await app.click('#forget');
    await app.on('chapter');
    assert.ok(!/not saved yet/.test(await app.text()));

    await app.click('text=Edit the pages');
    await app.on('form');
    await app.fill('#title', 'Towns by Water');
    await app.fill('#text', PAGES);
    await app.click('#save');
    await app.on('chapter');
    assert.match(await app.text('.bar'), /Towns by Water/);
    const [study] = await app.saved('study');
    assert.deepEqual([study.ideas.length, study.facts.length, study.ideas[2].quoteOk], [3, 4, true], 'the quote is found in the new pages');
    assert.deepEqual(await app.saved('state'), []);
    app.done();
  });

  test(`${device}: deleting a chapter asks first, and takes its unfinished test with it`, async t => {
    const app = await openApp(t, { device });
    const id = await addChapter(app);
    await app.click('#test');
    await app.fill('#answer', 'Something');
    await app.page.goto(`${app.site.address}#/chapter/${id}/edit`);
    await app.on('form');
    await app.fill('#title', 'Another title');
    await app.click('[aria-label=Back]');
    await app.on('chapter');
    assert.deepEqual((await app.saved('state')).map(x => x.id).sort(), [`draft-${id}`, 'run']);
    app.agree = false;
    await app.click('#delete');
    assert.match(app.said[0], /Delete “Towns by the Water”.*unfinished test will be deleted too/);
    assert.equal((await app.saved('chapters')).length, 1);
    app.agree = true;
    await app.click('#delete');
    await app.on('home');
    for (const store of ['chapters', 'study', 'pages', 'tests', 'state']) assert.deepEqual(await app.saved(store), [], store);
    await app.reopen();
    await app.on('home');
    assert.ok(!/Unfinished/i.test(await app.text()));
    app.done();
  });
}

test('an unfinished test follows its chapter: a new title shows, and new questions end it after a warning', async t => {
  const app = await openApp(t);
  const id = await addChapter(app);
  await app.click('#test');
  await app.on('write');
  await app.fill('#answer', 'My words');
  await app.page.goto(`${app.site.address}#/chapter/${id}/edit`);
  await app.on('form');
  await app.fill('#title', 'A better title');
  await app.click('#save');
  await app.on('chapter');
  await app.click('[aria-label=Back]');
  await app.on('home');
  assert.match(await app.$('.row').first().innerText(), /A better title\s+Just started/);
  await app.page.goto(`${app.site.address}#/chapter/${id}/ask/all`);
  await app.on('ask');
  await app.page.setInputFiles('#fileIn', fileFor(id));
  await app.on('chapter');
  assert.deepEqual(app.said, ['Replace the 3 ideas you have now? Your unfinished test will be deleted too.']);
  assert.deepEqual(await app.saved('state'), []);
  assert.match(await app.text('.dock'), /Start the test/);
  app.done();
});

test('a big library: every book folds, and Back returns to the same place', async t => {
  const app = await openApp(t), at = i => `2026-01-01T09:00:${String(i).padStart(2, '0')}.000Z`;
  await app.seed(Array.from({ length: 40 }, (_, i) => sampleChapter({ id: `c${i}`, title: `Chapter ${i}`, book: i < 38 ? 'Long book' : 'Newest book', added: at(i) })));
  const shown = () => app.$('.row .lbl').count(), book = name => app.$('summary').filter({ hasText: name });
  assert.equal(await shown(), 2, 'only the book that was added to last is open');
  const rowsAre = n => app.until(async () => await app.$('.row:visible').count() === n);
  await book('Newest').click();
  await rowsAre(0);
  await book('Long').click();
  await rowsAre(38);
  await app.$('.row').filter({ hasText: 'Chapter 30' }).click();
  await app.on('chapter');
  await app.click('[aria-label=Back]');
  await app.on('home');
  await rowsAre(38);   /* the same books are open */
  assert.ok(await app.$('.row').filter({ hasText: 'Chapter 30' }).evaluate(row => {
    const { top, bottom } = row.getBoundingClientRect();
    return top > 0 && bottom < innerHeight;
  }), 'and the chapter is in sight again');
  app.done();
});

test('a chapter without pages asks for the screenshots in the chat, and code in a file never runs', async t => {
  const app = await openApp(t);
  await app.page.goto(`${app.site.address}#/add`);
  await app.fill('#title', '<img src=x onerror="window.evil=1">');
  await app.click('#save');
  await app.on('ask');
  assert.match(await app.text(), /attach your screenshots/);
  const evil = '<img src=x onerror="window.evil=1"><script>window.evil=1</script>', id = idIn(app.page.url());
  const fact = k => ({ type: evil, q: evil + k, right: `${evil}right`, wrong: [`${evil}a`, `${evil}b`], quote: evil, note: evil });
  await app.page.setInputFiles('#fileIn', fileFor(id, {
    warning: evil, questions: [{ n: 1, ask: [evil] }], answers: [{ n: 1, idea: evil, points: [evil], quote: evil, note: evil }],
    choices: [{ n: 1, q: evil, right: evil, wrong: [`${evil}1`, `${evil}2`], why: evil }], facts: [fact(1), fact(2)]
  }));
  await app.on('chapter');
  await app.click('#test');
  for (let i = 0; i < 2; i++) { await app.fill('#answer', evil); await app.click('#next'); }
  await app.on('choose');
  await app.$('.option').first().click();
  await app.click('#next'); await app.click('#next');
  await app.on('check');
  await app.click('#next');
  await app.on('report');
  await app.click('#round');
  await app.click('#next'); await app.click('#unknown'); await app.click('#next');
  await app.click('[aria-label^=Leave]');
  await app.on('home');
  await app.click('.row');
  await app.click('text=See the facts');
  await app.on('facts');
  await app.$('summary').first().click();
  assert.ok((await app.text()).includes(evil), 'it is shown as text');
  assert.equal(await app.page.evaluate(() => window.evil), undefined);
  assert.equal(await app.page.locator('#app img, #app script').count(), 0);
  app.done();
});

test('a phone that keeps its clipboard to itself: the reply is pasted by hand', async t => {
  const refuse = () => { navigator.clipboard.readText = () => Promise.reject(new DOMException('no', 'NotAllowedError')); navigator.clipboard.writeText = navigator.clipboard.readText; };
  const app = await openApp(t, { before: refuse });
  await app.seed([sampleChapter({ ideas: [], facts: [] })]);
  await app.page.goto(`${app.site.address}#/chapter/sample/ask/all`);
  await app.on('ask');
  await app.click('#copy');   /* there is an older way to copy, which needs no permission */
  await app.until(async () => await app.text('#copy') === 'Copied');
  assert.ok(!await app.$('#replyBox').isVisible());
  await app.click('#paste');
  await app.$('#replyBox').waitFor();
  await app.press('Control+V');
  assert.match(await app.$('#reply').inputValue(), /Make a test that checks/, 'the prompt was copied, and the field was ready');
  await app.fill('#reply', JSON.stringify({ ...FILE, id: 'sample' }));
  await app.click('#use');
  await app.on('chapter');
  assert.match(await app.text(), /3 ideas and 4 facts are ready/);
  await app.page.goto(`${app.site.address}#/chapter/sample/ask/facts`);
  await app.on('ask');
  await app.page.evaluate(() => { document.execCommand = () => false; });
  await app.click('#copy');
  assert.match(await app.text('#message'), /did not allow copying/);
  app.done();
});

test('screenshots are read on the device, also while another screen is open', async t => {
  const app = await openApp(t);
  const picture = await app.context.newPage(), paragraphs = PAGES.split('\n\n'), files = [];
  await picture.setViewportSize({ width: 1125, height: 1500 });
  for (const [name, text] of [['IMG_10.png', paragraphs[2]], ['IMG_9.png', paragraphs[0]]]) {   /* chosen in the wrong order */
    await picture.setContent(`<style>body{margin:0;background:#fff;font:46px/1.55 Georgia,serif;padding:0 72px}header{font:600 44px sans-serif;padding:40px 10px 60px}p{margin:0 0 20px}</style>
      <header>14:26</header><p>${text}</p>`);
    files.push({ name, mimeType: 'image/png', buffer: await picture.screenshot() });
  }
  await picture.close();
  await app.page.goto(`${app.site.address}#/add`);
  await app.on('form');
  await app.fill('#text', 'I typed this before.');
  await app.page.setInputFiles('#shotsIn', files);
  assert.match(await app.text('#reading'), /Reading page 1 of 2/);
  await app.click('[aria-label=Back]');
  await app.on('home');
  await app.until(() => app.page.evaluate(async () => (await import('./js/store/state.js')).state['draft-new']?.text.length > 200), 60);
  await app.click('#add');
  await app.on('form');
  const got = await app.$('#text').inputValue(), words = `${paragraphs[0]} ${paragraphs[2]}`.split(/\s+/);
  assert.ok(words.filter(w => got.includes(w)).length / words.length > 0.97, got);
  assert.ok(!/14[:.]26/.test(got), 'without the clock of the phone');
  assert.ok(got.startsWith('I typed this before.\n\n'), 'after what was there');
  assert.ok(got.indexOf('railways') < got.indexOf('danger'), 'page 9 before page 10');
  assert.deepEqual(await app.page.evaluate(async () => (await indexedDB.databases()).map(d => d.name)), ['reading-check-1'], 'Tesseract saves nothing in a place that all apps share');
  await app.page.setInputFiles('#shotsIn', { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await app.$('#shotsMsg').waitFor({ timeout: 30000 });
  assert.match(await app.text('#shotsMsg'), /Couldn’t read broken\.png/);
  assert.equal(await app.$('#text').inputValue(), got, 'what was there stays');
  app.done();
});
