/* Walks through the whole app like its owner: add a chapter, bring the AI's file back, write, choose, tick, read the report,
   come back the next day. Run: node tests/smoke.cjs http://localhost:8000/   (Playwright must be installed) */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8000/';
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const PAGES = read('tests/fixtures/chapter.txt').trim(), FILE = read('tests/fixtures/file.json');
const answers = JSON.parse(FILE).answers, asks = JSON.parse(FILE).questions.map(q => q.ask), choices = JSON.parse(FILE).choices;
const secrets = answers.flatMap(a => [a.idea, a.quote, ...a.points]).concat(choices.flatMap(c => [c.q, c.right, ...c.wrong, c.why]));
let bad = 0, n = 0;
const ok = (name, cond, extra) => { n++; if (!cond) { bad++; console.log('FAIL  ' + name + (extra === undefined ? '' : '  → ' + String(extra).slice(0, 300))); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const outside = [], errors = [];
  await ctx.route('**/*', r => { const u = r.request().url(); if (/^https?:/.test(u) && !u.startsWith(new URL(base).origin)) { outside.push(u); return r.abort(); } return r.continue(); });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let agree = true;
  p.on('dialog', d => (agree ? d.accept() : d.dismiss()));
  const on = id => p.waitForSelector('#' + id + '.on', { timeout: 5000 });
  const txt = sel => p.locator(sel).innerText();
  const state = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__recall.state())));
  const boot = async () => { await p.goto(base); await p.waitForFunction(() => window.__recall && document.querySelector('.screen.on')); };
  const noSpoilers = async where => { const t = await p.evaluate(() => document.querySelector('.screen.on').innerText); const hit = secrets.find(s => t.includes(s)); ok('no answers shown on ' + where, !hit, hit); };
  /* nothing wider than the screen, and every visible control at least 44 px high (inline links inside text excepted) */
  const layout = async where => {
    const r = await p.evaluate(() => {
      const s = document.querySelector('.screen.on'), w = innerWidth, out = [];
      s.querySelectorAll('*').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && getComputedStyle(e).visibility !== 'hidden' && (b.right > w + 1 || b.left < -1)) out.push('wide ' + e.tagName + '#' + e.id + '.' + e.className); });
      s.querySelectorAll('button,[role=checkbox],[role=switch],input:not([type=file])').forEach(e => { const t = e.closest('button,.row') || e, b = t.getBoundingClientRect(); if (b.width && b.height < 43.5) out.push('low ' + Math.round(b.height) + ' ' + e.tagName + '#' + e.id + '.' + e.className); });
      return out;
    });
    ok('layout of ' + where + ' at ' + p.viewportSize().width, !r.length, r.slice(0, 5).join(' | '));
  };
  const sizes = async where => { for (const v of [[320, 568], [390, 844]]) { await p.setViewportSize({ width: v[0], height: v[1] }); await p.waitForTimeout(60); await layout(where); } };

  /* ---------- 1. an empty app ---------- */
  await boot();
  await on('home');
  ok('empty home offers to add a chapter', /Add a chapter/.test(await txt('#mainBtn')));
  await sizes('empty home');

  /* ---------- 2. add a chapter ---------- */
  await p.click('#mainBtn'); await on('add');
  await p.fill('#bookIn', 'Sample <b>Reader</b>'); await p.fill('#titleIn', 'Towns by the Water');
  await p.fill('#textIn', PAGES.slice(0, 200));
  ok('a text cut mid-sentence is pointed out', /middle of a sentence/.test(await txt('#add')));
  await p.fill('#textIn', PAGES);
  ok('the note goes once the text is whole', !/middle of a sentence/.test(await txt('#add')));
  ok('words are counted', (await txt('#add')).includes(PAGES.split(/\s+/).length + ' words'));
  await p.waitForTimeout(700); await boot(); await p.click('#mainBtn'); await on('add');
  ok('the form survives closing the app', (await p.inputValue('#textIn')) === PAGES && (await p.inputValue('#titleIn')) === 'Towns by the Water');
  await sizes('add');
  await p.click('#addNext'); await on('ai');

  /* ---------- 3. the prompt out, the file back ---------- */
  const id = (await state()).chapters[0].id;
  await p.click('#copyPrompt');
  const prompt = await p.evaluate(() => navigator.clipboard.readText());
  ok('the prompt carries the pages, the title and the id', prompt.includes(PAGES) && prompt.includes('Towns by the Water') && prompt.includes('recall-' + id + '.json'));
  await sizes('ai');
  const paste = async t => { await p.evaluate(x => navigator.clipboard.writeText(x), t); await p.click('#pasteReply'); await p.waitForTimeout(150); };
  await paste(prompt);
  ok('pasting the prompt back is explained', (await state()).chapters[0].ideas.length === 0 && /prompt/i.test(await txt('#aiMsg')), await txt('#aiMsg'));
  await paste('Sorry, I cannot do that.');
  ok('a reply without a file is explained', (await state()).chapters[0].ideas.length === 0 && (await txt('#aiMsg')).length > 10);
  await paste(FILE.replace('"ID"', '"zzzzzz"'));
  ok('a file for another chapter is refused', (await state()).chapters[0].ideas.length === 0, await txt('#aiMsg'));
  const mine = FILE.replace('"ID"', JSON.stringify(id));
  await paste('Here is your test!\n```json\n' + mine.replace(/"([^"\n]*)"/g, '“$1”').replace(/\n(\s*)\]/g, ',\n$1]') + '\n```\nGood luck!');
  ok('a messy pasted reply is read', (await state()).chapters[0].ideas.length === 3, await txt('#aiMsg'));
  await p.setInputFiles('#fileIn', { name: 'recall-' + id + '.json', mimeType: 'application/json', buffer: Buffer.from(mine.replace(answers[2].quote, 'Mud is the enemy of every honest harbour master')) });
  await p.waitForTimeout(250);
  let ch = (await state()).chapters[0];
  ok('the file is read, 3 ideas with 3 wordings and a multiple-choice question', ch.ideas.length === 3 && ch.ideas.every(i => i.ask.length === 3 && i.choice.wrong.length === 2));
  ok('nothing is said about a missing multiple-choice part', !/multiple-choice/.test(await txt('#aiMsg')));
  ok('real quotes are found, the invented one is not', ch.ideas.map(i => i.quoteOk).join() === 'true,true,false', ch.ideas.map(i => i.quoteOk).join());
  ok('it says how many ideas are ready', /3 ideas/.test(await txt('#ai')));
  await noSpoilers('the AI step'); await sizes('ai with ideas');

  /* ---------- 4. the test ---------- */
  await p.click('#startTest'); await on('test');
  ok('the first question gives no hints', /worth keeping/.test(await txt('#test')));
  ok('Next waits for an answer', await p.isDisabled('#testNext'));
  await sizes('free recall');
  const free = 'Boats made towns bigger & <i>richer</i>.';
  await p.fill('#answer', free); await p.click('#testNext');
  ok('then the first wording of question 1', (await txt('#test')).includes(asks[0][0])); await noSpoilers('question 1');
  await p.fill('#answer', 'Boats were cheap, so food came from far away.');
  await p.waitForTimeout(700); await boot(); await on('home');
  ok('an unfinished test is offered again', await p.isVisible('#resumeRun'));
  await sizes('home with an unfinished test');
  await p.click('#resumeRun'); await on('test');
  ok('the half-written answer is still there', (await p.inputValue('#answer')) === 'Boats were cheap, so food came from far away.');
  await sizes('question'); await p.click('#testNext');
  await p.click('#skip');
  ok('question 3 after skipping question 2', (await txt('#test')).includes(asks[2][0]));
  await noSpoilers('question 3');
  await p.fill('#answer', 'They depended on one route. It never changed.'); await p.click('#testNext'); await on('choose');

  /* ---------- part 2: multiple choice ---------- */
  const opt = t => p.locator('#options .row', { hasText: t }), marks = () => p.locator('#options .yes, #options .no').count();
  ok('multiple choice comes after all the writing', (await txt('#choose')).includes(choices[0].q) && (await p.locator('#options .row').count()) === 3 && /1 of 3/i.test(await txt('#chooseN')));
  ok('nothing gives the right option away', (await marks()) === 0 && !(await txt('#choose')).includes(choices[0].why));
  ok('Check waits for a choice', await p.isDisabled('#chooseNext'));
  await sizes('multiple choice');
  await opt(choices[0].wrong[0]).click(); await opt(choices[0].right).click();
  ok('the choice can change before the check', (await p.locator('#options [aria-checked=true]').count()) === 1 && (await marks()) === 0);
  await p.click('#chooseNext');
  ok('a right choice says so and why', /you are right/i.test(await txt('#verdict')) && (await txt('#verdict')).includes(choices[0].why) && (await marks()) === 1);
  await p.click('#chooseNext'); await p.click('#dontKnow');
  ok("I don't know shows the right answer", (await marks()) === 1 && /right answer/i.test(await opt(choices[1].right).innerText()) && !/you are right/i.test(await txt('#verdict')));
  await p.click('#chooseNext');
  await p.setViewportSize({ width: 320, height: 420 }); await opt(choices[2].wrong[1]).click(); await p.click('#chooseNext');
  ok('on a small screen the reason scrolls into view', await p.evaluate(() => { const v = document.querySelector('#verdict').getBoundingClientRect(), b = document.querySelector('#choose .body').getBoundingClientRect(); return v.top >= b.top && v.bottom <= b.bottom + 1; }));
  await p.setViewportSize({ width: 390, height: 844 });
  ok('a wrong choice shows both', (await marks()) === 2 && /your answer/i.test(await opt(choices[2].wrong[1]).innerText()) && /right answer/i.test(await opt(choices[2].right).innerText()));
  await sizes('multiple choice, checked');
  await boot(); ok('home says where the test stopped', /Multiple choice 3 of 3/.test(await txt('#resumeRun')), await txt('#resumeRun'));
  await p.click('#resumeRun'); await on('choose');
  ok('a checked choice stays checked after closing the app', (await marks()) === 2 && (await p.locator('#options .row:not([disabled])').count()) === 0);
  await p.click('#chooseNext'); await on('check');

  /* ---------- 5. the check ---------- */
  const pts = () => p.locator('#points [role=checkbox]');
  ok('the check shows the idea, my words and both points', (await txt('#check')).includes(answers[0].idea) && (await txt('#check')).includes('food came from far away') && (await pts().count()) === 2);
  ok('what I wrote is shown as text, not markup', (await txt('#check')).includes('<i>richer</i>'));
  await sizes('check');
  ok('with nothing ticked the button says so', /none of these/.test(await txt('#checkNext')));
  await pts().nth(0).click(); await pts().nth(1).click();
  ok('with ticks it goes on', (await txt('#checkNext')) === 'Next');
  ok('ticks show', (await pts().nth(0).getAttribute('aria-checked')) === 'true' && (await pts().nth(1).getAttribute('aria-checked')) === 'true');
  await p.click('#checkNext');
  ok('a skipped question says so', /Nothing/.test(await txt('#check'))); await p.click('#checkNext');
  ok('a quote that is not in the pages is flagged', /could not find this quote/.test(await txt('#check')));
  await pts().nth(0).click(); await p.click('#wrongSw'); await p.waitForTimeout(100);
  await boot(); await p.click('#resumeRun'); await on('check');
  ok('ticks survive closing the app', (await pts().nth(0).getAttribute('aria-checked')) === 'true');
  await p.click('#checkNext'); await on('report');

  /* ---------- 6. the report and what is saved ---------- */
  let r = await txt('#report');
  ok('the report counts and groups', /1 of 3 learnt/i.test(r) && /learnt/i.test(r) && /not learnt yet/i.test(r) && /misunderstood/i.test(r) && !/partly learnt/i.test(r), r);
  ok('the report uses my words', r.includes('food came from far away'));
  ok('the report counts the multiple choice and shows only what went wrong', /Multiple choice: 1 of 3 right/.test(r) && r.includes(choices[1].q) && r.includes(choices[2].wrong[1]) && r.includes(choices[2].right) && !r.includes(choices[0].q), r);
  await sizes('report');
  const day = k => p.evaluate(k => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }, k);
  let s = await state(); ch = s.chapters[0];
  ok('levels are saved', ch.tests.length === 1 && ch.tests[0].results.map(x => x.level).join() === 'learnt,notyet,wrong', JSON.stringify(ch.tests.map(t => t.results.map(x => x.level))));
  ok('every idea returns tomorrow', ch.ideas.every(i => i.due) && new Set(ch.ideas.map(i => i.due)).size === 1 && ch.ideas[0].due === await day(1), ch.ideas.map(i => i.due).join());
  ok('the unfinished test is gone', !s.run);
  await p.click('#reportDone'); await on('home');
  ok('home shows the result', /1 of 3 learnt/.test(await txt('#home')) && /tomorrow/.test(await txt('#home')), await txt('#home'));
  ok('the book name is text, not markup', /sample <b>reader<\/b>/i.test(await txt('#home')));
  await sizes('home with a result');
  await p.click('[data-ch]'); await on('chapter'); await sizes('chapter');
  ok('the chapter page lists ideas and the test', (await txt('#chapter')).includes(answers[0].idea) && /1 of 3 learnt/.test(await txt('#chapter')));

  /* ---------- 7. the next days ---------- */
  await p.clock.install({ time: new Date(Date.now() + 864e5) }); await boot();
  ok('tomorrow, 3 ideas are ready to check', /3 ideas/.test(await txt('#mainBtn')), await txt('#mainBtn'));
  await p.click('#mainBtn'); await on('test');
  ok('a review skips the open question', !/worth keeping/.test(await txt('#test')));
  for (let i = 0; i < 3; i++) { const t = await txt('#test'); ok('a review uses the second wording ' + (i + 1), asks.some(a => t.includes(a[1])), t); await p.fill('#answer', 'Answer ' + i); await p.click('#testNext'); }
  await on('check');   /* a review goes from writing straight to checking */
  for (let i = 0; i < 3; i++) { const c = await pts().count(); for (let k = 0; k < (i === 1 ? 1 : c); k++) await pts().nth(k).click(); await p.click('#checkNext'); }
  await on('report'); r = await txt('#report');
  ok('the review report shows partly learnt with what is missing', /2 of 3 learnt/i.test(r) && /partly learnt/i.test(r) && /missing/i.test(r), r);
  s = await state(); const boxes = s.chapters[0].ideas.map(i => i.box).join();
  ok('learnt twice waits longer than learnt once', s.chapters[0].ideas[0].box === 2, boxes);

  /* ---------- 8. backup, delete, restore ---------- */
  await p.click('#reportDone'); await p.click('#toSettings'); await on('settings'); await sizes('settings');
  await p.evaluate(() => { navigator.canShare = undefined; navigator.share = undefined; });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#saveBackup')]);
  const file = await dl.path(), backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok('a backup holds the chapter', backup.app === 'recall' && backup.chapters.length === 1 && /^recall-backup-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await p.click('#settings [data-back]'); await p.click('[data-ch]'); await on('chapter');
  agree = false; await p.click('#delChapter'); ok('deleting asks first', (await state()).chapters.length === 1); agree = true;
  await p.click('#delChapter'); await on('home'); ok('then deletes', (await state()).chapters.length === 0);
  await p.click('#toSettings'); await p.setInputFiles('#backupIn', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nonsense":1}') }); await p.waitForTimeout(150);
  ok('a wrong backup file is refused', (await state()).chapters.length === 0);
  await p.setInputFiles('#backupIn', file); await p.waitForTimeout(250);
  s = await state(); ok('the backup brings everything back', s.chapters.length === 1 && s.chapters[0].tests.length === 2);
  await p.waitForTimeout(200);
  ok('it is really in the database', JSON.parse(await p.evaluate(() => window.__recall.saved('recall.chapters'))).length === 1);

  /* ---------- changing a chapter: leaving asks, Cancel drops, OK keeps ---------- */
  await p.click('#settings [data-back]'); await p.click('[data-ch]'); await on('chapter');
  const rename = async t => { await p.click('#editPages'); await on('add'); await p.fill('#titleIn', t); await p.click('#addBack'); await on('chapter'); return (await state()).chapters[0].title; };
  agree = false; ok('Cancel drops the changes', (await rename('Oops')) === 'Towns by the Water'); agree = true;
  ok('OK keeps them', (await rename('Towns by Water')) === 'Towns by Water' && (await txt('#chName')) === 'Towns by Water');
  ok('the ideas and tests stay', await state().then(s => s.chapters[0].ideas.length === 3 && s.chapters[0].tests.length === 2));

  /* ---------- 9. an AI file that tries to run code ---------- */
  await p.click('#chapter [data-back]'); await p.click('#toAdd'); await on('add');
  await p.fill('#titleIn', 'No text'); await p.click('#addNext'); await on('ai');
  ok('a chapter without text asks for the screenshots in the chat', /screenshots/.test(await txt('#ai')));
  const evil = '<img src=x onerror="window.__evil=1">', id2 = (await state()).chapters.find(c => c.title === 'No text').id;
  await p.setInputFiles('#fileIn', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(JSON.stringify({ id: id2, warning: evil, questions: [{ n: 1, ask: [evil] }], answers: [{ n: 1, idea: evil, points: [evil], quote: evil, note: evil }], choices: [{ n: 1, q: evil, right: evil, wrong: [evil + 1, evil + 2], why: evil }] })) });
  await p.waitForTimeout(200); await p.click('#startTest'); await p.fill('#answer', evil); await p.click('#testNext'); await p.fill('#answer', evil); await p.click('#testNext'); await on('choose');
  await opt(evil + 2).click(); await p.click('#chooseNext'); await p.click('#chooseNext'); await on('check');
  await pts().nth(0).click(); await p.click('#checkNext'); await on('report'); r = await txt('#report');
  ok('written well but chosen wrong is only partly learnt', /partly learnt/i.test(r) && !/missing/i.test(r) && r.includes('You chose: ' + evil + 2), r);
  await p.click('#reportDone'); await p.locator('[data-ch]', { hasText: 'No text' }).click(); await on('chapter');
  ok('code in a file never runs', !(await p.evaluate(() => window.__evil)));

  /* ---------- 10. screenshots are read on the device ---------- */
  const shot = await ctx.newPage(); await shot.setViewportSize({ width: 1125, height: 1500 });
  await shot.setContent('<style>body{margin:0;background:#fff;font:46px/1.55 Georgia,serif;padding:0 72px}header{font:600 44px sans-serif;padding:40px 10px 60px;display:flex;justify-content:space-between}p{margin:0 0 20px;text-align:justify}</style><header><span>14:26</span><span>4G 52</span></header><p>' + PAGES.split('\n\n')[0] + '</p>');
  const png = await shot.screenshot(); await shot.close();
  await boot(); await p.click('#toAdd'); await on('add');
  await p.setInputFiles('#shotsIn', [{ name: 'IMG_2.png', mimeType: 'image/png', buffer: png }]);
  await p.waitForFunction(() => document.querySelector('#textIn').value.length > 200, null, { timeout: 60000 }).catch(() => {});
  const got = await p.inputValue('#textIn'), want = PAGES.split('\n\n')[0].split(/\s+/);
  ok('a screenshot becomes text', want.filter(w => got.includes(w)).length / want.length > 0.97, got);
  ok('without the clock at the top', !/14[:.]26/.test(got), got.slice(0, 80));

  /* ---------- 11. offline, and good manners on a shared site ---------- */
  ok('names: version, caches, manifest', (() => { const sw = read('sw.js'), core = read('js/engine/core.js'), v = /VERSION = '([^']+)'/; return v.exec(sw)[1] === v.exec(core)[1] && sw.includes("'reading-check-1-'") && JSON.parse(read('manifest.json')).id === '/Reading-Check-1/'; })());
  const listed = [...read('sw.js').matchAll(/'\.\/([^']+)'/g)].map(m => m[1]);
  const files = ['css', 'js', 'js/engine', 'js/ui'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => /\.(js|css)$/.test(f)).map(f => d + '/' + f));
  ok('sw.js lists every file', files.every(f => listed.includes(f)) && listed.every(f => fs.existsSync(path.join(root, f))), files.filter(f => !listed.includes(f)).concat(listed.filter(f => !fs.existsSync(path.join(root, f)))).join());
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 } }), q = await fresh.newPage();
  await q.goto(new URL('manifest.json', base).href); await q.evaluate(async () => { await caches.open('arithmetic-training-1-drill-v25'); await caches.open('english-practice-1-abc'); await caches.open('reading-check-1-old'); });
  await q.goto(base); await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForFunction(() => navigator.serviceWorker.controller); await q.waitForTimeout(300);
  const names = await q.evaluate(() => caches.keys());
  ok("other apps' caches are left alone, its own old one goes", names.includes('arithmetic-training-1-drill-v25') && names.includes('english-practice-1-abc') && !names.includes('reading-check-1-old'), names.join());
  await fresh.setOffline(true); await q.reload(); await q.waitForFunction(() => window.__recall && document.querySelector('#home.on'), null, { timeout: 8000 }).catch(() => {});
  ok('it opens without internet', await q.evaluate(() => !!(window.__recall && document.querySelector('#home.on'))));

  ok('no requests to other sites', !outside.length, outside.join());
  ok('no errors on the page', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(bad ? `${bad} of ${n} checks failed` : `All ${n} checks passed`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('STOPPED: ' + e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });
