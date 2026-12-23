/* Recall — offline shell.
   All of the owner's apps share one site (johnbui765.github.io), so they share the browser's cache storage.
   This worker only opens, reads and deletes caches whose names start with PREFIX.
   Bump VERSION after you change any file, or phones keep the old copy. SHELL lists every file of the app except lib/.
   A new version installs quietly, then waits: the page says so, and it takes over when the owner taps Update
   (the page sends 'skipWaiting'). */
const PREFIX = 'reading-check-1-';
const VERSION = 'recall-v1';   /* keep in step with VERSION in js/engine/core.js */
const CACHE = PREFIX + VERSION;
/* The text recognition is 7 MB and rarely changes: it is saved on first use, in a cache of its own that new releases keep.
   Change this name only when the files in lib/tesseract/ change. */
const OCR = PREFIX + 'ocr-7.0.0';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './css/app.css',
  './js/main.js',
  './js/engine/core.js',
  './js/engine/ocr.js',
  './js/engine/pages.js',
  './js/engine/prompt.js',
  './js/engine/reply.js',
  './js/engine/schedule.js',
  './js/engine/session.js',
  './js/ui/chapter.js',
  './js/ui/home.js',
  './js/ui/report.js',
  './js/ui/settings.js',
  './js/ui/test.js',
  './js/ui/ui.js'
];

self.addEventListener('install', e => {
  /* cache: 'reload' skips the browser's HTTP cache (GitHub Pages allows 10 minutes),
     so a new CACHE never fills up with the previous release's files */
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== OCR)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Cache first, from this app's own caches only (the global caches lookup would search every app's caches). */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), folder = new URL('./', self.location).pathname;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(folder)) return;
  e.respondWith(caches.open(url.pathname.startsWith(folder + 'lib/tesseract/') ? OCR : CACHE).then(cache =>
    cache.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) e.waitUntil(cache.put(req, res.clone()).catch(() => {}));   /* waitUntil: a big file takes a moment to save */
      return res;
    }).catch(err => {
      /* offline: a page opens the app; anything else fails, so the app can say what is wrong */
      if (req.mode === 'navigate') return cache.match('./index.html');
      throw err;
    }))
  ));
});
