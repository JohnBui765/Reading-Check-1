/* New releases. sw.js saves a new version in the background and keeps running the old one. This module asks it which version
   runs and which one is the newest, and shows "Update ready" while they differ. Nothing changes until the owner taps Update. */

const bar = document.getElementById('update');
let registration = null;
let mine = null;      /* the version that this window runs */
let later = null;     /* the version the owner put off until the next start */

/* The same as mine, for other modules: version.then(number => …). It is a promise because the worker needs a moment to answer,
   and at the very first visit it only answers when the app is saved on this device. */
let isKnown;
export const version = new Promise(resolve => { isKnown = resolve; });

const newestWorker = () => registration.waiting || registration.active;
const ask = () => newestWorker()?.postMessage('versions');

/* The worker answers { running, newest }, and also says it to every window when an update has been chosen in one of them */
function onAnswer({ data }) {
  if (!data?.running) return;
  mine ??= data.running;
  isKnown(mine);
  if (data.running !== mine) location.reload();   /* what is typed is saved as it is typed */
  else bar.hidden = data.newest === mine || data.newest === later;
  bar.dataset.newest = data.newest;
}

export async function watchUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  serviceWorker.addEventListener('message', onAnswer);
  bar.querySelector('#updateLater').addEventListener('click', () => {
    later = Number(bar.dataset.newest);
    bar.hidden = true;
  });
  bar.querySelector('#updateNow').addEventListener('click', event => {
    event.target.disabled = true;
    event.target.textContent = 'Updating…';
    newestWorker().postMessage('update');
  });
  try {
    registration = await serviceWorker.register('./sw.js');
  } catch (e) {
    return;   /* no internet, or not allowed here: Recall works without it, but only online */
  }
  const watch = worker => worker?.addEventListener('statechange', () => { if (worker.state === 'installed') ask(); });
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));
  serviceWorker.ready.then(ask);
  /* an app on the Home Screen can stay open for days: look for a new release whenever it comes back to the front */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
}
