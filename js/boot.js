/* Runs before the app, as an old-style script that every browser understands. If the app can't start, because a file is missing
   or the browser is too old, the owner sees a plain message instead of an empty page.
   The message stands inside #app, so the first screen that opens takes its place. */
(function () {
  function tell() {
    var message = document.getElementById('boot');
    if (message) message.hidden = false;
  }
  window.addEventListener('error', tell, true);          /* a file that didn't load, or a mistake in one */
  window.addEventListener('unhandledrejection', tell);
  setTimeout(tell, 10000);                               /* or nothing happens at all */
  document.getElementById('bootAgain').addEventListener('click', function () { location.reload(); });
})();
