/* The form for a new chapter, and for changes to an old one. What is typed is kept as a draft at once, so leaving loses nothing. */
import { joinPages, stopsEarly, wordCount } from '../engine/pages.js';
import { checkQuotes } from '../engine/reply.js';
import { html, onTap } from '../parts/dom.js';
import { readImages } from '../parts/ocr.js';
import { page, paintProgress } from '../parts/page.js';
import { isRunning } from '../parts/run.js';
import { many } from '../parts/words.js';
import { go, up } from '../router.js';
import * as library from '../store/library.js';
import { draftOf, finishing, keep, state } from '../store/state.js';

const FIELDS = ['book', 'title', 'text'];
const BLANK = { book: '', title: '', text: '' };

/* ---------- reading screenshots ----------
   It takes a few seconds for each page and goes on when the form is left, so it is remembered outside the form. */
let job = null;              /* { name, done, total }.  name: the draft that gets the text (js/store/state.js) */
let show = () => {};         /* paints the form that is on the screen */
let failed = '';

async function readShots(name, files) {
  job = { name, done: 0, total: files.length };
  failed = '';
  show();
  try {
    const text = await readImages(files, (done, total) => { job = { name, done, total }; show(); });
    const draft = state[name];
    if (draft) {   /* no draft: the chapter was deleted meanwhile */
      draft.text = joinPages([draft.text, text]);
      keep(name);
    }
  } catch (error) {
    failed = error.message;
  }
  job = null;
  show();
}

/* ---------- the form ---------- */
const books = () => [...new Set(library.chapters().map(c => c.book).filter(Boolean))];

const BODY = html`
  <label class="eyebrow" for="book">Book</label>
  <input class="field" id="book" list="books" autocomplete="off">
  <datalist id="books"></datalist>
  <label class="eyebrow" for="title">Chapter</label>
  <input class="field" id="title" autocomplete="off">
  <label class="eyebrow" for="text">Pages</label>
  <button class="cta ghost" id="shots">Choose screenshots</button>
  <input type="file" id="shotsIn" accept="image/*" multiple hidden>
  <div id="reading" role="status" hidden><p class="hint"></p><div class="progress"><i></i></div></div>
  <p class="note" id="shotsMsg" role="alert" hidden></p>
  <textarea class="field" id="text" placeholder="Or paste the text here"></textarea>
  <p class="hint" id="words"></p>
  <p class="hint" id="cutShort" hidden>Your pages stop in the middle of a sentence. Add the rest of the chapter if you can.</p>
  <p class="hint">Screenshots are read on this device. The first time, the app downloads 7 MB for this.</p>
  <button class="link-btn quiet" id="forget" hidden>Forget my changes</button>`;

/* id: the chapter to change, or nothing for a new one */
export default async function form({ id }) {
  const name = draftOf(id);
  const chapter = id && library.chapter(id);
  const saved = id ? { book: chapter.book, title: chapter.title, text: await library.pages(id) } : BLANK;
  const now = () => state[name] || saved;
  const isReading = () => job?.name === name;

  const screen = page({
    name: 'form',
    title: id ? 'Edit chapter' : 'New chapter',
    back: id ? `/chapter/${id}` : '/',
    body: BODY,
    dock: html`<p class="cap" id="why"></p><button class="cta" id="save">${id ? 'Save' : 'Next'}</button>`
  });
  const $ = selector => screen.querySelector(selector);
  $('#books').append(...books().map(book => new Option(book, book)));

  /* What the app can say about the pages so far, and whether the form can go on */
  function paint() {
    const { title, text } = now(), words = wordCount(text);
    for (const part of FIELDS) {
      const field = $(`#${part}`);
      if (field.value !== now()[part]) field.value = now()[part];
    }
    $('#words').textContent = words ? many(words, 'word') : '';
    $('#cutShort').hidden = !stopsEarly(text);
    $('#shots').disabled = Boolean(job);
    $('#reading').hidden = !isReading();
    if (isReading()) {
      $('#reading .hint').textContent = `Reading page ${Math.min(job.done + 1, job.total)} of ${job.total}`;
      paintProgress($('#reading .progress'), job.done / job.total);
    }
    $('#shotsMsg').textContent = failed;
    $('#shotsMsg').hidden = !failed;
    $('#forget').hidden = !id || !state[name] || isReading();
    $('#save').disabled = !title.trim() || isReading();
    let why = '';
    if (!isReading() && !title.trim()) why = 'The chapter needs a title.';
    else if (!isReading() && !words) why = 'No text? You can attach the screenshots in the AI chat instead.';
    $('#why').textContent = why;
  }

  function change(part, value) {
    const draft = { ...now(), [part]: value };
    if (FIELDS.every(f => draft[f] === saved[f]) && !isReading()) delete state[name];
    else state[name] = draft;
    keep(name);
    paint();
  }

  async function saveForm() {
    const book = now().book.trim(), title = now().title.trim(), text = now().text.trim();
    if (!id) {
      const newId = await finishing([name], gone => library.addChapter({ book, title, text }, gone));
      return go(`/chapter/${newId}/ask/all`, { replace: true });
    }
    const study = await library.study(id);
    checkQuotes(study, text);   /* new pages may hold a quote that was lost */
    const put = { chapters: [{ ...chapter, book, title }], study: [study], pages: [{ id, text }] };
    await finishing([name], gone => library.save(put, gone));
    if (isRunning(id)) {
      state.run.title = title;
      keep('run');
    }
    return up(`/chapter/${id}`);
  }

  for (const part of FIELDS) $(`#${part}`).addEventListener('input', event => change(part, event.target.value));
  $('#shots').addEventListener('click', () => $('#shotsIn').click());
  $('#shotsIn').addEventListener('change', async event => {
    const { files } = event.target;
    if (!files.length || job) return;
    state[name] ||= { ...saved };
    keep(name);
    await readShots(name, [...files]);
    event.target.value = '';   /* only now: the files must stay readable until the last page is done */
  });
  onTap($('#save'), saveForm);
  $('#forget').addEventListener('click', () => {
    if (!confirm('Forget the changes you have not saved?')) return;
    delete state[name];
    keep(name);
    up(`/chapter/${id}`);
  });

  show = paint;
  failed = '';
  paint();
  return screen;
}
