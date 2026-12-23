# Recall — notes for Claude Code

Recall checks what you have really learnt from a book chapter. It is a PWA served by GitHub Pages from this repository's root:
plain HTML, CSS and JavaScript modules, no build step. The files in the repo are exactly the files the browser loads.

## The flow
1. **Add a chapter:** book, chapter title, pages. Screenshots are read on the device, or the text is pasted. No text is fine too:
   the owner then attaches the screenshots in the AI chat.
2. **Get the questions:** the app writes a prompt. The owner pastes it into Claude or ChatGPT, which makes one JSON file, and brings
   the file (or the pasted reply) back.
3. **Test:** "What did you learn from this chapter that is worth keeping?" with no hints, then one written question for each idea,
   then one multiple-choice question for each idea, in a situation that is not in the book. The choices come after all the writing,
   because the options give the ideas away, and before the check, because that shows the answers.
4. **Check:** for each idea the owner ticks the points they wrote.
5. **What I've learnt:** Learnt, Partly learnt, Not learnt yet, Misunderstood, with the owner's own words.
6. **Come back:** each idea returns after 1, 3, 7, 14 and 30 days, worded differently. These reviews are only writing.

Never show an idea, point or quote before the owner has answered: that is the answer key.

## Files
- `index.html` the markup of every screen; `css/app.css` all the styles; `js/main.js` start-up, service worker, update bar
- `js/engine/` no DOM. `core.js` (saved data) · `prompt.js` (the prompt) · `reply.js` (reads the AI's file) · `schedule.js` (days)
  · `session.js` (tests and results) · `pages.js` (tidies recognised text) · `ocr.js` (loads the text recognition)
- `js/ui/` one module per screen: `ui.js` (helpers) · `home.js` · `chapter.js` (add, AI step, chapter page) · `test.js` (writing,
  multiple choice and check) · `report.js` · `settings.js`
- `lib/tesseract/` text recognition (Tesseract.js, Apache Licence 2.0), about 7 MB, loaded only when screenshots are read
- `sw.js` offline cache; `manifest.json` and `icon-*.png` install metadata
- `tests/` `engine.test.mjs` (node --test) and `smoke.cjs` (Playwright); not part of the app

## Data
Saved as JSON text in IndexedDB (database `reading-check-1`, store `kv`) under `recall.chapters`, `recall.run`, `recall.cfg`.
```js
Chapter { id, book, title, text, added: 'YYYY-MM-DD', warning: '', ideas: Idea[], tests: Test[] }   // ideas [] until a file is read
Idea    { id, idea, points: string[], quote, quoteOk: true|false|null, ask: string[], choice: Choice|null, note, seen: 0, box: 0, due: null|'YYYY-MM-DD' }
Choice  { q, right, wrong: string[], why }      // null in files made before version 2
Test    { at: ISO, kind: 'test'|'review', free: '', results: Result[] }
Result  { ch: chapterId, idea: ideaId, text, points, quote, note, q, answer, choice: { q, right, why, picked }|null, got: bool[], wrong: bool, level }
Run     { kind, chapter: id|null, title, items: [{ ch: chapterId, idea: ideaId, q }], stage: 'free'|'ask'|'choose'|'check', i: 0,
          free: '', answers: string[], choices: ({ q, options, right, why, picked: string|null }|null)[], got: bool[][], wrong: bool[] }
          // the unfinished test. picked: the option's text, '' for "I don't know", null until then. No choices before version 2
cfg     { draft: Form|null, left: Form[] }; Form { id: chapterId|null, book, title, text }   // the form as typed; forms left open
level = 'learnt' (every point, and no wrong choice) | 'partly' (some, or every point but a wrong choice) | 'notyet' (none) | 'wrong' (wrote something the book contradicts)
```
A result keeps its own copy of the idea's text, points and quote, so old reports survive when an idea is removed or replaced.

## Engine functions
```js
// core.js
VERSION; Store /* open() get(k,d) set(k,v) remove(k) live mode saved(k) */; S /* { chapters, run, cfg } */
loadState(); save(...which) /* 'chapters' 'run' 'cfg'; none = all */; uid() /* 6 characters */; init()
backup() → JSON text;  restore(text) → number of chapters read, or throws Error(message to show)   // merges, never deletes
// schedule.js (pure)
INTERVALS = [1, 3, 7, 14, 30]; today(); addDays(day, n); isDue(idea, day); whenText(due, day) /* 'today' 'tomorrow' 'in 5 days' */
after(idea, level, day) → { box, due }
// prompt.js (pure)
buildPrompt(chapter) → text;  fileName(chapter)
// reply.js (pure)
readReply(text, chapter) → { ideas: Idea[], warning, problems: string[] }, or throws Error(message to show)
quoteFound(quote, text) → boolean
// session.js (pure: chapters and run are passed in)
newTest(chapter, random); newReview(chapters, day, max = 10) → Run|null; dueCount(chapters, day); levelOf(got, wrong, missed)
choicesOf(run) → Run.choices or []; place(run) → [2, 5], where the run is in its stage; isMissed(choice)
finish(run, chapters, day, nowISO) → Test   // updates box, due and seen, adds a Test to each chapter; returns all the results together
standing(chapter) → [{ id, idea, due, level|null }]   // the latest level of each idea
dropIdea(run, chapters, i)   // removes item i from the run and its idea from the chapter
// pages.js (pure)
pageOrder(files) → files, by number when only the numbers in their names differ
pageText(data, height) → text;  joinPages(texts);  wordCount(text);  stopsEarly(text) → boolean
// ocr.js
readImages(files, onProgress(done, total)) → Promise<string>   // throws Error(message to show)
```

## Rules
1. No frameworks, build steps, CDNs, web fonts or requests to other sites. The owner's pages never leave the device by themselves.
2. Text from the owner, from screenshots and from the AI's file is never markup: use `textContent`, or `esc()` inside `innerHTML`.
3. The look comes from Drill (Arithmetic-Training-1): its colour tokens, system fonts, 8-pt spacing, hairlines, light theme only,
   `prefers-reduced-motion`, 44-px tap targets, a layout that works at 320 px. Grey interface; colour only for the four levels
   and for right and wrong in the multiple choice, always with a word beside it.
   But this is an app about books: sentences, not sums. Large calm text, room to write, no number controls.
4. Never lose what the owner wrote. The unfinished test and the new-chapter form are saved as they are typed.
5. All apps on johnbui765.github.io share one site. Manifest `id` is `/Reading-Check-1/`; cache names start with `reading-check-1-`
   and the service worker deletes only those; the database is `reading-check-1`.
6. For every release change `VERSION` in `sw.js` and `js/engine/core.js` together, and list every new file in `SHELL`.
7. This repository may be public: never add a book's pages or a real chapter's test to it. Test material is written for the tests.
8. UI text is plain British English.

## Why the multiple choice works as it does
- A right choice can be a guess, so it never raises a level; a wrong one turns "learnt" into "partly".
- Three options: a third wrong one adds little (Rodriguez 2005). The app puts them in a new order for each test.
- The right answer and its reason appear at once, so a wrong option isn't remembered as true (Butler and Roediger 2008).

## Commands
- Serve: `python3 -m http.server 8000`, then open http://localhost:8000/
- Test: `node --test tests/engine.test.mjs`, then `node tests/smoke.cjs http://localhost:8000/`
