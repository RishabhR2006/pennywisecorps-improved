// Redraws the five About-page pictures (public/img/about-*.webp).
// Usage (from this folder): npm install playwright  then  node make.js <png-preview-dir> ../../public/img
// Needs Microsoft Edge or Chrome installed, and internet access for the fonts.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const fs = require("fs"), path = require("path");
const OUT = process.argv[2], WEBP = process.argv[3];
(async () => {
  const b = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
  const p = await b.newPage({ viewport: { width: 400, height: 300 } });
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.setContent(`<html><head>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=block">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css"></head><body></body></html>`, { waitUntil: "networkidle" });
  await p.evaluate(async () => {
    await Promise.all(["16px 'Press Start 2P'", "8px 'Press Start 2P'", '900 16px "Font Awesome 6 Free"'].map(f => document.fonts.load(f, "A\ue1bc")));
    await document.fonts.ready;
  });
  await p.addScriptTag({ path: path.join(__dirname, "scenes.js") });
  const out = await p.evaluate(() => {
    const s = window.buildScenes(), r = {};
    for (const k in s) r[k] = { png: s[k].toDataURL("image/png"), webp: s[k].toDataURL("image/webp", 0.92) };
    return r;
  });
  for (const k in out) {
    fs.writeFileSync(path.join(OUT, k + ".png"), Buffer.from(out[k].png.split(",")[1], "base64"));
    if (WEBP) fs.writeFileSync(path.join(WEBP, k + ".webp"), Buffer.from(out[k].webp.split(",")[1], "base64"));
  }
  console.log("scenes:", Object.keys(out).join(", "), "| errors:", errs.length ? errs : 0);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
