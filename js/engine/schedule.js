/* Days, and when an idea comes back. Pure.
   A day is a local 'YYYY-MM-DD' string. Sums are done on it in UTC, where every day has 24 hours, so the clocks
   changing can't move a day. */

export const INTERVALS = [1, 3, 7, 14, 30];   /* days to wait in box 1, 2, 3, 4 and 5 */

export function today() {
  const d = new Date(), two = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
}

export const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/* an idea that was never tested has no day yet: its first test is not a review */
export const isDue = (idea, day) => !!idea.due && idea.due <= day;

export function whenText(due, day) {
  if (!due) return '';
  const n = (Date.parse(due) - Date.parse(day)) / 864e5;
  return n < 1 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days';
}

/* Remembering an idea after its wait moves it one box up. Remembering it sooner proves little, so nothing moves. */
export function after(idea, level, day) {
  const box = idea.box || 0;
  if (level !== 'learnt') return { box: level === 'partly' ? Math.max(1, box) : 0, due: addDays(day, 1) };
  if (idea.due && !isDue(idea, day)) return { box, due: idea.due };
  const up = Math.min(box + 1, INTERVALS.length);
  return { box: up, due: addDays(day, INTERVALS[up - 1]) };
}
