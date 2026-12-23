/* A chapter: its form, getting the questions from an AI chat, and its own page */
import { S, save, uid } from '../engine/core.js';
import { today, whenText } from '../engine/schedule.js';
import { buildPrompt } from '../engine/prompt.js';
import { readReply, quoteFound } from '../engine/reply.js';
import { standing } from '../engine/session.js';
import { joinPages, wordCount, stopsEarly } from '../engine/pages.js';
import { readImages } from '../engine/ocr.js';
import { $, esc, many, dayOf, dot, LEVELS, learntOf, chapterOf, show, saveSoon, copyText, readText } from './ui.js';
import { startTest, isRunning } from './test.js';
import { openReport } from './report.js';

let at = null;        /* the chapter on the AI step or on its own page */
let reading = null;   /* { done, total } while screenshots are being read */
let problems = [];    /* what the file just read had wrong with it */

/* An unfinished test cannot go on without this chapter's ideas, so it goes when they do. The question asked first says so. */
const runUses = c => !!S.run && S.run.items.some(x => x.ch === c.id);
const runToo = c => (runUses(c) ? ' Your unfinished test will be deleted too.' : '');

/* ---------- the form ----------
   S.cfg.draft is the form as it is typed. A form left open for another one waits in S.cfg.left. */
const formOf = c => ({ id: c ? c.id : null, book: c ? c.book : '', title: c ? c.title : '', text: c ? c.text : '' });

export function openAdd(id = null) {
  const d = S.cfg.draft, left = S.cfg.left || [];
  if (!d || d.id !== id) {
    S.cfg.left = left.concat(d || []).filter(x => x.id !== id);
    S.cfg.draft = left.find(x => x.id === id) || formOf(chapterOf(id));
    save('cfg');
  }
  $('#shotsMsg').hidden = true;
  $('#addHead').textContent = id ? 'Edit chapter' : 'New chapter';
  $('#books').innerHTML = [...new Set(S.chapters.map(c => c.book).filter(Boolean))].map(b => '<option value="' + esc(b) + '">').join('');
  paintForm();
  show('add');
}

function paintForm() {
  const d = S.cfg.draft;
  $('#bookIn').value = d.book; $('#titleIn').value = d.title; $('#textIn').value = d.text;
  paintText();
}
/* What the app can say about the text so far, and whether the form can go on */
function paintText() {
  const d = S.cfg.draft, n = wordCount(d.text);
  $('#words').textContent = n ? many(n, 'word') : '';
  $('#cutShort').hidden = !stopsEarly(d.text);
  $('#reading').hidden = !reading;
  $('#shotsBtn').disabled = !!reading;
  if (reading) {
    $('#reading .hint').textContent = 'Reading page ' + Math.min(reading.done + 1, reading.total) + ' of ' + reading.total;
    $('#reading i').style.transform = 'scaleX(' + reading.done / reading.total + ')';
  }
  $('#addCap').textContent = reading ? '' : !d.title.trim() ? 'The chapter needs a title.' : n ? '' : 'No text? You can attach the screenshots in the AI chat instead.';
  $('#addNext').disabled = !d.title.trim() || !!reading;
}

async function readShots(e) {
  const files = [...e.target.files], d = S.cfg.draft;
  if (!files.length || reading) return;
  const paint = () => { if (S.cfg.draft === d) paintText(); };
  reading = { done: 0, total: files.length };
  $('#shotsMsg').hidden = true;
  paint();
  try {
    const text = await readImages(files, (done, total) => { reading = { done, total }; paint(); });
    d.text = joinPages([d.text, text]);   /* after whatever is there now, even if the form was left meanwhile */
    save('cfg');
  } catch (err) { $('#shotsMsg').textContent = err.message; $('#shotsMsg').hidden = false; }
  reading = null;
  e.target.value = '';   /* only now: the files must stay readable until the last page is done */
  if (S.cfg.draft === d) paintForm();
}

