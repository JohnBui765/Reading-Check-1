/* Reads the text in screenshots on the device itself, with Tesseract (lib/tesseract). Nothing is loaded before it is needed. */
import { joinPages, pageOrder, pageText } from './pages.js';

const LIB = new URL('../../lib/tesseract/', import.meta.url).href;
const FILES = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz'];
const LONGEST = 3000;   /* pixels: a bigger image is slower to read, not better */
/* the smallest WebAssembly program with SIMD instructions: where it isn't valid, Tesseract would never start */
const PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

const ELSE = ' Paste the text instead, or attach the screenshots in the AI chat.';
const CANT = "This device can't read screenshots." + ELSE;

const within = (seconds, p) => Promise.race([p, new Promise((_, no) => { setTimeout(no, seconds * 1000, new Error('no answer')); })]);

async function start() {
  if (typeof WebAssembly !== 'object' || !WebAssembly.validate(PROBE)) throw new Error(CANT);
  /* Fetch every file first. Offline this fails at once, while Tesseract on its own would wait for ever, and some
     browsers remember a failed import() until the app is closed. */
  try {
    await Promise.all(FILES.map(async f => { const r = await fetch(LIB + f); if (!r.ok) throw r; await r.arrayBuffer(); }));
  } catch (e) { throw new Error('Reading screenshots needs the internet the first time. Connect and try again, or paste the text.'); }
  let made = null;
  try {
    const { default: Tesseract } = await import(LIB + FILES[0]);
    let fail;
    const failed = new Promise((_, no) => { fail = no; });
    made = Tesseract.createWorker('eng', 1, {
      workerPath: LIB + FILES[1], corePath: LIB + FILES[2], langPath: LIB, gzip: true, workerBlobURL: false,
      cacheMethod: 'none',   /* the default saves to a database that all apps on this site share; sw.js keeps the files instead */
      errorHandler: fail
    });
    return await within(60, Promise.race([made, failed]));
  } catch (e) {
    if (made) made.then(w => w.terminate(), () => {});
    throw new Error(CANT);
  }
}

/* the file itself, or a smaller copy of a very big one */
async function sized(file) {
  const img = await createImageBitmap(file), k = LONGEST / Math.max(img.width, img.height), height = img.height;
  if (k >= 1) { img.close(); return { image: file, height }; }
  const image = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k)), pen = image.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, 0, 0, image.width, image.height);
  img.close();
  return { image, height: image.height };
}

/* One screenshot at a time: phones have little memory. */
export async function readImages(files, onProgress = () => {}) {
  const list = pageOrder(files), pages = [];
  onProgress(0, list.length);
  const worker = await start();
  try {
    for (const file of list) {
      try {
        const { image, height } = await sized(file);
        const { data } = await within(120, worker.recognize(image, {}, { blocks: true }));
        pages.push(pageText(data, height));
      } catch (e) { throw new Error("Couldn't read " + file.name + '. Choose PNG or JPEG screenshots, or paste the text.'); }
      onProgress(pages.length, list.length);
    }
  } finally { worker.terminate(); }
  const text = joinPages(pages);
  if (!text) throw new Error('No text was found in the screenshots.' + ELSE);
  return text;
}
