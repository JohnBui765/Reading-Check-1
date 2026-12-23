/* Tidies the text recognised in screenshots. Pure. */

const SURE = 60;                       /* a "line" recognised with less confidence is a drawing, not words */
const CLOCK = /^\W*\d{1,2}:\d\d\b/;    /* the phone's status bar: "14:26 ..." */
const TOP = 0.06;                      /* the part of the page's height it sits in */

const run = (a, b) => (!a || a.endsWith('-') ? a : a + ' ') + b;   /* carries on: "well-" + "known" */

/* data: what Tesseract returns with { blocks: true }. height: the page's height, in the same pixels. */
export function pageText(data, height) {
  const keep = l => l.confidence >= SURE && !(l.bbox.y0 < height * TOP && CLOCK.test(l.text));
  return (data.blocks || []).flatMap(b => b.paragraphs)
    .map(p => p.lines.filter(keep).map(l => l.text.trim()).filter(Boolean).reduce(run, ''))
    .filter(Boolean).join('\n\n');
}

/* The phone numbers its screenshots (IMG_5021.PNG), so they are read in that order, page 2 before page 10. Names that differ
   in more than their numbers say nothing about the order: then the files stay as they were chosen. */
export function pageOrder(files) {
  const list = [...files], shape = f => f.name.toLowerCase().replace(/\.\w+$/, '').replace(/\d+/g, '0');
  return list.every(f => shape(f) === shape(list[0])) ? list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : list;
}

/* a sentence that crosses two pages stays in one piece */
export const joinPages = texts => texts.map(t => t.trim()).filter(Boolean)
  .reduce((all, t) => (all && !stopsEarly(all) ? all + '\n\n' + t : run(all, t)), '');

export const wordCount = text => (text.match(/[\p{L}\p{N}]\S*/gu) || []).length;

/* does the text end in the middle of a sentence? */
export function stopsEarly(text) {
  const end = text.trim();
  return !!end && !/[.!?…]["'”’»)\]]*$/.test(end);
}
