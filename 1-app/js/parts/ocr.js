/* Reads the text in screenshots on the device itself, with Tesseract (lib/tesseract), in a worker, so the page stays free.
   Nothing here is loaded before it is needed. */
import { joinPages, pageOrder, pageText } from '../engine/pages.js';
import { PlainError } from '../engine/plain-error.js';

const LIB = new URL('../../lib/tesseract/', import.meta.url).href;
const FILES = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz'];
const LONGEST = 3000;   /* pixels: a bigger image is slower to read, not better */
/* the smallest WebAssembly program with SIMD instructions: where it isn't valid, Tesseract would never start */
const PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11
]);

const ELSE = ' Paste the text instead, or attach the screenshots in the AI chat.';
const CANT = `This device can’t read screenshots.${ELSE}`;

/* Gives up on work that never answers */
function within(seconds, work) {
  const tooLate = new Promise((_, reject) => { setTimeout(reject, seconds * 1000, new Error('no answer')); });
  return Promise.race([work, tooLate]);
}

/* Fetches every file first. Offline this fails at once, while Tesseract on its own would wait for ever, and some browsers
   remember a failed import() until the app is closed. */
async function loadFiles() {
  try {
    await Promise.all(FILES.map(async file => {
      const response = await fetch(LIB + file);
      if (!response.ok) throw new Error(file);
      await response.arrayBuffer();
    }));
  } catch (e) {
    throw new PlainError('Reading screenshots needs the internet the first time. Connect and try again, or paste the text.');
  }
}

async function startWorker() {
  if (typeof WebAssembly !== 'object' || !WebAssembly.validate(PROBE)) throw new PlainError(CANT);
  await loadFiles();
  let worker = null;
  try {
    const { default: Tesseract } = await import(LIB + FILES[0]);
    let fail;
    const failed = new Promise((_, reject) => { fail = reject; });
    worker = Tesseract.createWorker('eng', 1, {
      workerPath: LIB + FILES[1], corePath: LIB + FILES[2], langPath: LIB, gzip: true, workerBlobURL: false,
      cacheMethod: 'none',   /* the default saves to a database that all apps on this site share; sw.js keeps the files instead */
      errorHandler: fail
    });
    return await within(60, Promise.race([worker, failed]));
  } catch (e) {
    if (worker) worker.then(w => w.terminate(), () => {});
    throw new PlainError(CANT);
  }
}

/* The file itself, or a smaller copy of a very big one */
async function sized(file) {
  const picture = await createImageBitmap(file);
  const { width, height } = picture;
  const scale = LONGEST / Math.max(width, height);
  if (scale >= 1) {
    picture.close();
    return { image: file, height };
  }
  const image = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
  const pen = image.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, image.width, image.height);
  picture.close();
  return { image, height: image.height };
}

/* One screenshot at a time, because phones have little memory. Returns their text, or throws a PlainError. */
export async function readImages(files, onProgress = () => {}) {
  const list = pageOrder(files), texts = [];
  onProgress(0, list.length);
  const worker = await startWorker();
  try {
    for (const file of list) {
      try {
        const { image, height } = await sized(file);
        const { data } = await within(120, worker.recognize(image, {}, { blocks: true }));
        texts.push(pageText(data, height));
      } catch (e) {
        throw new PlainError(`Couldn’t read ${file.name}. Choose PNG or JPEG screenshots, or paste the text.`);
      }
      onProgress(texts.length, list.length);
    }
  } finally {
    worker.terminate();
  }
  const text = joinPages(texts);
  if (!text) throw new PlainError(`No text was found in the screenshots.${ELSE}`);
  return text;
}
