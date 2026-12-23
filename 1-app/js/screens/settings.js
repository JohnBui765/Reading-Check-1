/* Settings: a backup out and back in, and what the app is made of. */
import { PlainError } from '../engine/plain-error.js';
import { html, onTap } from '../parts/dom.js';
import { giveFile, onFile } from '../parts/files.js';
import { page } from '../parts/page.js';
import { many } from '../parts/words.js';
import { backupFile, restore } from '../store/backup.js';
import { version } from '../update.js';

const bodyOf = (isProtected, isInstalled) => html`
  <h2 class="eyebrow">Backup</h2>
  <div class="list">
    <button class="row" id="save"><span class="lbl">Save a backup</span></button>
    <button class="row" id="load"><span class="lbl">Bring back a backup</span></button>
  </div>
  <input type="file" id="fileIn" hidden>
  <p class="note" id="message" role="status" hidden></p>
  <p class="hint">Your pages and answers are saved only on this device. A backup is one file with everything, to keep it safe or to move it
    to another device.</p>
  <p class="hint">${isProtected
    ? 'This browser has promised not to clear your saved data by itself.'
    : 'This browser may clear saved data when it runs out of room or after weeks without a visit. Add Recall to your Home Screen or install it, and save a backup now and then.'}</p>
  <h2 class="eyebrow">About</h2>
  <div class="list">
    <div class="row"><span class="lbl">Version</span><span class="val" id="version">${!isInstalled && 'not saved for offline use yet'}</span></div>
    <div class="row"><span class="lbl">Text recognition<span class="sub2">Tesseract.js, Apache Licence 2.0</span></span></div>
  </div>`;

export default async function settings() {
  const isProtected = await navigator.storage?.persisted?.().catch(() => false);
  const isInstalled = Boolean(navigator.serviceWorker?.controller);
  const screen = page({ name: 'settings', title: 'Settings', back: '/', body: bodyOf(isProtected, isInstalled) });
  const $ = selector => screen.querySelector(selector);
  version.then(number => { $('#version').textContent = number; });
  const tell = message => { $('#message').textContent = message; $('#message').hidden = !message; };

  let ready = null;   /* a backup that is made but not given yet */
  onTap($('#save'), async () => {
    tell('');
    ready ||= await backupFile();
    /* Making the file of a big library takes a moment. By then an iPhone may ask for a new tap before it shares. */
    if (await giveFile(ready)) ready = null;
    else tell('The backup is ready. Tap “Save a backup” once more.');
  });

  $('#load').addEventListener('click', () => $('#fileIn').click());
  onFile($('#fileIn'), async text => {
    ready = null;
    try {
      if (text === null) throw new PlainError('The file could not be opened. Try choosing it again.');
      tell('Bringing it back …');
      tell(`${many(await restore(text), 'chapter')} brought back.`);
    } catch (error) {
      const isPlain = error instanceof PlainError;
      tell(isPlain ? error.message : '');
      if (!isPlain) throw error;   /* js/main.js tells about it */
    }
  });
  return screen;
}
