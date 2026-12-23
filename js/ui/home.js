/* Home: the unfinished test, the chapters by book, and what is ready to check again */
import { S } from '../engine/core.js';
import { today, whenText } from '../engine/schedule.js';
import { dueCount, place, standing } from '../engine/session.js';
import { $, esc, many, dot, learntOf, nextDue, chapterOf, show } from './ui.js';
import { openAdd, openAi, openChapter } from './chapter.js';
import { openRun, startReview } from './test.js';
import { openSettings } from './settings.js';

const MAX = 10;   /* the most ideas in one review */
const STAGE = { ask: 'Question', choose: 'Multiple choice', check: 'Checking' };
const isTested = c => standing(c).some(x => x.level);   /* new questions make a chapter untested again */

function row(attr, title, sub) {
  return '<button class="row" ' + attr + '><span class="lbl">' + esc(title) + '<span class="sub2">' + sub + '</span></span><span class="chev">›</span></button>';
}
function statusOf(c) {
  const all = standing(c), due = nextDue(all);
  if (!all.length) return 'Waiting for the questions';
  if (!isTested(c)) return 'Ready to test';
  return '<span class="dots" aria-hidden="true">' + all.map(x => dot(x.level)).join('') + '</span>'
    + learntOf(all) + (due ? ' · next check ' + esc(whenText(due, today())) : '');
}

export function paintHome() {
  const r = S.run, due = Math.min(dueCount(S.chapters, today()), MAX), books = new Map();
  let h = '';
  if (r) {
    h += '<div class="eyebrow">Unfinished</div><div class="list">'
      + row('id="resumeRun"', r.title, r.stage === 'free' ? 'Just started' : STAGE[r.stage] + ' ' + place(r).join(' of ')) + '</div>';
  }
  /* the book added to last comes first; its chapters stay in the order they were read */
  [...S.chapters].reverse().forEach(c => {
    const b = c.book || 'Other reading';
    if (!books.has(b)) books.set(b, []);
    books.get(b).unshift(c);
  });
  books.forEach((list, b) => {
    h += '<div class="eyebrow">' + esc(b) + '</div><div class="list">' + list.map(c => row('data-ch="' + esc(c.id) + '"', c.title, statusOf(c))).join('') + '</div>';
  });
  $('#homeList').innerHTML = h || '<div class="empty"><div class="mark" aria-hidden="true">“ ”</div>'
    + '<p>Add a chapter you have read, then find out what you have really learnt from it.</p></div>';
  $('#toAdd').hidden = !S.chapters.length;
  $('#mainCap').textContent = due ? 'Ready to check again' : '';
  $('#mainBtn').textContent = due ? 'Check ' + many(due, 'idea') : 'Add a chapter';
}

export function init() {
  $('#toAdd').addEventListener('click', () => openAdd());
  $('#toSettings').addEventListener('click', openSettings);
  $('#homeList').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'resumeRun') return openRun();
    const c = chapterOf(b.dataset.ch);
    if (isTested(c)) openChapter(c.id); else openAi(c.id);
  });
  $('#mainBtn').addEventListener('click', () => { if (dueCount(S.chapters, today())) startReview(); else openAdd(); });
}
