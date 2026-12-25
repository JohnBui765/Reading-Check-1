# Recall: notes for Claude Code

Recall checks what you have really learnt from a book chapter, and helps you to learn its best facts by heart. It is a PWA
(an installable web app) for an iPhone (Safari, added to the Home Screen) and a Windows PC (Chrome or Edge). GitHub Pages serves
it from this repository's root at johnbui765.github.io/Reading-Check-1/.

## What it does
1. **Add a chapter:** book, title, pages. Screenshots are read on the device, or the text is pasted. No text is fine too: the
   owner then attaches the screenshots in the AI chat.
2. **Get the questions:** the app writes a prompt. The owner pastes it into Claude or ChatGPT, which makes one JSON file, and
   brings back the file or the pasted reply.
3. **Written test:** "What did you learn from this chapter that is worth keeping?" with no hints, one written question for each
   idea, then one multiple-choice question for each idea in a situation that is not in the book. Then the owner ticks the points
   they wrote. Every idea is Learnt, Partly learnt, Not learnt yet or Misunderstood.
4. **Quick round:** small facts, about two minutes. Question, tap, three options, one tap. A right answer goes on by itself. A
   wrong one shows the sentence from the book, and the fact comes back later in the same round. After the 7-day wait there are no
   options: say it, look, be honest. That is "by heart".
5. **Come back:** ideas and facts return after 1, 3, 7, 14 and 30 days. Ideas are then asked in other words, only in writing.

Never show an idea, a fact or a quote before the owner has been asked: that is the answer key. New facts wait for the chapter's
test, because they give hints.

## Rules
**Architecture**
- No build step, no frameworks, CDNs, web fonts or requests to other sites. The files here are exactly what the browser loads.
- `index.html` is only the shell. One module for each job. Content is in `data/` as JSON, never in the code: adding or fixing
  content must not require touching JavaScript.
- Write small, readable modules (200 lines at most) with comments that say why: the owner reads them to learn. Plain words.

**Offline and updates**
- The app shares one site (johnbui765.github.io) with the owner's other apps. Cache names start with `reading-check-1-`, and
  `sw.js` opens, reads and deletes only those. The same goes for the database (`reading-check-1`) and localStorage
  (`reading-check-1:`).
- The files of the app are cached at install. Content is cached when it is first used.
- No silent updates: "Update ready" waits until the owner taps Update. For every release add 1 to `VERSION` in `sw.js`, the only
  place where it is written.
- In `manifest.json` the `id` is exactly `/Reading-Check-1/` (never `./` or `/`); `start_url` and `scope` are `./`.

**Data**
- Saved data goes through `js/store/db.js` only. Never lose what the owner wrote: when a format changes, migrate it.
- A backup file holds everything. Files from older versions must stay readable.
- Private material, such as the pages of a real book or a real chapter's test, is never put in this repository: it is public.
  Test material is written for the tests.

**Quality**
- The first screen is usable within a second on an iPhone XS, and nothing blocks the page for long.
- Everything to tap is at least 44 px. It works with VoiceOver and the keyboard, has readable contrast, and honours dark mode and
  reduced motion. The narrowest screen is 320 px.
- When something is missing (internet, a file, storage, room), say so in plain words. Never an empty page.
- There is no sound yet. If there ever is: it only starts from a tap (iOS), with a clear message when the sound is off.
- Text from the owner, a book or an AI is never markup: use `` html`…` `` (`js/parts/dom.js`), and nothing else that writes markup.
- UI texts are plain British English.

**The look** comes from Drill (Arithmetic-Training-1): system fonts, 8-point spacing, hairlines, a grey interface. A colour always
means something: green, orange and red for how well something is known (always with the word beside it), and one soft tint for each
type of fact. But this is an app about books: sentences, large calm text, room to write.

**Delivery**
- Never commit or push to the owner's repositories, and make no pull requests. Deliver a zip with the exact list of files to
  upload and files to delete, and an assessment: what changed, what was tested, what could not be tested, and what the owner should
  check on their own iPhone and PC.
- The zip holds the files in the folders of this repository and nothing else, at most 100. So the owner can extract it, select
  everything and drag it to GitHub in one go. The lists go beside the zip, not inside it.
