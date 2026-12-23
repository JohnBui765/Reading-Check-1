/* Start-up: the saved data, every screen's listeners in a fixed order, then the service worker and its update bar */
import { VERSION, S, Store, loadState, init as initCore } from './engine/core.js';
import { $, show, init as initUi } from './ui/ui.js';
import { init as initHome } from './ui/home.js';
import { init as initChapter } from './ui/chapter.js';
import { init as initTest } from './ui/test.js';
import { init as initReport } from './ui/report.js';
import { init as initSettings } from './ui/settings.js';

/* A new release waits until the owner says so: it installs in the background, then a bar says that it is ready.
   Update tells it to take over and reloads (what is written is saved as it is typed, so nothing is lost); otherwise
   the new version starts the next time Recall is opened afresh. */
let updating = false;
function offerUpdate(reg) {
  if (!reg.waiting || !navigator.serviceWorker.controller) return;   /* the very first install needs no prompt */
  $('#update').hidden = false;
  $('#updateBtn').onclick = () => {
    updating = true;
    $('#updateBtn').disabled = true;
    $('#updateMsg').textContent = 'Updating…';
    if (reg.waiting) reg.waiting.postMessage('skipWaiting');
  };
  $('#updateLater').onclick = () => { $('#update').hidden = true; };
}

initCore();
await Store.open();
loadState();
initUi();
initHome();
initChapter();
initTest();
initReport();
initSettings();
show('home');
$('#noStore').hidden = Store.live;
window.__recall = { version: VERSION, state: () => S, saved: k => Store.saved(k), mode: () => Store.mode };   /* for the tests */

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  navigator.serviceWorker.register('./sw.js').then(reg => {
    offerUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offerUpdate(reg); });
    });
    /* a Home Screen app can stay open for days: look for a new release whenever it comes back to the front */
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
