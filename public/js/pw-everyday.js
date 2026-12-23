/* PennyWise: everyday helpers on every logged-in page. Load it last (after the page's own script, which makes the
   logged-in Supabase client). It replaces pw-month.js.

   Opening a page   pw_open_app: starts a new month when one began (leftover money handled the way Profile says),
                    adds repeating payments that are due, and tells the page the person's currency.
   Quick add        "120 eggs" in the box at the top of the + menu: the amount is read, the remark model picks the
                    category, Enter saves it. Press N anywhere (not while typing) to open it.
   Offline          entries saved without a connection wait on this device and are sent once it is back. Each has
                    its own reference, so sending one twice still adds it once.
   Install          the site works as an installed app (sw.js keeps the pages for offline use).
   Phone app        reminders (bills, repeating payments, an evening check-in), the home-screen shortcuts and the
                    home-screen widget (safe to spend today, Scan & pay, Add). */
(function (w) {
  "use strict";
  var doc = document;
  var PW = w.PW || {};
  var QUEUE_KEY = "pw_queue";
  var CACHE_KEY = "pw_budget_cache";
  var LIVE_PAGES = /(dashboard|BudgetTrack|monthly_review|detail)(\.html)?$/i;   // pages that show this month's numbers
  var isApp = !!(w.PWNative && w.PWNative.isApp);

  function $(sel, root) { return (root || doc).querySelector(sel); }
  function esc(s) { return PW.escapeHtml ? PW.escapeHtml(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function readJSON(k, fb) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? fb : v; } catch (e) { return fb; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function monthOf(d) { d = new Date(d); return d.getFullYear() * 12 + d.getMonth(); }
  function netError(err) {
    var m = String((err && (err.message || err.details)) || err || "");
    return navigator.onLine === false || /failed to fetch|networkerror|network request failed|load failed|fetch/i.test(m);
  }
  function money(n) { return PW.money ? PW.money(n, Number(n) % 1 ? 2 : 0) : String(n); }

  /* ------------------------------------------------------------------ scripts loaded only when needed */
  var loading = {};
  function loadScript(src) {
    if (loading[src]) return loading[src];
    loading[src] = new Promise(function (resolve, reject) {
      var s = doc.createElement("script");
      s.src = src; s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { delete loading[src]; reject(new Error("Could not load " + src)); };
      doc.head.appendChild(s);
    });
    return loading[src];
  }
  function need(list) {
    return list.reduce(function (p, item) {
      return p.then(function () { return item[0]() ? null : loadScript(item[1]); });
    }, Promise.resolve());
  }
  var clientPromise = null;
  function getClient() {
    if (clientPromise) return clientPromise;
    clientPromise = Promise.resolve().then(function () {
      if (w.supabase && w.supabase.auth) return w.supabase;
      return need([[function () { return w.supabase && (w.supabase.createClient || w.supabase.auth); }, "vendor/supabase/supabase.js"],
                   [function () { return w.PW_CONFIG; }, "js/config.js"]]).then(function () {
        if (w.supabase && w.supabase.auth) return w.supabase;
        return w.supabase.createClient(w.PW_CONFIG.SUPABASE_URL, w.PW_CONFIG.SUPABASE_ANON_KEY);
      });
    });
    clientPromise.catch(function () { clientPromise = null; });
    return clientPromise;
  }
  function quickTools() {
    return need([[function () { return w.PWLogic; }, "js/pw-logic.js"],
                 [function () { return w.PWRemark; }, "js/pw-remark.js"],
                 [function () { return w.PW_REMARK_MODEL; }, "js/pw-remark-model.js"],
                 [function () { return w.PWPay; }, "js/pw-pay.js"]]);
  }
  function session() {
    return getClient().then(function (c) {
      return c.auth.getSession().then(function (r) { return r && r.data && r.data.session ? { client: c, user: r.data.session.user } : null; });
    });
  }

  /* ------------------------------------------------------------------ a message carried over a reload */
  var NOTE_KEY = "pw_after_reload";
  function noteAfterReload(text, kind) { try { sessionStorage.setItem(NOTE_KEY, JSON.stringify({ text: text, kind: kind || "success" })); } catch (e) { /* ignore */ } }
  function showCarriedNote() {
    var n = null;
    try { n = JSON.parse(sessionStorage.getItem(NOTE_KEY) || "null"); sessionStorage.removeItem(NOTE_KEY); } catch (e) { n = null; }
    if (n && n.text && PW.toast) PW.toast(n.text, n.kind, 7000);
  }
  function reloadOnce(key) {
    try { if (sessionStorage.getItem(key) === "1") return false; sessionStorage.setItem(key, "1"); } catch (e) { return false; }
    w.location.reload();
    return true;
  }

  /* ------------------------------------------------------------------ opening a page */
  /* Pages that need this month's fresh numbers wait for this (Pay with UPI); resolves the open result or null. */
  var openedDone, opened = new Promise(function (r) { openedDone = r; });
  PW.whenOpened = function () { return opened; };
  function openApp(s) {
    var tz = null;
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { tz = null; }
    return s.client.rpc("pw_open_app", { p_time_zone: tz }).then(function (res) {
      if (res.error) {
        if (/pw_open_app|function|schema cache/i.test(res.error.message || "")) {
          // database without the everyday update: the older new-month call
          return s.client.rpc("pw_start_month", { p_time_zone: tz }).then(function (r2) {
            return { new_month: !r2.error && r2.data === true, repeats: [], currency: null };
          });
        }
        return null;
      }
      return res.data || null;
    }).then(function (r) {
      openedDone(r || null);
      if (!r) return;
      var stamp = new Date().getFullYear() + "-" + (new Date().getMonth() + 1);
      var changedCurrency = r.currency && PW.setCurrency ? PW.setCurrency(r.currency) : false;
      var notes = [];
      if (r.new_month) {
        var t = "A new month has started. Last month is saved in Monthly review.";
        var lo = r.leftover;
        if (lo && Number(lo.amount) > 0 && lo.mode === "carry") t += " " + money(lo.amount) + " left over was added to this month's categories.";
        else if (lo && Number(lo.amount) > 0 && lo.mode === "goal" && lo.goal) t += " " + money(lo.amount) + " left over went to \u201c" + lo.goal + "\u201d.";
        notes.push(t);
      }
      var added = Array.isArray(r.repeats) ? r.repeats : [];
      if (added.length) {
        notes.push("Added for this month: " + added.slice(0, 3).map(function (a) { return a.name + " " + money(a.amount); }).join(", ") +
                   (added.length > 3 ? " and " + (added.length - 3) + " more" : "") + ".");
      }
      var live = LIVE_PAGES.test(w.location.pathname);
      if ((r.new_month || added.length || changedCurrency) && live) {
        if (notes.length) noteAfterReload(notes.join(" "), "success");
        if (reloadOnce("pw_reloaded_" + stamp + "_" + (r.new_month ? "m" : "") + added.length + (changedCurrency ? r.currency : ""))) return;
      }
      if (changedCurrency && !live) reloadOnce("pw_reloaded_cur_" + r.currency);
      if (notes.length && PW.toast) PW.toast(notes.join(" "), "success", 7000);
    }).catch(function () { openedDone(null); /* offline: the server also does this every hour and on the next change */ });
  }

  /* ------------------------------------------------------------------ this month's categories (cached for offline) */
  function loadBudgets(s) {
    return s.client.from("budgets").select("id, category, amount, spent").order("category").then(function (res) {
      if (res.error) throw res.error;
      var rows = res.data || [];
      writeJSON(CACHE_KEY, { uid: s.user.id, at: Date.now(), month: monthOf(new Date()), rows: rows });
      return rows;
    });
  }
  function cachedBudgets(uid) {
    var c = readJSON(CACHE_KEY, null);
    return c && c.uid === uid && Array.isArray(c.rows) ? c.rows : [];
  }
  function spendRows(rows) {
    return (rows || []).filter(function (b) { var n = String(b.category || "").trim().toLowerCase(); return n !== "income" && n !== "goal savings"; });
  }
  /* After money goes into a category: a heads-up at 80% and when it goes over. */
  function budgetWarning(row, amount) {
    if (!row || !(Number(row.amount) > 0)) return;
    var before = Number(row.spent) || 0, after = before + Number(amount), plan = Number(row.amount);
    if (after > plan && before <= plan) PW.toastWarning && PW.toastWarning(row.category + " is now " + money(after - plan) + " over its budget for this month.", 6500);
    else if (after >= plan * 0.8 && before < plan * 0.8 && after <= plan) PW.toastWarning && PW.toastWarning(row.category + " has used " + Math.round(after / plan * 100) + "% of its budget. " + money(plan - after) + " left.", 6500);
  }
  PW.budgetWarning = budgetWarning;

  /* ------------------------------------------------------------------ offline queue */
  function queue() { var q = readJSON(QUEUE_KEY, []); return Array.isArray(q) ? q : []; }
  function setQueue(q) { if (q.length) writeJSON(QUEUE_KEY, q); else try { localStorage.removeItem(QUEUE_KEY); } catch (e) { /* ignore */ } }
  PW.queuedCount = function () { return queue().length; };
  var flushing = false;
  function flushQueue() {
    if (flushing || navigator.onLine === false || !queue().length) return Promise.resolve(0);
    flushing = true;
    var sent = 0, dropped = [];
    return Promise.all([session(), quickTools()]).then(function (a) {
      var s = a[0];
      if (!s) return;
      var items = queue().filter(function (x) { return x.uid === s.user.id; });
      var thisMonth = monthOf(new Date());
      return items.reduce(function (p, item) {
        return p.then(function (stop) {
          if (stop) return true;
          var send = monthOf(item.paidAt) === thisMonth
            ? w.PWPay.record(s.client, { ref: item.ref, budgetId: item.budgetId, amount: item.amount, remark: item.remark, method: "manual", paidAt: item.paidAt })
            : s.client.rpc("pw_import_payments", { p_rows: [{ ref: item.ref, budget: item.budgetId, amount: item.amount, remark: item.remark, paid_at: item.paidAt, method: "manual" }] })
                .then(function (res) {
                  if (res.error) throw res.error;
                  var r = (res.data || [])[0] || {};
                  if (r.status === "error") throw new Error(r.message || "Not added");
                  return r;
                });
          return send.then(function () {
            sent++;
            setQueue(queue().filter(function (x) { return x.ref !== item.ref; }));
            return false;
          }, function (err) {
            if (netError(err)) return true;                       // still no connection: try again later
            if (/a lot at once|list is full/i.test((err && err.message) || "")) return true;   // over a limit: keep it, try again later
            dropped.push(item.remark || money(item.amount));
            setQueue(queue().filter(function (x) { return x.ref !== item.ref; }));
            return false;
          });
        });
      }, Promise.resolve(false));
    }).then(function () {
      flushing = false;
      if (sent && PW.toastSuccess) PW.toastSuccess(sent === 1 ? "The entry you made offline is now saved." : sent + " entries you made offline are now saved.");
      if (dropped.length && PW.toastError) PW.toastError("Could not add " + dropped.join(", ") + ": its category may have been removed. Add it again on Spending.", 8000);
      if (sent) w.dispatchEvent(new CustomEvent("pw:payment", { detail: { offline: true } }));
      updateQueueBadge();
      return sent;
    }, function () { flushing = false; return 0; });
  }
  function updateQueueBadge() {
    var n = queue().length;
    [].forEach.call(doc.querySelectorAll(".quick-btn, .quick-bar"), function (b) {
      b.classList.toggle("has-queue", n > 0);
      b.setAttribute("data-queue", n > 0 ? String(n) : "");
    });
  }
  // Log out with entries still waiting: they would be lost (logging out clears this device).
  doc.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href*="logout=1"]');
    if (!a || !queue().length || a._pwSure) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var n = queue().length;
    (PW.confirm ? PW.confirm((n === 1 ? "1 entry you made offline has" : n + " entries you made offline have") +
      " not been sent yet. Logging out clears this device, so " + (n === 1 ? "it" : "they") + " would be lost.",
      { title: "Not sent yet", confirmLabel: "Log out anyway", cancelLabel: "Stay logged in" }) : Promise.resolve(true))
      .then(function (ok) { if (ok) { a._pwSure = true; a.click(); } });
  }, true);

  /* ------------------------------------------------------------------ quick add */
  var Q = null;   // the quick-add form, once built
  PW.onQuickMenu = function (menu) {
    var slot = menu.querySelector(".quick-slot");
    if (!slot) return;
    slot.innerHTML =
      '<form class="quick-add" data-pw-offline-ok novalidate autocomplete="off">' +
      '<label class="quick-label" for="quickText">Spent something?</label>' +
      '<div class="quick-row"><input id="quickText" type="text" maxlength="160" placeholder="120 eggs" enterkeyhint="done" spellcheck="false" aria-describedby="quickHint">' +
      '<button type="button" class="quick-mic" id="quickMic" hidden aria-pressed="false" aria-label="Say it" title="Say it"><i class="fas fa-microphone" aria-hidden="true"></i></button>' +
      '<button type="submit" class="btn btn-primary btn-sm quick-save"><span>Save</span></button></div>' +
      '<div class="quick-guess" id="quickHint"><span class="quick-amt num" aria-live="polite">Type an amount and what it was for</span>' +
      '<span class="quick-to" hidden>to</span><label class="sr-only" for="quickCat">Category</label>' +
      '<select id="quickCat" class="quick-cat" hidden></select></div>' +
      '<label class="check quick-cash" for="quickCash" hidden><input type="checkbox" id="quickCash" class="switch"><span>Paid in cash</span></label>' +
      '<div class="quick-voice" id="quickVoice" hidden><p></p><button type="button" class="btn btn-outline btn-sm" id="quickVoiceOk">Use voice</button></div>' +
      '<p class="quick-msg" role="status" aria-live="polite"></p></form>';
    Q = {
      form: slot.querySelector("form"), input: slot.querySelector("#quickText"), cat: slot.querySelector("#quickCat"),
      amt: slot.querySelector(".quick-amt"), to: slot.querySelector(".quick-to"), msg: slot.querySelector(".quick-msg"),
      btn: slot.querySelector(".quick-save"), rows: [], rules: { remark: {}, payee: {} }, picked: false, guess: null, s: null,
      cash: slot.querySelector("#quickCash"), cashRow: slot.querySelector(".quick-cash"),
      mic: slot.querySelector("#quickMic"), voiceNote: slot.querySelector("#quickVoice")
    };
    setupVoice(menu);
    if (pendingCash) { Q.cash.checked = true; pendingCash = false; }
    Q.input.addEventListener("input", function () { Q.picked = false; Q.msg.textContent = ""; Q.msg.className = "quick-msg"; guess(); });
    Q.cat.addEventListener("change", function () { Q.picked = true; });
    Q.form.addEventListener("submit", function (e) { e.preventDefault(); saveQuick(); });
    w.PWPay ? newCatBox() : quickTools().then(newCatBox, function () { /* offline: the cached categories still work */ });
    prepareQuick();
  };
  function newCatBox() {
    if (!Q || Q.newCat || !w.PWPay) return;
    Q.newCat = w.PWPay.newCategoryBox(Q.cat, "quickNewCat");
    Q.newCat.input.addEventListener("input", function () { Q.picked = true; });
    Q.newCat.input.addEventListener("keydown", function (e) { if (e.key === "Escape") return; e.stopPropagation(); });
  }

  function prepareQuick() {
    if (!Q) return;
    quickTools().then(session).then(function (s) {
      if (!s) { Q.amt.textContent = "Log in to add spending."; return; }
      Q.s = s;
      Q.rows = spendRows(cachedBudgets(s.user.id));
      fillCats();
      showCash(s);
      if (navigator.onLine === false) return;
      return Promise.all([loadBudgets(s), w.PWPay.loadRules(s.client)]).then(function (a) {
        Q.rows = spendRows(a[0]); Q.rules = a[1]; fillCats(); guess();
      });
    }).catch(function () { /* offline with nothing cached: the box says so when saving */ });
  }
  // "Paid in cash" shows once the cash wallet is in use (the Overview sets pw_cash_on_<account id>; another device's
  // wallet is found with one small check). A cash payment is an ordinary payment whose ref starts with "cash-".
  var pendingCash = false;
  function cashOn(uid) { try { return localStorage.getItem("pw_cash_on_" + uid) === "1"; } catch (e) { return false; } }
  function showCash(s) {
    if (!Q) return;
    Q.cashRow.hidden = !cashOn(s.user.id);
    if (!Q.cashRow.hidden || navigator.onLine === false || Q.cashChecked) return;
    Q.cashChecked = true;
    s.client.from("cash_moves").select("id").limit(1).then(function (r) {
      if (r && !r.error && r.data && r.data.length) {
        try { localStorage.setItem("pw_cash_on_" + s.user.id, "1"); } catch (e) { /* storage off */ }
        Q.cashRow.hidden = false;
      }
    }, function () { /* offline */ });
  }
  w.addEventListener("pw:cash", function () { if (Q && Q.s) { Q.cashChecked = false; showCash(Q.s); } });

  /* ------------------------------------------------------------------ voice (quick add's microphone button)
     What is said goes into the box as if typed: nothing is saved until Save is pressed. On the website the browser's
     own speech service turns the voice into words (Chrome sends the sound to Google, Edge to Microsoft, Safari to
     Apple), so the first time the button says so and asks. In the Android app the phone's voice typing does it (on
     the phone when it can). PennyWise only ever gets the words. Firefox and the iPhone app have no voice typing that
     works here, so there is no button. */
  var VOICE_OK = "pennywise_voice_ok";            // the note was read and accepted (kept after log-out: it is no data)
  var voice = { kind: null, rec: null, on: false, stopped: false, before: "" };
  function voiceLang() { return w.PW_LANG === "hi" ? "hi-IN" : "en-IN"; }
  function speechService() {
    var ua = navigator.userAgent || "";
    if (/Edg\//.test(ua)) return "Microsoft";
    if (/OPR\/|SamsungBrowser|Brave/.test(ua) || navigator.brave) return "";
    if (/Chrome\/|CriOS\//.test(ua)) return "Google";
    if (/Safari\//.test(ua) && /Apple/.test(navigator.vendor || "")) return "Apple";
    return "";
  }
  function setupVoice(menu) {
    var N = w.PWNative;
    var find = N && N.isApp ? (N.voice ? N.voice.available().then(function (ok) { return ok ? "app" : null; }) : Promise.resolve(null))
      : Promise.resolve(w.SpeechRecognition || w.webkitSpeechRecognition ? "web" : null);
    find.then(function (k) { voice.kind = k; if (Q) Q.mic.hidden = !k; }, function () { /* no voice */ });
    Q.mic.addEventListener("click", function () {
      if (voice.on) { stopVoice(false); return; }
      if (!Q.voiceNote.hidden) { Q.voiceNote.hidden = true; return; }
      var ok = false;
      try { ok = localStorage.getItem(VOICE_OK) === "1"; } catch (e) { ok = false; }
      if (ok) { startVoice(); return; }
      var who = speechService();
      Q.voiceNote.querySelector("p").textContent = voice.kind === "app"
        ? "Your phone\u2019s voice typing turns what you say into words (on the phone when it can, otherwise its maker\u2019s online service). PennyWise only gets the words, and nothing is saved until you press Save."
        : "Your browser turns what you say into words" + (who ? " using " + who + "\u2019s speech service, which gets the sound" : ", usually with an online speech service that gets the sound") +
          ". PennyWise only gets the words, and nothing is saved until you press Save.";
      voiceSay("", false);
      Q.voiceNote.hidden = false;
      Q.voiceNote.querySelector("button").focus();
    });
    Q.voiceNote.querySelector("button").addEventListener("click", function () {
      try { localStorage.setItem(VOICE_OK, "1"); } catch (e) { /* storage off: asks again next time */ }
      Q.voiceNote.hidden = true;
      Q.mic.focus();
      startVoice();
    });
    // the menu closing (Escape, a tap outside) or the page going to the background stops listening
    if (w.MutationObserver) new MutationObserver(function () { if (!menu.classList.contains("is-open")) { stopVoice(true); Q.voiceNote.hidden = true; } })
      .observe(menu, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", function () { if (document.hidden) stopVoice(true); });
  }
  function setListening(on) {
    voice.on = on;
    Q.mic.classList.toggle("is-listening", on);
    Q.mic.setAttribute("aria-pressed", on ? "true" : "false");
    Q.mic.setAttribute("aria-label", on ? "Stop listening" : "Say it");
    Q.mic.title = on ? "Stop listening" : "Say it";
    if (on) {
      Q.amt.textContent = "Listening\u2026 say the amount and what it was for";
      Q.amt.classList.remove("is-set");
      Q.to.hidden = Q.cat.hidden = true;
      voiceSay("", false);
    }
  }
  function voiceSay(text, bad) { Q.msg.textContent = text; Q.msg.className = "quick-msg" + (text ? (bad ? " is-bad" : " is-good") : ""); }
  var VOICE_ERRORS = {
    "not-allowed": "The microphone is blocked for this site. Allow it in the browser\u2019s site settings, or type instead.",
    "service-not-allowed": "Voice is turned off in this browser. Type it instead.",
    "no-speech": "Didn\u2019t hear anything. Tap the microphone and say it again, like \u201c120 eggs\u201d.",
    "audio-capture": "No microphone was found. Type it instead.",
    "network": "Voice needs the internet in this browser. Type it instead, or try again when you are online.",
    "language-not-supported": "Voice does not work for this language here. Type it instead."
  };
  function startVoice() {
    if (!Q || voice.on) return;
    voice.before = Q.input.value;
    voice.stopped = false;
    if (voice.kind === "app") {
      setListening(true);
      w.PWNative.voice.listen({ lang: voiceLang(), prompt: "Say the amount and what it was for" }).then(function (text) {
        setListening(false); heard(text);
      }, function (e) {
        setListening(false); guess();
        var code = e && e.code;
        if (code === "CANCELLED") return;
        voiceSay(code === "NO_VOICE" ? "This phone has no voice typing. Type it instead." : "Voice typing stopped. Try again, or type it.", true);
      });
      return;
    }
    var SR = w.SpeechRecognition || w.webkitSpeechRecognition, rec;
    try { rec = new SR(); } catch (e) { voiceSay("Voice is not working in this browser. Type it instead.", true); return; }
    rec.lang = voiceLang(); rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var text = "", err = "";
    rec.onresult = function (e) {
      var t = "";
      for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      text = t;
      Q.input.value = t.slice(0, 160);                // shown as it is heard
    };
    rec.onerror = function (e) { err = (e && e.error) || "unknown"; };
    rec.onend = function () {
      if (voice.rec !== rec) return;
      voice.rec = null;
      setListening(false);
      if (voice.stopped === "abort") { Q.input.value = voice.before; guess(); return; }
      if (text.trim() && (!err || err === "no-speech" || err === "aborted")) { heard(text); return; }
      Q.input.value = voice.before; guess();
      if (voice.stopped || err === "aborted") return;  // stopped with the button before anything was heard
      voiceSay(VOICE_ERRORS[err] || (err ? "Voice stopped. Try again, or type it." : VOICE_ERRORS["no-speech"]), true);
    };
    voice.rec = rec;
    try { rec.start(); setListening(true); }
    catch (e) { voice.rec = null; voiceSay("Voice is not working in this browser. Type it instead.", true); }
  }
  // the button again: stop and keep what was heard; the menu closing: throw it away
  function stopVoice(abort) {
    if (!voice.rec) return;
    voice.stopped = abort ? "abort" : true;
    try { if (abort) voice.rec.abort(); else voice.rec.stop(); } catch (e) { /* already stopped */ }
  }
  function heard(raw) {
    var t = (w.PWLogic && w.PWLogic.spokenText ? w.PWLogic.spokenText(raw) : String(raw || "").replace(/\s+/g, " ").trim()).slice(0, 160);
    if (!t) { Q.input.value = voice.before; guess(); voiceSay("Didn\u2019t catch that. Tap the microphone and try again, or type it.", true); return; }
    Q.input.value = t; Q.picked = false; guess();
    var p = w.PWLogic ? w.PWLogic.parseQuick(t) : { amount: null };
    voiceSay(p.amount != null ? "Check it, then press Save." : "Add the amount, like 120, then press Save.", p.amount == null);
  }

  function fillCats() {
    var keep = Q.cat.value;
    if (w.PWPay) { newCatBox(); Q.cat.innerHTML = w.PWPay.categoryOptions(Q.rows); }
    else Q.cat.innerHTML = '<option value="">Choose a category</option>' + Q.rows.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>"; }).join("");
    Q.cat.value = keep || "";
    if (Q.cat.selectedIndex < 0) Q.cat.value = "";
    if (Q.newCat) Q.newCat.sync();
  }
  function guess() {
    if (!Q || !w.PWLogic) return;
    var p = w.PWLogic.parseQuick(Q.input.value);
    var has = p.amount != null;
    Q.amt.textContent = has ? money(p.amount) + (p.daysAgo ? " yesterday" : "") : (Q.input.value.trim() ? "Add the amount, like 120" : "Type an amount and what it was for");
    Q.amt.classList.toggle("is-set", has);
    Q.to.hidden = Q.cat.hidden = !has || !Q.rows.length;
    if (!has && Q.newCat) Q.newCat.clear(), Q.newCat.input.parentNode.hidden = true;
    if (!has || Q.picked || !Q.rows.length || !w.PWRemark) return;
    var res = w.PWRemark.resolve(p.remark, { categories: Q.rows.map(function (b) { return b.category; }), rules: Q.rules, model: w.PW_REMARK_MODEL });
    Q.guess = res && res.category ? res.category : null;
    var row = Q.rows.filter(function (b) { return b.category === Q.guess; })[0];
    // nothing fits: ask, or offer the category the words need ("chai" -> Food); never keep the last one used
    var missing = row || !w.PWPay ? "" : w.PWPay.missingCategory(res);
    Q.cat.value = row ? row.id : (Q.rows.length === 1 && !missing ? Q.rows[0].id : "");
    if (Q.newCat) { if (missing) Q.newCat.open(missing); else Q.newCat.clear(); }
    Q.cat.classList.toggle("is-unsure", !(res && res.sure));
  }
  function saveQuick() {
    if (!Q || Q.btn.classList.contains("is-loading")) return;
    var p = w.PWLogic ? w.PWLogic.parseQuick(Q.input.value) : { amount: null };
    function say(text, bad) { Q.msg.textContent = text; Q.msg.className = "quick-msg " + (bad ? "is-bad" : "is-good"); }
    if (p.amount == null) { say("Add the amount, like \u201c120 eggs\u201d.", true); Q.input.focus(); return; }
    if (!Q.s) { say(navigator.onLine === false ? "Open PennyWise once while online so it knows your categories." : "Log in to add spending.", true); return; }
    if (!Q.rows.length) { say("You have no spending categories yet. Make your budget plan first.", true); return; }
    var typed = Q.input.value, row = Q.rows.filter(function (b) { return b.id === Q.cat.value; })[0], madeNew = false;
    if (!row && Q.newCat && Q.cat.value === w.PWPay.NEW_CAT) {
      if (navigator.onLine === false) { say("You are offline, so a new category cannot be made. Choose one you have, or try again later.", true); Q.cat.focus(); return; }
      PW.setLoading && PW.setLoading(Q.btn, true);
      Q.newCat.resolve(Q.s.client, Q.rows).then(function (made) {
        PW.setLoading && PW.setLoading(Q.btn, false);
        if (!Q.rows.some(function (b) { return b.id === made.id; })) {
          Q.rows.push(made); madeNew = true;
          var c = readJSON(CACHE_KEY, null);
          if (c && Array.isArray(c.rows)) { c.rows.push(made); writeJSON(CACHE_KEY, c); }
        }
        row = made; Q.picked = true;
        fillCats(); Q.cat.value = made.id; Q.newCat.sync();
        store();
      }, function (err) {
        PW.setLoading && PW.setLoading(Q.btn, false);
        say((err && err.message) || "That category could not be made. Try again.", true);
        Q.newCat.input.focus();
      });
      return;
    }
    if (!row) { say("Choose a category.", true); Q.cat.focus(); return; }
    store();

    function store() {
    var paidAt = p.daysAgo ? new Date(Date.now() - p.daysAgo * 864e5).toISOString() : null;
    var cash = !Q.cashRow.hidden && Q.cash.checked;
    var item = { uid: Q.s.user.id, ref: cash ? w.PWPay.newRef().replace(/^pw-/, "cash-") : w.PWPay.newRef(), budgetId: row.id, category: row.category,
                 amount: p.amount, remark: p.remark || row.category, paidAt: paidAt || new Date().toISOString() };
    var remember = Q.picked && p.remark && row.category !== Q.guess;
    function done(offline) {
      var before = { category: row.category, amount: row.amount, spent: row.spent };
      row.spent = (Number(row.spent) || 0) + p.amount;
      var cache = readJSON(CACHE_KEY, null);
      if (cache && Array.isArray(cache.rows)) { cache.rows.forEach(function (r) { if (r.id === row.id) r.spent = row.spent; }); writeJSON(CACHE_KEY, cache); }
      PW.setDone ? PW.setDone(Q.btn, offline ? "Kept" : "Saved") : null;
      say(offline ? money(p.amount) + " for " + row.category + (cash ? ", paid in cash," : "") + " is kept on this device and will be added when you are back online."
                  : money(p.amount) + " added to " + row.category + (cash ? ", paid in cash." : "."), false);
      if (PW.clearIf ? PW.clearIf(Q.input, typed) : true) { Q.picked = false; Q.cat.value = ""; }   // the next one may already be typed
      Q.cash.checked = false; guess();
      if (!madeNew) budgetWarning(before, p.amount);
      updateQueueBadge();
      if (!offline) w.dispatchEvent(new CustomEvent("pw:payment", { detail: { budgetId: row.id, amount: p.amount } }));
      Q.input.focus();
    }
    function keep() {
      var q = queue(); q.push(item); setQueue(q);
      done(true);
    }
    if (navigator.onLine === false) { keep(); return; }
    PW.setLoading && PW.setLoading(Q.btn, true);
    w.PWPay.record(Q.s.client, { ref: item.ref, budgetId: item.budgetId, amount: item.amount, remark: item.remark, method: "manual", paidAt: paidAt })
      .then(function () {
        PW.setLoading && PW.setLoading(Q.btn, false);
        if (remember) w.PWPay.saveRule(Q.s.client, "remark", w.PWRemark.key(p.remark), row.category);
        done(false);
      }, function (err) {
        PW.setLoading && PW.setLoading(Q.btn, false);
        if (netError(err)) { keep(); return; }
        Q.btn.classList.add("is-error");
        setTimeout(function () { Q.btn.classList.remove("is-error"); }, 900);
        say((err && err.message) || "That did not save. Try again.", true);
      });
    }
  }
  PW.quickAdd = function (text, opts) {
    if (!PW.openQuick) return;
    if (opts && opts.cash) { if (Q) Q.cash.checked = true; else pendingCash = true; }
    PW.openQuick();
    setTimeout(function () { if (Q && text) { Q.input.value = text; guess(); } }, 40);
  };

  // N opens quick add (not while typing, and not with Ctrl/Alt/Cmd)
  doc.addEventListener("keydown", function (e) {
    if ((e.key !== "n" && e.key !== "N") || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    if (doc.querySelector(".pw-modal.is-open, .cmdk-panel.is-open")) return;
    if (!doc.querySelector(".quick-btn, .quick-bar")) return;
    e.preventDefault();
    PW.openQuick && PW.openQuick();
  });

  /* ------------------------------------------------------------------ install (website) */
  var deferredPrompt = null;
  w.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    w.dispatchEvent(new CustomEvent("pw:installable"));
  });
  w.addEventListener("appinstalled", function () { deferredPrompt = null; PW.toastSuccess && PW.toastSuccess("PennyWise is installed. Open it from your home screen or app list."); });
  PW.install = {
    isApp: isApp,
    installed: function () {
      return isApp || (w.matchMedia && w.matchMedia("(display-mode: standalone)").matches) || w.navigator.standalone === true;
    },
    canPrompt: function () { return !!deferredPrompt; },
    isIos: function () { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); },
    prompt: function () {
      if (!deferredPrompt) return Promise.resolve(false);
      var p = deferredPrompt; deferredPrompt = null;
      p.prompt();
      return p.userChoice.then(function (c) { return c && c.outcome === "accepted"; }, function () { return false; });
    }
  };
  function registerWorker() {
    if (isApp || !("serviceWorker" in navigator)) return;
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (location.protocol !== "https:" && !local) return;
    navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () { /* the site still works, just not offline */ });
  }

  /* ------------------------------------------------------------------ phone app: reminders and shortcuts */
  var REMINDER_KEY = "pennywise_reminders";       // kept on the phone across log-outs (it holds no money data)
  var ASKED_KEY = "pennywise_reminders_asked";     // the phone's "allow notifications?" question was shown once
  PW.reminderSettings = function (next) {
    var cur = readJSON(REMINDER_KEY, null) || { evening: true, eveningAt: "21:00", bills: true, repeats: true, alerts: true };
    if (cur.alerts === undefined) cur.alerts = true;      // settings saved before the mid-month check existed
    if (next) { cur = Object.assign(cur, next); writeJSON(REMINDER_KEY, cur); }
    return cur;
  };
  function at(day, hhmm) {
    var p = String(hhmm || "09:00").split(":");
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), +p[0] || 0, +p[1] || 0, 0, 0);
  }
  /* Recomputes every reminder from the latest numbers (called on each app open and after settings change). */
  PW.scheduleReminders = function () {
    var N = w.PWNative;
    if (!N || !N.notifications) return Promise.resolve(false);
    var set = PW.reminderSettings();
    return session().then(function (s) {
      if (!s) return N.notifications.cancelAll().then(function () { return false; });
      var now = new Date(), list = [];
      var plans = [];
      if (set.bills) plans.push(s.client.from("bills").select("id, bill_name, amount, due_date").limit(200).then(function (r) { return r.error ? [] : r.data || []; }, function () { return []; }));
      else plans.push(Promise.resolve([]));
      if (set.repeats) plans.push(s.client.from("repeats").select("id, name, amount, day_of_month, mode, active, last_month").eq("active", true).limit(200).then(function (r) { return r.error ? [] : r.data || []; }, function () { return []; }));
      else plans.push(Promise.resolve([]));
      plans.push(set.alerts === false ? Promise.resolve([]) : midMonthCheck(s, now));
      return Promise.all(plans).then(function (a) {
        var bills = a[0], reps = a[1];
        list = list.concat(a[2]);
        bills.forEach(function (b) {
          if (!b.due_date) return;
          var due = new Date(b.due_date + "T00:00:00");
          var when = at(new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1), "09:00");
          if (when > now && when - now < 40 * 86400000) {
            list.push({ title: (b.bill_name || "A bill") + " is due tomorrow", body: (Number(b.amount) ? money(b.amount) + ". " : "") + "Tap to see your bills.", at: when, extra: { go: "recharge.html" } });
          }
        });
        reps.forEach(function (r) {
          for (var k = 0; k < 2; k++) {
            var m = new Date(now.getFullYear(), now.getMonth() + k, 1);
            var last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
            var day = new Date(m.getFullYear(), m.getMonth(), Math.min(r.day_of_month, last));
            var when = at(day, "09:00");
            var paidThisMonth = r.last_month && monthOf(r.last_month + "T00:00:00") >= monthOf(m);
            if (when <= now || paidThisMonth) continue;
            list.push({ title: r.mode === "auto" ? r.name + " is added today" : r.name + " is due today",
                        body: money(r.amount) + (r.mode === "auto" ? ". PennyWise adds it to your spending." : ". Tap to add it or skip it this month."),
                        at: when, extra: { go: r.mode === "auto" ? "BudgetTrack.html" : "repeat.html" } });
          }
        });
        if (set.evening) {
          for (var d = 0; d < 14; d++) {
            var e = at(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d), set.eveningAt);
            if (e > now) list.push({ title: "Anything paid in cash today?", body: "Tap to add it in one line, like \u201c120 eggs\u201d.", at: e, extra: { go: "quick" } });
          }
        }
        list.sort(function (x, y) { return x.at - y.at; });
        return N.notifications.replaceAll(list.slice(0, 60));
      });
    }).catch(function () { return false; });
  };
  /* The mid-month check: on the 15th and a week before the month ends, at 9 in the morning, if a category needs a
     look (the Overview's "Heads-up" rules, PWLogic.categoryAlerts, as of now; rows hidden there are left out). The
     text names the categories only: the numbers may have moved by then. Opens dashboard.html#alerts. */
  function midMonthCheck(s, now) {
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    var lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var when = [[15, "Mid-month check"], [lastDay - 7, "One week left this month"]].map(function (d) {
      return { at: at(new Date(now.getFullYear(), now.getMonth(), d[0]), "09:00"), title: d[1] };
    }).filter(function (x) { return x.at > now; });
    if (!when.length) return Promise.resolve([]);
    var safe = function (q) { return q.then(function (r) { return r.error ? null : r.data || []; }, function () { return null; }); };
    return quickTools().then(function () {
      return Promise.all([
        safe(s.client.from("budgets").select("id, category, amount, spent")),
        safe(s.client.from("repeats").select("budget_id, category, amount, active")),
        safe(s.client.from("payments").select("budget_id, client_ref").gte("paid_at", first.toISOString()).limit(3000))
      ]);
    }).then(function (a) {
      if (!a[0] || !w.PWLogic || !w.PWLogic.categoryAlerts) return [];
      var off = [];
      try {
        var h = JSON.parse(localStorage.getItem("pw_alerts_hidden_" + s.user.id) || "null");
        if (h && h.m === now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") && Array.isArray(h.k)) off = h.k;
      } catch (e) { off = []; }
      var names = w.PWLogic.categoryAlerts(a[0], a[1] || [], a[2] || [], now).filter(function (x) { return off.indexOf(x.id + "|" + x.level) < 0; })
        .map(function (x) { return x.category; });
      if (!names.length) return [];
      var who = names.length === 1 ? names[0] + " needs a look."
        : names.length === 2 ? names[0] + " and " + names[1] + " need a look."
        : names[0] + ", " + names[1] + " and " + (names.length - 2) + " more need a look.";
      return when.map(function (x) { return { title: x.title, body: who + " Tap to see where you are.", at: x.at, extra: { go: "dashboard.html#alerts" } }; });
    }).catch(function () { return []; });
  }
  function goAction(go) {
    if (!go) return;
    if (go === "quick") { if (PW.openQuick && doc.querySelector(".quick-btn, .quick-bar")) PW.openQuick(); else w.location.href = "dashboard.html#quick"; return; }
    if (/^[A-Za-z_]+\.html(#[\w-]+)?$/.test(go)) w.location.href = go;
  }
  /* ------------------------------------------------------------------ home-screen widget (Android app) */
  /* The widget shows "Safe to spend today" (PWLogic.safeToSpend, the same as the Overview's card) as finished text.
     The Overview sends it each time its card is drawn; other pages send it when they open and after a quick add.
     Nothing else leaves the page, and the widget never reads anything itself. */
  PW.widgetText = function (s) {
    var o = {
      title: "Safe to spend today", scan: "Scan & pay", add: "Add",
      lockedSub: "Hidden while the app lock is on. Open PennyWise to see it.",
      staleSub: "Open PennyWise to bring this up to date."
    };
    if (!s || !s.hasBudget) {
      o.value = "\u2013";
      o.sub = "Plan your budget in PennyWise to see what you can spend each day.";
    } else if (s.free <= 0) {
      o.value = PW.money(0, 0);
      o.sub = s.left < 0 ? PW.money(-s.left, 0) + " over this month's budget."
        : PW.money(s.left, 0) + " left, all kept for repeating payments still to come.";
    } else {
      o.value = PW.money(s.perDay, 0);
      o.sub = PW.money(s.free, 0) + " in all for the " + (s.daysLeft === 1 ? "last day" : s.daysLeft + " days left") + " this month.";
    }
    return o;
  };
  PW.sendWidget = function (s) {
    var N = w.PWNative;
    if (N && N.widget) N.widget.set(PW.widgetText(s));
  };
  var widgetBusy = false;
  function updateWidget() {
    var N = w.PWNative;
    if (!N || !N.widget || widgetBusy) return;
    widgetBusy = true;
    need([[function () { return w.PWLogic; }, "js/pw-logic.js"]]).then(session).then(function (s) {
      if (!s) return null;
      return Promise.all([
        s.client.from("budgets").select("id, category, amount, spent").then(function (x) { if (x.error) throw x.error; return x.data || []; }),
        s.client.from("repeats").select("id, name, amount, category, budget_id, day_of_month, mode, active, last_month").eq("active", true)
          .then(function (x) { if (x.error) throw x.error; return x.data || []; })
      ]);
    }).then(function (a) {
      widgetBusy = false;
      if (a) PW.sendWidget(w.PWLogic.safeToSpend(a[0], a[1], new Date()));
    }, function () { widgetBusy = false; /* offline: the widget keeps what it had, and says so once it is a day old */ });
  }

  function appHooks() {
    var N = w.PWNative;
    if (!N || !N.isApp) return;
    if (N.widget && !doc.getElementById("todayRow")) {          // the Overview sends it from its own card
      updateWidget();
      w.addEventListener("pw:payment", function () { setTimeout(updateWidget, 600); });
    }
    if (N.onNotificationTap) N.onNotificationTap(function (extra) { goAction(extra && extra.go); });
    if (N.takeLaunchAction) {
      var check = function () {
        N.takeLaunchAction().then(function (a) {
          if (a === "sms") { w.location.href = "import.html?sms=new"; return; }      // the "new bank payment" notification
          if (a === "scan") { w.location.href = "pay.html?scan=1"; return; }          // the widget's Scan & pay
          if (a) goAction(a === "pay" ? "pay.html" : a === "spending" ? "BudgetTrack.html" : a);
        });
      };
      check();
      doc.addEventListener("visibilitychange", function () { if (!doc.hidden) check(); });
    }
    // Reminders are on by default; on Android 13+ and iPhone the phone must allow them. Ask once, on the overview,
    // where the person sees what they are for (their bills and repeating payments under "Coming up").
    var ask = false;
    if (N.notifications && /dashboard(\.html)?$/.test(w.location.pathname)) {
      try { ask = !localStorage.getItem(ASKED_KEY); } catch (e) { ask = false; }
    }
    var ready = !ask ? Promise.resolve() : N.notifications.permission(false).then(function (state) {
      if (state !== "prompt" && state !== "prompt-with-rationale") return;
      try { localStorage.setItem(ASKED_KEY, "1"); } catch (e) { /* ignore */ }
      var set = PW.reminderSettings();
      if (set.bills || set.repeats || set.evening || set.alerts) return N.notifications.permission(true);
    }, function () { /* older app */ });
    ready.then(function () { PW.scheduleReminders(); }, function () { PW.scheduleReminders(); });
    if (N.sms && w.PWSms && /dashboard(\.html)?$/.test(w.location.pathname)) smsNudge(N.sms);
  }

  /* New payments in the bank SMS since the person last looked (Android app, only with "Tell me about new bank
     payments" on): a note on the overview that opens the list. Payments already in PennyWise are not counted. */
  function smsNudge(api) {
    session().then(function (s) {
      if (!s) return null;
      var seen = 0;
      try { seen = Number(localStorage.getItem("pw_sms_seen_" + s.user.id)) || 0; } catch (e) { seen = 0; }
      if (!seen) return null;
      return api.status().then(function (st) {
        if (!st || !st.available || st.state !== "granted" || !st.notify) return null;
        return api.read(seen, 500).then(function (msgs) {
          var found = w.PWSms.readAll(msgs).payments;
          if (!found.length) return null;
          var from = new Date(found[found.length - 1].at.getTime() - 3600000).toISOString();
          return s.client.from("payments").select("client_ref, upi_ref, amount, paid_at").gte("paid_at", from).limit(1000).then(function (r) {
            var have = (r && !r.error && r.data) || [];
            var fresh = found.filter(function (p) {
              return !have.some(function (q) {
                return q.client_ref === p.clientRef || (p.upiRef && q.upi_ref === p.upiRef) ||
                  (Math.abs(Number(q.amount) - p.amount) < 0.005 && Math.abs(new Date(q.paid_at) - p.at) <= 45 * 60000);
              });
            });
            if (fresh.length) showSmsNudge(fresh);
          });
        });
      });
    }).catch(function () { /* no note: the Import page still has them */ });
  }
  function showSmsNudge(list) {
    var head = doc.querySelector(".app-main .page-head");
    if (!head || doc.getElementById("smsNudge")) return;
    var total = list.reduce(function (t, p) { return t + p.amount; }, 0);
    var p = doc.createElement("p");
    p.className = "notice is-accent sms-nudge";
    p.id = "smsNudge";
    p.setAttribute("role", "status");
    p.innerHTML = '<i class="fas fa-comment-sms" aria-hidden="true"></i><span><strong>' + list.length + (list.length === 1 ? " new payment" : " new payments") +
      "</strong> in your bank messages (" + PW.escapeHtml(money(total)) + "). Say what " + (list.length === 1 ? "it was" : "they were") + ' for and PennyWise files ' +
      (list.length === 1 ? "it" : "them") + ".</span>" +
      '<a class="btn btn-primary btn-sm" href="import.html?sms=new"><i class="fas fa-list-check" aria-hidden="true"></i>Sort ' + (list.length === 1 ? "it" : "them") + "</a>";
    head.insertAdjacentElement("afterend", p);
  }

  /* ------------------------------------------------------------------ start */
  function start() {
    showCarriedNote();
    updateQueueBadge();
    registerWorker();
    if (/#quick$/.test(w.location.hash) && PW.openQuick) {
      setTimeout(function () { PW.openQuick(); }, 350);
      try { history.replaceState(null, "", w.location.pathname + w.location.search); } catch (e) { /* ignore */ }
    }
    // Pages with their own logged-in client open the month; the idea pages (no client of their own) only send
    // entries still waiting, so they do not load the database library on every visit.
    var ownClient = !!(w.supabase && w.supabase.auth);
    if (ownClient) {
      session().then(function (s) {
        if (!s) { openedDone(null); return; }
        openApp(s).then(function () { flushQueue(); appHooks(); });
      }).catch(function () { openedDone(null); /* offline: queued entries go when back */ });
    } else {
      openedDone(null);
      if (queue().length) flushQueue();
    }
    w.addEventListener("online", function () { setTimeout(flushQueue, 800); });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