- Every feature has browser tests at the size of an iPhone and of a PC. Run all tests before a delivery.
- Keep this file up to date.

## Files
```
index.html            the shell: metadata, icons, splash screens, an empty <main>, the bar for "Update ready" and for problems
manifest.json  icon-*.png  apple-touch-icon.png  splash/   what a phone or PC needs to install it
sw.js                 the service worker: offline copy and versions
css/app.css           colours (light and dark), type, and what several screens share
css/screens.css       what only one screen needs
data/prompt.json      the words of the prompt
data/fact-types.json  the types of facts: name, colour, and how the prompt explains them
js/boot.js            a plain message when the app can't start
js/main.js            start-up, two windows, errors nobody expected
js/router.js          address → screen, Back, scroll position
js/update.js          "Update ready", and the version that runs
js/engine/            the rules. Pure: no browser, no saved data, so node can test it
  facts.js              the quick round               session.js     the written test and the reviews
  schedule.js           days, boxes, what is due      reply.js       reads the AI's file, leaves out what is wrong
  prompt.js             puts the prompt together      quotes.js      is a quote really in the pages?
  json.js               repairs bent JSON             pages.js       tidies recognised text
  plain-error.js        errors in the owner's words   new-id.js  shuffle.js
js/store/             the saved data
  db.js                 the only module that opens the database        migrate.js   from one format to the next
  library.js            chapters, questions, pages, tests              shapes.js    checks whatever comes from outside
  state.js              what the owner is in the middle of             backup.js    everything out, everything in
js/parts/             what several screens share
  dom.js  page.js  words.js  icons.js  keyboard.js  clipboard.js  files.js
  content.js            reads data/*.json             run.js         starts and names the unfinished test
  ocr.js                reads screenshots (loads lib/tesseract/ when it is needed)
js/screens/           one module for each screen; the test has four: test.js opens test-write, test-choose or test-check
lib/tesseract/        text recognition made by others (Tesseract.js 7.0.0, Apache Licence 2.0), 7 MB
tests/                not part of the app, and not published (_config.yml)
```

## How the parts fit together
- **Layers:** engine ← store ← parts ← router ← screens. A module only imports from its own layer or the ones below. The router
  and the screens know each other: a screen calls `go()`, and the router loads the screen. `main.js` starts everything. `update.js`
  needs nobody; Settings asks it for the version. `tests/files.test.mjs` checks all of this.
- **A screen** is a file in `js/screens/` that exports one function. It gets the values of its address, for example `{ id }`, may be
  `async`, and returns either an element made with `page()` or `testPage()`, or the address of another screen to open instead.
- **Actions** use `onTap()`, which ignores a second tap until the first one is done. After a change to the page call `turnTo()` or
  `settle()`, so a double tap doesn't hit what has just appeared.
- **Errors:** throw a `PlainError` with words for the owner. The router shows it as a screen; an error after a tap appears in the
  bar above the main button (`js/main.js`). Any other error is a mistake in the code, and gets a general message.

## Saved data
IndexedDB `reading-check-1`, format 2 (`steps` in `js/store/migrate.js`). Every record has an `id`:
```
chapters  { id, book, title, added, changed, ideas: Progress[], facts: Progress[] }       small, always in memory
study     { id, at, notes[], ideas: Idea[], facts: Fact[] }                               id: the chapter's
pages     { id, text }
tests     { id: 'chapter-time', ch, at, kind: 'test'|'review', free, results: Result[] }  indexes: ch, at
state     { id: name, value }                                                             see below
kv        what versions 1 and 2 saved. A safety copy, no longer read

Progress  { id, level: 'learnt'|'partly'|'notyet'|'wrong'|null, seen, box: 0–5, due: '2026-12-23'|null }
Idea      { id, idea, points[], quote, quoteOk: true|false|null, ask[], choice: { q, right, wrong[], why }|null, note }
Fact      { id, type, q, right, wrong[], quote, quoteOk, note }
Result    { ch, idea, text, points[], quote, note, q, answer, choice: { q, right, why, picked }|null, got[], wrong, level }
state     run          { kind, chapter, title, items: [{ ch, idea, q }], stage: 'free'|'ask'|'choose'|'check', i, free, answers[],
                         choices: ({ q, options[], right, why, picked: text|''|null }|null)[], got[][], wrong[] }
          draft-new    { book, title, text }: the form for a new chapter
          draft-<id>   the same for changes to a chapter
```
A result copies the idea's words, so an old report stays whole when the idea is replaced.

