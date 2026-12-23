/* The service worker: it keeps a copy of the app on the device, so Recall works without internet, and it looks after new versions.

   All of the owner's apps share one site (johnbui765.github.io), so they also share the browser's caches. This worker only opens,
   reads and deletes caches whose names start with PREFIX.

   For every release: add 1 to VERSION, and list every new file in FILES. Otherwise devices keep the old copy. */
const PREFIX = 'reading-check-1-';
const VERSION = 3;

const shellOf = version => `${PREFIX}v${version}`;         /* the files of the app, all saved when it is installed */
const dataOf = version => `${PREFIX}v${version}-data`;     /* content from data/, saved when it is first used */
/* The text recognition is 7 MB and rarely changes, so it has a cache of its own that new versions keep. If those files ever change,
   give them a new folder and this cache a new name. */
const OCR = `${PREFIX}ocr-7.0.0`;

const HOME = './index.html';
const FILES = [
  HOME,
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png',
  './icon-32.png',
  './apple-touch-icon.png',
  './css/app.css',
  './css/screens.css',
  './js/boot.js',
  './js/main.js',
  './js/router.js',
  './js/update.js',
  './js/engine/facts.js',
  './js/engine/json.js',
  './js/engine/new-id.js',
  './js/engine/pages.js',
  './js/engine/plain-error.js',
  './js/engine/prompt.js',
  './js/engine/quotes.js',
  './js/engine/reply.js',
  './js/engine/schedule.js',
  './js/engine/session.js',
  './js/engine/shuffle.js',
  './js/parts/clipboard.js',
  './js/parts/content.js',
  './js/parts/dom.js',
  './js/parts/files.js',
  './js/parts/icons.js',
  './js/parts/keyboard.js',
  './js/parts/ocr.js',
  './js/parts/page.js',
  './js/parts/run.js',
  './js/parts/words.js',
  './js/screens/ask.js',
  './js/screens/chapter.js',
  './js/screens/facts.js',
  './js/screens/form.js',
  './js/screens/home.js',
  './js/screens/report.js',
  './js/screens/round.js',
  './js/screens/settings.js',
  './js/screens/test.js',
  './js/screens/test-check.js',
  './js/screens/test-choose.js',
  './js/screens/test-write.js',
  './js/screens/trouble.js',
  './js/store/backup.js',
  './js/store/db.js',
  './js/store/library.js',
  './js/store/migrate.js',
  './js/store/shapes.js',
  './js/store/state.js'
];

/* ---------- which version runs? ----------
   Recall runs from the oldest version that is saved on this device. A new one is saved beside it and waits. When the owner taps
   Update, the older ones are deleted, so the new one is the oldest that is left, and it runs. Closing the app changes nothing. */
let running = null;

const ownCaches = async () => (await caches.keys()).filter(name => name.startsWith(PREFIX));
/* 'reading-check-1-v3' and 'reading-check-1-v3-data' → 3, other names → NaN */
const versionOf = name => parseInt(name.slice(`${PREFIX}v`.length), 10);

async function findRunning() {
  const versions = (await ownCaches()).filter(name => name === shellOf(versionOf(name))).map(versionOf);
  for (const version of versions.sort((a, b) => a - b)) {
    /* A half-saved version has no home page, so it doesn't count. caches.match never makes a cache; caches.open does. */
    if (await caches.match(HOME, { cacheName: shellOf(version) })) return version;
  }
  return VERSION;
}

const answer = version => ({ running: version, newest: VERSION });

/* Tells every open window, so that no window mixes two versions */
async function tellWindows() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  windows.forEach(w => w.postMessage(answer(running)));
}

/* Keeps the version that runs, this one and the text recognition. Whatever else belongs to this app goes. */
async function tidyUp() {
  running = await findRunning();
  const keep = [shellOf(running), dataOf(running), shellOf(VERSION), dataOf(VERSION), OCR];
  const others = (await ownCaches()).filter(name => !keep.includes(name));
  await Promise.all(others.map(name => caches.delete(name)));
}

