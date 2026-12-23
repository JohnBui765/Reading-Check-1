/* The frame that every screen shares: a bar at the top, a body that scrolls, and a dock with the main button. */
import { html, make } from './dom.js';
import { ICONS } from './icons.js';

/* A link that goes one level up (js/router.js) */
const upLink = (address, icon, label) => html`<a class="icon-btn" href="#${address}" data-up aria-label="${label}">${ICONS[icon]}</a>`;

/* name: the id of the screen, for the styles and the tests.  back: the address one level up.
   extra: what stands at the right of the bar. */
export function page({ name, title, back, extra, body, dock }) {
  return frame(name, title, html`${back && upLink(back, 'back', 'Back')}<h1 tabindex="-1">${title}</h1>${extra}`, body, dock);
}

/* The frame of a test and of a round: what is asked, how far you are, and a cross that leaves. Nothing is lost by leaving. */
export function testPage({ name, title, body, dock }) {
  const bar = html`${upLink('/', 'leave', 'Leave. Your answers are kept.')}
    <div class="mid"><h1 tabindex="-1">${title}</h1><span></span></div><span class="count"></span>`;
  return frame(name, title, bar, body, dock, html`<div class="col"><div class="progress"><i></i></div></div>`);
}

function frame(name, title, bar, body, dock, progress) {
  const screen = make(html`<section class="screen" id="${name}">
    <header class="bar col">${bar}</header>${progress}
    <div class="body"><div class="col">${body}</div></div>
    ${dock && html`<footer class="dock"><div class="col">${dock}</div></footer>`}
  </section>`);
  screen.dataset.title = title;
  return screen;
}

/* Fills the bar of a test: the chapter, its book, and "3/12" */
export function paintBar(screen, { title, book = '', step, total }) {
  screen.querySelector('.mid h1').textContent = title;
  screen.querySelector('.mid span').textContent = book;
  const count = screen.querySelector('.count');
  count.textContent = `${step}/${total}`;
  count.setAttribute('aria-label', `${step} of ${total}`);
  paintProgress(screen.querySelector('.progress'), step / total);
}

/* part: from 0 to 1 */
export function paintProgress(bar, part) {
  bar.firstElementChild.style.transform = `scaleX(${part})`;
}

/* For a moment after something new appears, taps do nothing: the second tap of a double tap must not answer the next question */
export function settle(screen) {
  screen.classList.add('settling');
  setTimeout(() => screen.classList.remove('settling'), 300);
}

/* The next question on the same screen: from its top, and VoiceOver reads it */
export function turnTo(screen, heading) {
  screen.querySelector('.body').scrollTop = 0;
  settle(screen);
  heading.focus({ preventScroll: true });
}
