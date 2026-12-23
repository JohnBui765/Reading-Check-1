/* The quick round: small facts, about two minutes. Its rules are in js/engine/facts.js.
   Every answer is saved at once, so leaving in the middle loses nothing. */
import {
  ROUND, answer, chapterFacts, dropFact, isAskedByHeart, newRound, optionsOf, readyFacts, typeOf
} from '../engine/facts.js';
import { today } from '../engine/schedule.js';
import { content } from '../parts/content.js';
import { fill, html, onTap } from '../parts/dom.js';
import { watchKeys } from '../parts/keyboard.js';
import { paintBar, testPage, turnTo } from '../parts/page.js';
import { heartOf, many, nextDue, when } from '../parts/words.js';
import { go, refresh } from '../router.js';
import * as library from '../store/library.js';

const NEXT_AFTER = 900;   /* milliseconds: after a right answer, the next question comes by itself */

/* ---------- what it looks like ---------- */
const NOTHING = html``;
const BODY = html`
  <div class="fact-card"><p class="eyebrow" id="type"></p><h2 class="ask" id="ask" tabindex="-1" data-focus></h2></div>
  <div id="options"></div>
  <div id="verdict" role="status"></div>
  <div id="after"></div>`;
const REMOVE = html`<button class="link-btn quiet" id="remove">Not interesting? Remove this fact</button>`;

/* picked: undefined until an option is chosen, '' for "I don't know" */
function optionsView(options, right, picked) {
  const isDone = picked !== undefined;
  const row = (text, i) => {
    let mark = '', word = '';
    if (isDone && text === right) [mark, word] = ['yes', 'Right answer'];
    else if (text === picked) [mark, word] = ['no', 'Your answer'];
    return html`<button class="row option ${mark}" data-i="${i}" ${isDone && 'disabled'}><i class="tick"></i>
      <span class="lbl">${text}${word && html`<span class="sub2">${word}</span>`}</span></button>`;
  };
  return html`<div class="list" role="group" aria-labelledby="ask">${options.map(row)}</div>`;
}

/* The sentence from the book, and what the AI said about it */
const proofOf = fact => html`
  ${fact.quote && html`<p class="eyebrow">From your pages</p><blockquote class="quote">${fact.quote}</blockquote>`}
  ${fact.quoteOk === false && html`<p class="hint">The app could not find this sentence in your pages, so check it in the book.</p>`}
  ${fact.note && html`<p class="hint">About the book: ${fact.note}</p>`}`;

const missView = fact => html`<p class="hide">The answer is ${fact.right}.</p>${proofOf(fact)}
  <p class="hint">You will see this one again in a moment.</p>`;
const answerView = fact => html`<p class="eyebrow">The answer</p><p class="ask" id="answer">${fact.right}</p>${proofOf(fact)}`;

function endView(round, missed, facts) {
  return html`<h2 class="big-title" id="ask" tabindex="-1">${round.total - missed.length} of ${round.total} right</h2>
    <p class="sub">${heartOf(facts)} facts by heart. The next ones come back ${when(nextDue(facts))}.</p>
    ${missed.length > 0 && html`<h3 class="eyebrow">Look at these once more</h3>
      <div class="list">${missed.map(f => html`<div class="item"><p>${f.q}</p><p class="text">${f.right}</p></div>`)}</div>`}`;
}

