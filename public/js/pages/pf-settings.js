/* pf.html: currency, money left at the end of the month, installing PennyWise, reminders and the app lock.
   Uses the page's own client (pf.js) and the helpers in pw-ui.js and pw-everyday.js. */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  var L = window.PWLogic;
  var uid = null, profile = null, goals = [];

  // The currencies people are most likely to use; any other ISO code saved earlier still shows.
  var CODES = ["INR", "USD", "EUR", "GBP", "AED", "SAR", "QAR", "KWD", "OMR", "BHD", "SGD", "MYR", "THB", "IDR", "PHP", "VND",
               "JPY", "KRW", "CNY", "HKD", "TWD", "AUD", "NZD", "CAD", "MXN", "BRL", "ARS", "CLP", "COP", "ZAR", "NGN", "KES",
               "EGP", "TRY", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "ILS", "PKR", "BDT", "LKR", "NPR"];
  var names = null;
  try { names = new Intl.DisplayNames(["en"], { type: "currency" }); } catch (e) { names = null; }
  function nameOf(code) { try { return names ? names.of(code) : code; } catch (e) { return code; } }
  function missing(err) { return err && /column|schema cache|does not exist|leftover|currency/i.test(err.message || ""); }
  function client() { return window.supabase && window.supabase.auth ? window.supabase : null; }

  /* ---------------------------------------------------------------- currency */
  function fillCurrencies(current) {
    var list = CODES.slice();
    if (current && list.indexOf(current) < 0) list.push(current);
    var sel = $("currencySelect");
    sel.innerHTML = list.map(function (c) {
      var sym = PW.moneySymbol(c);
      return '<option value="' + c + '">' + PW.escapeHtml(nameOf(c) + " (" + c + (sym && sym !== c ? ", " + sym : "") + ")") + "</option>";
    }).join("");
    sel.value = current || "INR";
    hint();
  }
  function hint() {
    var c = $("currencySelect").value;
    $("currencyHint").textContent = c === "INR"
      ? "Pay with UPI works in Indian rupees only."
      : "Shown like " + PW.money(1234.5, 2, c) + ". Pay with UPI works in Indian rupees only, so it stays off while " + c + " is chosen.";
  }
  var savingCurrency = 0;
  $("currencySelect").addEventListener("change", async function () {
    var sel = this, code = sel.value, mine = ++savingCurrency, before = PW.currency();
    hint();
    var res = await client().from("profiles").update({ currency: code }).eq("id", uid);
    if (mine !== savingCurrency) return;
    if (res.error) {
      sel.value = before; hint();
      if (missing(res.error)) $("settingsDbNotice").hidden = false;
      else PW.toastError("Could not change the currency: " + res.error.message);
      return;
    }
    PW.setCurrency(code);
    PW.applyCurrency(document);
    try { localStorage.removeItem("pw_budget_cache"); } catch (e) { /* ignore */ }
    PW.toastSuccess("PennyWise now shows amounts in " + nameOf(code) + ". Nothing was converted.");
  });

  /* ---------------------------------------------------------------- money left over */
  function monthWord(m) { var d = new Date(String(m).slice(0, 10) + "T00:00:00"); return isNaN(d) ? "Last month" : d.toLocaleDateString("en-GB", { month: "long" }); }
  function showLast() {
    var l = profile && profile.leftover_last;
    if (!l || !l.month) { $("leftLast").textContent = "What PennyWise does with what you planned and did not spend."; return; }
    var amt = Number(l.amount) || 0, what;
    if (amt <= 0) what = "nothing was left over.";
    else if (l.mode === "carry") what = PW.money(amt) + " was left over and carried into the next month.";
    else if (l.mode === "goal" && l.goal) what = PW.money(amt) + " was left over and saved toward \u201c" + l.goal + "\u201d.";
    else what = PW.money(amt) + " was left over.";
    $("leftLast").textContent = "In " + monthWord(l.month) + ", " + what;
  }
  function setMode(mode) {
    ["none", "carry", "goal"].forEach(function (m) { $("left" + m.charAt(0).toUpperCase() + m.slice(1)).checked = m === mode; });
    $("leftGoalBox").hidden = mode !== "goal";
  }
  function fillGoals() {
    var sel = $("leftGoalSelect");
    var wishes = goals.filter(function (g) { return g.kind === "wish"; }), asp = goals.filter(function (g) { return g.kind === "aspiration"; });
    function opt(g) { return '<option value="' + g.kind + ":" + PW.escapeHtml(g.id) + '">' + PW.escapeHtml(g.name) + "</option>"; }
    sel.innerHTML = '<option value="">Choose one</option>' +
      (wishes.length ? '<optgroup label="Wishes">' + wishes.map(opt).join("") + "</optgroup>" : "") +
      (asp.length ? '<optgroup label="Goals">' + asp.map(opt).join("") + "</optgroup>" : "");
    sel.disabled = !goals.length;
    var cur = profile && profile.leftover_goal_id ? profile.leftover_goal_kind + ":" + profile.leftover_goal_id : "";
    sel.value = goals.some(function (g) { return g.kind + ":" + g.id === cur; }) ? cur : "";
    var h = $("leftGoalHint");
    if (!goals.length) h.innerHTML = 'You have no wishes or goals yet. Add one on <a class="link" href="wish.html">Wishes</a> or <a class="link" href="aspiration.html">Goals</a> first.';
    else h.textContent = "The amount saved shows on that wish or goal.";
  }
  var savingLeft = 0;
  async function saveLeft(patch, okText) {
    var mine = ++savingLeft;
    var res = await client().from("profiles").update(patch).eq("id", uid);
    if (mine !== savingLeft) return false;
    if (res.error) {
      setMode(profile.leftover_mode || "none");
      if (missing(res.error)) $("settingsDbNotice").hidden = false;
      else PW.toastError("Could not save that: " + res.error.message);
      return false;
    }
    Object.assign(profile, patch);
    PW.toastSuccess(okText);
    return true;
  }
  document.querySelectorAll('input[name="leftMode"]').forEach(function (r) {
    r.addEventListener("change", function () {
      if (!r.checked) return;
      $("leftGoalBox").hidden = r.value !== "goal";
      if (r.value === "none") saveLeft({ leftover_mode: "none" }, "Saved. Each month starts fresh.");
      else if (r.value === "carry") saveLeft({ leftover_mode: "carry" }, "Saved. From the end of this month, what a category does not use is carried over.");
      else {
        var v = $("leftGoalSelect").value;
        if (v) pickGoal(v);
        else setTimeout(function () { (goals.length ? $("leftGoalSelect") : $("leftGoalHint").querySelector("a") || $("leftGoal")).focus(); }, 30);
      }
    });
  });
  function pickGoal(v) {
    var p = v.split(":"), g = goals.filter(function (x) { return x.kind === p[0] && x.id === p[1]; })[0];
    if (!g) return;
    saveLeft({ leftover_mode: "goal", leftover_goal_kind: g.kind, leftover_goal_id: g.id }, "Saved. What is left at the end of the month goes to \u201c" + g.name + "\u201d.");
  }
  $("leftGoalSelect").addEventListener("change", function () { if (this.value) pickGoal(this.value); });

  /* ---------------------------------------------------------------- install */
  function showInstall() {
    var I = PW.install, N = window.PWNative;
    if (!I) return;
    var installed = I.installed();
    $("installedNote").hidden = !installed;
    if (installed && N && N.isApp) $("installedNote").querySelector("span").textContent = "You are using the PennyWise phone app.";
    $("installBtn").hidden = installed || !I.canPrompt();
    $("iosSteps").hidden = installed || I.canPrompt() || !I.isIos();
    $("installOther").hidden = installed || I.canPrompt() || I.isIos();
    if (installed) $("installSub").textContent = "Opens from your home screen like any app and works offline for adding spending.";
  }
  $("installBtn").addEventListener("click", function () {
    var btn = this;
    PW.install.prompt().then(function (ok) {
      if (ok) PW.setDone(btn, "Installing", 2000);
      setTimeout(showInstall, 300);
    });
  });
  window.addEventListener("pw:installable", showInstall);
  window.addEventListener("appinstalled", function () { setTimeout(showInstall, 300); });

  /* ---------------------------------------------------------------- reminders and lock (phone app) */
  function say(text, kind) {
    var m = $("remindMsg");
    m.className = "form-message" + (text ? " notice " + (kind === "bad" ? "is-danger" : "is-good") : "");
    m.textContent = text || "";
  }
  function showReminders() {
    var N = window.PWNative;
    var app = !!(N && N.isApp && N.notifications);
    $("remindApp").hidden = !app;
    $("remindWeb").hidden = app;
    if (!app) return;
    var s = PW.reminderSettings();
    $("remBills").checked = !!s.bills; $("remRepeats").checked = !!s.repeats; $("remEvening").checked = !!s.evening; $("remAlerts").checked = s.alerts !== false;
    $("remAt").value = s.eveningAt || "21:00"; $("remAt").disabled = !s.evening;
    if (N.lockAvailable) {
      N.lockAvailable().then(function (r) {
        $("lockRow").hidden = false;
        $("lockSwitch").checked = !!(r && r.enabled);
        $("lockSwitch").disabled = !(r && r.available);
        if (r && !r.available) $("lockRow").querySelector("p").textContent = "Set a screen lock (fingerprint, PIN or pattern) in your phone's settings first.";
      }, function () { $("lockRow").hidden = true; });
    }
  }
  async function reschedule(okText) {
    var N = window.PWNative, s = PW.reminderSettings();
    if (s.bills || s.repeats || s.evening || s.alerts) {
      var p = await N.notifications.permission(true).catch(function () { return "denied"; });
      if (p !== "granted") {
        say("Notifications are turned off for PennyWise. Turn them on in your phone's Settings, under Apps, PennyWise, Notifications.", "bad");
        return;
      }
    }
    var n = await PW.scheduleReminders();
    say(typeof n === "number" ? okText + (n ? " " + n + (n === 1 ? " reminder is" : " reminders are") + " set for the next few weeks." : "") : okText, "good");
  }
  [["remBills", "bills"], ["remRepeats", "repeats"], ["remEvening", "evening"], ["remAlerts", "alerts"]].forEach(function (pair) {
    $(pair[0]).addEventListener("change", function () {
      var patch = {}; patch[pair[1]] = this.checked;
      PW.reminderSettings(patch);
      if (pair[1] === "evening") $("remAt").disabled = !this.checked;
      reschedule("Saved.");
    });
  });
  $("remAt").addEventListener("change", function () {
    if (!/^\d{2}:\d{2}$/.test(this.value)) return;
    PW.reminderSettings({ eveningAt: this.value });
    reschedule("Saved. The evening check comes at " + this.value + ".");
  });
  $("lockSwitch").addEventListener("change", function () {
    var sw = this, want = sw.checked;
    sw.disabled = true;
    window.PWNative.setLock(want).then(function (r) {
      sw.disabled = false;
      sw.checked = !!(r && r.enabled);
      say(sw.checked ? "PennyWise now asks for your fingerprint or PIN when it opens." : "The app lock is off.", "good");
    }, function (err) {
      sw.disabled = false;
      sw.checked = !want;
      say(err && /cancel/i.test(err.message || "") ? "Nothing changed." : "Could not change the lock: " + ((err && err.message) || "try again"), "bad");
    });
  });

  /* ---------------------------------------------------------------- calendar (website) */
  $("calBtn").addEventListener("click", async function () {
    var btn = this, c = client();
    PW.setLoading(btn, true);
    var res = await Promise.all([
      c.from("repeats").select("id, name, amount, day_of_month, mode").eq("active", true).limit(200),
      c.from("bills").select("id, bill_name, amount, due_date").not("due_date", "is", null).limit(200)
    ]).catch(function () { return null; });
    PW.setLoading(btn, false);
    if (!res) { PW.toastError("You seem to be offline. Try again when you are back."); return; }
    var now = new Date(), events = [];
    (res[0].error ? [] : res[0].data || []).forEach(function (r) {
      var last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      events.push({ uid: "repeat-" + r.id, title: r.name + " " + PW.money(r.amount), date: new Date(now.getFullYear(), now.getMonth(), Math.min(r.day_of_month, last)),
                    monthlyDay: r.day_of_month, notes: r.mode === "auto" ? "PennyWise adds this to your spending by itself." : "Open PennyWise to add it to your spending." });
    });
    (res[1].error ? [] : res[1].data || []).forEach(function (b) {
      events.push({ uid: "bill-" + b.id, title: (b.bill_name || "Bill") + " " + PW.money(b.amount), date: new Date(b.due_date + "T00:00:00"), notes: "Bill due (PennyWise)" });
    });
    if (!events.length) { PW.toast("No bills with a due date and no repeating payments yet. Add them on Bills or Repeating payments.", "info", 6000); return; }
    try {
      await PW.saveFile(new Blob([L.buildIcs(events, now)], { type: "text/calendar;charset=utf-8" }), "pennywise-reminders.ics");
      PW.setDone(btn, "Downloaded", 2500);
      PW.toast("Open the file to add " + events.length + (events.length === 1 ? " reminder" : " reminders") + " to your calendar.", "info", 6000);
    } catch (err) { if (!err || !err.cancelled) PW.toastError("Could not save the file. Try again."); }
  });

  /* ---------------------------------------------------------------- start */
  document.addEventListener("DOMContentLoaded", async function () {
    showInstall();
    showReminders();
    fillCurrencies(PW.currency());
    var c = client();
    if (!c) return;
    var s = await c.auth.getSession();
    if (!s.data || !s.data.session) return;
    uid = s.data.session.user.id;
    var r = await Promise.all([
      c.from("profiles").select("currency, leftover_mode, leftover_goal_kind, leftover_goal_id, leftover_last").eq("id", uid).maybeSingle(),
      c.from("wishes").select("id, name").order("created_at").limit(100),
      c.from("aspirations").select("id, name").order("created_at").limit(100)
    ]);
    if (r[0].error) {
      if (missing(r[0].error)) {
        $("settingsDbNotice").hidden = false;
        $("currencySelect").disabled = true;
        document.querySelectorAll('input[name="leftMode"]').forEach(function (x) { x.disabled = true; });
      }
      return;
    }
    profile = r[0].data || { currency: "INR", leftover_mode: "none" };
    if (profile.currency && PW.setCurrency(profile.currency)) PW.applyCurrency(document);
    fillCurrencies(profile.currency || "INR");
    goals = (r[1].data || []).map(function (g) { return { kind: "wish", id: g.id, name: g.name }; })
      .concat((r[2].data || []).map(function (g) { return { kind: "aspiration", id: g.id, name: g.name }; }));
    fillGoals();
    setMode(profile.leftover_mode || "none");
    showLast();
    if (location.hash === "#app") setTimeout(function () { $("app").scrollIntoView({ behavior: "smooth", block: "start" }); }, 200);
  });
})();
