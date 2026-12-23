/* Screens, saving as you type, the phone's keyboard and clipboard, and what every screen shares */
import { S, save } from '../engine/core.js';
import { paintHome } from './home.js';

export const $ = s => document.querySelector(s);
/* book text, answers and the AI's file are never markup */
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const many = (n, word) => n.toLocaleString('en-GB') + ' ' + word + (n === 1 ? '' : 's');
export const dayOf = (iso, month = 'long') => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric' });

/* the four levels: a colour is never shown without its word beside it */
export const LEVELS = { learnt: 'Learnt', partly: 'Partly learnt', notyet: 'Not learnt yet', wrong: 'Misunderstood' };
export const dot = level => '<i class="dot ' + esc(level) + '"></i>';
export const learntOf = list => (list.length ? list.filter(x => x.level === 'learnt').length + ' of ' + list.length + ' learnt' : 'No ideas kept');
/* the first day one of these ideas is due, or undefined */
export const nextDue = ideas => ideas.map(x => x.due).filter(Boolean).sort()[0];

export const chapterOf = id => S.chapters.find(c => c.id === id);
export const ideaOf = item => { const c = chapterOf(item.ch); return c && c.ideas.find(x => x.id === item.idea); };

export let screen = 'home';
export function show(id) {
  saveNow();
  screen = id;
  document.querySelectorAll('.screen').forEach(el => el.classList.toggle('on', el.id === id));
  $('#' + id + ' .body').scrollTop = 0;
  if (id === 'home') paintHome();
}

/* ---------- saving what is typed: within 0.3 s, and at once when the app goes to the background ---------- */
let unsaved = [], timer = 0;
export function saveSoon(which) {
  if (!unsaved.includes(which)) unsaved.push(which);
  timer = timer || setTimeout(saveNow, 300);
}
export function saveNow() {
  clearTimeout(timer); timer = 0;
  if (unsaved.length) save(...unsaved);
  unsaved = [];
}

/* ---------- the iPhone keyboard covers the page instead of making it smaller: #app follows the part you can see ---------- */
let frame = 0, height = 0;
const typing = () => /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName);
function fit() {
  const vv = window.visualViewport, root = document.documentElement;
  frame = 0;
  if (!vv || vv.scale > 1.01) return;   /* zoomed in by hand: leave the page as it is */
  const h = Math.round(vv.height);
  root.style.setProperty('--app-h', h + 'px');
  root.style.setProperty('--app-top', Math.round(vv.offsetTop) + 'px');
  root.classList.toggle('kb', typing() && innerHeight - h > 120);
  if (h < height && typing()) document.activeElement.scrollIntoView({ block: 'nearest' });
  height = h;
}

/* ---------- clipboard: call these straight from a tap, or the iPhone refuses ---------- */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* not allowed here: the older way below */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.readOnly = true;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(ta);
  ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* ok stays false */ }
  ta.remove();
  return ok;
}
/* null when the phone does not let the app read it */
export async function readText() {
  try { return await navigator.clipboard.readText(); } catch (e) { return null; }
}

export function init() {
  const later = () => { frame = frame || requestAnimationFrame(fit); };
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show('home')));
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
    else if (screen === 'home') paintHome();   /* a Home Screen app can stay open for days: ideas become due */
  });
  [window.visualViewport, window].forEach(t => t && t.addEventListener('resize', later));
  if (window.visualViewport) window.visualViewport.addEventListener('scroll', later);
  /* iOS can leave the page scrolled after its keyboard closes */
  document.addEventListener('focusout', () => setTimeout(() => { if (!typing()) scrollTo(0, 0); later(); }, 60));
  /* iOS only applies :active styles when a touch listener exists */
  document.addEventListener('touchstart', () => {}, { passive: true });
  fit();
}
