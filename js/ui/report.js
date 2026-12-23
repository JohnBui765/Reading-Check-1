/* What I've learnt: one test's ideas by level, in the owner's own words */
import { today, whenText } from '../engine/schedule.js';
import { isMissed } from '../engine/session.js';
import { $, esc, many, dayOf, dot, LEVELS, learntOf, nextDue, chapterOf, ideaOf, show } from './ui.js';
import { openChapter } from './chapter.js';

let from = null;   /* the chapter whose history this was opened from */

/* The multiple-choice question is shown only when it says something new: a wrong choice, or an idea that was recognised but
   could not be written */
function choiceIn(r) {
  const c = r.choice;
  if (isMissed(c)) return '<p><b>Multiple choice:</b> ' + esc(c.q) + '</p><p><b>' + (c.picked ? 'You chose:</b> ' + esc(c.picked) : 'You didn\'t know.</b>') + '</p><p><b>Right answer:</b> ' + esc(c.right) + '</p>';
  return c && r.level === 'notyet' ? '<p>You chose the right answer in the multiple choice, so you recognise this idea but can\'t write it yet.</p>' : '';
}

function itemOf(r, review) {
  const missing = r.points.filter((p, k) => !r.got[k]), c = chapterOf(r.ch), said = (r.answer || '').trim();
  return '<div class="item">' + (review && c ? '<p>' + esc(c.title) + '</p>' : '')
    + '<p class="text">' + esc(r.text) + '</p>'
    + (said ? '<p class="said"><b>You wrote:</b> ' + esc(said) + '</p>' : '')
    + (r.level === 'partly' && missing.length ? '<p><b>Missing:</b> ' + missing.map(esc).join('; ') + '</p>' : '')
    + choiceIn(r)
    + ((r.level === 'notyet' || r.level === 'wrong') && r.quote ? '<p class="quote">Reread: “' + esc(r.quote) + '”</p>' : '') + '</div>';
}

export function openReport(t, chapterId = null) {
  const review = t.kind === 'review', due = nextDue(t.results.map(ideaOf).filter(Boolean));
  const names = [...new Set(t.results.map(r => r.ch))].map(chapterOf).filter(Boolean).map(c => c.title);
  from = chapterId;
  $('#reportBack').hidden = !from;
  $('#reportTitle').textContent = learntOf(t.results);
  $('#reportSub').textContent = (names.length > 1 ? many(names.length, 'chapter') : names[0] || '') + (names.length ? ' · ' : '') + dayOf(t.at);
  const picks = t.results.filter(r => r.choice);
  $('#reportPicks').hidden = !picks.length;
  $('#reportPicks').textContent = 'Multiple choice: ' + picks.filter(r => !isMissed(r.choice)).length + ' of ' + picks.length + ' right';
  $('#reportList').innerHTML = Object.keys(LEVELS).map(level => {
    const list = t.results.filter(r => r.level === level);
    return list.length ? '<div class="eyebrow">' + dot(level) + LEVELS[level] + '</div><div class="list">' + list.map(r => itemOf(r, review)).join('') + '</div>' : '';
  }).join('') + (t.free ? '<div class="eyebrow">At the start you wrote</div><p class="text small">' + esc(t.free.trim()) + '</p>' : '');
  $('#reportNext').textContent = due ? 'Next check ' + whenText(due, today()) + '. The same ideas, asked in different words.' : '';
  show('report');
}

export function init() {
  $('#reportDone').addEventListener('click', () => show('home'));
  $('#reportBack').addEventListener('click', () => openChapter(from));
}