**Three rules for saving**
1. Whatever the owner is in the middle of is a record of its own in `state`. Change it, then call `keep(name)`: it is noted in
   localStorage and saved within 0.3 seconds.
2. Memory follows the database, never the other way round. `library.chapter()` and `library.folders()` give copies: change the copy,
   then `library.save()`. When that fails, the app still shows what is really saved.
3. What finishes something (the last step of a test, saving a form) removes the unfinished part in the same transaction:
   `await finishing(['run'], gone => library.save({ chapters, tests }, gone))`. So nothing is lost and nothing counts twice.

Two windows tell each other about every change (`BroadcastChannel`), and the other one reads everything again.

## The AI's file
`{ app, id, questions[], answers[], choices[], facts[], warning }`: flat lists, so that a reply that was cut off can still be used in
part. `n` connects a question, its answer and its choice. `reply.js` keeps what is whole and reports the rest without giving an answer
away. A fact is left out when its sentence is not in the pages, or when a number in its answer is not in that sentence.

## The service worker
- Recall runs from the oldest version that is saved on the device. A new one is saved beside it as `reading-check-1-v4` and waits.
  Update deletes the older ones, and every window loads again.
- Caches: `…-v3` the files of the app, `…-v3-data` content, `…-ocr-7.0.0` the text recognition, which new versions keep.
- The page says `'versions'` or `'update'`; the worker answers `{ running, newest }`. Never change these words: a page of an old
  version talks to the worker of a new one. (`'skipWaiting'` is what versions 1 and 2 say.)

## Recipes
- **A new file:** add it to `FILES` in `sw.js`. If the first screen needs it, also as `modulepreload` in `index.html`.
- **A new screen:** a file in `js/screens/`, and one line in `SCREENS` in `js/router.js`.
- **A new type of fact:** only `data/fact-types.json`. Choose a hue that is far from the others. The last type of the list also takes
  what nobody knows.
- **Other words in the prompt:** only `data/prompt.json`. Each `mark` must stay a sentence that no reply contains.
- **A content file with another shape:** give it a new name, because an old version may still ask for the old one.
- **A new storage format:** add a step at the end of `steps` in `js/store/migrate.js`. Never change a step that was released.
  Change `js/store/shapes.js` with it, and raise `FORMAT` in `js/store/backup.js` when older versions could not read the new file.
- **New text recognition:** a new folder in `lib/`, and a new cache name in `sw.js`.
- **A release:** `VERSION` + 1, all tests, then the zip.

## Why it works as it does
- Trying to remember teaches more than reading again, so a question always comes before its options.
- A right choice can be a guess, so in the written test it raises nothing, but a wrong one turns "learnt" into "partly learnt".
- Three options are enough: a fourth adds little (Rodriguez 2005). They come in a new order each time.
- The right answer appears at once, so that a wrong option isn't remembered as true (Butler and Roediger 2008).
- In a round only the first answer moves a fact. Being right a minute later proves nothing. Practice before the day is always
  allowed, and moves nothing either.
- An AI can invent a quote. A wrong fact is worse than no fact, because the owner would learn it by heart.

## Commands
- Look at it: `python3 -m http.server 8000`, then http://localhost:8000/ (modules need a server, so opening the file doesn't work)
- Rules, saved data and files, in 2 seconds: `node --test tests/*.test.mjs`
- The app in a browser, in about 1.5 minutes: `node --test --test-concurrency=4 tests/browser/*.test.cjs` (needs `playwright`;
  when that is installed globally, put `NODE_PATH=$(npm root -g)` in front)
- `tests/browser/tools.cjs` has what the browser tests share, such as `openApp`, `addChapter` and `sampleChapter`.
