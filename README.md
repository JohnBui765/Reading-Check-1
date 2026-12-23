# Recall

Address: **https://johnbui765.github.io/Reading-Check-1/**

Finds out what you have really learnt from a book chapter, and brings it back before you forget it.

## How it works

1. **Add a chapter.** Choose the screenshots of its pages and the app reads them on the phone, or paste the text.
2. **Get the questions.** Copy the app's prompt into Claude or ChatGPT. It makes one file with 3 to 5 key ideas and the questions for each. Bring the file back.
3. **Take the test.** First write everything you remember, with no hints. Then answer one question for each idea in your own words. Last comes the multiple choice: one new situation for each idea.
4. **Check yourself.** Tick the points you wrote.
5. **See what you've learnt.** Every idea ends up as learnt, partly learnt, not learnt yet or misunderstood, beside your own words.
6. **Come back.** Each idea returns after 1, 3, 7, 14 and 30 days with a different question, or sooner if you forget it.

The writing shows what you remember. The multiple choice shows whether you can use an idea in a simple new situation. A right choice can be a guess, so it never makes an idea "learnt", but a wrong one keeps it at "partly learnt".

## Put it on your iPhone

1. Open the address in **Safari**, tap **Share**, then **Add to Home Screen**.
2. Open it from the Home Screen once while you are online. After that it works without internet, except the first time you read screenshots (a 7 MB download) and the step in Claude or ChatGPT.

Your pages, answers and results are saved on the phone only. Use it from the Home Screen: Safari can delete a website's saved data after about a week without a visit. **Settings > Save a backup** makes a copy.

## Publishing a new version

1. Raise `VERSION` in `sw.js` and in `js/engine/core.js`, then run the two tests listed in `CLAUDE.md`.
2. Commit. Installed copies then show "A new version of Recall is ready".

GitHub Pages must be switched on once: **Settings > Pages > Deploy from a branch > main > / (root)**.

## Licence

© 2026 JohnBui765. All rights reserved. This is not open-source software: you may open and use the app at its address, and anything else needs permission first. The full text is in [LICENSE](LICENSE). The text recognition in `lib/tesseract/` is made by others and has its own licence.
