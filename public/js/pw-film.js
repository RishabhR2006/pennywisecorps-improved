/* Decorative background films: the dollar bills on the sign-in pages and the diamonds on the overview.
   Each <video data-film="file.mp4"> is downloaded whole and then played from the browser's own memory.
   The host (Cloudflare Pages) answers "send me part of the file" with the whole file, and Safari only plays
   videos from servers that send parts, so a plain src would leave Safari visitors with the still picture.
   Nothing is downloaded on screens narrower than data-film-min (when set), or for visitors who ask their
   device for less motion or to save data: they keep the still picture. pw-craft.js pauses films while the
   tab is hidden. */
(function () {
  if (!window.matchMedia || !window.fetch || !window.URL || !URL.createObjectURL || !window.Blob) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var saveData = !!(navigator.connection && navigator.connection.saveData);

  function listen(mq, fn) {
    if (mq.addEventListener) mq.addEventListener("change", fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  Array.prototype.forEach.call(document.querySelectorAll("video[data-film]"), function (video) {
    var min = parseInt(video.getAttribute("data-film-min"), 10) || 0;
    var wide = window.matchMedia("(min-width: " + min + "px)");
    var rate = parseFloat(video.getAttribute("data-film-rate")) || 1;
    var state = "idle";   // idle, then loading, then ready (or failed: the still picture stays)

    video.muted = true;
    video.defaultPlaybackRate = rate;
    video.addEventListener("playing", function () {
      video.classList.add("is-playing");
      if (video.parentNode && video.parentNode.classList) video.parentNode.classList.add("is-playing");
    });

    function wanted() { return wide.matches && !reduce.matches && !saveData; }
    function play() {
      if (state !== "ready" || !wanted() || document.hidden) return;
      video.playbackRate = rate;
      var p = video.play();
      if (p && p.catch) p.catch(function () { /* autoplay refused: the still picture stays */ });
    }
    function load() {
      state = "loading";
      fetch(video.getAttribute("data-film"), { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
        .then(function (blob) {
          if (!blob.size) throw new Error("empty file");
          video.src = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: "video/mp4" }));
          state = "ready";
          play();
        })
        .catch(function () { state = "failed"; });
    }
    function update() {
      if (!wanted()) { if (!video.paused) video.pause(); return; }
      if (state === "idle") load(); else play();
    }

    update();
    listen(wide, update);
    listen(reduce, update);
    // A page opened in a background tab starts its film once it is looked at.
    document.addEventListener("visibilitychange", function () { if (!document.hidden && video.paused) update(); });
  });
})();
