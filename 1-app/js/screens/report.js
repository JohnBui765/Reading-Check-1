/* What I've learnt: the ideas of one test by level, beside the owner's own words. */
import { ROUND, readyFacts } from '../engine/facts.js';
import { PlainError } from '../engine/plain-error.js';
import { today } from '../engine/schedule.js';
import { isMissed } from '../engine/session.js';
import { html } from '../parts/dom.js';
import { page } from '../parts/page.js';
import { LEVELS, dayOf, dot, many, nextDue, scoreOf, when } from '../parts/words.js';
import * as library from '../store/library.js';

/* The multiple-choice question is shown only when it says something new: a wrong choice, or an idea that was recognised but
   could not be written */
function choiceOf({ choice, level }) {
  if (isMissed(choice)) {
    return html`<p><b>Multiple choice:</b> ${choice.q}</p>
      <p>${choice.picked ? html`<b>You chose:</b> ${choice.picked}` : html`<b>You didn’t know.</b>`}</p>
      <p><b>Right answer:</b> ${choice.right}</p>`;
  }
  return choice && level === 'notyet'
    && html`<p>You chose the right answer in the multiple choice, so you recognise this idea but can’t write it yet.</p>`;
}

function itemOf(result, title) {
  const { level, quote } = result, said = result.answer.trim();
  const missing = result.points.filter((_, k) => !result.got[k]);
  return html`<div class="item">
    ${title && html`<p>${title}</p>`}
    <p class="text">${result.text}</p>
    ${said && html`<p class="said"><b>You wrote:</b> ${said}</p>`}
    ${level === 'partly' && missing.length > 0 && html`<p><b>Missing:</b> ${missing.join('; ')}</p>`}
    ${choiceOf(result)}
    ${(level === 'notyet' || level === 'wrong') && quote && html`<p class="quote">Reread: “${quote}”</p>`}
  </div>`;
}

/* After a test, its facts are the natural next step: two minutes, and they are not in the test */
function dockOf(chapters, isReview) {
  const facts = Math.min(readyFacts(chapters, today()).length, ROUND);
  const address = isReview ? '/round' : `/round/${chapters[0]?.id}`;
  const done = html`<a class="cta ${facts > 0 && 'ghost'}" id="done" href="#/">Done</a>`;
  if (!facts) return done;
  return html`<div class="pair">${done}<a class="cta" id="round" href="#${address}">Practise ${many(facts, 'fact')}</a></div>`;
}

/* at: the time of the test.  id: the chapter whose old test this is, or nothing for the test that has just ended */
export default async function report({ id, at }) {
  const tests = (await library.testsAt(at)).filter(t => !id || t.ch === id);
  if (!tests.length) throw new PlainError('This test is no longer on this device.');
  const results = tests.flatMap(t => t.results), { free } = tests[0];
  const isReview = tests[0].kind === 'review';
  const chapters = library.chapters().filter(c => tests.some(t => t.ch === c.id));
  const titleOf = ch => chapters.find(c => c.id === ch)?.title;

  const tested = chapters.flatMap(c => c.ideas).filter(p => results.some(r => r.idea === p.id));
  const due = nextDue(tested), picks = results.filter(r => r.choice);
  const names = chapters.length > 1 ? many(chapters.length, 'chapter') : chapters[0]?.title;

  const groups = Object.keys(LEVELS).map(level => {
    const list = results.filter(r => r.level === level);
    return list.length > 0 && html`<h2 class="eyebrow">${dot(level)}${LEVELS[level]}</h2>
      <div class="list">${list.map(r => itemOf(r, isReview && titleOf(r.ch)))}</div>`;
  });
  return page({
    name: 'report',
    title: 'What I’ve learnt',
    back: id && `/chapter/${id}`,
    body: html`
      <p class="big-title">${results.length ? `${scoreOf(results)} ideas learnt` : 'No ideas kept'}</p>
      <p class="sub">${[names, dayOf(at)].filter(Boolean).join(' · ')}</p>
      ${picks.length > 0 && html`<p class="sub" id="picks">Multiple choice: ${picks.filter(r => !isMissed(r.choice)).length} of ${picks.length} right</p>`}
      ${groups}
      ${free.trim() && html`<h2 class="eyebrow">At the start you wrote</h2><p class="text small">${free.trim()}</p>`}
      ${due && html`<p class="hint">Next check ${when(due)}. The same ideas, asked in different words.</p>`}`,
    dock: !id && dockOf(chapters, isReview)
  });
}
