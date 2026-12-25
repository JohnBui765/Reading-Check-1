/* The facts of a chapter, by type. Only the ones that have been asked: the others are still a secret. */
import { isByHeart, typeOf } from '../engine/facts.js';
import { content } from '../parts/content.js';
import { html, onTap } from '../parts/dom.js';
import { page } from '../parts/page.js';
import { heartOf, many, when } from '../parts/words.js';
import { refresh } from '../router.js';
import * as library from '../store/library.js';

function itemOf(fact, progress) {
  return html`<details class="fact">
    <summary><span class="lbl">${fact.q}<span class="sub2">${isByHeart(progress) ? 'By heart' : 'Learning'} · next ${when(progress.due)}</span></span></summary>
    <div class="item">
      <p class="text">${fact.right}</p>
      ${fact.quote && html`<p class="quote">“${fact.quote}”</p>`}
      ${fact.quoteOk === false && html`<p>The app could not find this sentence in your pages, so check it in the book.</p>`}
      ${fact.note && html`<p>About the book: ${fact.note}</p>`}
      <button class="link-btn danger" data-remove="${fact.id}">Remove this fact</button>
    </div>
  </details>`;
}

export default async function factsPage({ id }) {
  const chapter = library.chapter(id);
  const [study, types] = await Promise.all([library.study(id), content('fact-types')]);
  const asked = study.facts
    .map(fact => ({ fact, progress: chapter.facts.find(p => p.id === fact.id) }))
    .filter(x => x.progress.level);
  const hidden = study.facts.length - asked.length;

  const groups = types.map(type => {
    const list = asked.filter(({ fact }) => typeOf(fact, types) === type);
    return list.length > 0 && html`<h2 class="eyebrow"><i class="dot type" style="--hue:${type.hue}"></i>${type.name}</h2>
      <div class="list">${list.map(({ fact, progress }) => itemOf(fact, progress))}</div>`;
  });
  const screen = page({
    name: 'facts',
    title: chapter.title,
    back: `/chapter/${id}`,
    body: html`<p class="big-title">${heartOf(chapter.facts)} by heart</p>
      <p class="sub">A fact is known by heart when you have said it without options.</p>
      ${groups}
      ${hidden > 0 && html`<p class="hint">${many(hidden, 'fact')} not asked yet.</p>`}`,
    dock: chapter.facts.length > 0 && html`<a class="cta" id="round" href="#/round/${id}">Practise the facts</a>`
  });
  for (const button of screen.querySelectorAll('[data-remove]')) {
    onTap(button, async () => {
      if (!confirm('Remove this fact? It will not be asked again.')) return;
      await library.removeFact({ chapter, study }, button.dataset.remove);
      await refresh();
    });
  }
  return screen;
}
