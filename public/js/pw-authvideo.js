/* Sign-in pages (Login, SignUp, reset): the dollar-bill film in the right-hand panel.
   The film is only fetched where the panel shows (screens 960 px and wider). Visitors who ask their device
   for less motion, or to save data, keep the still picture. pw-craft.js pauses it while the tab is hidden. */
(function () {
  var host = document.querySelector(".auth-media");
  var video = host && host.querySelector("video[data-src]");
  if (!video || !window.matchMedia) return;
  var wide = window.matchMedia("(min-width: 960px)");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var RATE = 0.8;   // a touch slower than it was shot: calmer next to a form

  video.muted = true;
  video.defaultPlaybackRate = RATE;
  video.addEventListener("playing", function () { host.classList.add("is-playing"); });

  function update() {
    if (!wide.matches || reduce.matches || saveData) {
      if (!video.paused) video.pause();
      return;
    }
    if (!video.getAttribute("src")) video.setAttribute("src", video.getAttribute("data-src"));
    video.playbackRate = RATE;
    if (document.hidden) return;
    var p = video.play();
    if (p && p.catch) p.catch(function () { /* autoplay refused: the still picture stays */ });
  }

  update();
  [wide, reduce].forEach(function (m) {
    if (m.addEventListener) m.addEventListener("change", update);
    else if (m.addListener) m.addListener(update);
  });
  // A page opened in a background tab starts the film once it is looked at.
  document.addEventListener("visibilitychange", function () { if (!document.hidden && video.paused) update(); });
})();
