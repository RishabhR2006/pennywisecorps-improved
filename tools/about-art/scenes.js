// Pixel-art engine + the five About-page scenes. Runs inside the browser page (see make.js).
// Every element is drawn small, snapped to hard pixels (alpha threshold), then scaled up with no smoothing.
window.buildScenes = function () {
  const W = 1536, H = 1024;
  const C = {
    bg: "#0b0a0c", pink: "#ff3366", red: "#e8294f", dark: "#6e1428", dim: "#3b1420", line: "#4a1a27",
    cream: "#ecdfc6", cream2: "#bdb19b", grey: "#9b9ba3", black: "#0b0a0c",
  };
  const FA = '"Font Awesome 6 Free"';

  function off(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  function hard(c) {
    const x = c.getContext("2d"), d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] >= 128 ? 255 : 0;
    x.putImageData(d, 0, 0); return c;
  }
  function blit(ctx, c, x, y, s) { ctx.imageSmoothingEnabled = false; const q = s % 4 === 0 ? 4 : 1; ctx.drawImage(c, Math.round(x / q) * q, Math.round(y / q) * q, c.width * s, c.height * s); }

  // Text: everything in Press Start 2P (an 8x8 pixel font). Each string is drawn 8x larger, then read back one
  // sample per font pixel, so every pixel lands exactly on the font's grid. The rupee sign is a hand-drawn 7x7 glyph.
  const F = {
    title: { f: "'Press Start 2P'", unit: 2 },   // 16px font: one design pixel = 2 canvas pixels
    label: { f: "'Press Start 2P'", unit: 1 },
    num: { f: "'Press Start 2P'", unit: 1 },
    body: { f: "'Press Start 2P'", unit: 1 },
  };
  const RUPEE = ["#######", "....##.", "#######", "....##.", "#####..", "..###..", "...###."];
  const K = 8, CAP = 7, TOP = 1, ROWS = 11;
  function textCanvas(str, fk, color) {
    const u = F[fk].unit, chars = [...str], cols = chars.length * 8;
    const hi = off(cols * K + K, ROWS * K), hx = hi.getContext("2d");
    hx.font = `${8 * K}px ${F[fk].f}`; hx.fillStyle = "#fff"; hx.textBaseline = "alphabetic";
    chars.forEach((ch, i) => { if (ch !== "₹") hx.fillText(ch, i * 8 * K, (TOP + CAP) * K); });
    const lo = off(cols, ROWS), lx = lo.getContext("2d"), hd = hx.getImageData(0, 0, hi.width, hi.height).data;
    lx.fillStyle = color;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < cols; x++) {
      const i = ((y * K + K / 2) * hi.width + (x * K + K / 2)) * 4 + 3;
      if (hd[i] >= 128) lx.fillRect(x, y, 1, 1);
    }
    chars.forEach((ch, i) => { if (ch === "₹") RUPEE.forEach((row, ry) => [...row].forEach((v, rx) => { if (v === "#") lx.fillRect(i * 8 + rx, TOP + ry, 1, 1); })); });
    // trim the empty column after the last glyph
    const c = off(Math.max(1, cols - 1) * u, ROWS * u), cx = c.getContext("2d"); cx.imageSmoothingEnabled = false;
    cx.drawImage(lo, 0, 0, cols - 1, ROWS, 0, 0, (cols - 1) * u, ROWS * u);
    return { c, capTop: TOP * u, ch: CAP * u };
  }
  // T: one run. Place by cap top (y) or cap centre (cy). align: left|center|right
  function T(ctx, str, o) {
    const fk = o.font || "body", s = o.scale || 3, g = textCanvas(str, fk, o.color || C.cream);
    const w = g.c.width * s;
    let x = o.x; if (o.align === "center") x -= w / 2; else if (o.align === "right") x -= w;
    const top = o.cy != null ? o.cy - (g.ch * s) / 2 : o.y;
    blit(ctx, g.c, x, top - g.capTop * s, s); return { w, h: g.ch * s };
  }
  function measure(str, fk, s) { return textCanvas(str, fk, "#fff").c.width * s; }
  // TS: several runs on one line, each with its own font/scale/colour, centred on the same cap line
  function TS(ctx, runs, o) {
    const gap = o.gap == null ? 12 : o.gap;
    const ws = runs.map(r => measure(r[0], r[1], r[2]));
    const total = ws.reduce((a, b) => a + b, 0) + gap * (runs.length - 1);
    let x = o.x; if (o.align === "center") x -= total / 2; else if (o.align === "right") x -= total;
    runs.forEach((r, i) => { T(ctx, r[0], { font: r[1], scale: r[2], color: r[3], x, cy: o.cy }); x += ws[i] + gap; });
    return total;
  }
  function I(ctx, code, o) { // Font Awesome icon as chunky pixels
    const size = o.size || 16, s = o.scale || 5;
    const m = off(10, 10).getContext("2d"); m.font = `900 ${size}px ${FA}`;
    const w = Math.ceil(m.measureText(code).width) + 2, h = Math.ceil(size * 1.2);
    const c = off(w, h), x = c.getContext("2d"); x.font = `900 ${size}px ${FA}`; x.fillStyle = o.color || C.pink; x.textBaseline = "middle"; x.textAlign = "center";
    x.fillText(code, w / 2, h / 2); hard(c);
    blit(ctx, c, o.x - (w * s) / 2, o.y - (h * s) / 2, s); return { w: w * s, h: h * s };
  }
  function BOX(ctx, x, y, w, h, o) { // pixel rounded rectangle, unit = pixel size
    const u = o.unit || 4, cw = Math.round(w / u), ch = Math.round(h / u), t = o.thick || 1, r = o.r == null ? 2 : o.r;
    const c = off(cw, ch), g = c.getContext("2d");
    if (o.fill) { g.fillStyle = o.fill; g.beginPath(); g.roundRect(0, 0, cw, ch, r); g.fill(); }
    if (o.stroke) {
      g.fillStyle = o.stroke; g.beginPath(); g.roundRect(0, 0, cw, ch, r); g.roundRect(t, t, cw - 2 * t, ch - 2 * t, Math.max(0, r - t)); g.fill("evenodd");
    }
    blit(ctx, hard(c), x, y, u);
  }
  function RING(ctx, cx, cy, R, thick, o) { // segmented donut / gauge, angles in degrees from 12 o'clock
    const u = o.unit || 6, r = Math.round(R / u), t = Math.max(1, Math.round(thick / u)), size = 2 * r + 4;
    const c = off(size, size), g = c.getContext("2d"), m = size / 2;
    const start = o.start == null ? 0 : o.start, span = o.span == null ? 360 : o.span, pct = o.pct || 0, gaps = o.gaps || [];
    const rad = d => (d - 90) * Math.PI / 180;
    function arc(a0, a1, col) { if (a1 <= a0) return; g.strokeStyle = col; g.lineWidth = t; g.beginPath(); g.arc(m, m, r - t / 2, rad(a0), rad(a1)); g.stroke(); }
    const onEnd = start + span * pct;
    arc(start, start + span, o.off || C.dark);
    arc(start, onEnd, o.on || C.pink);
    hard(c);
    if (gaps.length) { const gg = c.getContext("2d"); gg.globalCompositeOperation = "destination-out"; gg.lineWidth = Math.max(1, Math.round(t * 0.28));
      for (const a of gaps) { gg.beginPath(); gg.moveTo(m, m); gg.lineTo(m + Math.cos(rad(a)) * size, m + Math.sin(rad(a)) * size); gg.stroke(); } hard(c); }
    blit(ctx, c, cx - (size * u) / 2, cy - (size * u) / 2, u);
  }
  function BAR(ctx, x, y, w, h, o) {
    const u = o.unit || 4, cw = Math.round(w / u), ch = Math.round(h / u);
    const c = off(cw, ch), g = c.getContext("2d");
    g.fillStyle = o.off || C.dim; g.fillRect(0, 0, cw, ch);
    g.fillStyle = o.on || C.pink; if (o.vertical) { const fh = Math.round(ch * o.pct); g.fillRect(0, ch - fh, cw, fh); } else g.fillRect(0, 0, Math.round(cw * o.pct), ch);
    blit(ctx, c, x, y, u);
  }
  function LINE(ctx, x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  function scene(draw, glow) {
    const art = off(W, H), a = art.getContext("2d"); draw(a);
    // glow source: every lit pixel, recoloured pink, alpha by brightness
    const gsrc = off(W, H), gx = gsrc.getContext("2d"), d = a.getImageData(0, 0, W, H), p = d.data;
    for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; const l = Math.max(p[i], p[i + 1], p[i + 2]) / 255; p[i] = 255; p[i + 1] = 51; p[i + 2] = 102; p[i + 3] = Math.round(255 * l); }
    gx.putImageData(d, 0, 0);
    const c = off(W, H), ctx = c.getContext("2d"); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const g = glow == null ? 0.45 : glow;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(10px)"; ctx.globalAlpha = g; ctx.drawImage(gsrc, 0, 0);
    ctx.filter = "blur(26px)"; ctx.globalAlpha = g * 0.6; ctx.drawImage(gsrc, 0, 0);
    ctx.restore(); ctx.filter = "none";
    ctx.drawImage(art, 0, 0); // the art itself stays crisp on top
    ctx.fillStyle = "rgba(0,0,0,0.30)";
    for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.55)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    return c;
  }

  const ICON = { phone: "", shirt: "", bag: "", headphones: "", calc: "", car: "", house: "",
    cap: "", building: "", bolt: "", drop: "", mobile: "", rupee: "", stopwatch: "", trend: "", city: "" };

  const scenes = {};
  const SUB = (ctx, a, b) => { T(ctx, a, { x: W / 2, y: 204, align: "center", color: C.cream2 }); if (b) T(ctx, b, { x: W / 2, y: 256, align: "center", color: C.cream2 }); };
  const TITLE = (ctx, t, scale, color) => T(ctx, t, { font: "title", scale: scale || 4, color: color || C.pink, x: W / 2, cy: 124, align: "center" });
  function TAG(ctx, cx, y, text, warn) {
    const tw = measure(text, "label", 3), w = tw + 40;
    BOX(ctx, cx - w / 2, y, w, 52, warn ? { fill: C.pink, r: 1 } : { stroke: C.line, r: 1 });
    T(ctx, text, { font: "label", scale: 3, x: cx, cy: y + 26, align: "center", color: warn ? C.black : C.cream2 });
  }

  scenes["about-budget-track"] = scene(ctx => {
    TITLE(ctx, "BUDGET TRACKING");
    SUB(ctx, "Assign your budgets, track your spending,", "and grow your savings as you go.");
    BOX(ctx, 100, 324, 576, 208, { stroke: C.line, r: 1 });
    LINE(ctx, 104, 426, 568, 4, C.line);
    T(ctx, "SALARY", { font: "label", scale: 3, x: 140, cy: 376, color: C.cream2 });
    T(ctx, "₹50,000", { font: "num", scale: 5, x: 636, cy: 376, align: "right", color: C.cream });
    T(ctx, "SAVINGS", { font: "label", scale: 3, x: 140, cy: 478, color: C.cream2 });
    T(ctx, "₹15,000", { font: "num", scale: 5, x: 636, cy: 478, align: "right", color: C.cream });
    BOX(ctx, 712, 324, 624, 208, { stroke: C.line, r: 1 });
    T(ctx, "REMAINING BALANCE", { font: "label", scale: 3, x: 1024, cy: 380, align: "center", color: C.pink });
    T(ctx, "₹23,600", { font: "num", scale: 8, x: 1024, cy: 464, align: "center", color: C.pink });
    const cats = [["FOOD", 0.64, "ON TRACK", false], ["RENT", 0.92, "NEARLY USED", true], ["FUN", 0.48, "ON TRACK", false], ["BILLS", 0.81, "ON TRACK", false]];
    cats.forEach(([name, pct, status, warn], i) => {
      const cx = 248 + i * 346, cy = 704;
      RING(ctx, cx, cy, 108, 34, { unit: 6, pct, on: warn ? C.pink : C.red, off: C.dark, gaps: [0, 90, 180, 270] });
      T(ctx, Math.round(pct * 100) + "%", { font: "num", scale: 5, x: cx + 4, cy, align: "center", color: C.cream });
      T(ctx, name, { font: "label", scale: 4, x: cx + 4, cy: 864, align: "center", color: C.cream });
      TAG(ctx, cx, 914, status, warn);
    });
  }, 0.42);

  scenes["about-my-wish"] = scene(ctx => {
    TITLE(ctx, "MY WISH", 5);
    SUB(ctx, "Plan short-term dreams: gadgets, clothes, trips.", "PennyWise works out what to save each month.");
    BOX(ctx, 136, 336, 1264, 644, { stroke: C.pink, r: 3 });
    [["phone", "#c9cbd6"], ["shirt", C.cream], ["bag", "#c2407a"], ["headphones", "#8d909c"]]
      .forEach(([k, col], i) => I(ctx, ICON[k], { x: 344 + i * 282, y: 466, size: 16, scale: 7, color: col }));
    BOX(ctx, 208, 600, 1120, 88, { stroke: C.pink, r: 2 });
    TS(ctx, [["Item name:", "body", 3, C.cream2], ["New phone", "body", 3, C.cream]], { x: 244, cy: 644 });
    BOX(ctx, 208, 716, 600, 88, { stroke: C.pink, r: 2 });
    TS(ctx, [["Price:", "body", 3, C.cream2], ["₹24,000", "num", 5, C.cream]], { x: 244, cy: 760, gap: 20 });
    BOX(ctx, 836, 716, 492, 88, { stroke: C.pink, r: 2 });
    TS(ctx, [["Months:", "body", 3, C.cream2], ["6", "num", 5, C.cream]], { x: 872, cy: 760, gap: 20 });
    I(ctx, ICON.calc, { x: 262, y: 886, size: 16, scale: 5, color: "#5fb3b3" });
    TS(ctx, [["Save", "body", 3, C.cream], ["₹4,000", "num", 5, C.pink], ["a month", "body", 3, C.cream]], { x: 322, cy: 886, gap: 18 });
    BOX(ctx, 960, 858, 368, 60, { stroke: C.pink, r: 1 });
    BAR(ctx, 976, 874, 336, 28, { pct: 0.55, on: C.pink, off: C.dim });
  }, 0.5);

  scenes["about-aspiration"] = scene(ctx => {
    TITLE(ctx, "MY ASPIRATION");
    SUB(ctx, "Plan long-term dreams: cars, houses, education,", "with a smart monthly saving goal.");
    [["car", 232], ["house", 482], ["cap", 728]].forEach(([k, cx]) => {
      BOX(ctx, cx - 104, 336, 208, 216, { stroke: C.red, r: 2 });
      I(ctx, ICON[k], { x: cx, y: 444, size: 14, scale: 7, color: C.pink });
    });
    BOX(ctx, 896, 336, 448, 336, { stroke: C.red, r: 2 });
    T(ctx, "Examples", { x: 1120, cy: 396, align: "center", color: C.cream });
    T(ctx, "3BHK apartment", { x: 1120, cy: 476, align: "center", color: C.pink });
    T(ctx, "Maruti car", { x: 1120, cy: 546, align: "center", color: C.pink });
    T(ctx, "MBA course fee", { x: 1120, cy: 616, align: "center", color: C.pink });
    [["Goal type", "Car", "body", 3], ["Goal price", "₹6,00,000", "num", 4], ["Duration", "5 years", "body", 3]].forEach(([k, v, f, sc], i) => {
      const y = 596 + i * 92;
      T(ctx, k, { x: 128, cy: y + 32, color: C.cream });
      BOX(ctx, 468, y - 4, 384, 72, { stroke: C.red, r: 2 });
      T(ctx, v, { font: f, scale: sc, x: 496, cy: y + 32, color: C.cream });
    });
    BOX(ctx, 128, 872, 724, 92, { stroke: C.pink, r: 2 });
    TS(ctx, [["Save", "body", 3, C.pink], ["₹10,000", "num", 5, C.pink], ["a month", "body", 3, C.pink]], { x: 490, cy: 918, align: "center", gap: 18 });
    BOX(ctx, 968, 736, 264, 200, { stroke: C.red, r: 2 });
    I(ctx, ICON.building, { x: 1100, y: 836, size: 14, scale: 7, color: C.pink });
  }, 0.45);

  scenes["about-recharge"] = scene(ctx => {
    TITLE(ctx, "RECHARGE BILLS");
    SUB(ctx, "Keep all your bills in one place: electricity,", "water, rent and mobile, each with its due date.");
    BOX(ctx, 132, 336, 800, 268, { stroke: C.line, r: 2 });
    [["bolt", C.pink, "ELECTRICITY"], ["drop", C.cream2, "WATER"], ["house", C.red, "RENT"], ["mobile", C.red, "MOBILE"]].forEach(([k, col, name], i) => {
      const cx = 248 + i * 190;
      BOX(ctx, cx - 72, 368, 144, 144, { stroke: C.pink, r: 2 });
      I(ctx, ICON[k], { x: cx, y: 440, size: 14, scale: 5, color: col });
      T(ctx, name, { font: "label", scale: 2, x: cx, cy: 556, align: "center", color: C.cream2 });
    });
    T(ctx, "RECENT PAYMENTS", { font: "label", scale: 3, x: 140, cy: 660, color: C.pink });
    BOX(ctx, 132, 696, 800, 244, { stroke: C.line, r: 1 });
    [["Electricity", "TODAY", "₹1,200"], ["Rent", "FEB 25", "₹5,000"], ["Water", "FEB 20", "₹500"]].forEach(([a, b, c], i) => {
      const cy = 738 + i * 80;
      if (i) LINE(ctx, 136, cy - 42, 792, 4, C.line);
      T(ctx, a, { x: 168, cy, color: C.cream });
      T(ctx, b, { font: "num", scale: 3, x: 650, cy, align: "right", color: C.cream2 });
      T(ctx, c, { font: "num", scale: 4, x: 900, cy, align: "right", color: C.pink });
    });
    BOX(ctx, 968, 336, 384, 392, { stroke: C.line, r: 2 });
    T(ctx, "UPCOMING", { font: "label", scale: 3, x: 1004, cy: 390, color: C.pink });
    LINE(ctx, 996, 428, 328, 4, C.line);
    [["Electricity", "DUE TODAY", 486], ["Water", "DUE MAR 20", 634]].forEach(([a, b, cy]) => {
      BOX(ctx, 1004, cy - 8, 16, 16, { fill: C.pink, r: 0 });
      T(ctx, a, { x: 1040, cy, color: C.cream });
      T(ctx, b, { font: "num", scale: 3, x: 1040, cy: cy + 50, color: C.pink });
    });
    LINE(ctx, 996, 578, 328, 4, C.line);
    BOX(ctx, 968, 780, 384, 136, { stroke: C.pink, thick: 2, r: 3 });
    T(ctx, "PAY ONLINE", { font: "title", scale: 2, x: 1160, cy: 848, align: "center", color: C.pink });
  }, 0.45);

  scenes["about-live-tracking"] = scene(ctx => {
    TITLE(ctx, "LIVE TRACKING", 5, "#ffe9c9");
    T(ctx, "Track your spending, savings and goals as you go.", { x: W / 2, y: 244, align: "center", color: C.cream });
    LINE(ctx, 508, 380, 4, 560, C.line); LINE(ctx, 1024, 380, 4, 560, C.line);
    T(ctx, "BUDGET", { font: "label", scale: 4, x: 260, cy: 392, align: "center", color: C.pink });
    T(ctx, "USED", { font: "label", scale: 4, x: 260, cy: 440, align: "center", color: C.pink });
    RING(ctx, 260, 640, 138, 30, { unit: 6, start: -135, span: 270, pct: 0.64, on: C.pink, off: C.dark });
    T(ctx, "64%", { font: "num", scale: 6, x: 264, cy: 640, align: "center", color: C.cream });
    I(ctx, ICON.rupee, { x: 260, y: 868, size: 14, scale: 7, color: C.pink });
    BAR(ctx, 560, 400, 408, 28, { pct: 0.8, on: C.pink, off: C.dark });
    T(ctx, "WISH PROGRESS", { font: "label", scale: 3, x: 764, cy: 480, align: "center", color: C.pink });
    LINE(ctx, 512, 552, 512, 4, C.line);
    T(ctx, "REMAINING", { font: "label", scale: 4, x: 768, cy: 620, align: "center", color: C.pink });
    T(ctx, "BALANCE", { font: "label", scale: 4, x: 768, cy: 668, align: "center", color: C.pink });
    T(ctx, "₹23,600", { font: "num", scale: 6, x: 768, cy: 756, align: "center", color: C.cream });
    BOX(ctx, 584, 844, 360, 56, { stroke: C.red, r: 2 });
    BAR(ctx, 600, 860, 328, 24, { pct: 0.3, on: C.pink, off: C.bg });
    T(ctx, "ASPIRATION", { font: "label", scale: 4, x: 1276, cy: 392, align: "center", color: C.pink });
    T(ctx, "PROGRESS", { font: "label", scale: 4, x: 1276, cy: 440, align: "center", color: C.pink });
    RING(ctx, 1276, 640, 138, 30, { unit: 6, start: -135, span: 270, pct: 0.38, on: C.pink, off: C.dark });
    T(ctx, "38%", { font: "num", scale: 6, x: 1280, cy: 640, align: "center", color: C.cream });
    I(ctx, ICON.stopwatch, { x: 1184, y: 868, size: 14, scale: 7, color: C.pink });
    I(ctx, ICON.trend, { x: 1370, y: 868, size: 14, scale: 7, color: C.pink });
  }, 0.62);

  return scenes;
};
