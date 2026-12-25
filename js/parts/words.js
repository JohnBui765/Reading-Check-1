/* How Recall says things: the four levels, numbers, days. */
import { isByHeart } from '../engine/facts.js';
import { today, whenText } from '../engine/schedule.js';
import { html } from './dom.js';

/* Every level has a colour (css/app.css), and never without its word beside it */
export const LEVELS = { learnt: 'Learnt', partly: 'Partly learnt', notyet: 'Not learnt yet', wrong: 'Misunderstood' };
export const dot = level => html`<i class="dot ${level}"></i>`;

/* many(1, 'idea') is '1 idea', many(2, 'idea') is '2 ideas' */
export const many = (n, word) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;

export const dayOf = (iso, month = 'long') => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric' });
export const when = due => whenText(due, today());

/* '3 of 5'.  list: progress of ideas, or the results of a test: both know their level */
export const scoreOf = list => `${list.filter(x => x.level === 'learnt').length} of ${list.length}`;
export const learntOf = list => (list.length ? `${scoreOf(list)} learnt` : 'No ideas kept');

/* '7 of 10'.  facts: their progress */
export const heartOf = facts => `${facts.filter(isByHeart).length} of ${facts.length}`;

/* The first day one of these comes back, or undefined */
export const nextDue = list => list.map(p => p.due).filter(Boolean).sort()[0];
