/* Making and finding things on the page. */

const esc = value => String(value).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/* A piece of markup that is safe to put on the page. Only html`…` below makes one. */
class Markup {
  constructor(text) { this.text = text; }
}

function safe(value) {
  if (value instanceof Markup) return value.text;
  if (Array.isArray(value)) return value.map(safe).join('');
  return value === null || value === undefined || value === false ? '' : esc(value);
}

/* html`<p>${text}</p>` builds markup. Every value is made safe on its way in, so text from a book, from the owner or from an
   AI can never become markup or run as code. Only pieces made by html`…` itself go in as they are. A list is joined;
   null, undefined and false leave nothing, so html`${n > 0 && html`<b>…</b>`}` works. */
export function html(parts, ...values) {
  return new Markup(parts.reduce((all, part, i) => all + safe(values[i - 1]) + part));
}

/* Markup → a new element */
export function make(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup.text.trim();
  return template.content.firstElementChild;
}

/* Puts markup into an element, in place of what was there */
export function fill(element, markup) {
  element.innerHTML = markup.text;
}

/* Runs an action on a tap, and ignores more taps until it is finished */
export function onTap(button, action) {
  let isBusy = false;
  button.addEventListener('click', async event => {
    if (isBusy) return;
    isBusy = true;
    try { await action(event); } finally { isBusy = false; }
  });
}
