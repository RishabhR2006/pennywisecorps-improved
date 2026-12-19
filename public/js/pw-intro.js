/* ==========================================================================
   PennyWise: opening animation
   Once per visit (per browser tab session): the "i" tile appears on a black screen, its red dot settles
   onto the i of the PennyWise wordmark while the word opens out from it, then the wordmark flies to where
   the logo sits on the page (sidebar, top bar or login panel) and the black fades away.

   How it fits together:
   - This file is loaded in <head>, right after css/app.css. It adds two classes to <html>:
       pw-intro-cover       css/app.css paints the black screen and the springing "i" tile
                            (img/intro-mark.svg) straight away, before the page body even exists;
       pw-intro-hide-brand  hides the page's own logo until the flying copy lands on it.
   - Once the body exists and the tile has finished appearing, an overlay with the same tile in the same
     spot takes over (the CSS cover is removed in the same frame) and plays the rest with the
     Web Animations API: only transform, opacity and clip-path move.
   - Skipped when the device asks for reduced motion, and after the first page of a visit.
   - Any click, tap, scroll or key press skips it. It can never trap the page: 4 s after it starts
     (6 s at the very most) it removes itself.
   ========================================================================== */
(function () {
  "use strict";
  var d = document, root = d.documentElement;
  var KEY = "pw_intro_seen";

  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var seen = true;
  try { seen = sessionStorage.getItem(KEY) === "1"; sessionStorage.setItem(KEY, "1"); } catch (e) { seen = true; }
  if (seen || reduce || !root.animate) return;

  var T0 = Date.now();
  root.classList.add("pw-intro-cover", "pw-intro-hide-brand");

  var WORD_SRC = root.getAttribute("data-theme") === "light" ? "img/wordmark-dark.svg" : "img/wordmark.svg";   // js/pw-theme.js runs first
  var WORD_W = 304, WORD_H = 96;
  var DOT = { x: 229.28, y: 22.96, d: 9.436 };      // the red dot of the wordmark (circle in img/wordmark.svg)
  var APPEAR_MS = 600;                                // the CSS tile's spring-in (css/app.css, pwi-appear) plus a beat
  var EASE_OUT = "cubic-bezier(.22, 1, .36, 1)";

  var word = new Image();
  word.decoding = "async";
  word.src = WORD_SRC;                                // start loading before the body exists

  var overlay = null, finished = false, anims = [];
  function track(a) { anims.push(a); return a; }

  // The tile's size, the same formula as css/app.css: clamp(72px, 24vw, 112px).
  function tileSize() { return Math.min(112, Math.max(72, window.innerWidth * 0.24)); }

  function brandTarget() {
    var imgs = d.querySelectorAll(".brand img");
    for (var i = 0; i < imgs.length; i++) {
      var r = imgs[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return r;
    }
    return null;
  }

  function cleanUp() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    root.classList.remove("pw-intro-cover", "pw-intro-hide-brand");
  }

  // Skip or safety exit: a short fade, then the page as normal.
  function finish() {
    if (finished) return;
    finished = true;
    anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* ignore */ } });
    root.classList.remove("pw-intro-hide-brand");
    if (!overlay) { cleanUp(); return; }
    var fade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: EASE_OUT, fill: "forwards" });
    fade.onfinish = cleanUp;
    fade.oncancel = cleanUp;
  }

  function build() {
    if (finished) return;
    var vw = root.clientWidth || window.innerWidth, vh = window.innerHeight || root.clientHeight;

    // Wordmark centred on screen; the tile centred exactly where the CSS cover drew it.
    var W = Math.min(440, vw * 0.78), s = W / WORD_W, H = WORD_H * s;
    var wl = (vw - W) / 2, wt = (vh - H) / 2;
    var M = tileSize();
    var ml = (vw - M) / 2, mt = (vh - M) / 2;

    overlay = d.createElement("div");
    overlay.id = "pw-intro";
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML =
      '<div class="pwi-bg"></div>' +
      '<div class="pwi-mark">' +
        '<svg viewBox="0 0 64 64" focusable="false">' +
          '<rect class="pwi-tile" x="0.5" y="0.5" width="63" height="63" rx="15.5"/>' +
          '<path class="pwi-stem" d="M22.5 26H36.25V50.25H41.5V54H22.5V50.25H27.75V29.5H22.5Z"/>' +
          '<circle class="pwi-dot" cx="32" cy="15" r="6.25"/>' +
        '</svg>' +
      '</div>';
    var wordEl = d.createElement("img");
    wordEl.className = "pwi-word";
    wordEl.alt = "";
    wordEl.src = WORD_SRC;
    overlay.appendChild(wordEl);

    var mark = overlay.querySelector(".pwi-mark");
    var tile = overlay.querySelector(".pwi-tile");
    var stem = overlay.querySelector(".pwi-stem");
    var bg = overlay.querySelector(".pwi-bg");

    mark.style.width = M + "px";
    mark.style.height = M + "px";
    wordEl.style.width = W + "px";
    wordEl.style.height = H + "px";
    wordEl.style.transform = "translate(" + wl + "px," + wt + "px)";
    wordEl.style.opacity = "0";

    // Where the tile must go so its dot lands on the wordmark's dot, and how small it must get.
    var dotX = wl + DOT.x * s, dotY = wt + DOT.y * s;
    var markDotX = ml + M * 0.5, markDotY = mt + M * (15 / 64);
    var k = (DOT.d * s) / (M * (12.5 / 64));
    mark.style.transformOrigin = (M * 0.5) + "px " + (M * (15 / 64)) + "px";   // scale around the dot
    var at0 = "translate(" + ml + "px," + mt + "px) scale(1)";
    var at1 = "translate(" + (ml + dotX - markDotX) + "px," + (mt + dotY - markDotY) + "px) scale(" + k + ")";
    mark.style.transform = at0;

    d.body.appendChild(overlay);
    root.classList.remove("pw-intro-cover");         // same tile, same place: the overlay takes over in this frame

    // 1. The dot settles onto the wordmark's i; the tile and stem melt away (50-550 ms).
    track(mark.animate([{ transform: at0 }, { transform: at1 }], { duration: 500, delay: 50, easing: EASE_OUT, fill: "forwards" }));
    track(tile.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 60, easing: EASE_OUT, fill: "forwards" }));
    track(stem.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 200, easing: EASE_OUT, fill: "forwards" }));

    // 2. Once the dot has landed, the word opens out from its i (550-1100 ms) and the moving dot hands over
    //    to the word's own dot in the same spot, so there is only ever one dot.
    var left = ((DOT.x - 6) / WORD_W) * 100, right = 100 - ((DOT.x + 6) / WORD_W) * 100;
    track(wordEl.animate([
      { opacity: 0, clipPath: "inset(0 " + right + "% 0 " + left + "%)" },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, clipPath: "inset(0 0% 0 0%)" }
    ], { duration: 550, delay: 550, easing: EASE_OUT, fill: "forwards" }));
    track(mark.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 570, fill: "forwards" }));

    // 3. After a short hold the wordmark flies to its place on the page and the black fades (1250-1900 ms).
    setTimeout(function () {
      if (finished) return;
      var r = brandTarget();
      var from = "translate(" + wl + "px," + wt + "px) scale(1)";
      var fly;
      if (r) {
        fly = wordEl.animate([{ transform: from, opacity: 1 }, { transform: "translate(" + r.left + "px," + r.top + "px) scale(" + (r.height / H) + ")", opacity: 1 }],
          { duration: 650, easing: EASE_OUT, fill: "forwards" });
      } else {
        fly = wordEl.animate([{ transform: from, opacity: 1 }, { transform: from + " scale(.96)", opacity: 0 }],
          { duration: 420, easing: EASE_OUT, fill: "forwards" });
      }
      track(fly);
      track(bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 560, delay: 60, easing: EASE_OUT, fill: "forwards" }));
      overlay.style.pointerEvents = "none";           // the page is usable while the logo lands
      fly.onfinish = function () {
        if (finished) return;
        finished = true;
        root.classList.remove("pw-intro-hide-brand");
        // one frame later, so the real logo is painted before the flying copy goes
        requestAnimationFrame(function () { requestAnimationFrame(cleanUp); });
      };
    }, 1250);
  }

  // Skip on any click, tap, scroll or key, from the very first moment (even while only the CSS tile shows).
  // Once the logo is flying the page is already usable, so input then goes to the page as normal.
  function onSkip() {
    if (finished) return;
    if (overlay && overlay.style.pointerEvents === "none") return;
    finish();
  }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (t) {
    window.addEventListener(t, onSkip, { capture: true, passive: true });
  });

  // Start once the body exists, the wordmark has loaded and the CSS tile has finished springing in.
  var started = false;
  function start() {
    if (finished) return;
    if (!d.body) { setTimeout(start, 16); return; }
    if (!started) {
      started = true;
      setTimeout(finish, 4000);                       // once started, never longer than 4 s
    }
    var wait = APPEAR_MS - (Date.now() - T0);
    if (wait > 0) { setTimeout(start, wait); return; }
    if (word.complete && word.naturalWidth) { try { build(); } catch (e) { finish(); } return; }
    if (word.complete) { finish(); return; }         // the wordmark failed to load
    word.onload = function () { try { build(); } catch (e) { finish(); } };
    word.onerror = finish;
  }

  setTimeout(finish, 6000);                           // never trap the page, even if it never starts
  start();
})();