/* ---------- a new version is saved ---------- */
async function install() {
  const before = await findRunning();
  /* cache: 'reload' asks GitHub and not the browser's own copy, which can be 10 minutes old */
  const fresh = url => new Request(url, { cache: 'reload' });
  try {
    const shell = await caches.open(shellOf(VERSION));
    await shell.addAll(FILES.map(fresh));
    await renewData(before, fresh);
  } catch (e) {
    if (before !== VERSION) await Promise.all([shellOf(VERSION), dataOf(VERSION)].map(name => caches.delete(name)));
    throw e;   /* the browser tries again later */
  }
}

/* Content that this device has used must also work without internet after the update */
async function renewData(before, fresh) {
  if (before === VERSION || !await caches.has(dataOf(before))) return;
  const used = await (await caches.open(dataOf(before))).keys();
  const data = await caches.open(dataOf(VERSION));
  await Promise.all(used.map(async ({ url }) => {
    const response = await fetch(fresh(url));
    if (response.ok) await data.put(url, response);
  }));
}

self.addEventListener('install', event => event.waitUntil(install()));

async function activate() {
  const names = await ownCaches();
  await tidyUp();
  await self.clients.claim();
  await tellWindows();
  /* Windows of versions 1 and 2 don't understand the message, and what is written there would no longer be saved, so they are
     loaded again. Not with await: they can only load when this function is done, and would wait for it for ever. */
  if (!names.some(name => name.startsWith(`${PREFIX}recall-`))) return;
  const windows = await self.clients.matchAll({ type: 'window' });
  windows.forEach(w => w.navigate(w.url).catch(() => {}));
}

self.addEventListener('activate', event => event.waitUntil(activate()));

/* ---------- the owner taps Update ---------- */
async function update() {
  const older = (await ownCaches()).filter(name => versionOf(name) < VERSION);
  await Promise.all(older.map(name => caches.delete(name)));
  if (self.registration.waiting) return self.skipWaiting();   /* "activate" comes next, and tells the windows */
  await tidyUp();
  return tellWindows();
}

self.addEventListener('message', event => {
  if (event.data === 'versions') event.waitUntil(findRunning().then(version => event.source.postMessage(answer(version))));
  /* 'skipWaiting' is what the pages of versions 1 and 2 say */
  if (event.data === 'update' || event.data === 'skipWaiting') event.waitUntil(update());
});

/* ---------- the page asks for a file ---------- */
const FOLDER = new URL('./', self.location).href;

async function fromShell(request) {
  const isHome = request.url.split(/[?#]/)[0] === FOLDER;
  const saved = await caches.match(isHome ? HOME : request, { cacheName: shellOf(running), ignoreSearch: true });
  if (saved) return saved;
  try {
    return await fetch(request);
  } catch (e) {
    /* no internet: an address nobody knows leads to the app */
    if (request.mode === 'navigate' && !isHome) return Response.redirect(FOLDER);
    throw e;
  }
}

/* Files that are saved the first time they are used */
async function onFirstUse(event, cacheName) {
  const saved = await caches.match(event.request, { cacheName });
  if (saved) return saved;
  const response = await fetch(event.request, { cache: 'no-cache' });
  if (response.ok) {
    const copy = response.clone();
    /* waitUntil: the page has its answer, and the copy may take a moment longer */
    event.waitUntil(caches.open(cacheName).then(cache => cache.put(event.request, copy)).catch(() => {}));
  }
  return response;
}

async function respond(event) {
  if (running === null) {
    const version = await findRunning();
    running ??= version;   /* unless an update has set it meanwhile */
  }
  const path = event.request.url.slice(FOLDER.length);
  if (path.startsWith('data/')) return onFirstUse(event, dataOf(running));
  if (path.startsWith('lib/tesseract/')) return onFirstUse(event, OCR);
  return fromShell(event.request);
}

self.addEventListener('fetch', event => {
  const { method, url } = event.request;
  if (method === 'GET' && url.startsWith(FOLDER)) event.respondWith(respond(event));
});
