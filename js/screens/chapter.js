/* A chapter's own page: how well it is known, its tests, and everything that can be done with it. */
import { today } from '../engine/schedule.js';
import { ROUND, chapterFacts, readyFacts } from '../engine/facts.js';
import { html, onTap } from '../parts/dom.js';
import { page } from '../parts/page.js';
import { isRunning, isUsedBy, startTest } from '../parts/run.js';
import { LEVELS, dayOf, dot, heartOf, learntOf, many, nextDue, scoreOf, when } from '../parts/words.js';
import { go } from '../router.js';
import * as library from '../store/library.js';
import { draftOf, finishing, state } from '../store/state.js';

const link = (address, label, under) => html`<a class="row" href="#${address}">
  <span class="lbl">${label}${under && html`<span class="sub2">${under}</span>`}</span><span class="chev" aria-hidden="true">›</span></a>`;

/* ---------- how well it is known ---------- */
const score = (number, words) => html`<p class="score"><b>${number}</b> <span>${words}</span></p>`;

function headOf({ ideas, facts, book }) {
  const isTested = ideas.some(p => p.level), isPractised = facts.some(p => p.level);
  let title = 'Waiting for the questions';
  if (isTested || isPractised) {
    title = html`${isTested && score(scoreOf(ideas), 'ideas learnt')}${isPractised && score(heartOf(facts), 'facts by heart')}`;
    return html`<div class="scores">${title}</div><p class="sub">${book}</p>`;
  }
  if (ideas.length) title = 'Ready to test';
  else if (facts.length) title = 'Ready to practise';
  return html`<h2 class="big-title">${title}</h2><p class="sub">${book}</p>`;
}

/* What the last file brought, and what was wrong with it, until the next test. Nothing here gives an answer away. */
function newsOf(chapter, study, tests) {
  const isNews = study.at && !(tests.at(-1)?.at > study.at);
  if (!isNews) return '';
  const { ideas, facts } = study, waits = ideas.length && !chapter.ideas.some(p => p.level);
  const lost = ideas.filter(x => x.quote && x.quoteOk === false).length;
  const kinds = [ideas.length && many(ideas.length, 'idea'), facts.length && many(facts.length, 'fact')].filter(Boolean);
  const notes = [
    waits && `${kinds.join(' and ')} ${ideas.length + facts.length === 1 ? 'is' : 'are'} ready.`,
    waits && facts.length && 'The facts give hints, so they wait until you have done the test.',
    ...study.notes,
    ideas.length && !ideas.some(x => x.choice) && 'These questions have no multiple-choice part. To get one, get new questions.',
    lost && `${many(lost, 'quote')} ${lost === 1 ? 'was' : 'were'} not found in your pages. You will see which when you check your answers.`
  ];
  return notes.filter(Boolean).map(text => html`<p class="hint">${text}</p>`);
}

/* ---------- its ideas, facts and tests ---------- */
/* An idea that has not been asked yet is still a secret */
function ideasOf(chapter, study) {
  const asked = chapter.ideas.filter(p => p.level), hidden = chapter.ideas.length - asked.length;
  if (!asked.length) return '';
  const row = p => html`<div class="row idea">${dot(p.level)}<span class="lbl">${study.ideas.find(x => x.id === p.id).idea}
    <span class="sub2">${LEVELS[p.level]}${p.due && ` · next check ${when(p.due)}`}</span></span></div>`;
  return html`<h2 class="eyebrow">Ideas</h2><div class="list">${asked.map(row)}</div>
    ${hidden > 0 && html`<p class="hint">${many(hidden, 'idea')} not asked yet.</p>`}`;
}

function factsOf(chapter) {
  const { id, facts } = chapter, ready = readyFacts([chapter], today()).length;
  if (!facts.some(p => p.level)) return '';
  return html`<h2 class="eyebrow">Facts</h2><div class="list">
    ${link(`/chapter/${id}/facts`, 'See the facts', ready ? `${ready} ready today` : `Next ones ${when(nextDue(facts))}`)}</div>`;
}

function testsOf(id, tests) {
  if (!tests.length) return '';
  const row = t => html`<a class="row" href="#/chapter/${id}/report/${t.at}"><span class="lbl">${dayOf(t.at, 'short')}</span>
    <span class="val">${learntOf(t.results)}</span><span class="chev" aria-hidden="true">›</span></a>`;
  return html`<h2 class="eyebrow">Tests</h2><div class="list">${tests.map(row).reverse()}</div>`;
}

/* ---------- what to do next: one main button ---------- */
function dockOf(chapter) {
  const { id, ideas, facts } = chapter, isTested = ideas.some(p => p.level);
  if (!ideas.length && !facts.length) return html`<a class="cta" id="get" href="#/chapter/${id}/ask/all">Get your questions</a>`;

  const ready = readyFacts([chapter], today()).length;
  const canPractise = facts.length > 0 && (isTested || !ideas.length);
  let label = 'Start the test';
  if (isRunning(id)) label = 'Continue the test';
  else if (isTested) label = 'Test me again';
  /* facts that are ready come first: they take two minutes */
  const isFactsFirst = canPractise && !isRunning(id) && (ready > 0 || !ideas.length);
  /* when nothing is ready, all of them can be practised once more */
  const next = ready > 0 ? many(Math.min(chapterFacts(chapter, today()).length, ROUND), 'fact') : 'again';
  const practise = html`<a class="cta ${!isFactsFirst && 'ghost'}" id="round" href="#/round/${id}">Practise ${next}</a>`;
  if (!ideas.length) return practise;
  const test = html`<button class="cta ${isFactsFirst && 'ghost'}" id="test">${label}</button>`;
  return canPractise ? html`<div class="pair">${test}${practise}</div>` : test;
}

export default async function chapterPage({ id }) {
  const chapter = library.chapter(id);
  const [study, tests] = await Promise.all([library.study(id), library.testsOf(id)]);
  const { ideas, facts } = chapter;

  const screen = page({
    name: 'chapter',
    title: chapter.title,
    back: '/',
    body: html`${headOf(chapter)}${newsOf(chapter, study, tests)}
      ${ideasOf(chapter, study)}${factsOf(chapter)}${testsOf(id, tests)}
      <div class="list more">
        ${ideas.length > 0 && link(`/chapter/${id}/ask/all`, 'Get new questions')}
        ${ideas.length + facts.length > 0 && link(`/chapter/${id}/ask/facts`, facts.length ? 'Get more facts' : 'Get facts to learn by heart')}
        ${link(`/chapter/${id}/edit`, 'Edit the pages', state[draftOf(id)] && 'You have changes that are not saved yet')}
        <button class="row danger" id="delete"><span class="lbl">Delete this chapter</span></button>
      </div>`,
    dock: dockOf(chapter)
  });

  const test = screen.querySelector('#test');
  if (test) onTap(test, async () => { if (await startTest(id)) go('/test'); });
  onTap(screen.querySelector('#delete'), async () => {
    const running = isUsedBy(id) ? ' Your unfinished test will be deleted too.' : '';
    if (!confirm(`Delete “${chapter.title}”, its pages and everything you wrote about it?${running}`)) return;
    await finishing([draftOf(id), isUsedBy(id) && 'run'].filter(Boolean), gone => library.removeChapter(id, gone));
    await go('/', { replace: true });
  });
  return screen;
}
