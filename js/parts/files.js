/* Giving a file to the owner, and taking one. */
import { isPC } from './keyboard.js';

/* The share sheet of a phone can put the file in Files or send it on. On a PC it is an ordinary download.
   Returns false when the phone wants another tap first: iPhones only share within a moment after a tap. */
export async function giveFile(file) {
  if (!isPC() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return true;          /* the owner closed the share sheet */
      if (e.name === 'NotAllowedError') return false;
    }
  }
  const link = document.createElement('a');
  const address = URL.createObjectURL(file);
  link.href = address;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60000);
  return true;
}

/* Calls take(text) with the content of the file the owner chooses, or null when it can't be read */
export function onFile(input, take) {
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    const text = await file.text().catch(() => null);
    input.value = '';   /* so the same file can be chosen again */
    take(text);
  });
}
