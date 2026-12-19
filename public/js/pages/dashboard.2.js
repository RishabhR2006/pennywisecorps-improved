/* dashboard.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Diamonds banner: a still picture when the visitor asks their device for less motion (followed live if they change it).
// pw-craft.js pauses it while the tab is hidden.
(function () {
  var video = document.getElementById('heroVideo');
  if (!video || !window.matchMedia) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function update() {
    if (reduce.matches) { video.pause(); return; }
    if (document.hidden) return;
    var p = video.play();
    if (p && p.catch) p.catch(function () { /* autoplay refused: the poster stays */ });
  }
  update();
  if (reduce.addEventListener) reduce.addEventListener('change', update);
  else if (reduce.addListener) reduce.addListener(update);
})();
