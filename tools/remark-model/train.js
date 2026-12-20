/* Trains the PennyWise remark model and writes public/js/pw-remark-model.js + tools/remark-model/REPORT.md.
   Run: node tools/remark-model/train.js
   Model: multinomial logistic regression (softmax) over hashed words, word pairs and 3-5 letter pieces,
   trained with AdaGrad. Features come from public/js/pw-remark.js, the same code the website runs, and
   every score in the report is measured through that file's predict() on the exported (compressed) model.
   Same seed, same data -> same model, byte for byte. */
"use strict";
const fs = require("fs");
const path = require("path");
const PWRemark = require("../../public/js/pw-remark.js");
const KINDS = require("./kinds.js");

const ROOT = path.resolve(__dirname, "../..");
const OUT_MODEL = path.join(ROOT, "public/js/pw-remark-model.js");
const OUT_REPORT = path.join(__dirname, "REPORT.md");
const DIM = 1 << 18;
const C = KINDS.length;
const KIND_INDEX = Object.fromEntries(KINDS.map((k, i) => [k.id, i]));

/* ---------------------------------------------------------------- deterministic randomness */
function rngFrom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------------------------------------------------------------- training text */
const NEAR = {
  a: "qsz", b: "vn", c: "xv", d: "sf", e: "wr", f: "dg", g: "fh", h: "gj", i: "uo", j: "hk", k: "jl", l: "k",
  m: "n", n: "bm", o: "ip", p: "o", q: "w", r: "et", s: "ad", t: "ry", u: "yi", v: "cb", w: "qe", x: "zc",
  y: "tu", z: "x"
};
function typoWord(rng, w) {
  if (w.length < 5) return w;
  const i = 1 + Math.floor(rng() * (w.length - 2));   // keep the first letter, as people mostly do
  const op = Math.floor(rng() * 6);
  if (op === 0) return w.slice(0, i) + w.slice(i + 1);                              // dropped letter
  if (op === 1) return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);            // swapped letters
  if (op === 2) return w.slice(0, i) + w[i] + w.slice(i);                           // doubled letter
  if (op === 3) {
    const near = NEAR[w[i]] || "e";
    return w.slice(0, i) + pick(rng, near.split("")) + w.slice(i + 1);              // neighbouring key
  }
  // Spelt the way it sounds: vegetables -> vegitables, medicine -> medecine, coolie -> cooli.
  const SOUND = [["ee", "i"], ["oo", "u"], ["e", "i"], ["i", "e"], ["a", "e"], ["o", "u"], ["u", "o"], ["y", "i"],
    ["ph", "f"], ["ck", "k"], ["tt", "t"], ["ll", "l"], ["ss", "s"]];
  const options = [];
  SOUND.forEach(([from, to]) => {
    for (let j = w.indexOf(from, 1); j !== -1; j = w.indexOf(from, j + 1)) options.push([j, from, to]);
  });
  if (!options.length) return w.slice(0, i) + w[i] + w.slice(i);
  const [j, from, to] = pick(rng, options);
  return w.slice(0, j) + to + w.slice(j + from.length);
}
function typo(rng, term) {
  const words = term.split(" ");
  const long = words.map((w, i) => i).filter((i) => words[i].length >= 5);
  if (!long.length) return null;
  const i = pick(rng, long);
  words[i] = typoWord(rng, words[i]);
  return words.join(" ");
}

const MONTHS = ["jan", "feb", "march", "april", "may", "june", "july", "aug", "sept", "oct", "nov", "dec"];
const TEMPLATES = [
  "{t} {n}", "{n} {t}", "paid for {t}", "{t} {m}", "{t} for {m}", "{t} payment", "{t} bill", "{t} ka paisa",
  "{t} ke liye", "{t} kharcha", "{t} hisaab", "{t} today", "{t} this week", "{t} order", "monthly {t}",
  "{t} share", "{t} {t2}", "{t} and {t2}", "{t} rs {n}", "{t} {n} rs", "for {t}", "{t} for home", "{t} paid"
];
function fill(rng, tpl, term, terms) {
  return tpl
    .replace("{t2}", () => pick(rng, terms))
    .replace("{t}", term)
    .replace("{n}", () => String(pick(rng, [20, 45, 99, 120, 250, 299, 500, 750, 1200, 2500, 15000])))
    .replace("{m}", () => pick(rng, MONTHS));
}

