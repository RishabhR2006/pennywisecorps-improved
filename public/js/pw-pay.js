/* ==========================================================================
   PennyWise: UPI helpers shared by the website, the phone app and the tests.

   - read a UPI QR code (upi://pay links and Bharat QR codes) or a bare UPI ID
   - build the standard UPI payment link (upi://pay?pa=..&am=..&tn=..)
   - read a bank SMS or UPI receipt someone pasted ("Rs.500 debited ... to VPA x@okaxis ... UPI Ref 1234")
   - keep a payment that was started (so "did it go through?" survives a trip to the UPI app)
   - record a payment with its budget category in one step on the server

   PennyWise never moves money: the person's own UPI app does that, with their UPI PIN. PennyWise only opens the
   app with the details filled in and records what was paid.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PWPay = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VPA_RE = /^[a-z0-9][a-z0-9._-]{0,255}@[a-z][a-z0-9.-]{1,63}$/i;
  var NOTE_MAX = 50;          // UPI apps show about 50 characters of a note
  var PENDING_KEY = "pw_pending_payment";
  var PENDING_TTL = 24 * 60 * 60 * 1000;

  function validVpa(v) { return typeof v === "string" && VPA_RE.test(v.trim()); }
  function normVpa(v) { return String(v || "").trim().toLowerCase(); }

  function decode(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function toAmount(v) {
    if (v == null || v === "") return null;
    var n = Number(String(v).replace(/,/g, "").trim());
    return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  }

  /* Plain words a UPI app accepts in a note: letters, numbers, spaces and a little punctuation. */
  function cleanNote(text) {
    var s = String(text == null ? "" : text);
    if (s.normalize) s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return s.replace(/[^A-Za-z0-9 .,\-_/()'#@]/g, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX).trim();
  }

  function cleanName(text) {
    return String(text == null ? "" : text).replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
  }

  /* ---------------------------------------------------------------- reading QR codes */
  function parseUpiLink(text) {
    var q = text.indexOf("?");
    if (q === -1) return null;
    var out = { kind: "upi" };
    var raw = [];               // the code exactly as written (key, value), to hand on to the UPI app unchanged
    text.slice(q + 1).split("#")[0].split("&").forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf("=");
      var k = (eq === -1 ? pair : pair.slice(0, eq)).toLowerCase();
      var v = eq === -1 ? "" : pair.slice(eq + 1);
      if (/^[a-z][a-z0-9]{0,19}$/.test(k) && !(k in out) && raw.length < 30) raw.push([k, v]);
      if (k === "pn" || k === "tn") v = v.replace(/\+/g, " ");
      if (!(k in out)) out[k] = decode(v);
    });
    if (!validVpa(out.pa || "")) return null;
    return {
      kind: "upi",
      pa: normVpa(out.pa),
      pn: cleanName(out.pn || ""),
      am: toAmount(out.am),
      tn: out.tn ? String(out.tn).trim().slice(0, 140) : "",
      cu: (out.cu || "INR").toUpperCase(),
      merchant: !!(out.mc && out.mc !== "0000"),
      raw: raw,
      signed: !!out.sign
    };
  }

  /* EMV / Bharat QR: two-digit tag, two-digit length, value. The UPI ID sits inside one of tags 26-51. */
  function readTlv(s) {
    var out = {}, i = 0;
    while (i + 4 <= s.length) {
      var tag = s.substr(i, 2), len = parseInt(s.substr(i + 2, 2), 10);
      if (!/^\d\d$/.test(tag) || isNaN(len) || i + 4 + len > s.length) return null;
      out[tag] = s.substr(i + 4, len);
      i += 4 + len;
    }
    return i === s.length ? out : null;
  }

  function parseBharatQr(text) {
    var top = readTlv(text);
    if (!top || top["00"] !== "01") return null;
    var pa = null;
    for (var t = 26; t <= 51 && !pa; t++) {
      var inner = top[String(t)];
      if (!inner) continue;
      var sub = readTlv(inner);
      if (!sub) continue;
      for (var k in sub) {
        if (Object.prototype.hasOwnProperty.call(sub, k) && validVpa(sub[k])) { pa = sub[k]; break; }
      }
    }
    if (!pa) return null;
    var cur = top["53"];
    return {
      kind: "bharatqr",
      pa: normVpa(pa),
      pn: cleanName(top["59"] || ""),
      am: toAmount(top["54"]),
      tn: "",
      cu: !cur || cur === "356" ? "INR" : cur,
      merchant: true
    };
  }

  /* What a scanned QR code (or pasted text) says to pay, or null when it is not a UPI code. */
  function parseQr(text) {
    var s = String(text == null ? "" : text).trim();
    if (!s) return null;
    if (/^upi:\/{0,2}/i.test(s)) return parseUpiLink(s);
    if (/^000201/.test(s)) return parseBharatQr(s);
    var inUrl = s.match(/upi:\/\/pay\?[^\s"'<>]+/i);
    if (inUrl) return parseUpiLink(inUrl[0]);
    if (validVpa(s)) return { kind: "vpa", pa: normVpa(s), pn: "", am: null, tn: "", cu: "INR", merchant: false };
    return null;
  }

  /* ---------------------------------------------------------------- the payment link */
  /* opts: { pa, pn, am, tn }. app: "" (any UPI app) or one of IOS_APPS' ids. */
  var IOS_APPS = [
    { id: "gpay", name: "Google Pay", prefix: "tez://upi/pay?" },
    { id: "phonepe", name: "PhonePe", prefix: "phonepe://pay?" },
    { id: "paytm", name: "Paytm", prefix: "paytmmp://pay?" }
  ];

  /* A UPI ID never needs escaping (letters, digits, . _ - @). Google Pay's own codes write it as is. */
  function vpaPart(v) { return encodeURIComponent(normVpa(v)).replace(/%40/g, "@"); }

  /* A scanned code goes to the UPI app as the shop or person wrote it (merchant code, reference, signature and all),
     which is what the app would see if it scanned the code itself. Only what the code leaves out is added: the
     amount and the note, and nothing at all to a signed code (that would break its signature). */
  function rawQuery(opts) {
    var have = {}, parts = [];
    opts.raw.forEach(function (kv) {
      var k = String(kv[0]).toLowerCase(), v = String(kv[1] == null ? "" : kv[1]);
      if (!/^[a-z][a-z0-9]{0,19}$/.test(k) || have[k]) return;
      have[k] = true;
      parts.push(k + "=" + (/^[A-Za-z0-9%._~+\-\/=:@!*'(),]*$/.test(v) ? v : encodeURIComponent(decode(v))));
    });
    if (!have.pa) return null;
    if (!opts.signed) {
      var am = toAmount(opts.am);
      if (!have.am && am) parts.push("am=" + am.toFixed(2));
      if (!have.cu) parts.push("cu=INR");
      var tn = cleanNote(opts.tn || "");
      if (!have.tn && tn) parts.push("tn=" + encodeURIComponent(tn));
    }
    return parts;
  }

  function buildLink(opts, app) {
    var prefix = "upi://pay?";
    IOS_APPS.forEach(function (a) { if (a.id === app) prefix = a.prefix; });
    var scanned = opts.raw && opts.raw.length ? rawQuery(opts) : null;
    if (scanned) return prefix + scanned.join("&");
    var parts = ["pa=" + vpaPart(opts.pa)];
    var pn = cleanName(opts.pn || "");
    if (pn) parts.push("pn=" + encodeURIComponent(pn));
    var am = toAmount(opts.am);
    if (am) parts.push("am=" + am.toFixed(2));
    parts.push("cu=INR");
    var tn = cleanNote(opts.tn || "");
    if (tn) parts.push("tn=" + encodeURIComponent(tn));
    return prefix + parts.join("&");
  }

  /* ---------------------------------------------------------------- reading a pasted bank SMS or receipt */
  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

  function parseDate(s, now) {
    var m, d, mo, y;
    if ((m = s.match(/\b(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})\b/))) {
      d = +m[1]; mo = +m[2] - 1; y = +m[3];
    } else if ((m = s.match(/\b(\d{1,2})[-/ ]?([A-Za-z]{3,4})[a-z]*[-/ ,]*(\d{2,4})\b/)) && MONTHS[m[2].toLowerCase()] != null) {
      d = +m[1]; mo = MONTHS[m[2].toLowerCase()]; y = +m[3];
    } else if ((m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) {
      y = +m[1]; mo = +m[2] - 1; d = +m[3];
    } else {
      return null;
    }
    if (y < 100) y += 2000;
    if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
    var date = new Date(y, mo, d, 12, 0, 0);
    if (date.getMonth() !== mo) return null;
    var today = now || new Date();
    if (date.getTime() > today.getTime() + 36 * 3600 * 1000) return null;   // not in the future
    return date;
  }

  /* Returns { amount, payeeVpa, payeeName, ref, date, note, received } with null for whatever was not found. */
  function parseMessage(text, now) {
    var s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    var out = { amount: null, payeeVpa: null, payeeName: null, ref: null, date: null, note: null, received: false };
    if (!s) return out;
    var lower = s.toLowerCase();

    // Money received is not spending.
    var spent = /\b(debited|debit|sent|paid|transferred|withdrawn|spent|payment of|purchase)\b/.test(lower);
    var got = /\b(credited|received|deposited|refund(ed)?)\b/.test(lower);
    out.received = got && !spent;

    var amt = s.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
              s.match(/\b(?:debited|sent|paid|spent|transferred|withdrawn)\s+(?:by|for|of|with)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i) ||
              s.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:rs\.?|inr|rupees)\b/i);
    if (amt) out.amount = toAmount(amt[1]);

    var vpas = s.match(/[a-z0-9][a-z0-9._-]{0,255}@[a-z][a-z0-9.-]{1,63}/gi) || [];
    // A UPI handle has no dot after the @ (x@okaxis, 98..@ybl); an email address does (x@gmail.com).
    var handle = vpas.filter(function (v) { return v.split("@")[1].indexOf(".") === -1; })[0] || vpas[0];
    if (handle && validVpa(handle)) out.payeeVpa = normVpa(handle);

    // Who was paid. UPI IDs are blanked out first so "to x.shop@okicici" is not read as a name "x".
    var t = s.replace(/[a-z0-9][a-z0-9._-]{0,255}@[a-z][a-z0-9.-]{1,63}/gi, " (upi id) ");
    var END = "(?=\\s*(?:₹|\\(|$)|\\s+(?:on|via|ref|refno|upi|using|from|at|for|thru|through|a\\/c|ac|txn|rs|inr|utr|not|dated)\\b|[.,;])";
    var nameRes = [
      new RegExp("\\bUPI\\/[A-Z0-9]{2,4}\\/[0-9]{6,16}\\/([A-Za-z][A-Za-z0-9 .&'-]{1,60}?)(?=\\/|\\s+not\\b|\\s+sms\\b|$)", "i"),
      new RegExp("\\b(?:paid to|sent to|trf to|transferred to|towards|to)\\s+(?:vpa\\s+)?([A-Za-z][A-Za-z .&'-]{1,60}?)" + END, "i"),
      new RegExp("[;,.]\\s*([A-Za-z][A-Za-z .&'-]{1,60}?)\\s+credited\\b", "i")
    ];
    for (var r = 0; r < nameRes.length && !out.payeeName; r++) {
      var nm = t.match(nameRes[r]);
      var cand = nm && nm[1].trim();
      if (cand && !/^(your|you|the|a|account|vpa|bank|beneficiary|upi id)$/i.test(cand)) out.payeeName = cleanName(cand);
    }

    var ref = s.match(/\b(?:upi\s*ref(?:erence)?(?:\s*no)?|upi\s*txn(?:\s*id)?|upi\s*transaction\s*id|utr(?:\s*no)?|rrn|ref(?:erence)?(?:\s*no)?|txn\s*id|transaction\s*id)[\s.:#-]*([0-9]{9,16})\b/i) ||
              s.match(/\bUPI[:\/][A-Z0-9]{0,4}\/?([0-9]{12})\b/i);
    if (ref) out.ref = ref[1];

    var note = s.match(/\b(?:remarks?|note|message|info|for)\s*[:\-]\s*([^.;\n]{1,50})/i);
    if (note) out.note = note[1].trim();

    out.date = parseDate(s, now);
    return out;
  }

  /* ---------------------------------------------------------------- where PennyWise is running */
  function platform() {
    var w = typeof window !== "undefined" ? window : {};
    var cap = w.Capacitor;
    if (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) {
      return cap.getPlatform() === "ios" ? "app-ios" : "app-android";
    }
    var ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    if (/android/i.test(ua)) return "android";
    if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1)) return "ios";
    return "desktop";
  }

  /* ---------------------------------------------------------------- a payment that was started */
  function newRef() {
    var c = typeof crypto !== "undefined" ? crypto : null;
    if (c && typeof c.randomUUID === "function") return "pw-" + c.randomUUID();
    var bytes = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(bytes);
    else for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    return "pw-" + Array.prototype.map.call(bytes, function (b) { return (b + 256).toString(16).slice(1); }).join("");
  }

  function savePending(p) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(Object.assign({}, p, { savedAt: Date.now() }))); } catch (e) { /* private mode */ }
  }
  function loadPending() {
    try {
      var p = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
      if (!p || !p.ref || Date.now() - (p.savedAt || 0) > PENDING_TTL) { clearPending(); return null; }
      return p;
    } catch (e) { return null; }
  }
  function clearPending() { try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ } }

  /* ---------------------------------------------------------------- talking to the server */
  function missingFunction(error) {
    // PostgREST says PGRST202 when a database function is not there (older database without these features).
    return !!error && (error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message || ""));
  }
  function missingTable(error) {
    return !!error && (error.code === "PGRST205" || error.code === "42P01" || /could not find the table|does not exist/i.test(error.message || ""));
  }

  /* Records a payment: adds it to the category's spending and keeps it in the payment list, in one step.
     p: { ref, budgetId, amount, remark, payeeName, payeeVpa, method, upiStatus, upiRef, paidAt }
     Resolves { payment } or { fallback: true } (older database: only the spending was updated). */
  function record(client, p) {
    if (Number(p.amount) > MAX_AMOUNT) return Promise.reject(new Error("That amount is too large. Check the number."));
    return client.rpc("pw_record_payment", {
      p_client_ref: p.ref,
      p_budget: p.budgetId,
      p_amount: p.amount,
      p_remark: p.remark || null,
      p_payee_name: p.payeeName || null,
      p_payee_vpa: p.payeeVpa || null,
      p_method: p.method || "upi",
      p_upi_status: p.upiStatus || null,
      p_upi_ref: p.upiRef || null,
      p_paid_at: p.paidAt || null
    }).then(function (res) {
      if (!res.error) return { payment: res.data };
      if (!missingFunction(res.error)) throw res.error;
      // Database not updated yet: add to the category the way the Spending page always has.
      return client.from("budgets").select("spent").eq("id", p.budgetId).maybeSingle().then(function (cur) {
        if (cur.error) throw cur.error;
        if (!cur.data) throw new Error("That budget category no longer exists");
        var next = Math.round(((Number(cur.data.spent) || 0) + Number(p.amount)) * 100) / 100;
        return client.from("budgets").update({ spent: next }).eq("id", p.budgetId).then(function (up) {
          if (up.error) throw up.error;
          return { fallback: true };
        });
      });
    });
  }

  /* ------------------------------------------------------------ category lists that can make a new category
     Used by Spending, quick add and Repeating payments (Pay with UPI has its own). The list starts on "Choose a
     category", so an entry nobody recognised is never filed under whichever category happens to be first, and ends
     with "+ New category...", which opens a name box under it. The category is made when the entry is saved. */
  var NEW_CAT = "__new__", MAX_AMOUNT = 100000000;
  var KIND_NAMES = { groceries: "Food", dining: "Food", rent: "Rent", transport: "Transport", fuel: "Transport", travel: "Travel", utilities: "Bills",
    phone: "Mobile", clothes: "Clothes", shopping: "Shopping", health: "Health", fitness: "Fitness", education: "Education", entertainment: "Entertainment",
    subscriptions: "Subscriptions", personal_care: "Personal care", gifts: "Gifts", loans: "Loans", savings: "Investments", family: "Family",
    home_services: "Home", insurance: "Insurance", government: "Taxes" };
  function escHtml(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function categoryOptions(rows) {
    return '<option value="">Choose a category</option>' + (rows || []).map(function (b) {
      return '<option value="' + escHtml(b.id) + '" data-user-text>' + escHtml(b.category) + "</option>";
    }).join("") + '<option value="' + NEW_CAT + '">+ New category...</option>';
  }
  /* "dosa" with no food category in the plan -> "Food". "" when a category fits, or nothing is known about the words. */
  function missingCategory(guess) {
    if (!guess || guess.category || !guess.kind || !(guess.kind.p >= 0.45)) return "";
    return KIND_NAMES[guess.kind.id] || "";
  }
  function createCategory(client, name, rows) {
    name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) return Promise.reject(new Error("Give the new category a name."));
    if (name.toLowerCase() === "income") return Promise.reject(new Error("Income is not a spending category. Pick another name."));
    var have = (rows || []).filter(function (b) { return String(b.category).trim().toLowerCase() === name.toLowerCase(); })[0];
    if (have) return Promise.resolve(have);
    return client.from("budgets").insert({ category: name, amount: 0, spent: 0 }).select("id, category, amount, spent").single().then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }
  /* The name box under a category list. value(): what is typed; resolve(client, rows): the chosen (or newly made) category. */
  function newCategoryBox(select, id) {
    var box = document.createElement("div");
    box.className = "new-cat-line";
    box.hidden = true;
    box.innerHTML = '<label for="' + id + '">New category name</label><input type="text" id="' + id + '" maxlength="40" autocomplete="off" placeholder="Groceries">';
    select.insertAdjacentElement("afterend", box);
    var input = box.querySelector("input");
    function sync() { box.hidden = select.value !== NEW_CAT; }
    select.addEventListener("change", function () { sync(); if (!box.hidden) input.focus(); });
    return {
      input: input, sync: sync,
      open: function (name) { select.value = NEW_CAT; input.value = name || ""; sync(); },
      clear: function () { input.value = ""; sync(); },
      resolve: function (client, rows) {
        if (select.value === NEW_CAT) return createCategory(client, input.value, rows);
        var row = (rows || []).filter(function (b) { return String(b.id) === select.value; })[0];
        return row ? Promise.resolve(row) : Promise.reject(new Error("Choose a category for this."));
      }
    };
  }

  /* Rules the person taught PennyWise: { remark: { key: category }, payee: { upi id: category } }. */
  function loadRules(client) {
    return client.from("category_rules").select("kind, key, category").limit(2000).then(function (res) {
      var rules = { remark: {}, payee: {} };
      if (res.error) return rules;
      (res.data || []).forEach(function (r) { if (rules[r.kind]) rules[r.kind][r.key] = r.category; });
      return rules;
    }, function () { return { remark: {}, payee: {} }; });
  }

  function saveRule(client, kind, key, category) {
    if (!key || !category) return Promise.resolve(false);
    return client.from("category_rules")
      .upsert({ kind: kind, key: String(key).slice(0, 120), category: String(category).slice(0, 80), updated_at: new Date().toISOString() },
              { onConflict: "user_id,kind,key" })
      .then(function (res) { return !res.error; }, function () { return false; });
  }

  /* Starts a new month on the server if one began (and remembers the person's time zone).
     Resolves true when it just did, so the page can show the fresh month. */
  function startMonth(client) {
    var tz = null;
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { tz = null; }
    return client.rpc("pw_start_month", { p_time_zone: tz }).then(function (res) {
      return !res.error && res.data === true;
    }, function () { return false; });
  }

  return {
    validVpa: validVpa, normVpa: normVpa, toAmount: toAmount, cleanNote: cleanNote, cleanName: cleanName,
    parseQr: parseQr, buildLink: buildLink, IOS_APPS: IOS_APPS, parseMessage: parseMessage, parseDate: parseDate,
    platform: platform, newRef: newRef, savePending: savePending, loadPending: loadPending, clearPending: clearPending,
    record: record, loadRules: loadRules, saveRule: saveRule, startMonth: startMonth,
    NEW_CAT: NEW_CAT, MAX_AMOUNT: MAX_AMOUNT, categoryOptions: categoryOptions, missingCategory: missingCategory,
    createCategory: createCategory, newCategoryBox: newCategoryBox,
    missingFunction: missingFunction, missingTable: missingTable, NOTE_MAX: NOTE_MAX
  };
});