/* ---------- what it does ---------- */
/* id: the chapter to practise, or nothing for everything that is ready today */
export default async function roundPage({ id }) {
  const day = today();
  const picks = id ? chapterFacts(library.chapter(id), day) : readyFacts(library.chapters(), day);
  if (!picks.length) return '/';
  const round = newRound(picks);
  const [folders, types] = await Promise.all([library.folders(round.queue.map(f => f.ch)), content('fact-types')]);

  const screen = testPage({ name: 'round', title: 'Quick round', body: BODY, dock: NOTHING });
  const $ = selector => screen.querySelector(selector);
  const dock = $('.dock .col');

  /* The fact that is asked now: { folder, fact, progress } */
  function now() {
    const { ch, id: factId } = round.queue[0], folder = folders.get(ch);
    const isIt = x => x.id === factId;
    return { folder, fact: folder.study.facts.find(isIt), progress: folder.chapter.facts.find(isIt) };
  }

  /* Step 1: only the question, so the owner tries to remember before looking */
  function ask() {
    const { folder: { chapter }, fact, progress } = now(), type = typeOf(fact, types);
    const isByHeart = isAskedByHeart(progress);
    paintBar(screen, { title: chapter.title, book: chapter.book, step: round.total - round.queue.length + 1, total: round.total });
    $('.fact-card').style.setProperty('--hue', type.hue);
    $('#type').textContent = type.name;
    $('#ask').textContent = fact.q;
    fill($('#options'), isByHeart ? html`<p class="hint">No options this time. Say the answer, then look.</p>` : NOTHING);
    fill($('#verdict'), NOTHING);
    fill($('#after'), NOTHING);
    fill(dock, html`<button class="cta" id="next">${isByHeart ? 'Show the answer' : 'Show the options'}</button>`);
    onTap($('#next'), isByHeart ? showAnswer : showOptions);
    if (screen.isConnected) turnTo(screen, $('#ask'));
  }

  /* Step 2: one tap answers */
  function showOptions() {
    const { fact } = now(), options = optionsOf(fact);
    fill($('#options'), optionsView(options, fact.right));
    fill(dock, html`<button class="link-btn" id="unknown">I don’t know</button>`);
    for (const button of $('#options').querySelectorAll('button')) {
      onTap(button, () => choose(options, options[button.dataset.i]));
    }
    onTap($('#unknown'), () => choose(options, ''));
    turnTo(screen, $('#ask'));
  }

  async function choose(options, picked) {
    const { folder, fact } = now(), isRight = picked === fact.right;
    fill($('#options'), optionsView(options, fact.right, picked));
    fill($('#verdict'), isRight ? html`<p class="hide">Right</p>` : missView(fact));
    fill(dock, isRight ? NOTHING : html`<button class="cta" id="next">Next</button>`);
    if (isRight) {
      setTimeout(() => { if (screen.isConnected) next(); }, NEXT_AFTER);
      return save(isRight);
    }
    onTap($('#next'), next);
    offerRemoval(folder, fact);
    $('#next').focus({ preventScroll: true });
    $('#verdict').scrollIntoView({ block: 'nearest' });
    return save(isRight);
  }

  /* Step 2 by heart: the owner has said the answer, looks, and is honest */
  function showAnswer() {
    const { folder, fact } = now();
    fill($('#options'), NOTHING);
    fill($('#verdict'), answerView(fact));
    fill(dock, html`<div class="pair"><button class="cta ghost" id="missed">I didn’t know it</button>
      <button class="cta" id="knew">I knew it</button></div>`);
    offerRemoval(folder, fact);
    const goOn = isRight => { const saving = save(isRight); next(); return saving; };
    onTap($('#missed'), () => goOn(false));
    onTap($('#knew'), () => goOn(true));
    turnTo(screen, $('#ask'));
  }

  let saving = null;   /* the last answer, on its way to the database */
  function save(isRight) {
    const { folder, progress } = now();
    answer(round, isRight, progress, day);
    saving = library.save({ chapters: [folder.chapter] });
    return saving;
  }

  function next() {
    if (round.queue.length) ask(); else end();
  }

  function offerRemoval(folder, fact) {
    fill($('#after'), REMOVE);
    onTap($('#remove'), async () => {
      if (!confirm('Remove this fact? It will not be asked again.')) return;
      await library.removeFact(folder, fact.id);
      dropFact(round, fact.id);
      next();
    });
  }

  async function end() {
    if (!round.total) return go('/', { replace: true });   /* every fact was removed */
    await saving?.catch(() => {});   /* only then the library knows what is still ready today */
    const chapters = [...folders.values()].map(f => f.chapter);
    const missed = round.missed.map(m => folders.get(m.ch).study.facts.find(f => f.id === m.id));
    const more = Math.min(readyFacts(library.chapters(), day).length, ROUND);
    paintBar(screen, { title: id ? chapters[0].title : 'Quick round', step: round.total, total: round.total });
    fill($('.body .col'), endView(round, missed, chapters.flatMap(c => c.facts)));
    const done = html`<a class="cta ${more > 0 && 'ghost'}" id="done" href="#/" data-up>Done</a>`;
    fill(dock, more ? html`<div class="pair">${done}<a class="cta" id="more" href="#/round">${many(more, 'more fact')}</a></div>` : done);
    if (more && !id) $('#more').addEventListener('click', event => { event.preventDefault(); refresh(); });
    return turnTo(screen, $('#ask'));
  }

  watchKeys(screen, key => {
    if (key === 'Enter') ($('#next') || $('#knew'))?.click();
    else $(`#options [data-i="${key - 1}"]:not(:disabled)`)?.click();
  });
  ask();
  return screen;
}