/* termsByKind: array (per kind) of term lists. Returns [{text, y}] */
function buildSamples(termsByKind, seed, opts) {
  const rng = rngFrom(seed);
  const o = Object.assign({ clean: 2, templated: 4, typos: 2 }, opts || {});
  const out = [];
  termsByKind.forEach((terms, y) => {
    terms.forEach((term) => {
      for (let i = 0; i < o.clean; i++) out.push({ text: term, y });
      for (let i = 0; i < o.templated; i++) out.push({ text: fill(rng, pick(rng, TEMPLATES), term, terms), y });
      for (let i = 0; i < o.typos; i++) {
        const t = typo(rng, term);
        if (t) out.push({ text: rng() < 0.5 ? t : fill(rng, pick(rng, TEMPLATES), t, terms), y });
      }
    });
  });
  return out;
}

/* ---------------------------------------------------------------- the learner */
function train(samples, { epochs = 30, lr = 0.5, l2 = 1e-6, l1 = 0, seed = 7 } = {}) {
  const rng = rngFrom(seed);
  const W = new Float32Array(DIM * C), G = new Float32Array(DIM * C);
  const b = new Float64Array(C), Gb = new Float64Array(C).fill(1e-8);
  const feats = samples.map((s) => PWRemark.features(s.text, DIM));
  const counts = new Float64Array(C);
  samples.forEach((s) => counts[s.y]++);
  const mean = samples.length / C;
  const cw = Array.from(counts, (n) => (n ? mean / n : 0));   // each kind weighs the same in total
  const order = samples.map((_, i) => i);
  const z = new Float64Array(C);
  for (let ep = 0; ep < epochs; ep++) {
    shuffle(rng, order);
    for (const i of order) {
      const f = feats[i];
      if (!f.length) continue;
      const y = samples[i].y, norm = 1 / Math.sqrt(f.length);
      for (let k = 0; k < C; k++) z[k] = b[k];
      for (const ix of f) { const base = ix * C; for (let k = 0; k < C; k++) z[k] += W[base + k] * norm; }
      let max = -Infinity, sum = 0;
      for (let k = 0; k < C; k++) if (z[k] > max) max = z[k];
      for (let k = 0; k < C; k++) { z[k] = Math.exp(z[k] - max); sum += z[k]; }
      for (let k = 0; k < C; k++) {
        const g = (z[k] / sum - (k === y ? 1 : 0)) * cw[y];
        Gb[k] += g * g;
        b[k] -= (lr / Math.sqrt(Gb[k])) * g;
        for (const ix of f) {
          const j = ix * C + k;
          const gw = g * norm + l2 * W[j];
          G[j] += gw * gw;
          const eta = lr / Math.sqrt(G[j] + 1e-8);
          let v = W[j] - eta * gw;
          if (l1) v = v > 0 ? Math.max(0, v - eta * l1) : Math.min(0, v + eta * l1);   // L1: weak weights become exactly 0
          W[j] = v;
        }
      }
    }
  }
  return { W, b };
}

/* ---------------------------------------------------------------- export (same format pw-remark.js reads) */
function centre(raw) {
  // Adding the same amount to one feature's weight for every kind changes no answer (softmax only sees
  // differences), so move each feature's weights by their median: most of them land near zero and can be dropped.
  if (raw.centred) return raw;
  const W = Float32Array.from(raw.W), row = new Float64Array(C);
  for (let ix = 0; ix < DIM; ix++) {
    const base = ix * C;
    let any = false;
    for (let k = 0; k < C; k++) { row[k] = W[base + k]; if (row[k] !== 0) any = true; }
    if (!any) continue;
    const sorted = Array.from(row).sort((a, b) => a - b);
    const med = (sorted[C / 2 - 1] + sorted[C / 2]) / 2;
    for (let k = 0; k < C; k++) W[base + k] -= med;
  }
  return { W, b: raw.b, centred: true };
}

