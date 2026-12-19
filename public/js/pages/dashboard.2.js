/* dashboard.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Diamonds banner: still picture when the visitor asks for less motion, and a pause button for everyone else.
(function () {
  var video = document.getElementById('heroVideo');
  var toggle = document.getElementById('heroToggle');
  if (!video || !toggle) return;
  var icon = toggle.querySelector('i');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function show(paused) {
    icon.className = paused ? 'fas fa-play' : 'fas fa-pause';
    toggle.setAttribute('aria-pressed', paused ? 'true' : 'false');
    toggle.setAttribute('aria-label', paused ? 'Play the diamonds animation' : 'Pause the diamonds animation');
  }
  function play() { var p = video.play(); if (p && p.catch) p.catch(function () { show(true); }); show(false); }
  function stop() { video.pause(); show(true); }
  if (reduce.matches) stop();
  toggle.addEventListener('click', function () { if (video.paused) play(); else stop(); });
})();
