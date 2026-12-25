/* Reads JSON that a phone or a chat has bent out of shape: curly quotes, commas too many, words around it, a reply that
   was cut off. Pure. It never throws: what can't be read is left out. */

const CURLY = /[“”„‟″]/g;
/* What follows a quote that really closes a text: : } ] or the end, or a comma and the next value.
   So in  "He said "no", then left."  the inner quotes are part of the text. */
const CLOSES = /\s*(?:[:}\]]|,\s*(?:["{[\]}\d-]|true\b|false\b|null\b|$)|$)/y;
const LAST_COMMA = /\s*[}\]]/y;
const ODD_SPACE = /[\u00A0\u200B\u2028\u2029\uFEFF]/;

function followedBy(pattern, text, i) {
  pattern.lastIndex = i;
  return pattern.test(text);
}

/* Drops trailing commas, turns line breaks inside a text into spaces, and marks inner quotes as part of the text */
function mend(s) {
  let out = '';
  let inText = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inText) {
      if (c === '\\') out += c + (s[++i] ?? '');
      else if (c !== '"') out += c < ' ' ? ' ' : c;
      else if (followedBy(CLOSES, s, i + 1)) { inText = false; out += c; }
      else out += '\\"';
    } else if (c !== ',' || !followedBy(LAST_COMMA, s, i + 1)) {
      if (c === '"') inText = true;
      out += ODD_SPACE.test(c) ? ' ' : c;
    }
  }
  return out;
}

/* JSON.parse with repairs; undefined when nothing works */
function parse(s) {
  /* curly quotes that stand where JSON needs straight ones: next to { [ , : or before : , } ] */
  const nearSigns = s.replace(/([{[,:]\s*)[“”„‟″]/g, '$1"').replace(/[“”„‟″](\s*[:,}\]])/g, '"$1');
  for (const attempt of [s, nearSigns, s.replace(CURLY, '"')]) {
    try { return JSON.parse(mend(attempt)); } catch (e) { /* try the next repair */ }
  }
  return undefined;
}

export const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/* The JSON object in a reply, out of whatever stands around it: a code block, a sentence before or after */
export function findObject(text, isRight) {
  const blocks = [...text.matchAll(/```[^\n`]*\n?([\s\S]*?)```/g)].map(m => m[1]);
  for (const s of [...blocks, text]) {
    const found = parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    if (isObject(found) && isRight(found)) return found;
  }
  return null;
}

/* What is still whole in a reply that was cut off: every {...} without braces inside. The file is a set of flat lists for
   this reason. */
export function wholeRecords(text) {
  return [...text.matchAll(/\{[^{}]*\}/g)].map(m => parse(m[0])).filter(isObject);
}

/* One text value of a broken file, found by its name */
export function findValue(text, name) {
  const m = text.match(new RegExp(`["“”]${name}["“”]\\s*:\\s*["“”]([^"“”]*)`));
  return m ? m[1] : undefined;
}