function varints(nums) {
  const out = [];
  let prev = 0;
  for (const n of nums) {
    let gap = n - prev;
    prev = n;
    do { let byte = gap & 127; gap = Math.floor(gap / 128); if (gap) byte |= 128; out.push(byte); } while (gap);
  }
  return out;
}

/* vocabTerms: the phrases this model was taught (for its list of known whole words). */
function exportModel(raw0, minQ, vocabTerms) {
  const raw = centre(raw0);
  let maxAbs = 0;
  for (let j = 0; j < raw.W.length; j++) { const a = Math.abs(raw.W[j]); if (a > maxAbs) maxAbs = a; }
  const scale = maxAbs / 127;
  const bytes = [];
  let rowCount = 0, entryCount = 0, prev = 0;
  for (let ix = 0; ix < DIM; ix++) {
    const ents = [];
    for (let k = 0; k < C; k++) {
      const q = Math.round(raw.W[ix * C + k] / scale);
      if (Math.abs(q) >= minQ) ents.push([k, q]);
    }
    if (!ents.length) continue;
    let gap = ix - prev;
    prev = ix;
    do { let byte = gap & 127; gap = Math.floor(gap / 128); if (gap) byte |= 128; bytes.push(byte); } while (gap);
    bytes.push(ents.length);
    for (const [k, q] of ents) bytes.push(k, q & 255);
    rowCount++;
    entryCount += ents.length;
  }
  return {
    version: 1,
    dim: DIM,
    classes: KINDS.map((k) => ({ id: k.id, label: k.label, chain: k.chain })),
    bias: Array.from(raw.b, (v) => Math.round(v * 1e4) / 1e4),
    scale: scale,
    rowCount: rowCount,
    entryCount: entryCount,
    rows: Buffer.from(bytes).toString("base64"),
    ...knownWords(vocabTerms)
  };
}

function knownWords(vocabTerms) {
  const set = new Set();
  (vocabTerms || []).flat().forEach((t) => PWRemark.tokens(t).forEach((w) => set.add(PWRemark.fnv1a("w|" + w))));
  const sorted = Array.from(set).sort((a, b) => a - b);
  return { wordCount: sorted.length, words: Buffer.from(varints(sorted)).toString("base64") };
}

/* ---------------------------------------------------------------- measuring */
function evaluate(model, items) {
  const per = KINDS.map(() => ({ n: 0, ok: 0 }));
  let ok = 0, top3 = 0, unknown = 0;
  const misses = [];
  for (const it of items) {
    const ranked = PWRemark.predict(it.text, model);
    per[it.y].n++;
    if (!ranked.length) { unknown++; misses.push({ text: it.text, want: KINDS[it.y].id, got: "(unknown)", p: 0 }); continue; }
    if (ranked[0].id === KINDS[it.y].id) { ok++; per[it.y].ok++; }
    else misses.push({ text: it.text, want: KINDS[it.y].id, got: ranked[0].id, p: ranked[0].p });
    if (ranked.slice(0, 3).some((r) => r.id === KINDS[it.y].id)) top3++;
  }
  return { n: items.length, acc: ok / items.length, top3: top3 / items.length, unknown, per, misses };
}

/* Confidence check: of the answers given with p >= CONFIDENT, how many were right? */
function sureRate(model, items) {
  let sure = 0, sureOk = 0;
  for (const it of items) {
    const r = PWRemark.predict(it.text, model);
    if (PWRemark.isSure(r)) { sure++; if (r[0].id === KINDS[it.y].id) sureOk++; }
  }
  return { share: sure / items.length, precision: sure ? sureOk / sure : 0 };
}

const pct = (x) => (100 * x).toFixed(1) + "%";