/* The form becomes the chapter */
function keepForm() {
  const d = S.cfg.draft, text = d.text.trim();
  let c = chapterOf(d.id);
  if (!c) S.chapters.push(c = { id: uid(), book: '', title: '', text: '', added: today(), warning: '', ideas: [], tests: [] });
  Object.assign(c, { book: d.book.trim(), title: d.title.trim() || c.title, text });
  c.ideas.forEach(x => { x.quoteOk = text ? quoteFound(x.quote, text) : null; });   /* new pages may hold a lost quote */
  if (isRunning(c)) S.run.title = c.title;
  S.cfg.draft = null;
  save();
  return c;
}

/* Back from a new chapter leaves its form as it is. Changes to a saved chapter are kept or dropped, as the owner says. */
function leaveForm() {
  const d = S.cfg.draft, c = chapterOf(d.id);
  if (!c) return show('home');
  if (!reading) {
    if (['book', 'title', 'text'].some(k => d[k] !== c[k]) && confirm('Save your changes to this chapter? Cancel drops them.')) keepForm();
    S.cfg.draft = null; save('cfg');
  }
  openChapter(c.id);
}

/* ---------- questions from an AI chat: this screen never shows an idea, a point or a quote ---------- */
export function openAi(id) {
  at = id; problems = [];
  paintAi();
  show('ai');
}

function paintAi(error = '') {
  const c = chapterOf(at), n = c.ideas.length, lost = c.ideas.filter(x => x.quote && x.quoteOk === false).length;
  const notes = [c.warning, ...problems, n && !c.ideas.some(x => x.choice) && 'These questions have no multiple-choice part. To get one, copy the prompt again.', lost && many(lost, 'quote') + (lost === 1 ? ' was' : ' were') + ' not found in your pages. You will see which when you check your answers.'];
  $('#aiName').textContent = c.title;
  $('#aiMsg').innerHTML = (error ? '<p class="note">' + esc(error) + '</p>' : '')
    + (n ? '<div class="big-title">' + many(n, 'idea') + (n === 1 ? ' is' : ' are') + ' ready</div>' + notes.filter(Boolean).map(t => '<p class="hint">' + esc(t) + '</p>').join('') : '');
  $('#aiHead').textContent = n ? 'Get new questions' : 'Get your questions';
  $('#aiHead').className = n ? 'eyebrow' : 'big-title';
  $('#aiWhere').textContent = 'Paste it into a new chat in Claude or ChatGPT' + (c.text ? '.' : ' and attach your screenshots.');
  $('#copyPrompt').classList.toggle('ghost', n > 0);   /* one main action on the screen: with ideas, it is the test */
  $('#replyBox').hidden = true; $('#replyIn').value = '';
  $('#aiDock').hidden = !n;
  $('#startTest').textContent = isRunning(c) ? 'Continue the test' : 'Start the test';
  $('#ai .body').scrollTop = 0;
}

async function copyPrompt() {
  const b = $('#copyPrompt');
  if (!await copyText(buildPrompt(chapterOf(at)))) return paintAi('The phone did not allow copying. Try once more.');
  b.textContent = 'Copied';
  setTimeout(() => { b.textContent = 'Copy the prompt'; }, 2000);
}

function takeReply(text) {
  const c = chapterOf(at);
  let r;
  try { r = readReply(text, c); } catch (e) { return paintAi(e.message); }
  if (c.ideas.length && !confirm('Replace the ' + many(c.ideas.length, 'idea') + ' you have now?' + (c.tests.length ? ' Your old reports are kept.' : '') + runToo(c))) return;
  if (runUses(c)) S.run = null;
  c.ideas = r.ideas; c.warning = r.warning; problems = r.problems;
  save('chapters', 'run');
  paintAi();
}

async function takeFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text().catch(() => null);
  e.target.value = '';   /* so the same file can be chosen again */
  if (text === null) paintAi('The file could not be opened. Try choosing it again.'); else takeReply(text);
}

