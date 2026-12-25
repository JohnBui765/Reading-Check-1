/* What the owner sees when a screen can't open: a plain message and a way on, never an empty page. */
import { html } from '../parts/dom.js';
import { page } from '../parts/page.js';
import { plainly } from '../engine/plain-error.js';

export default function trouble(error) {
  const message = plainly(error, 'This part of Recall could not be opened. Check your internet connection, then try again.');
  const screen = page({
    name: 'trouble',
    title: 'That didn’t work',
    back: '/',
    body: html`<p class="text" role="alert">${message}</p>
      <p class="hint">Everything you have saved is safe.</p>`,
    dock: html`<button class="cta" id="again">Try again</button>`
  });
  screen.querySelector('#again').addEventListener('click', () => location.reload());
  return screen;
}
