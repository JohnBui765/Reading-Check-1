/* Part 1 of the test: writing. First everything the owner remembers, with no hints, then one question for each idea.
   All questions use the same text field, so the keyboard of a phone stays open from one to the next. */
import { html } from '../parts/dom.js';
import { isPC } from '../parts/keyboard.js';
import { paintBar, settle, testPage } from '../parts/page.js';
import { nameOf } from '../parts/run.js';
import { go } from '../router.js';
import { keep } from '../store/state.js';

const FREE = 'What did you learn from this chapter that is worth keeping?';

const BODY = html`
  <p class="eyebrow" id="askN"></p>
  <h2 class="ask" id="ask" aria-live="polite"></h2>
  <p class="hint" id="askHint">Write every idea you remember, in your own words. Keep the book closed.</p>
  <textarea class="field" id="answer" lang="" spellcheck="true" aria-labelledby="ask" placeholder="In your own words"></textarea>`;
const DOCK = html`<button class="link-btn" id="skip">I don’t remember</button><button class="cta" id="next">Next</button>`;

export default function write(run, folders) {
  const screen = testPage({ name: 'write', title: run.title, body: BODY, dock: DOCK });
  const $ = selector => screen.querySelector(selector);
  const answer = $('#answer');

  function paint() {
    const isFree = run.stage === 'free', questions = run.items.length;
    const before = run.kind === 'test' ? 1 : 0;   /* the open question */
    const total = before + questions + run.choices.filter(Boolean).length;
    paintBar(screen, { ...nameOf(run, folders), step: isFree ? 1 : before + run.i + 1, total });
    $('#askN').hidden = isFree;
    $('#askN').textContent = `Question ${run.i + 1} of ${questions}`;
    $('#ask').textContent = isFree ? FREE : run.items[run.i].q;
    $('#askHint').hidden = !isFree;
    answer.value = isFree ? run.free : run.answers[run.i];
    $('#next').disabled = !answer.value.trim();
  }

  /* "Next" and "I don't remember" both go on. Whatever is in the field is kept. */
  function next() {
    if (run.stage === 'free') run.stage = 'ask';
    else if (run.i < run.items.length - 1) run.i++;
    else Object.assign(run, { stage: 'choose', i: 0 });
    keep('run');
    if (run.stage === 'choose') return go('/test', { replace: true });
    paint();
    $('.body').scrollTop = 0;
    settle(screen);
    if (isPC()) answer.focus();
    return undefined;
  }

  answer.addEventListener('input', () => {
    if (run.stage === 'free') run.free = answer.value;
    else run.answers[run.i] = answer.value;
    $('#next').disabled = !answer.value.trim();
    keep('run');
  });
  answer.addEventListener('keydown', event => {   /* on a PC: Ctrl and Enter */
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && answer.value.trim()) next();
  });
  $('#next').addEventListener('click', next);
  $('#skip').addEventListener('click', next);
  $('.dock').addEventListener('mousedown', event => event.preventDefault());   /* a tap here must not close the keyboard */

  if (isPC()) answer.dataset.focus = '';
  paint();
  return screen;
}
