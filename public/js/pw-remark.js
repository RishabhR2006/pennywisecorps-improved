/* ==========================================================================
   PennyWise: remark -> budget category.
   Used by the website, the phone app and (in Node) the trainer in tools/remark-model.

   resolve() picks a budget category for a payment remark such as "rent", "eggs" or "petrol 500":
     1. a rule the user taught PennyWise earlier (same remark, then same payee),
     2. one of the user's own category names inside the remark ("rent" -> "Rent"),
     3. the trained model (window.PW_REMARK_MODEL, made by tools/remark-model/train.js): it names a broad
        kind of spending ("eggs" -> groceries) and each kind lists the category names it may go under, in
        order ("Groceries", then "Food", ...), so it lands in whichever of those the user actually has.
   Everything runs on the device; remarks are never sent anywhere to be classified.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PWRemark = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Words that say nothing about what a payment was for. Months and numbers are dropped too. */
  var STOP = {};
  ("a an the to for of and or with by from via on in at into is it this that my me our your his her " +
   "paid pay pays paying payment payments sent send sending transfer transferred upi txn trf ref no " +
   "ka ki ke ko liye liya diya dia kiya hai tha the wala wale wali waala rs inr rupees rupee " +
   "jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august " +
   "september october november december")
    .split(" ").forEach(function (w) { if (w) STOP[w] = 1; });

  /* Words too general to pick a category by name ("milk bill" must not go to a category called "Bills"). */
  var WEAK = {};
  ("bill bills fee fees charge charges expense expenses other others misc general extra extras monthly " +
   "month payment purchase purchases stuff things items item total amount money cash new old")
    .split(" ").forEach(function (w) { WEAK[w] = 1; });

  /* Remarks typed in Hindi: everyday words become the English word the model knows ("दूध" -> "milk"),
     words like "का" or "रुपये" are dropped, and any other Hindi word becomes a steady code ("hx" + letters)
     so a category the person picks for it is still remembered. Written without the nukta dot: "सब्ज़ी" and
     "सब्जी" are the same word. */
  var HINDI = {};
  var HINDI_DROP = {};
  ("दूध=milk दही=curd पनीर=paneer घी=ghee अंडे=eggs अंडा=eggs अण्डे=eggs सब्जी=vegetables सब्जियां=vegetables " +
   "सब्जियाँ=vegetables फल=fruits किराना=groceries राशन=groceries आटा=atta दाल=dal चावल=rice चीनी=sugar नमक=salt " +
   "तेल=oil मसाला=masala मसाले=masala ब्रेड=bread बिस्कुट=biscuits नमकीन=namkeen साबुन=soap मांस=meat चिकन=chicken " +
   "मटन=mutton मछली=fish खाना=food नाश्ता=breakfast चाय=tea कॉफी=coffee काफी=coffee समोसा=samosa मिठाई=sweets " +
   "पिज्जा=pizza बर्गर=burger जूस=juice होटल=restaurant रेस्टोरेंट=restaurant ढाबा=dhaba स्नैक्स=snacks टिफिन=tiffin " +
   "कैंटीन=canteen मेस=mess पेट्रोल=petrol डीजल=diesel ऑटो=auto ओटो=auto रिक्शा=rickshaw बस=bus टैक्सी=taxi कैब=cab " +
   "मेट्रो=metro ट्रेन=train रेल=train टिकट=ticket फ्लाइट=flight पार्किंग=parking टोल=toll किराया=rent मकान=house " +
   "हॉस्टल=hostel बिजली=electricity पानी=water गैस=gas सिलेंडर=cylinder इंटरनेट=internet वाईफाई=wifi रिचार्ज=recharge " +
   "मोबाइल=mobile फोन=phone डीटीएच=dth कामवाली=maid नौकरानी=maid धोबी=laundry प्लंबर=plumber मिस्त्री=repair " +
   "मरम्मत=repair दवाई=medicine दवा=medicine दवाइयां=medicine दवाइयाँ=medicine डॉक्टर=doctor डाक्टर=doctor " +
   "अस्पताल=hospital केमिस्ट=chemist क्लिनिक=clinic फीस=fees स्कूल=school कॉलेज=college कालेज=college ट्यूशन=tuition " +
   "किताब=books किताबें=books कॉपी=notebook स्टेशनरी=stationery कपड़े=clothes कपडे=clothes कपड़ा=clothes कपडा=clothes " +
   "जूते=shoes जूता=shoes साड़ी=saree साडी=saree कुर्ता=kurta फिल्म=movie पिक्चर=movie मूवी=movie सिनेमा=cinema " +
   "पार्टी=party नाई=haircut सैलून=salon शैम्पू=shampoo तोहफा=gift गिफ्ट=gift शगुन=gift दान=donation पूजा=puja " +
   "मंदिर=temple शादी=wedding जिम=gym ईएमआई=emi लोन=loan कर्ज=loan बीमा=insurance टैक्स=tax अखबार=newspaper " +
   "नेटफ्लिक्स=netflix नकद=cash भुगतान=payment पैसे=money बिल=bill")
    .split(" ").forEach(function (p) { var i = p.indexOf("="); HINDI[hindiKey(p.slice(0, i))] = p.slice(i + 1); });
  ("का की के को में मे से पर और या लिए लिये दिया दिए दी किया किए किये है हैं था थे थी वाला वाले वाली रुपये रुपए " +
   "रुपया रुपयों रु रू सिर्फ केवल आज कल अभी महीने महीना मैंने मेरा मेरी मेरे हमने")
    .split(" ").forEach(function (w) { HINDI_DROP[hindiKey(w)] = 1; });
  function hindiKey(w) {
    var s = String(w);
    if (s.normalize) s = s.normalize("NFC");
    return s.replace(/[\u093c\u200c\u200d]/g, "");
  }
  function hindiWords(s) {
    if (!/[\u0900-\u097f]/.test(s)) return s;
    return s.replace(/[\u0900-\u0963\u0970-\u097f\u200c\u200d]+/g, function (w) {
      var k = hindiKey(w);
      if (!k || HINDI_DROP[k]) return " ";
      return " " + (HINDI[k] || "hx" + fnv1a(k).toString(36)) + " ";
    });
  }

  function clean(text) {
    var s = hindiWords(String(text == null ? "" : text)).toLowerCase();
    if (s.normalize) s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return s.replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  }

  /* The words of a remark that carry meaning, in order. "Eggs 2 dozen (Dec)" -> ["eggs", "dozen"]. */
  function tokens(text) {
    var out = [];
    clean(text).split(" ").forEach(function (t) {
      if (!t) return;
      t = t.replace(/^\d+/, "");            // "2kg" -> "kg", "500" -> ""
      if (t.length < 2 || /^\d+$/.test(t) || STOP[t]) return;
      if (out.length < 12) out.push(t);
    });
    return out;
  }

  /* A stable key for "the same remark" (used for rules the user taught). */
  function key(text) { return tokens(text).join(" "); }

  /* A payee is remembered by the whole UPI ID (phone-number IDs differ only in their digits). */
  function payeeKey(payee) { return String(payee == null ? "" : payee).trim().toLowerCase().slice(0, 120); }

  /* ------------------------------------------------------------------ features (shared with the trainer) */
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  /* Hashed feature indexes for a remark: whole words, word pairs and 3-5 letter pieces of each word
     (the pieces let "vegetable" learn from "vegetables" and survive small typos). */
  function features(text, dim) {
    var toks = tokens(text).filter(function (t) { return !/^hx[0-9a-z]+$/.test(t); });
    var seen = {}, list = [];
    function add(name) {
      var ix = fnv1a(name) % dim;
      if (!seen[ix]) { seen[ix] = 1; list.push(ix); }
    }
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      add("w|" + t);
      if (i + 1 < toks.length) add("b|" + t + " " + toks[i + 1]);
      var p = "<" + t + ">";
      for (var n = 3; n <= 5; n++) {
        for (var j = 0; j + n <= p.length; j++) add("c|" + p.substr(j, n));
      }
    }
    return list;
  }

  /* ------------------------------------------------------------------ the model
     A linear model over the hashed features. Only features seen in training are stored, as a byte
     stream: for each feature, its index (as a gap from the previous one, 7 bits a byte), how many
     kinds it speaks for, then (kind, weight) byte pairs. Weight = byte * scale. */
  var loaded = null;

  function b64ToBytes(b64) {
    if (typeof atob === "function") {
      var bin = atob(b64), out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }

  function decode(model) {
    var bytes = b64ToBytes(model.rows), n = model.rowCount, e = model.entryCount;
    var keys = new Uint32Array(n), start = new Uint32Array(n + 1), cls = new Uint8Array(e), w = new Int8Array(e);
    var pos = 0, key = 0, at = 0;
    for (var r = 0; r < n; r++) {
      var gap = 0, shift = 0, b;
      do { b = bytes[pos++]; gap += (b & 127) * Math.pow(2, shift); shift += 7; } while (b & 128);
      key += gap;
      keys[r] = key;
      start[r] = at;
      var count = bytes[pos++];
      for (var k = 0; k < count; k++) {
        cls[at] = bytes[pos++];
        var v = bytes[pos++];
        w[at++] = v > 127 ? v - 256 : v;
      }
    }
    start[n] = at;
    if (pos !== bytes.length || at !== e) throw new Error("PennyWise remark model is damaged");
    // Whole words it was taught, as sorted hashes stored as gaps.
    var wb = b64ToBytes(model.words || ""), words = new Uint32Array(model.wordCount || 0), wv = 0;
    pos = 0;
    for (var q = 0; q < words.length; q++) {
      var g2 = 0, s2 = 0, c2;
      do { c2 = wb[pos++]; g2 += (c2 & 127) * Math.pow(2, s2); s2 += 7; } while (c2 & 128);
      wv += g2;
      words[q] = wv;
    }
    return { classes: model.classes, dim: model.dim, bias: Float32Array.from(model.bias), scale: model.scale,
      keys: keys, start: start, cls: cls, w: w, words: words };
  }

  function load(model) {
    if (!model) return null;
    if (!model._ready) Object.defineProperty(model, "_ready", { value: decode(model), enumerable: false });
    return (loaded = model._ready);
  }

  function current() {
    if (loaded) return loaded;
    var g = typeof self !== "undefined" ? self : (typeof window !== "undefined" ? window : null);
    return g && g.PW_REMARK_MODEL ? load(g.PW_REMARK_MODEL) : null;
  }

  function findRow(keys, ix) {
    var lo = 0, hi = keys.length - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1, v = keys[mid];
      if (v === ix) return mid;
      if (v < ix) lo = mid + 1; else hi = mid - 1;
    }
    return -1;
  }

  /* Chance of each kind of spending, best first. Empty when nothing in the remark is familiar.
     The list also carries .coverage (share of the remark's features seen in training) and .known (how
     many of its words were taught as whole words). */
  function predict(text, model) {
    var m = model ? load(model) : current();
    var out = [];
    out.coverage = 0;
    out.known = 0;
    if (!m) return out;
    var f = features(text, m.dim);
    if (!f.length) return out;
    tokens(text).forEach(function (t) { if (findRow(m.words, fnv1a("w|" + t)) >= 0) out.known++; });
    var C = m.classes.length, z = new Float64Array(C), norm = 1 / Math.sqrt(f.length), hits = 0, c;
    for (c = 0; c < C; c++) z[c] = m.bias[c];
    for (var i = 0; i < f.length; i++) {
      var r = findRow(m.keys, f[i]);
      if (r < 0) continue;
      hits++;
      for (var j = m.start[r]; j < m.start[r + 1]; j++) z[m.cls[j]] += m.w[j] * m.scale * norm;
    }
    if (!hits) return out;
    var max = -Infinity, sum = 0;
    for (c = 0; c < C; c++) if (z[c] > max) max = z[c];
    for (c = 0; c < C; c++) { z[c] = Math.exp(z[c] - max); sum += z[c]; }
    for (c = 0; c < C; c++) out.push({ id: m.classes[c].id, label: m.classes[c].label, p: z[c] / sum });
    out.sort(function (a, b) { return b.p - a.p; });
    out.coverage = hits / f.length;
    return out;
  }

  /* ------------------------------------------------------------------ matching the user's own categories */
  function nameTokens(name) { return clean(name).split(" ").filter(Boolean); }

  /* Does the category name contain this phrase as whole words? ("Food & Groceries" contains "groceries") */
  function nameHas(name, phrase) {
    var n = " " + nameTokens(name).join(" ") + " ";
    var p = " " + nameTokens(phrase).join(" ") + " ";
    return p.trim() !== "" && n.indexOf(p) !== -1;
  }

  /* Edit distance with swaps, stopped early past 1 (enough to forgive one typo). */
  function closeEnough(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
    var la = a.length, lb = b.length, d = [], i, j;
    for (i = 0; i <= la; i++) { d[i] = [i]; }
    for (j = 0; j <= lb; j++) d[0][j] = j;
    for (i = 1; i <= la; i++) {
      for (j = 1; j <= lb; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[la][lb] <= 1;
  }

  function singular(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function wordMatch(t, w) { return t === w || singular(t) === singular(w) || closeEnough(t, w); }

  /* The user's category whose name appears in the remark, if exactly one does best.
     Every meaningful word of the name counts as a full match; one longer word of it as a partial one
     ("Goal Savings" for "savings", but not "Eating out" for "out"). */
  function byName(remarkToks, categories) {
    var hits = [];
    categories.forEach(function (cat) {
      var words = nameTokens(cat).filter(function (w) { return !WEAK[w] && !STOP[w] && w.length >= 3; });
      if (!words.length) return;
      var all = words.every(function (w) { return remarkToks.some(function (t) { return wordMatch(t, w); }); });
      var any = words.some(function (w) {
        return w.length >= 4 && remarkToks.some(function (t) { return wordMatch(t, w); });
      });
      if (all) hits.push({ cat: cat, score: 2 + words.length });
      else if (any) hits.push({ cat: cat, score: 1 });
    });
    if (!hits.length) return null;
    hits.sort(function (a, b) { return b.score - a.score; });
    if (hits.length > 1 && hits[0].score === hits[1].score) return null;   // two names fit equally: let the model decide
    return hits[0].cat;
  }

  /* First name in a kind's list that one of the user's categories carries. */
  function categoryForClass(classId, categories, model) {
    var m = model ? load(model) : current();
    if (!m) return null;
    var cls = null;
    for (var i = 0; i < m.classes.length; i++) if (m.classes[i].id === classId) cls = m.classes[i];
    if (!cls) return null;
    for (var s = 0; s < cls.chain.length; s++) {
      for (var c = 0; c < categories.length; c++) {
        if (nameHas(categories[c], cls.chain[s])) return categories[c];
      }
    }
    return null;
  }

  var CONFIDENT = 0.6;   // model probability at or above which a suggestion is shown as a sure match

  /* Sure enough to file a payment without asking: the model is confident AND knows at least one of the
     words as a whole word (a guess built only from pieces of unknown words is always confirmed by the person). */
  function isSure(ranked, p) {
    return !!ranked && ranked.length > 0 && ranked.known > 0 && (p == null ? ranked[0].p : p) >= CONFIDENT;
  }

  /* Pick a category for a payment.
       remark      what the payer wrote ("rent", "eggs")
       opts.categories  the user's budget category names
       opts.payee       who was paid (optional)
       opts.rules       { remark: { key: category }, payee: { key: category } } taught by the user
     Returns { category, source, confidence, kind, suggestions } ; category is null when unsure. */
  function resolve(remark, opts) {
    opts = opts || {};
    var categories = (opts.categories || []).filter(Boolean);
    var rules = opts.rules || {};
    var has = function (c) { return c && categories.indexOf(c) !== -1; };
    var rk = key(remark);
    var pk = payeeKey(opts.payee);
    var res = { category: null, source: null, confidence: 0, kind: null, suggestions: [] };

    if (rk && rules.remark && has(rules.remark[rk])) {
      res.category = rules.remark[rk]; res.source = "remembered"; res.confidence = 1;
    }
    var toks = tokens(remark);
    if (!res.category && toks.length) {
      var named = byName(toks, categories);
      if (named) { res.category = named; res.source = "name"; res.confidence = 0.95; }
    }
    var ranked = toks.length ? predict(remark, opts.model) : [];
    if (ranked.length && ranked.coverage < 0.34) ranked = [];   // mostly words the model has never seen
    if (ranked.length) res.kind = ranked[0];
    if (!res.category && ranked.length) {
      // Best kind that lands in one of the user's categories; its chance must still be meaningful.
      for (var i = 0; i < ranked.length && i < 4; i++) {
        var cat = categoryForClass(ranked[i].id, categories, opts.model);
        if (cat && ranked[i].p >= 0.25) {
          res.category = cat; res.source = "model"; res.confidence = ranked[i].p; res.kind = ranked[i];
          break;
        }
      }
    }
    // A payee the user filed before beats a missing or unsure model guess (rent paid to the same landlord).
    var unsure = !res.category || (res.source === "model" && res.confidence < CONFIDENT);
    if (unsure && pk && rules.payee && has(rules.payee[pk])) {
      res.category = rules.payee[pk]; res.source = "payee"; res.confidence = 0.9;
    }
    // Other likely categories, for one-tap correction.
    var sugg = [];
    if (res.category) sugg.push(res.category);
    ranked.slice(0, 6).forEach(function (r) {
      var c = categoryForClass(r.id, categories, opts.model);
      if (c && sugg.indexOf(c) === -1 && r.p >= 0.05) sugg.push(c);
    });
    res.suggestions = sugg.slice(0, 4);
    res.sure = !!res.category && (res.source !== "model" || isSure(ranked, res.confidence));
    return res;
  }

  return {
    clean: clean, tokens: tokens, key: key, payeeKey: payeeKey, features: features, fnv1a: fnv1a,
    load: load, predict: predict, resolve: resolve, categoryForClass: categoryForClass,
    nameHas: nameHas, isSure: isSure, CONFIDENT: CONFIDENT
  };
});
