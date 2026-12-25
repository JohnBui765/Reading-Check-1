/* Start-up: first the saved data, then the first screen, then whatever keeps watch in the background. */
import { plainly } from './engine/plain-error.js';
import { watchKeyboard, watchScrollKeys } from './parts/keyboard.js';
import { fail, refresh, start } from './router.js';
import * as db from './store/db.js';
import * as library from './store/library.js';
import * as state from './store/state.js';
import { watchUpdates } from './update.js';

watchKeyboard();
watchScrollKeys();
try {
  await db.open();
  await Promise.all([library.open(), state.open()]);
  await start();
} catch (error) {
  fail(error);
}
watchUpdates();

/* ---------- the app comes and goes ---------- */
/* A phone can close an app in the background without a word, so everything is saved when it goes there */
window.addEventListener('pagehide', state.flush);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') state.flush();
  /* an app on the Home Screen can stay open for days: ideas and facts become due */
  else if (document.querySelector('#home')) refresh();
});

/* ---------- two windows on a PC ----------
   When one window saves something, the other one reads everything again, so it never shows or saves old data. If the owner has
   just typed or ticked something there, it waits until they leave that window: the screen must not change under their hands. */
let isBusy = false, isStale = false;
async function catchUp() {
  isStale = false;
  await Promise.all([library.open(), state.reread()]);
  refresh();
}
db.onOtherWindow(() => {
  isStale = true;
  if (!isBusy) catchUp();
});
window.addEventListener('input', () => { isBusy = true; });
window.addEventListener('blur', () => {
  isBusy = false;
  state.flush();   /* the other window hears about the last letters at once */
  if (isStale) catchUp();
});

/* ---------- an error that no screen expected ---------- */
const problem = document.getElementById('problem');
function tell(error) {
  if (!error) return;
  problem.querySelector('.lbl').textContent = plainly(error,
    'Something went wrong. What you wrote before is saved. If it happens again, close Recall and open it again.');
  problem.hidden = false;
}
problem.querySelector('button').addEventListener('click', () => { problem.hidden = true; });
window.addEventListener('error', event => tell(event.error));
window.addEventListener('unhandledrejection', event => tell(event.reason));
