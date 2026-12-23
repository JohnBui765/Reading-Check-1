/* The test: write everything first, then choose between options, then compare each answer with the book and tick what was there */
import { S, save } from '../engine/core.js';
import { today } from '../engine/schedule.js';
import { newTest, newReview, finish, dropIdea, choicesOf, place } from '../engine/session.js';
import { $, esc, show, saveSoon, chapterOf, ideaOf } from './ui.js';
import { openReport } from './report.js';

const FREE = 'What did you learn from this chapter that is worth keeping?';
let option = -1;   /* the option that is marked but not checked yet */

/* One test at a time. Another one would delete what is written in the unfinished one, so ask first. */
function begin(run) {
  const r = S.run;
  if (!run) return;
  if (r && (r.free || r.answers.some(Boolean)) && !confirm('Your unfinished test (“' + r.title + '”) will be deleted. Start a new one?')) return;
  S.run = run; save('run');
  openRun();
}
export const isRunning = c => !!S.run && S.run.kind === 'test' && S.run.chapter === c.id;
export function startTest(c) { if (isRunning(c)) openRun(); else begin(newTest(c)); }
export function startReview() { if (S.run && S.run.kind === 'review') openRun(); else begin(newReview(S.chapters, today())); }

/* Opens the unfinished test where it was left, or its report once every answer has been checked */
export function openRun() {
  const r = S.run;
  if (r.stage === 'choose') {
    while (r.i < r.items.length && !choicesOf(r)[r.i]) r.i++;
    if (r.i < r.items.length) { option = -1; paintChoose(); return show('choose'); }
    r.stage = 'check'; r.i = 0; save('run');
  }
  if (r.stage !== 'check') { paintTest(); return show('test'); }
  while (r.i < r.items.length && !ideaOf(r.items[r.i])) r.i++;   /* a backup can replace ideas during a test: nothing to compare with */
  if (r.i < r.items.length) { paintCheck(); return show('check'); }
  const t = finish(r, S.chapters, today(), new Date().toISOString());
  S.run = null; save();
  if (t.results.length) openReport(t); else show('home');
}

/* The bar of all three screens. A review mixes chapters, so it names the chapter and the book of each question. */
function paintBar(id, step, total) {
  const r = S.run, review = r.kind === 'review', c = chapterOf(review ? r.items[r.i].ch : r.chapter);
  $(id + ' .mid b').textContent = c ? c.title : r.title;
  $(id + ' .mid span').textContent = review && c ? c.book : '';
  $(id + ' .count').textContent = step + '/' + total;
  $(id + ' .progress i').style.transform = 'scaleX(' + step / total + ')';
}

function paintTest() {
  const r = S.run, free = r.stage === 'free', n = r.items.length, extra = r.kind === 'test' ? 1 : 0;
  paintBar('#test', free ? 1 : r.i + 1 + extra, n + extra + choicesOf(r).filter(Boolean).length);
  $('#askN').hidden = free;
  $('#askN').textContent = 'Question ' + (r.i + 1) + ' of ' + n;
  $('#ask').textContent = free ? FREE : r.items[r.i].q;
  $('#askHint').hidden = !free;
  $('#answer').value = (free ? r.free : r.answers[r.i]) || '';
  $('#testNext').disabled = !$('#answer').value.trim();
}

/* Next and "I don't remember" both go on; whatever is in the box is kept */
function next() {
  const r = S.run, busy = document.activeElement !== document.body;
  if (r.stage === 'free') r.stage = 'ask';
  else if (r.i < r.items.length - 1) r.i++;
  else { r.stage = 'choose'; r.i = 0; }
  save('run');
  openRun();
  if (r.stage !== 'ask') $('#answer').blur(); else if (busy) $('#answer').focus();   /* the keyboard stays open from one question to the next */
}

