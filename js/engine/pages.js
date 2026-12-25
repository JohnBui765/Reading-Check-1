/* Tidies the text that was recognised in screenshots. Pure. */

const SURE = 60;                       /* a "line" recognised with less confidence is a drawing, not words */
const CLOCK = /^\W*\d{1,2}:\d\d\b/;    /* the phone's status bar: "14:26 ..." */
const TOP = 0.06;                      /* the part of the page's height it sits in */

/* Two pieces of one sentence: "well-" + "known" needs no space, "is" + "alive" does */
const carryOn = (a, b) => (!a || a.endsWith('-') ? a : `${a} `) + b;

/* data: what Tesseract returns with { blocks: true }.  height: the page's height, in the same pixels. */
export function pageText(data, height) {
  const isClock = line => line.bbox.y0 < height * TOP && CLOCK.test(line.text);
  const isText = line => line.confidence >= SURE && !isClock(line);
  return (data.blocks || [])
    .flatMap(block => block.paragraphs)
    .map(p => p.lines.filter(isText).map(line => line.text.trim()).filter(Boolean).reduce(carryOn, ''))
    .filter(Boolean)
    .join('\n\n');
}

/* The phone numbers its screenshots (IMG_5021.PNG), so they are read in that order, page 2 before page 10. Names that
   differ in more than their numbers say nothing about the order: then the files stay as they were chosen. */
export function pageOrder(files) {
  const list = [...files];
  const shape = file => file.name.toLowerCase().replace(/\.\w+$/, '').replace(/\d+/g, '0');
  if (!list.every(file => shape(file) === shape(list[0]))) return list;
  return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/* Does the text end in the middle of a sentence? */
export function stopsEarly(text) {
  const end = text.trim();
  return Boolean(end) && !/[.!?…]["'”’»)\]]*$/.test(end);
}

/* A sentence that crosses two pages stays in one piece */
export function joinPages(texts) {
  return texts.map(t => t.trim()).filter(Boolean)
    .reduce((all, t) => (all && !stopsEarly(all) ? `${all}\n\n${t}` : carryOn(all, t)), '');
}

export const wordCount = text => (text.match(/[\p{L}\p{N}]\S*/gu) || []).length;
