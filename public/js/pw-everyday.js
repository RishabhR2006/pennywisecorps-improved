/* PennyWise: everyday helpers on every logged-in page. Load it last (after the page's own script, which makes the
   logged-in Supabase client). It replaces pw-month.js.

   Opening a page   pw_open_app: starts a new month when one began (leftover money handled the way Profile says),
                    adds repeating payments that are due, and tells the page the person's currency.
   Quick add        "120 eggs" in the box at the top of the + menu: the amount is read, the remark model picks the
                    category, Enter saves it. Press N anywhere (not while typing) to open it.
   Offline          entries saved without a connection wait on this device and are sent once it is back. Each has
                    its own reference, so sending one twice still adds it once.
   Install          the site works as an installed app (sw.js keeps the pages for offline use).
   Phone app        reminders (bills, repeating payments, an evening check-in) and the home-screen shortcuts. */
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
      '<button type="submit" class="btn btn-primary btn-sm quick-save"><span>Save</span></button></div>' +
      '<div class="quick-guess" id="quickHint"><span class="quick-amt num" aria-live="polite">Type an amount and what it was for</span>' +
      '<span class="quick-to" hidden>to</span><label class="sr-only" for="quickCat">Category</label>' +
      '<select id="quickCat" class="quick-cat" hidden></select></div>' +
      '<p class="quick-msg" role="status" aria-live="polite"></p></form>';
    Q = {
      form: slot.querySelector("form"), input: slot.querySelector("#quickText"), cat: slot.querySelector("#quickCat"),
      amt: slot.querySelector(".quick-amt"), to: slot.querySelector(".quick-to"), msg: slot.querySelector(".quick-msg"),
      btn: slot.querySelector(".quick-save"), rows: [], rules: { remark: {}, payee: {} }, picked: false, guess: null, s: null
    };
    Q.input.addEventListener("input", function () { Q.picked = false; Q.msg.textContent = ""; Q.msg.className = "quick-msg"; guess(); });
    Q.cat.addEventListener("change", function () { Q.picked = true; });
    Q.form.addEventListener("submit", function (e) { e.preventDefault(); saveQuick(); });
    prepareQuick();
  };

  function prepareQuick() {
    if (!Q) return;
    quickTools().then(session).then(function (s) {
      if (!s) { Q.amt.textContent = "Log in to add spending."; return; }
      Q.s = s;
      Q.rows = spendRows(cachedBudgets(s.user.id));
      fillCats();
      if (navigator.onLine === false) return;
      return Promise.all([loadBudgets(s), w.PWPay.loadRules(s.client)]).then(function (a) {
        Q.rows = spendRows(a[0]); Q.rules = a[1]; fillCats(); guess();
      });
    }).catch(function () { /* offline with nothing cached: the box says so when saving */ });
  }
  function fillCats() {
    var keep = Q.cat.value;
    Q.cat.innerHTML = Q.rows.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>"; }).join("");
    if (keep) Q.cat.value = keep;
  }
  function guess() {
    if (!Q || !w.PWLogic) return;
    var p = w.PWLogic.parseQuick(Q.input.value);
    var has = p.amount != null;
    Q.amt.textContent = has ? money(p.amount) : (Q.input.value.trim() ? "Add the amount, like 120" : "Type an amount and what it was for");
    Q.amt.classList.toggle("is-set", has);
    Q.to.hidden = Q.cat.hidden = !has || !Q.rows.length;
    if (!has || Q.picked || !Q.rows.length || !w.PWRemark) return;
    var res = w.PWRemark.resolve(p.remark, { categories: Q.rows.map(function (b) { return b.category; }), rules: Q.rules, model: w.PW_REMARK_MODEL });
    Q.guess = res && res.category ? res.category : null;
    var row = Q.rows.filter(function (b) { return b.category === Q.guess; })[0];
    if (row) Q.cat.value = row.id;
    Q.cat.classList.toggle("is-unsure", !(res && res.sure));
  }
  function saveQuick() {
    if (!Q || Q.btn.classList.contains("is-loading")) return;
    var p = w.PWLogic ? w.PWLogic.parseQuick(Q.input.value) : { amount: null };
    function say(text, bad) { Q.msg.textContent = text; Q.msg.className = "quick-msg " + (bad ? "is-bad" : "is-good"); }
    if (p.amount == null) { say("Add the amount, like \u201c120 eggs\u201d.", true); Q.input.focus(); return; }
    if (!Q.s) { say(navigator.onLine === false ? "Open PennyWise once while online so it knows your categories." : "Log in to add spending.", true); return; }
    if (!Q.rows.length) { say("You have no spending categories yet. Make your budget plan first.", true); return; }
    var row = Q.rows.filter(function (b) { return b.id === Q.cat.value; })[0];
    if (!row) { say("Pick a category.", true); Q.cat.focus(); return; }
    var item = { uid: Q.s.user.id, ref: w.PWPay.newRef(), budgetId: row.id, category: row.category, amount: p.amount,
                 remark: p.remark || row.category, paidAt: new Date().toISOString() };
    var remember = Q.picked && p.remark && row.category !== Q.guess;
    function done(offline) {
      var before = { category: row.category, amount: row.amount, spent: row.spent };
      row.spent = (Number(row.spent) || 0) + p.amount;
      var cache = readJSON(CACHE_KEY, null);
      if (cache && Array.isArray(cache.rows)) { cache.rows.forEach(function (r) { if (r.id === row.id) r.spent = row.spent; }); writeJSON(CACHE_KEY, cache); }
      PW.setDone ? PW.setDone(Q.btn, offline ? "Kept" : "Saved") : null;
      say(offline ? money(p.amount) + " for " + row.category + " is kept on this device and will be added when you are back online."
                  : money(p.amount) + " added to " + row.category + ".", false);
      Q.input.value = ""; Q.picked = false; guess();
      budgetWarning(before, p.amount);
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
    w.PWPay.record(Q.s.client, { ref: item.ref, budgetId: item.budgetId, amount: item.amount, remark: item.remark, method: "manual" })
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
  PW.quickAdd = function (text) {
    if (!PW.openQuick) return;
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
    var cur = readJSON(REMINDER_KEY, null) || { evening: true, eveningAt: "21:00", bills: true, repeats: true };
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
      return Promise.all(plans).then(function (a) {
        var bills = a[0], reps = a[1];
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
  function goAction(go) {
    if (!go) return;
    if (go === "quick") { if (PW.openQuick && doc.querySelector(".quick-btn, .quick-bar")) PW.openQuick(); else w.location.href = "dashboard.html#quick"; return; }
    if (/^[A-Za-z_]+\.html(#[\w-]+)?$/.test(go)) w.location.href = go;
  }
  function appHooks() {
    var N = w.PWNative;
    if (!N || !N.isApp) return;
    if (N.onNotificationTap) N.onNotificationTap(function (extra) { goAction(extra && extra.go); });
    if (N.takeLaunchAction) {
      var check = function () {
        N.takeLaunchAction().then(function (a) {
          if (a === "sms") { w.location.href = "import.html?sms=new"; return; }      // the "new bank payment" notification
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
      if (set.bills || set.repeats || set.evening) return N.notifications.permission(true);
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