/* One option can be right. After the check, both the right one and the chosen one say what they are, and nothing can change. */
function paintChoose() {
  const r = S.run, c = r.choices[r.i], [at, of] = place(r), done = c.picked !== null, right = c.picked === c.right;
  paintBar('#choose', 1 + r.items.length + at, 1 + r.items.length + of);
  $('#chooseN').textContent = 'Multiple choice ' + at + ' of ' + of;
  $('#chooseAsk').textContent = c.q;
  $('#options').innerHTML = c.options.map((o, k) => {
    const mine = done ? o === c.picked : k === option, word = !done ? '' : o === c.right ? 'Right answer' : mine ? 'Your answer' : '';
    return '<button class="row' + (word ? o === c.right ? ' yes' : ' no' : '') + '" role="radio" aria-checked="' + mine + '" data-k="' + k + '"' + (done ? ' disabled' : '') + '>'
      + '<span class="tick"></span><span class="lbl">' + esc(o) + (word ? '<span class="sub2">' + word + '</span>' : '') + '</span></button>';
  }).join('');
  $('#verdict').hidden = !done;
  $('#verdict .eyebrow').textContent = right ? 'You are right' : c.picked ? 'Not right' : 'The answer';
  $('#verdict .text').textContent = c.why || c.right;
  $('#dontKnow').hidden = done;
  $('#chooseNext').textContent = done ? 'Next' : 'Check';
  $('#chooseNext').disabled = !done && option < 0;
}
function pick(text) {
  S.run.choices[S.run.i].picked = text; save('run');
  paintChoose();
  $('#verdict').scrollIntoView({ block: 'nearest' });
}

function paintCheck() {
  const r = S.run, i = r.i, n = r.items.length, x = ideaOf(r.items[i]), said = (r.answers[i] || '').trim(), free = (r.free || '').trim();
  const got = r.got[i] = x.points.map((p, k) => !!(r.got[i] || [])[k]);
  paintBar('#check', i + 1, n);
  $('#checkN').textContent = 'Check ' + (i + 1) + ' of ' + n;
  $('#checkAsk').textContent = r.items[i].q;
  $('#checkSaid').textContent = said || 'Nothing';
  $('#checkSaid').classList.toggle('none', !said);
  $('#checkFree').hidden = !free;
  $('#checkFree .text').textContent = free;
  $('#checkIdea').textContent = x.idea;
  $('#points').innerHTML = x.points.map((p, k) =>
    '<button class="row" role="checkbox" aria-checked="' + got[k] + '" data-k="' + k + '"><span class="tick"></span><span class="lbl">' + esc(p) + '</span></button>').join('');
  $('#wrongSw').setAttribute('aria-checked', !!r.wrong[i]);
  $('#checkQuote').hidden = !x.quote;
  $('#checkQuote .quote').textContent = x.quote;
  $('#quoteLost').hidden = x.quoteOk !== false;
  $('#checkNote').hidden = !x.note;
  $('#checkNote').textContent = 'About the book: ' + x.note;
  paintNext();
}

/* With nothing ticked the button says so: a quick tap must not mark an idea as forgotten by mistake */
function paintNext() {
  const r = S.run, i = r.i, none = !r.got[i].some(Boolean) && !r.wrong[i];
  $('#checkNext').textContent = none ? 'I wrote none of these' : i < r.items.length - 1 ? 'Next' : 'See what I\'ve learnt';
}

function removeIdea() {
  if (!confirm('Remove this idea? It will not be asked again.')) return;
  dropIdea(S.run, S.chapters, S.run.i);   /* the next idea takes its place */
  save();
  openRun();
}

export function init() {
  $('#answer').addEventListener('input', e => {
    const r = S.run, v = e.target.value;
    if (r.stage === 'free') r.free = v; else r.answers[r.i] = v;
    $('#testNext').disabled = !v.trim();
    saveSoon('run');
  });
  $('#testNext').addEventListener('click', next);
  $('#skip').addEventListener('click', next);
  $('#test .dock').addEventListener('mousedown', e => e.preventDefault());   /* a tap here must not close the keyboard */
  $('#quitTest').addEventListener('click', () => show('home'));
  $('#options').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    option = +b.dataset.k;
    $('#options').querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', x === b));
    $('#chooseNext').disabled = false;
  });
  $('#dontKnow').addEventListener('click', () => pick(''));
  $('#chooseNext').addEventListener('click', () => {
    const r = S.run, c = r.choices[r.i];
    if (c.picked === null) return pick(c.options[option]);
    r.i++; save('run'); openRun();
  });
  $('#quitChoose').addEventListener('click', () => show('home'));
  $('#quitCheck').addEventListener('click', () => show('home'));
  $('#points').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const got = S.run.got[S.run.i], k = +b.dataset.k;
    got[k] = !got[k]; b.setAttribute('aria-checked', got[k]); paintNext(); save('run');
  });
  $('#wrongSw').addEventListener('click', e => {
    const r = S.run;
    r.wrong[r.i] = !r.wrong[r.i]; e.currentTarget.setAttribute('aria-checked', r.wrong[r.i]); paintNext(); save('run');
  });
  $('#checkNext').addEventListener('click', () => { S.run.i++; save('run'); openRun(); });
  $('#dropIdea').addEventListener('click', removeIdea);
}
