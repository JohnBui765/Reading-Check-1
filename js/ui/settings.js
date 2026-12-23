/* Settings: a backup out and back in, and what the app is made of */
import { VERSION, backup, restore } from '../engine/core.js';
import { today } from '../engine/schedule.js';
import { $, many, show } from './ui.js';

function tell(msg) { $('#backupMsg').textContent = msg; $('#backupMsg').hidden = !msg; }
export function openSettings() { tell(''); $('#ver').textContent = VERSION; show('settings'); }

/* The share sheet can put the file in Files or send it on; without one, it is an ordinary download */
async function saveBackup() {
  const file = new File([backup()], 'recall-backup-' + today() + '.json', { type: 'application/json' });
  tell('');
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function loadBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try { const n = restore(await file.text()); tell(many(n, 'chapter') + ' brought back.'); } catch (err) { tell(err.message); }
  e.target.value = '';   /* so the same file can be chosen again */
}

export function init() {
  $('#saveBackup').addEventListener('click', saveBackup);
  $('#loadBackup').addEventListener('click', () => $('#backupIn').click());
  $('#backupIn').addEventListener('change', loadBackup);
}
