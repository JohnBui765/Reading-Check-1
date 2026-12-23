/* The keyboard: the one on the glass of a phone, and the one of a PC.

   The iPhone's keyboard covers the page instead of making it smaller. So the app follows the part of the page you can see:
   --app-top and --app-h say where it is (css/app.css), and .kb says that the keyboard is open. */

let height = 0;
let frame = 0;
const isTyping = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);

function fit() {
  frame = 0;
  const view = window.visualViewport, root = document.documentElement;
  if (!view || view.scale > 1.01) return;   /* zoomed in by hand: leave the page as it is */
  const seen = Math.round(view.height);
  root.style.setProperty('--app-h', `${seen}px`);
  root.style.setProperty('--app-top', `${Math.round(view.offsetTop)}px`);
  root.classList.toggle('kb', isTyping() && innerHeight - seen > 120);
  if (seen < height && isTyping()) document.activeElement.scrollIntoView({ block: 'nearest' });
  height = seen;
}
const later = () => { frame ||= requestAnimationFrame(fit); };

export function watchKeyboard() {
  window.addEventListener('resize', later);
  window.visualViewport?.addEventListener('resize', later);
  window.visualViewport?.addEventListener('scroll', later);
  /* iOS can leave the page scrolled after its keyboard closes */
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!isTyping()) scrollTo(0, 0);
    later();
  }, 60));
  /* iOS only shows the pressed look of buttons when somebody listens for touches */
  document.addEventListener('touchstart', () => {}, { passive: true });
  fit();
}

/* ---------- a PC ---------- */
/* A mouse means a real keyboard, so a text field can be ready for typing at once. On a phone the keyboard would jump up. */
export const isPC = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/* Only the middle of a screen scrolls, and a browser scrolls what has the focus. So these keys would do nothing until the owner
   clicks there first. Here they work at once. The numbers are parts of the height that is in sight. */
const SCROLL = { PageDown: 0.9, PageUp: -0.9, ' ': 0.9, ArrowDown: 0.1, ArrowUp: -0.1, End: 1000, Home: -1000 };
export function watchScrollKeys() {
  document.addEventListener('keydown', event => {
    const body = document.querySelector('#app .body'), part = SCROLL[event.key];
    if (!body || !part || event.ctrlKey || event.metaKey || event.altKey) return;
    if (body.contains(event.target) || event.target.closest('a, button, input, textarea')) return;
    event.preventDefault();
    body.scrollBy(0, part * body.clientHeight);
  });
}

/* For screens without text fields. press(key) gets '1', '2', '3' … and 'Enter', unless Enter belongs to the button or link that
   has the focus. It stops by itself when the screen has gone. */
export function watchKeys(screen, press) {
  document.addEventListener('keydown', function listen(event) {
    if (!screen.isConnected) return document.removeEventListener('keydown', listen);
    if (screen.inert || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const isTaken = event.key === 'Enter' && event.target.closest('button, a');
    if (isTaken || !/^([1-9]|Enter)$/.test(event.key)) return;
    event.preventDefault();   /* or the same Enter would also press the button that gets the focus next */
    press(event.key);
  });
}
