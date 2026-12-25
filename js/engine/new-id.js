/* A random name for a chapter, an idea or a fact. It is part of a file's name, so it leaves out the letters that look alike:
   i, l, 1, o and 0. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, n => LETTERS[n % LETTERS.length]).join('');
}
