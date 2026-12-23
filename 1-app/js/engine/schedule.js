/* Days, and when an idea or a fact comes back. Pure: no screen, no saved data.
   A day is a text like '2026-12-23'. Sums are done in UTC, where every day has exactly 24 hours, so the clocks
   changing in spring and autumn can't move a day. */

const DAY = 24 * 60 * 60 * 1000;   /* in milliseconds */

/* Days to wait in box 1, 2, 3, 4 and 5 (the Leitner system). What you remember moves up one box and waits longer.
   What you forget goes back to box 0 and comes tomorrow. */
export const INTERVALS = [1, 3, 7, 14, 30];

/* Today where the phone is, not in London */
export function today() {
  const now = new Date();
  const two = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function addDays(day, n) {
  return new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
}

/* 'today', 'tomorrow' or 'in 5 days' */
export function whenText(due, day) {
  if (!due) return '';
  const days = (Date.parse(due) - Date.parse(day)) / DAY;
  if (days < 1) return 'today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/* ---------- progress: how well one idea or one fact is known ----------
   level: the result of its last test, null before the first one.  seen: how often it was asked.
   box: 0 to 5.  due: the day it comes back, null before the first test. */
export const newProgress = id => ({ id, level: null, seen: 0, box: 0, due: null });

/* Something that was never asked has no day yet, so it isn't due */
export const isDue = (progress, day) => Boolean(progress.due) && progress.due <= day;

/* The box and the day that follow from a result */
export function after(progress, level, day) {
  const box = progress.box || 0;
  if (level !== 'learnt') {
    return { box: level === 'partly' ? Math.max(1, box) : 0, due: addDays(day, 1) };
  }
  /* Remembering something before its day proves little, so nothing moves */
  const early = progress.due && !isDue(progress, day);
  if (early) return { box, due: progress.due };
  const next = Math.min(box + 1, INTERVALS.length);
  return { box: next, due: addDays(day, INTERVALS[next - 1]) };
}

/* Writes a result into the progress */
export function mark(progress, level, day) {
  Object.assign(progress, after(progress, level, day), { level, seen: progress.seen + 1 });
}
