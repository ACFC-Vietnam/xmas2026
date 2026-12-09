/* Every page runs inside the site frame (/index.html), which holds the background music, so the music
   never stops while visitors move between pages.
   - Opened directly (e.g. /make-a-wish/)? Reload it inside the frame at the same place.
   - Inside the frame: pass every tap / click / key press up to the music player, so the first touch
     anywhere — including the tap that opens another page — starts the music. */
(function () {
  var me = document.currentScript && document.currentScript.src;
  if (!me) return;
  var root = me.replace(/assets\/js\/frame\.js.*$/, '');          // https://…/xmas2026/
  var rootPath = new URL(root).pathname;                              // /xmas2026/

  var framed = window.top !== window.self;
  var shell = null;
  try { if (framed && window.parent.__xmasShell) shell = window.parent; } catch (e) {}

  if (!framed) {
    var rel = location.pathname.indexOf(rootPath) === 0 ? location.pathname.slice(rootPath.length) : '';
    location.replace(root + (rel && rel !== 'home/' ? '?p=' + encodeURIComponent(rel + location.hash) : ''));
    return;
  }
  if (!shell) return; // embedded somewhere else: leave the page alone

  function nudge() { try { shell.xmasBgm && shell.xmasBgm.gesture(); } catch (e) {} }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { document.addEventListener(ev, nudge, true); });
  // Focus moving into an embedded frame (the Tally form) means the visitor tapped inside it.
  window.addEventListener('blur', nudge);
})();
