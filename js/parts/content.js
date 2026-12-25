/* Content lives in data/*.json, never in the code: change a question type or the prompt there, and every screen follows.
   Each file is read when a screen first needs it, and then kept in memory. sw.js keeps a copy for when there is no internet. */
import { PlainError } from '../engine/plain-error.js';

const files = new Map();
const addressOf = name => new URL(`../../data/${name}.json`, import.meta.url);

async function load(name) {
  let response;
  try {
    response = await fetch(addressOf(name));
  } catch (e) {
    throw new PlainError('This part of Recall needs the internet the first time you open it. Connect, then try again.');
  }
  if (!response.ok) throw new PlainError(`A part of Recall is missing: data/${name}.json. Put that file back on GitHub, then try again.`);
  try {
    return await response.json();
  } catch (e) {
    throw new PlainError(`A part of Recall can’t be read: data/${name}.json has a mistake in it, perhaps a comma too many.`);
  }
}

/* content('prompt') → what is in data/prompt.json */
export function content(name) {
  if (!files.has(name)) {
    files.set(name, load(name).catch(e => {
      files.delete(name);   /* so the next try reads it again */
      throw e;
    }));
  }
  return files.get(name);
}

/* On the very first visit the app opens before sw.js is ready to keep copies. When it is, the files that were read so far are
   asked for once more, so that they work without internet too. */
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  for (const name of files.keys()) fetch(addressOf(name)).catch(() => {});
});
