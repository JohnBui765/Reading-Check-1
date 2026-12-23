/* The clipboard. Call these straight from a tap, or the iPhone refuses. */

/* true when the text was copied */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    return copyTheOldWay(text);
  }
}

function copyTheOldWay(text) {
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* ok stays false */ }
  box.remove();
  return ok;
}

/* The text on the clipboard; null when the phone does not let the app read it */
export async function readText() {
  try { return await navigator.clipboard.readText(); } catch (e) { return null; }
}