/* ---------------------------------------------------------------- run */
function main() {
  const t0 = Date.now();
  const lines = [];
  const log = (s) => { console.log(s); lines.push(s); };

  // 1. Data checks: a term listed under two kinds would teach the model two answers.
  const seen = new Map(), clashes = [];
  KINDS.forEach((k) => k.terms.forEach((t) => {
    const key = PWRemark.key(t);
    if (!key) return clashes.push(`"${t}" (${k.id}) has no meaningful words`);
    if (seen.has(key) && seen.get(key) !== k.id) clashes.push(`"${t}": ${seen.get(key)} and ${k.id}`);
    seen.set(key, k.id);
  }));
  if (clashes.length) { console.error("Fix kinds.js first:\n  " + clashes.join("\n  ")); process.exit(1); }
  const totalTerms = KINDS.reduce((n, k) => n + k.terms.length, 0);

  // 2. Held-out words: hide 15% of each kind's words, train on the rest, ask about the hidden ones.
  //    Picks the settings: best held-out score among those whose file stays small enough for a web page.
  const MAX_KB = 420;
  const settings = [
    { epochs: 25, lr: 0.5, l2: 1e-5, l1: 0 }, { epochs: 25, lr: 0.5, l2: 1e-5, l1: 3e-4 },
    { epochs: 25, lr: 0.5, l2: 1e-5, l1: 1e-3 }, { epochs: 25, lr: 0.5, l2: 1e-5, l1: 3e-3 }
  ];
  const splits = [101, 202, 303].map((seed) => {
    const rng = rngFrom(seed);
    const trainTerms = [], heldOut = [];
    KINDS.forEach((k, y) => {
      const t = shuffle(rng, k.terms.slice());
      const cut = Math.max(1, Math.round(t.length * 0.15));
      heldOut.push(...t.slice(0, cut).map((text) => ({ text, y })));
      trainTerms.push(t.slice(cut));
    });
    return { seed, trainTerms, heldOut };
  });
  const tried = [];
  for (const s of settings) {
    let kb = 0;
    const accs = splits.map((sp, i) => {
      const m = exportModel(train(buildSamples(sp.trainTerms, sp.seed), s), 1, sp.trainTerms);
      if (i === 0) kb = (m.rows.length + m.words.length) / 1024;
      return evaluate(m, sp.heldOut).acc;
    });
    const mean = accs.reduce((x, y) => x + y, 0) / accs.length;
    console.log(`  settings ${JSON.stringify(s)} -> held-out words ${pct(mean)} (${accs.map(pct).join(", ")}), about ${kb.toFixed(0)} KB`);
    tried.push({ s, mean, accs, kb });
  }
  const small = tried.filter((t) => t.kb <= MAX_KB);
  const best = (small.length ? small : tried.slice().sort((x, y) => x.kb - y.kb).slice(0, 1))
    .reduce((x, y) => (y.mean > x.mean ? y : x));

  // 3. Drop the weakest remaining weights while the held-out words and typo scores hold (within 0.5 points).
  const sp0 = splits[0];
  const raw0 = centre(train(buildSamples(sp0.trainTerms, sp0.seed), best.s));
  const typoCheck = [];
  const tr = rngFrom(555);
  sp0.trainTerms.forEach((terms, y) => terms.forEach((t) => { const v = typo(tr, t); if (v) typoCheck.push({ text: v, y }); }));
  let minQ = 1;
  const m1 = exportModel(raw0, 1, sp0.trainTerms);
  const baseH = evaluate(m1, sp0.heldOut).acc, baseT = evaluate(m1, typoCheck).acc;
  for (const q of [2, 3, 4, 6, 8, 10, 12, 16]) {
    const m = exportModel(raw0, q, sp0.trainTerms);
    const h = evaluate(m, sp0.heldOut).acc, t = evaluate(m, typoCheck).acc;
    console.log(`  dropping weights below ${q}/127 -> held-out ${pct(h)} (full ${pct(baseH)}), typos ${pct(t)} (full ${pct(baseT)}), ${(m.rows.length / 1024).toFixed(0)} KB`);
    if (h >= baseH - 0.005 && t >= baseT - 0.005) minQ = q; else break;
  }

  // 4. The real model: every word.
  const all = KINDS.map((k) => k.terms);
  const samples = buildSamples(all, 7);
  const model = exportModel(train(samples, best.s), minQ, all);

  // 5. Final scores, measured once on the final model.
  const readSet = (file) => fs.readFileSync(path.join(__dirname, file), "utf8").split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => { const [text, id] = l.split("\t"); if (!(id in KIND_INDEX)) throw new Error(file + ": bad kind " + id); return { text, y: KIND_INDEX[id] }; });
  const taughtWords = new Set();
  all.flat().forEach((t) => PWRemark.tokens(t).forEach((w) => taughtWords.add(w)));
  const hasNewWord = (it) => PWRemark.tokens(it.text).some((w) => !taughtWords.has(w));
  const realistic = readSet("realistic.tsv");
  const real = evaluate(model, realistic), realSure = sureRate(model, realistic);
  const blind = readSet("newwords2.tsv");
  const blindA = blind.filter(hasNewWord), blindB = blind.filter((it) => !hasNewWord(it));
  const bA = evaluate(model, blindA), bB = evaluate(model, blindB);
  const bASure = sureRate(model, blindA), bBSure = sureRate(model, blindB);
  const first = readSet("newwords.tsv").filter(hasNewWord);
  const f1 = evaluate(model, first), f1Sure = sureRate(model, first);
  const typoRng = rngFrom(999);
  const typoItems = [];
  KINDS.forEach((k, y) => k.terms.forEach((t) => { const v = typo(typoRng, t); if (v) typoItems.push({ text: v, y }); }));
  const typos = evaluate(model, typoItems), typoSure = sureRate(model, typoItems);
  const trainItems = KINDS.flatMap((k, y) => k.terms.map((text) => ({ text, y })));
  const fit = evaluate(model, trainItems);

  const js = "/* PennyWise remark model, made by tools/remark-model/train.js. Do not edit by hand: change\n" +
    "   tools/remark-model/kinds.js and run the trainer again. Scores: tools/remark-model/REPORT.md */\n" +
    "self.PW_REMARK_MODEL = " + JSON.stringify(model) + ";\n";
  fs.writeFileSync(OUT_MODEL, js);

  log("# Remark model report");
  log("");
  log("Made by `node tools/remark-model/train.js`. Every score below is measured through `public/js/pw-remark.js` " +
    "(the code the website and app run) on the exported model.");
  log("");
  log("## What it is");
  log(`- ${C} kinds of spending, ${totalTerms} words and phrases (English, Hinglish, Indian brands) in \`kinds.js\`.`);
  log(`- ${samples.length} training remarks made from them: as written, inside everyday remark patterns ` +
    "(\"rent dec\", \"eggs 120\", \"petrol ke liye\") and with typing mistakes.");
  log("- Softmax (multinomial logistic) regression on hashed words, word pairs and 3 to 5 letter pieces of words, " +
    "trained with AdaGrad and an L1 penalty that zeroes weak weights. Runs on the device in about a millisecond; remarks never leave the device.");
  log(`- Chosen settings: ${JSON.stringify(best.s)}; weights below ${minQ}/127 dropped. ` +
    `File: ${(Buffer.byteLength(js) / 1024).toFixed(0)} KB (${model.rowCount} features, ${model.entryCount} weights).`);
  log("");
  log("## Scores");
  log("Right first guess, and right within the top 3 guesses (PennyWise shows the top guesses as one-tap choices).");
  log("");
  log("| Test | Remarks | Right first guess | Right in top 3 |");
  log("|---|---|---|---|");
  log(`| **Blind set, with a word it was never taught** (\`newwords2.tsv\`) | ${bA.n} | ${pct(bA.acc)} | ${pct(bA.top3)} |`);
  log(`| Blind set, words taught only inside other phrases (\`newwords2.tsv\`) | ${bB.n} | ${pct(bB.acc)} | ${pct(bB.top3)} |`);
  log(`| Words hidden from training (15% of each kind, 3 splits; used to pick settings) | ${splits.reduce((n, s) => n + s.heldOut.length, 0)} | ${pct(best.mean)} | - |`);
  log(`| First new-word set (seen during development; only remarks that still hold a never-taught word) | ${f1.n} | ${pct(f1.acc)} | ${pct(f1.top3)} |`);
  log(`| Everyday remarks (\`realistic.tsv\`; most are phrases it was taught) | ${real.n} | ${pct(real.acc)} | ${pct(real.top3)} |`);
  log(`| Every taught phrase with a fresh typing mistake | ${typos.n} | ${pct(typos.acc)} | ${pct(typos.top3)} |`);
  log(`| Every taught phrase as written (fit check) | ${fit.n} | ${pct(fit.acc)} | ${pct(fit.top3)} |`);
  log("");
  log("## When PennyWise files a payment without asking");
  log(`Only when the model is at least ${PWRemark.CONFIDENT * 100}% sure **and** knows at least one word of the remark as a ` +
    "whole word. Otherwise it shows its best guesses, the first one picked, and the person confirms with one tap.");
  log("");
  log("| Test | Filed without asking | Right when filed without asking |");
  log("|---|---|---|");
  log(`| Blind set, never-taught word | ${pct(bASure.share)} | ${bASure.share ? pct(bASure.precision) : "-"} |`);
  log(`| Blind set, words from other phrases | ${pct(bBSure.share)} | ${bBSure.share ? pct(bBSure.precision) : "-"} |`);
  log(`| First new-word set | ${pct(f1Sure.share)} | ${f1Sure.share ? pct(f1Sure.precision) : "-"} |`);
  log(`| Everyday remarks | ${pct(realSure.share)} | ${pct(realSure.precision)} |`);
  log(`| Taught phrases with a typing mistake | ${pct(typoSure.share)} | ${pct(typoSure.precision)} |`);
  log("");
  log("## What this means");
  log("- Everyday budget words (rent, eggs, petrol, Swiggy, recharge, EMI...) are taught and come out right almost every time.");
  log("- A word nobody taught it (a new dish, a new brand) can only be judged by pieces of words it has seen, so it is " +
    "right about as often as the blind-set row says. For those it asks instead of guessing silently.");
  log("- Each time someone picks or corrects a category, PennyWise remembers it for that remark and that UPI ID, " +
    "for that person only, so the same remark is filed right from then on.");
  log("");
  log("## How the tests were kept fair");
  log("- `realistic.tsv` was written before the first training run and never trained on. It was scored after the first " +
    "run, and the training changed afterwards (spelling-by-sound typos, compression, more words), so it is no longer blind.");
  log("- `newwords.tsv` was written before the second run; its misses were seen, and some of its words were then " +
    "added to the vocabulary. Only its remarks that still hold a never-taught word are scored, and it is marked as seen.");
  log("- `newwords2.tsv` was written and frozen before the vocabulary was grown. None of its remarks were added; the " +
    "trainer re-checks which of its words are taught and splits the score in two. Nothing was tuned on it.");
  log("- The settings were picked on the hidden-words test only, among settings whose file stays under " + MAX_KB + " KB. " +
    "A lighter compression (about 600 KB) was also run and scored within 2 points on every test, including the blind " +
    "set; the smaller file was kept so pages load faster on phones.");
  log("");
  for (const [title, r] of [["Blind set: never-taught words it got wrong", bA], ["Blind set: other-phrase words it got wrong", bB],
    ["Everyday remarks it got wrong", real]]) {
    log("## " + title);
    if (!r.misses.length) log("None.");
    r.misses.forEach((m) => log(`- "${m.text}": expected ${m.want}, said ${m.got}${m.p ? " (" + pct(m.p) + ")" : ""}`));
    log("");
  }
  log("## Per kind");
  log("| Kind | Taught phrases | Blind set right | Everyday remarks right |");
  log("|---|---|---|---|");
  KINDS.forEach((k, y) => {
    const a = bA.per[y], b = bB.per[y], r = real.per[y];
    const bn = a.n + b.n, bo = a.ok + b.ok;
    log(`| ${k.label} | ${k.terms.length} | ${bn ? bo + "/" + bn : "-"} | ${r.n ? r.ok + "/" + r.n : "-"} |`);
  });
  fs.writeFileSync(OUT_REPORT, lines.join("\n") + "\n");
  console.log(`\nWrote ${path.relative(ROOT, OUT_MODEL)} and ${path.relative(ROOT, OUT_REPORT)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

if (require.main === module) main();
module.exports = { buildSamples, train, exportModel, evaluate, typo, rngFrom };
