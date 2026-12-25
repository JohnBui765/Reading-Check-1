/* Which screen belongs to which address.
   An address is the part after the # sign: https://…/Reading-Check-1/#/chapter/k7m2xq. So a reload opens the same screen, and
   the browser's Back button and the iPhone's swipe work.
   To add a screen: write one file in js/screens/, and one line here. */
import { settle } from './parts/page.js';
import trouble from './screens/trouble.js';
import { flush } from './store/state.js';

/* address → file in js/screens/. ":id" stands for any value; the screen receives it as { id }. */
const SCREENS = {
  '/': 'home',
  '/add': 'form',
  '/chapter/:id': 'chapter',
  '/chapter/:id/edit': 'form',
  '/chapter/:id/ask/:kind': 'ask',
  '/chapter/:id/facts': 'facts',
  '/chapter/:id/report/:at': 'report',
  '/report/:at': 'report',
  '/test': 'test',
  '/round': 'round',
  '/round/:id': 'round',
  '/settings': 'settings'
};

const here = () => location.hash.slice(1) || '/';
const scroller = () => document.querySelector('#app .body');

function match(address) {
  const parts = address.split('/');
  for (const [pattern, screen] of Object.entries(SCREENS)) {
    const names = pattern.split('/');
    if (names.length !== parts.length) continue;
    if (!names.every((name, i) => name.startsWith(':') || name === parts[i])) continue;
    const values = names.map((name, i) => [name.slice(1), decodeURIComponent(parts[i])]);
    return { screen, params: Object.fromEntries(values.filter((_, i) => names[i].startsWith(':'))) };
  }
  return { screen: 'home', params: {} };
}

/* ---------- showing a screen ---------- */
let turn = 0;

/* Every screen file exports one function: it gets the values from the address, and returns the element to show or another
   address to open instead. It may take its time (async) to read the saved data. */
async function show() {
  const mine = ++turn;
  const old = document.querySelector('#app > .screen');
  if (old) old.inert = true;   /* it is closing: a second tap or key must not do anything any more */
  flush();                     /* what was typed there */
  let next;
  try {
    const { screen, params } = match(here());
    const { default: open } = await import(`./screens/${screen}.js`);
    next = await open(params);
  } catch (error) {
    next = trouble(error);
  }
  if (mine !== turn) return undefined;   /* meanwhile the owner went somewhere else */
  if (typeof next === 'string') return go(next, { replace: true });
  return place(next);
}

const bars = document.getElementById('bars');

function place(element) {
  const { title } = element.dataset;
  document.title = title === 'Recall' ? title : `${title} · Recall`;
  /* "Update ready" and problems stand above the main button of whatever screen is open, so they never cover it */
  element.insertBefore(bars, element.querySelector('.dock'));
  document.getElementById('app').replaceChildren(element);
  scroller().scrollTop = history.state?.scroll || 0;
  settle(element);
  /* moving the focus tells VoiceOver that this is a new screen */
  (element.querySelector('[data-focus]') || element.querySelector('h1')).focus({ preventScroll: true });
}

/* The app can't go on: says why, on a screen of its own */
export const fail = error => place(trouble(error));

/* ---------- moving around ----------
   Each entry of the browser's history remembers where it was opened from, and how far it was scrolled. */
function rememberScroll() {
  if (scroller()) history.replaceState({ ...history.state, scroll: scroller().scrollTop }, '');
}

/* replace: the new screen takes the place of this one, so Back doesn't return here */
export function go(address, { replace = false } = {}) {
  rememberScroll();
  if (replace) history.replaceState({ from: history.state?.from }, '', `#${address}`);
  else history.pushState({ from: here() }, '', `#${address}`);
  return show();
}

/* One level up. When that is where the owner came from, it goes back in the history, so Back never runs in circles. */
export function up(address) {
  if (history.state?.from === address) history.back();
  else go(address, { replace: true });
}

/* The same screen again, with the newest data */
export function refresh() {
  rememberScroll();
  return show();
}

/* ---------- start ---------- */
export function start() {
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', show);
  /* links to a screen; Ctrl or Shift and a click still opens a new window on a PC */
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#/"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const address = link.getAttribute('href').slice(1);
    if ('up' in link.dataset) up(address); else go(address);
  });
  return show();
}
