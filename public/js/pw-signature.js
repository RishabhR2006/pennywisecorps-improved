/* ==========================================================================
   PennyWise signature piece (log-in and sign-up pages)
   The PennyWise wordmark drawn as particles. They fly in and assemble on load,
   drift a little, scatter away from the mouse, and burst outward on a click
   before settling back. Canvas 2D, capped particle count, paused when the
   panel is off screen or the tab is hidden. With reduced motion, the wordmark
   is drawn once and stays still. Without canvas, the poster image shows.
   ========================================================================== */
(function () {
  "use strict";
  var host = document.querySelector(".auth-media");
  if (!host) return;
  var canvas = document.createElement("canvas");
  if (!canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.setAttribute("aria-hidden", "true");
  host.insertBefore(canvas, host.firstChild);

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COLORS = ["rgba(247,242,238,0.92)", "rgba(255,51,102,0.95)", "rgba(255,207,74,0.9)", "rgba(247,242,238,0.35)", "rgba(255,51,102,0.4)"];
  var W = 0, H = 0, dpr = 1, parts = [], dust = [], mouse = { x: -9999, y: -9999, on: false };
  var raf = 0, onScreen = true, ready = false, t = 0;

  var img = new Image();
  img.decoding = "async";
  img.onload = function () { ready = true; layout(true); start(); };
  img.onerror = function () { canvas.remove(); };     // the poster image stays
  img.src = "img/wordmark.svg";

  function layout(first) {
    var r = host.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    W = r.width; H = r.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // sample the wordmark's pixels into particle "homes"
    var tw = Math.min(W * 0.8, 760), th = tw * img.naturalHeight / img.naturalWidth;
    var ox = (W - tw) / 2, oy = H * 0.4 - th / 2;
    var off = document.createElement("canvas");
    off.width = Math.ceil(tw); off.height = Math.ceil(th);
    var o = off.getContext("2d");
    o.drawImage(img, 0, 0, off.width, off.height);
    var data;
    try { data = o.getImageData(0, 0, off.width, off.height).data; } catch (e) { canvas.remove(); return false; }
    var step = Math.max(2, Math.round(tw / 230));
    var homes = [];
    // one particle per step x step square, placed on the most solid pixel inside it, so thin strokes
    // (the cross-bar of each "e") are never skipped the way a fixed sampling grid skips them
    for (var y = 0; y < off.height; y += step) {
      for (var x = 0; x < off.width; x += step) {
        var best = -1, bx = 0, by = 0;
        for (var yy = y; yy < Math.min(y + step, off.height); yy++) {
          for (var xx = x; xx < Math.min(x + step, off.width); xx++) {
            var al = data[(yy * off.width + xx) * 4 + 3];
            if (al > best) { best = al; bx = xx; by = yy; }
          }
        }
        if (best > 90) {
          var i = (by * off.width + bx) * 4;
          var red = data[i] > 170 && data[i + 1] < 120;
          homes.push([ox + bx + 0.5 + (Math.random() - 0.5) * step * 0.35, oy + by + 0.5 + (Math.random() - 0.5) * step * 0.35, red ? 1 : (Math.random() < 0.05 ? 1 : Math.random() < 0.025 ? 2 : 0)]);
        }
      }
    }
    var cap = W < 700 ? 1400 : 2800;
    while (homes.length > cap) homes.splice((Math.random() * homes.length) | 0, 1);

    var old = parts;
    parts = homes.map(function (h, k) {
      var p = old[k];
      var sx, sy;
      if (p && !first) { sx = p.x; sy = p.y; }
      else {
        // fly in from a wide ring around the centre
        var a = Math.random() * Math.PI * 2, d = Math.max(W, H) * (0.55 + Math.random() * 0.5);
        sx = W / 2 + Math.cos(a) * d; sy = H * 0.4 + Math.sin(a) * d;
      }
      return { x: reduce ? h[0] : sx, y: reduce ? h[1] : sy, vx: 0, vy: 0, hx: h[0], hy: h[1], c: h[2], s: 1.4 + Math.random() * 1.1, ph: Math.random() * 6.28 };
    });
    var dn = W < 700 ? 60 : 130;
    dust = [];
    for (var n = 0; n < dn; n++) dust.push({ x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, sp: 0.08 + Math.random() * 0.25, c: Math.random() < 0.3 ? 4 : 3, s: 1 + Math.random() * 1.4 });
    host.classList.add("has-canvas");
    if (reduce) draw();
    return true;
  }

  function step() {
    t += 1;
    var R = 110, R2 = R * R;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var hx = p.hx + Math.sin(t * 0.02 + p.ph) * 0.6, hy = p.hy + Math.cos(t * 0.018 + p.ph) * 0.6;
      p.vx += (hx - p.x) * 0.045;
      p.vy += (hy - p.y) * 0.045;
      if (mouse.on) {
        var dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 0.01) { var d = Math.sqrt(d2), f = (1 - d / R) * 5.5; p.vx += dx / d * f; p.vy += dy / d * f; }
      }
      p.vx *= 0.85; p.vy *= 0.85;
      p.x += p.vx; p.y += p.vy;
    }
    for (var j = 0; j < dust.length; j++) {
      var q = dust[j];
      q.y -= q.sp; q.x += Math.sin((t + j * 40) * 0.01) * 0.15;
      if (mouse.on) {
        var ex = q.x - mouse.x, ey = q.y - mouse.y, e2 = ex * ex + ey * ey;
        if (e2 < R2 && e2 > 0.01) { var e = Math.sqrt(e2), g = (1 - e / R) * 1.6; q.vx += ex / e * g; q.vy += ey / e * g; }
      }
      q.vx *= 0.9; q.vy *= 0.9; q.x += q.vx; q.y += q.vy;
      if (q.y < -4) { q.y = H + 4; q.x = Math.random() * W; }
      if (q.x < -4) q.x = W + 4; else if (q.x > W + 4) q.x = -4;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (var c = 0; c < COLORS.length; c++) {
      ctx.fillStyle = COLORS[c];
      var list = c >= 3 ? dust : parts;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (p.c !== c) continue;
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }
    }
  }

  function frame() {
    raf = 0;
    if (!onScreen || document.hidden) return;
    step(); draw();
    raf = requestAnimationFrame(frame);
  }
  function start() { if (reduce || !ready || raf) return; raf = requestAnimationFrame(frame); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function burst(x, y) {
    var B = 300;
    parts.forEach(function (p) {
      var dx = p.x - x, dy = p.y - y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d < B) { var f = (1 - d / B) * 26 + Math.random() * 4; p.vx += dx / d * f; p.vy += dy / d * f; }
    });
    dust.forEach(function (q) {
      var dx = q.x - x, dy = q.y - y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d < B) { q.vx += dx / d * 8; q.vy += dy / d * 8; }
    });
  }

  function local(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  canvas.addEventListener("pointermove", function (e) { var l = local(e); mouse.x = l.x; mouse.y = l.y; mouse.on = true; }, { passive: true });
  canvas.addEventListener("pointerleave", function () { mouse.on = false; });
  canvas.addEventListener("pointerdown", function (e) { if (reduce) return; var l = local(e); burst(l.x, l.y); });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (en) { onScreen = en[0].isIntersecting; if (onScreen) start(); else stop(); }).observe(host);
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  var rt = 0;
  if ("ResizeObserver" in window) {
    new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(function () { if (ready && layout(false)) start(); }, 120); }).observe(host);
  }
})();