async function pasteReply() {
  const text = await readText();
  if (text) return takeReply(text);
  if (text === '') return paintAi('There is nothing to paste yet. Copy the whole reply in the chat first.');
  $('#replyBox').hidden = false;
  $('#replyIn').focus();
}

/* ---------- the chapter's own page ---------- */
export function openChapter(id) {
  const c = chapterOf(id), all = standing(c), asked = all.filter(x => x.level), hidden = all.length - asked.length;
  at = id;
  $('#chName').textContent = c.title;
  $('#chBook').textContent = c.book;
  $('#chTitle').textContent = asked.length ? learntOf(all) : all.length ? 'Ready to test' : 'Waiting for the questions';
  /* an idea that has not been asked yet is still a secret */
  $('#chIdeas').innerHTML = !asked.length ? '' : '<div class="eyebrow">Ideas</div><div class="list">' + asked.map(x =>
    '<div class="row idea">' + dot(x.level) + '<span class="lbl">' + esc(x.idea) + '<span class="sub2">' + LEVELS[x.level]
    + (x.due ? ' · next check ' + esc(whenText(x.due, today())) : '') + '</span></span></div>').join('') + '</div>'
    + (hidden ? '<p class="hint">' + many(hidden, 'idea') + ' not asked yet.</p>' : '');
  $('#chTests').innerHTML = !c.tests.length ? '' : '<div class="eyebrow">Tests</div><div class="list">' + c.tests.map((t, i) =>
    '<button class="row" data-test="' + i + '"><span class="lbl">' + dayOf(t.at, 'short') + '</span><span class="val">' + learntOf(t.results) + '</span><span class="chev">›</span></button>').reverse().join('') + '</div>';
  $('#newQuestions .lbl').textContent = all.length ? 'Get new questions' : 'Get your questions';
  $('#chDock').hidden = !all.length;
  $('#testAgain').textContent = isRunning(c) ? 'Continue the test' : asked.length ? 'Test me again' : 'Start the test';
  show('chapter');
}

function removeChapter() {
  const c = chapterOf(at);
  if (!confirm('Delete “' + c.title + '”, its pages and everything you wrote about it?' + runToo(c))) return;
  if (runUses(c)) S.run = null;
  S.chapters.splice(S.chapters.indexOf(c), 1);
  if (S.cfg.draft && S.cfg.draft.id === c.id) S.cfg.draft = null;
  if (S.cfg.left) S.cfg.left = S.cfg.left.filter(x => x.id !== c.id);
  save();
  show('home');
}

export function init() {
  [['#bookIn', 'book'], ['#titleIn', 'title'], ['#textIn', 'text']].forEach(([id, k]) =>
    $(id).addEventListener('input', e => { S.cfg.draft[k] = e.target.value; paintText(); saveSoon('cfg'); }));
  $('#shotsBtn').addEventListener('click', () => $('#shotsIn').click());
  $('#shotsIn').addEventListener('change', readShots);
  $('#addNext').addEventListener('click', () => openAi(keepForm().id));
  $('#addBack').addEventListener('click', leaveForm);

  $('#aiBack').addEventListener('click', () => { if (chapterOf(at).tests.length) openChapter(at); else show('home'); });
  $('#copyPrompt').addEventListener('click', copyPrompt);
  $('#fileBtn').addEventListener('click', () => $('#fileIn').click());
  $('#fileIn').addEventListener('change', takeFile);
  $('#pasteReply').addEventListener('click', pasteReply);
  $('#useReply').addEventListener('click', () => takeReply($('#replyIn').value));
  $('#aiEdit').addEventListener('click', () => openChapter(at));
  $('#startTest').addEventListener('click', () => startTest(chapterOf(at)));

  $('#chTests').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) openReport(chapterOf(at).tests[b.dataset.test], at);
  });
  $('#newQuestions').addEventListener('click', () => openAi(at));
  $('#editPages').addEventListener('click', () => openAdd(at));
  $('#delChapter').addEventListener('click', removeChapter);
  $('#testAgain').addEventListener('click', () => startTest(chapterOf(at)));
}
