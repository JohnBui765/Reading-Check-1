/* An error whose message is written for the owner, in plain words, so a screen can show it as it is.
   Any other kind of error is a mistake in the code. */
export class PlainError extends Error {}

/* What to tell the owner about an error of any kind.  otherwise: the words for a mistake in the code. */
export function plainly(error, otherwise) {
  if (error instanceof PlainError) return error.message;
  if (error?.name === 'QuotaExceededError') return 'This device is full, so your last change was not saved. Make some room, then try again.';
  return otherwise;
}
