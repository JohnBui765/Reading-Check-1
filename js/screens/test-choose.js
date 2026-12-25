/* Part 2 of the test: one multiple-choice question for each idea, in a new situation.
   It comes after all the writing, because the options give the ideas away. */
import { isMissed, place } from '../engine/session.js';
import { fill, html } from '../parts/dom.js';
import { watchKeys } from '../parts/keyboard.js';
import { paintBar, testPage, turnTo } from '../parts/page.js';
import { nameOf } from '../parts/run.js';
import { go } from '../router.js';
import { keep } from '../store/state.js';

const BODY = html`
  <p class="eyebrow" id="askN"></p>
  <h2 class="ask long" id="ask" tabindex="-1" data-focus></h2>
  <div class="list" id="options" role="radiogroup" aria-labelledby="ask"></div>
  <div id="verdict" role="status"></div>`;
const DOCK = html`<button class="link-btn" id="unknown">I don’t know</button><button class="cta" id="next">Check</button>`;

/* After the check, the right option and the chosen one say what they are, and nothing can change any more */
function optionOf(choice, text, i) {
  const isDone = choice.picked !== null, isPicked = text === choice.picked;
  let mark = '', word = '';
  if (isDone && text === choice.right) [mark, word] = ['yes', 'Right answer'];
  else if (isDone && isPicked) [mark, word] = ['no', 'Your answer'];
  return html`<label class="row option ${mark}">
    <input type="radio" name="option" value="${i}" ${isPicked && 'checked'} ${isDone && 'disabled'}>
    <span class="lbl">${text}${word && html`<span class="sub2">${word}</span>`}</span></label>`;
}

function verdictOf(choice) {
  let title = 'You are right';
  if (isMissed(choice)) title = choice.picked ? 'Not right' : 'The answer';
  return html`<p class="eyebrow">${title}</p><p class="text">${choice.why || choice.right}</p>`;
}

export default function choose(run, folders) {
  const screen = testPage({ name: 'choose', title: run.title, body: BODY, dock: DOCK });
  const $ = selector => screen.querySelector(selector);
  const choice = () => run.choices[run.i];
  const marked = () => $('input:checked');

  function paint() {
    const now = choice(), isDone = now.picked !== null;
    const [step, total] = place(run), before = 1 + run.items.length;   /* the writing */
    paintBar(screen, { ...nameOf(run, folders), step: before + step, total: before + total });
    $('#askN').textContent = `Multiple choice ${step} of ${total}`;
    $('#ask').textContent = now.q;
    fill($('#options'), html`${now.options.map((text, i) => optionOf(now, text, i))}`);
    fill($('#verdict'), isDone ? verdictOf(now) : html``);
    $('#unknown').hidden = isDone;
    $('#next').textContent = isDone ? 'Next' : 'Check';
    $('#next').disabled = !isDone;
  }

  function answer(text) {
    choice().picked = text;
    keep('run');
    paint();
    $('#next').focus({ preventScroll: true });
    $('#verdict').scrollIntoView({ block: 'nearest' });
  }

  function next() {
    if (choice().picked === null) return marked() && answer(choice().options[marked().value]);
    do run.i++; while (run.i < run.items.length && !choice());   /* some ideas have no multiple-choice question */
    keep('run');
    if (run.i === run.items.length) return go('/test', { replace: true });
    paint();
    return turnTo(screen, $('#ask'));
  }

  $('#options').addEventListener('change', () => { $('#next').disabled = false; });
  $('#next').addEventListener('click', next);
  $('#unknown').addEventListener('click', () => answer(''));
  watchKeys(screen, key => {
    if (key === 'Enter') next();
    else if (choice().picked === null) $(`input[value="${key - 1}"]`)?.click();
  });
  paint();
  return screen;
}
