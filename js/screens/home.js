/* Home: the unfinished test, the chapters by book, and what is ready today. */
import { ROUND, readyFacts } from '../engine/facts.js';
import { today } from '../engine/schedule.js';
import { REVIEW, dueIdeas, place } from '../engine/session.js';
import { html, make, onTap } from '../parts/dom.js';
import { ICONS } from '../parts/icons.js';
import { page } from '../parts/page.js';
import { startReview } from '../parts/run.js';
import { dot, heartOf, learntOf, many, nextDue, when } from '../parts/words.js';
import { go } from '../router.js';
import { isSaving } from '../store/db.js';
import { chapters } from '../store/library.js';
import { state } from '../store/state.js';

const FEW = 12;                /* with more chapters than this, the books fold */
const unfolded = new Set();    /* the books that are open. They still are when the owner comes back from a chapter. */

/* ---------- rows ---------- */
const row = (address, title, under) => html`<a class="row" href="#${address}">
  <span class="lbl">${title}<span class="sub2">${under}</span></span><span class="chev" aria-hidden="true">›</span></a>`;

function statusOf({ ideas, facts }) {
  const isTested = ideas.some(p => p.level), isPractised = facts.some(p => p.level);
  if (!ideas.length && !facts.length) return 'Waiting for the questions';
  if (!isTested && !isPractised) return ideas.length ? 'Ready to test' : 'Ready to practise';
  const parts = [isTested && learntOf(ideas), isPractised && `${heartOf(facts)} by heart`];
  return html`${isTested && html`<span class="dots" aria-hidden="true">${ideas.map(p => dot(p.level))}</span>`}
    ${parts.filter(Boolean).join(' · ')}`;
}
const rowsOf = list => html`<div class="list">${list.map(c => row(`/chapter/${c.id}`, c.title, statusOf(c)))}</div>`;

const STAGES = { ask: 'Question', choose: 'Multiple choice', check: 'Checking' };
function unfinished(run) {
  const where = run.stage === 'free' ? 'Just started' : `${STAGES[run.stage]} ${place(run).join(' of ')}`;
  return html`<h2 class="eyebrow">Unfinished</h2><div class="list">${row('/test', run.title, where)}</div>`;
}

/* ---------- books ----------
   The book that was added to last comes first. Its chapters stay in the order they were read. */
function byBook(list) {
  const books = new Map();
  for (const c of [...list].reverse()) {
    const name = c.book || 'Other reading';
    if (!books.has(name)) books.set(name, []);
    books.get(name).unshift(c);
  }
  return books;
}

/* A few chapters are all in sight. In a big library each book folds, and its rows are only made when it is opened. */
function shelfOf(books, isBig) {
  return [...books].map(([name, list], i) => (isBig
    ? html`<details class="book" data-i="${i}"><summary><span class="lbl">${name}</span><span class="val">${list.length}</span></summary></details>`
    : html`<h2 class="eyebrow">${name}</h2>${rowsOf(list)}`));
}
function watchBooks(screen, books) {
  const all = [...books];
  if (!unfolded.size && all.length) unfolded.add(all[0][0]);
  for (const book of screen.querySelectorAll('.book')) {
    const [name, list] = all[book.dataset.i];
    const show = () => { if (book.children.length === 1) book.append(make(rowsOf(list))); };
    book.addEventListener('toggle', () => {
      if (book.open) { show(); unfolded.add(name); } else unfolded.delete(name);
    });
    if (unfolded.has(name)) { show(); book.open = true; }
  }
}

/* ---------- today ---------- */
function dockOf(list) {
  const day = today();
  const ideas = Math.min(dueIdeas(list, day).length, REVIEW), facts = Math.min(readyFacts(list, day).length, ROUND);
  const review = html`<button class="cta" id="review">Check ${many(ideas, 'idea')}</button>`;
  if (ideas && facts) {
    return html`<p class="cap">Ready today</p>
      <div class="pair">${review}<a class="cta ghost" id="round" href="#/round">${many(facts, 'fact')}</a></div>`;
  }
  if (ideas) return html`<p class="cap">Ready today</p>${review}`;
  if (facts) return html`<p class="cap">Ready today</p><a class="cta" id="round" href="#/round">Practise ${many(facts, 'fact')}</a>`;
  const next = nextDue(list.flatMap(c => [...c.ideas, ...c.facts]));
  return html`${next && html`<p class="cap">Next check ${when(next)}</p>`}<a class="cta" id="add" href="#/add">Add a chapter</a>`;
}

const EMPTY = html`<div class="empty"><div class="mark" aria-hidden="true">“ ”</div>
  <p>Add a chapter you have read, then find out what you have really learnt from it.</p></div>`;
const NOT_SAVING = html`<p class="note" id="notSaving">Recall can’t reach its saved data here, so nothing you write will be kept.
  Close Recall and open it again. If that doesn’t help, open it in Safari or Chrome, outside a private window.</p>`;

export default function home() {
  const list = chapters(), books = byBook(list);
  const screen = page({
    name: 'home',
    title: 'Recall',
    extra: html`${list.length > 0 && html`<a class="link-btn" href="#/add">Add</a>`}
      <a class="icon-btn" href="#/settings" aria-label="Settings">${ICONS.settings}</a>`,
    body: html`${!isSaving() && NOT_SAVING}${state.run && unfinished(state.run)}
      ${list.length ? shelfOf(books, list.length > FEW) : EMPTY}`,
    dock: dockOf(list)
  });
  watchBooks(screen, books);
  const review = screen.querySelector('#review');
  if (review) onTap(review, async () => { if (await startReview()) go('/test'); });
  return screen;
}
