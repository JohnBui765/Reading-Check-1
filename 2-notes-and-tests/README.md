# Recall

Address: **https://johnbui765.github.io/Reading-Check-1/**

Finds out what you have really learnt from a book chapter, brings it back before you forget it, and helps you to learn its best facts by heart.

## How it works

1. **Add a chapter.** Choose the screenshots of its pages and the app reads them on the device, or paste the text.
2. **Get the questions.** Copy the app's prompt into Claude or ChatGPT. It makes one file with 3 to 5 key ideas and 8 to 12 facts, and the questions for them. Bring the file back.
3. **Take the test.** First write everything you remember, with no hints. Then answer one question for each idea in your own words. Last comes the multiple choice: one new situation for each idea.
4. **Check yourself.** Tick the points you wrote. Every idea ends up as learnt, partly learnt, not learnt yet or misunderstood, beside your own words.
5. **Do a quick round.** Small facts, about two minutes: people, dates and numbers, words, stories. After a week of right answers the options go, and you say the answer. Then you know it by heart.
6. **Come back.** Ideas and facts return after 1, 3, 7, 14 and 30 days, or sooner if you forget them.

The ideas and the facts have a result each, for example "3 of 5 ideas learnt" and "7 of 10 facts by heart".

An AI can invent things. So the app looks up every fact in your pages and leaves out what they don't prove. It can't do that when you didn't give it the text and only attached the screenshots in the chat.

## Put it on your devices

- **iPhone:** open the address in **Safari**, tap **Share**, then **Add to Home Screen**. Use it from there: Safari can delete a website's saved data after about a week without a visit.
- **Windows PC:** open the address in Chrome or Edge, and choose **Install** at the right end of the address bar.

After one visit it works without internet. Two things still need it: the step in Claude or ChatGPT, and the first time you read screenshots (a 7 MB download).

Your pages, answers and results are saved only on the device where you wrote them. **Settings > Save a backup** makes one file with everything. Bring it back on another device to move there.

## Publishing a new version

1. Add 1 to `VERSION` in `sw.js`, and run the tests listed in `CLAUDE.md`.
2. Put the files on GitHub. Every device then shows "Update ready", and changes when you tap Update.

GitHub Pages must be switched on once: **Settings > Pages > Deploy from a branch > main > / (root)**.

## Licence

© 2026 JohnBui765. All rights reserved. This is not open-source software: you may open and use the app at its address, and anything else needs permission first. The full text is in [LICENSE](LICENSE). The text recognition in `lib/tesseract/` is made by others and has its own licence.
