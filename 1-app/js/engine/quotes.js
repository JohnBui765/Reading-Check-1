/* Is a quote really in the owner's pages? Pure.
   An AI can invent a quote. A wrong fact is worse than no fact, because the owner would learn it by heart. */

/* The words of a text without the things that recognition and copying often change: accents, joined letters, quote marks,
   capitals, dashes, and the comma in 1,000 */
export function wordsOf(text) {
  return text.normalize('NFKD')
    .replace(/[\p{M}'‘’"“”`]/gu, '')
    .replace(/(\d)[,.](?=\d{3}(?!\d))/g, '$1')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
}
const numbersIn = words => words.join(' ').match(/\d+/g) || [];

/* The pages made ready once for many searches */
export function indexPages(text) {
  const words = wordsOf(text);
  return { words, joined: words.join('') };
}

/* How many words of a appear in b in the same order (the longest common subsequence).
   After each word of a, row[i] is the answer for the first i words of b. */
function inOrder(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (const word of a) {
    let before = 0;   /* row[i] as it was for the word before */
    for (let i = 0; i < b.length; i++) {
      const old = row[i + 1];
      if (b[i] === word) row[i + 1] = before + 1;
      else if (row[i] > old) row[i + 1] = row[i];
      before = old;
    }
  }
  return row[b.length];
}

/* Word for word, or at least 85% of the words in order in one stretch of the pages, because recognition slips.
   Numbers never get that allowance: 1957 and 1958 are different facts. The slow comparison only runs where enough of the
   words are close together, so a long chapter stays fast. */
export function isInPages(quote, pages) {
  const q = wordsOf(quote);
  if (!q.length) return false;
  /* compared without spaces, so "well-known", "well known" and "wellknown" are the same */
  if (pages.joined.includes(q.join(''))) return true;

  const need = Math.ceil(q.length * 0.85);
  const size = 2 * q.length - need;   /* the longest stretch that can still match */
  const wanted = new Set(q);
  const numbers = numbersIn(q);
  let near = 0;
  for (let i = 0; i < pages.words.length; i++) {
    if (wanted.has(pages.words[i])) near++;
    if (i >= size && wanted.has(pages.words[i - size])) near--;
    if (near < need) continue;
    const stretch = pages.words.slice(Math.max(0, i + 1 - size), i + 1);
    if (inOrder(q, stretch) < need) continue;
    const there = numbersIn(stretch);
    if (numbers.every(n => there.includes(n))) return true;
  }
  return false;
}

const SHORTEST = 12;   /* letters: less than this proves nothing. Counting words would fail for Chinese, which has no spaces. */

/* Does the quote prove the answer of a fact? It must be a real sentence of the pages, it must show every number of the
   answer, and something of the answer must be in the pages. */
export function isProven(answer, quote, pages) {
  const q = wordsOf(quote);
  if (q.join('').length < SHORTEST || !isInPages(quote, pages)) return false;
  const a = wordsOf(answer);
  const shown = numbersIn(q);
  if (!numbersIn(a).every(n => shown.includes(n))) return false;
  const long = a.filter(w => w.length > 3);
  return (long.length ? long : a).some(w => pages.joined.includes(w));
}
