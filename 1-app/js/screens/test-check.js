/* Part 3 of the test: checking. The owner's words stand beside the book's, and the owner ticks what was there. */
import { findIdea, withoutIdea } from '../engine/session.js';
import { fill, html, onTap } from '../parts/dom.js';
import { watchKeys } from '../parts/keyboard.js';
import { paintBar, testPage, turnTo } from '../parts/page.js';
import { nameOf } from '../parts/run.js';
import { go } from '../router.js';
import * as library from '../store/library.js';
import { keep } from '../store/state.js';

const DOCK = html`<button class="cta" id="next">Next</button>`;

const checkbox = (i, text, isOn) => html`<label class="row">
  <input type="checkbox" value="${i}" ${isOn && 'checked'}><span class="lbl">${text}</span></label>`;

function bodyOf(run, idea) {
  const { i } = run, said = run.answers[i].trim(), free = run.free.trim();
  return html`
    <p class="eyebrow">Check ${i + 1} of ${run.items.length}</p>
    <h2 class="text" id="ask" tabindex="-1" data-focus>${run.items[i].q}</h2>
    <p class="eyebrow">You wrote</p>
    <p class="text ${!said && 'none'}" id="said">${said || 'Nothing'}</p>
    <p class="eyebrow">The full answer</p>
    <p class="text" id="idea">${idea.idea}</p>
    <p class="eyebrow" id="pointsHead">Tick only what you wrote</p>
    <div class="list" id="points" role="group" aria-labelledby="pointsHead">${idea.points.map((p, k) => checkbox(k, p, run.got[i][k]))}</div>
    <div class="list gap"><label class="row"><span class="lbl">Part of what I wrote is wrong</span>
      <input type="checkbox" role="switch" id="wrong" ${run.wrong[i] && 'checked'}></label></div>
    ${free && html`<p class="eyebrow">At the start you wrote</p><p class="text small" id="free">${free}</p>`}
    ${idea.quote && html`<p class="eyebrow">From your pages</p><blockquote class="quote">${idea.quote}</blockquote>`}
    ${idea.quote && idea.quoteOk === false && html`<p class="hint">The app could not find this quote in your pages, so check it in the book.</p>`}
    ${idea.note && html`<p class="hint">About the book: ${idea.note}</p>`}
    <button class="link-btn quiet" id="drop">Not a key idea? Remove it</button>`;
}

export default function check(run, folders) {
  const screen = testPage({ name: 'check', title: run.title, dock: DOCK });
  const $ = selector => screen.querySelector(selector);
  const ideaNow = () => findIdea(folders, run.items[run.i])?.idea;
  const isLast = () => run.i === run.items.length - 1;

  function paint() {
    const { i } = run, idea = ideaNow();
    run.got[i] = idea.points.map((_, k) => Boolean((run.got[i] || [])[k]));
    paintBar(screen, { ...nameOf(run, folders), step: i + 1, total: run.items.length });
    fill($('.body .col'), bodyOf(run, idea));
    onTap($('#drop'), drop);
    paintNext();
  }

  /* With nothing ticked the button says so: a quick tap must not mark an idea as forgotten by mistake */
  function paintNext() {
    const isNone = !run.got[run.i].some(Boolean) && !run.wrong[run.i];
    if (isNone) $('#next').textContent = 'I wrote none of these';
    else $('#next').textContent = isLast() ? 'See what I’ve learnt' : 'Next';
  }

  /* The next idea that can be checked, or the end of the test */
  function turn() {
    keep('run');
    if (run.i >= run.items.length || !ideaNow()) return go('/test', { replace: true });
    paint();
    return turnTo(screen, $('#ask'));
  }
  function next() {
    run.i++;
    return turn();
  }

  async function drop() {
    if (!confirm('Remove this idea? It will not be asked again.')) return;
    const folder = folders.get(run.items[run.i].ch), rest = withoutIdea(run, folder, run.i);
    await library.saveFolder(folder, rest, { state: [{ id: 'run', value: rest.run }] });
    Object.assign(run, rest.run);
    turn();   /* the next idea has taken its place */
  }

  screen.addEventListener('change', event => {
    const { id, value, checked } = event.target;
    if (id === 'wrong') run.wrong[run.i] = checked;
    else run.got[run.i][value] = checked;
    keep('run');
    paintNext();
  });
  onTap($('#next'), next);
  watchKeys(screen, key => { if (key === 'Enter') $('#next').click(); });
  paint();
  return screen;
}
