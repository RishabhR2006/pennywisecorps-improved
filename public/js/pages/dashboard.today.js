/* dashboard.html: "Safe to spend today", "This week" and "Coming up".
   Uses the page's logged-in client (dashboard.3.js) and the arithmetic in js/pw-logic.js. Reloads its numbers when
   something is added from the + menu (the pw:payment event). */
(function () {
  "use strict";
  var L = window.PWLogic;
  if (!L || !document.getElementById("todayRow")) return;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n, d) { return PW.money(n, d == null ? 0 : d); }
  function client() { return window.supabase && window.supabase.auth ? window.supabase : null; }
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var state = { repeats: [], bills: [] };
  var busy = false;

  function ymd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dayName(d, now) {
    var a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var n = Math.round((b - a) / 86400000);
    if (n === 0) return "today";
    if (n === 1) return "tomorrow";
    if (n < 0) return n === -1 ? "yesterday" : (-n) + " days ago";
    if (n < 7) return "on " + b.toLocaleDateString("en-GB", { weekday: "long" });
    return "on " + b.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  function dueDate(r, now) {
    var last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return new Date(now.getFullYear(), now.getMonth(), Math.min(r.day_of_month, last));
  }
  function thisMonthKey(now) { return ymd(new Date(now.getFullYear(), now.getMonth(), 1)); }

  /* ---------------------------------------------------------------- loading */
  function load() {
    var c = client();
    if (!c || busy) return;
    busy = true;
    var now = new Date();
    var since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7 * 9 - 7);
    c.auth.getSession().then(function (r) {
      if (!r || !r.data || !r.data.session) return null;
      return Promise.all([
        c.from("budgets").select("id, category, amount, spent").then(function (x) { if (x.error) throw x.error; return x.data || []; }),
        c.from("payments").select("amount, category, paid_at").gte("paid_at", since.toISOString()).order("paid_at", { ascending: false }).limit(3000)
          .then(function (x) { return x.error ? null : x.data || []; }, function () { return null; }),
        c.from("repeats").select("id, name, amount, category, budget_id, day_of_month, mode, active, last_month").eq("active", true).order("day_of_month")
          .then(function (x) { return x.error ? null : x.data || []; }, function () { return null; }),
        c.from("bills").select("id, bill_name, amount, due_date").not("due_date", "is", null).order("due_date").limit(100)
          .then(function (x) { return x.error ? [] : x.data || []; }, function () { return []; })
      ]);
    }).then(function (a) {
      busy = false;
      if (!a) return;
      state.repeats = a[2] || [];
      state.bills = a[3] || [];
      renderSafe(a[0], a[2] || [], a[1] || [], now);
      renderWeek(a[1], now);
      renderSoon(now, a[2] !== null);
    }).catch(function () {
      busy = false;
      $("safeValue").textContent = "\u2014";
      $("safeNote").textContent = navigator.onLine === false ? "You are offline. This fills in once you are back." : "Could not load this right now.";
      $("weekTotal").textContent = "\u2014"; $("weekCompare").textContent = "";
      $("soonList").innerHTML = "";
    });
  }

  /* ---------------------------------------------------------------- safe to spend today */
  function renderSafe(budgets, repeats, payments, now) {
    var s = L.safeToSpend(budgets, repeats, now);
    if (PW.sendWidget) PW.sendWidget(s);                       // the phone app's home-screen widget (pw-everyday.js)
    var value = $("safeValue"), note = $("safeNote"), card = value.closest(".safe-card");
    card.classList.remove("is-over", "is-tight");
    $("safeMove").hidden = true;
    if (!s.hasBudget) {
      value.textContent = money(0);
      note.innerHTML = 'Plan your budget first, and this shows what you can spend each day. <a href="detail.html">Plan your budget</a>';
      $("dayStrip").innerHTML = ""; $("dayLegend").hidden = true;
      return;
    }
    value.textContent = money(s.perDay);
    var bits = [];
    var still = s.upcomingCount === 1 ? "a repeating payment" : s.upcomingCount + " repeating payments";
    if (s.free <= 0) {
      card.classList.add("is-over");
      if (s.left < 0) bits.push("You have spent " + money(-s.left) + " more than this month's budget.");
      else bits.push("What is left (" + money(s.left) + ") is " + (s.left < s.upcoming ? "less than " : "") + "the " + money(s.upcoming) +
                     " kept aside for " + still + " still to come. Move money between categories, or spend less until next month.");
      $("safeMove").hidden = false;
    } else {
      bits.push("a day for the " + (s.daysLeft === 1 ? "last day" : s.daysLeft + " days left") + " this month, " + money(s.free) + " in all.");
      if (s.perDay < s.planned / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() * 0.5) card.classList.add("is-tight");
    }
    if (s.upcoming > 0 && s.free > 0) bits.push(money(s.upcoming) + " is kept aside for " + still + " still to come.");
    note.textContent = bits.join(" ");
    drawDays(payments, s, now);
  }
  /* Each bar is a day of this month: what was spent on the days so far, and the safe amount for each day ahead. */
  function drawDays(payments, s, now) {
    var strip = $("dayStrip");
    var last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var today = now.getDate();
    var spent = {};
    var monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    (payments || []).forEach(function (p) {
      var d = new Date(p.paid_at);
      if (d < monthStart || d > now || !L.isSpendCategory(p.category)) return;
      spent[d.getDate()] = (spent[d.getDate()] || 0) + Number(p.amount || 0);
    });
    var max = s.perDay;
    for (var k in spent) if (spent[k] > max) max = spent[k];
    if (!(max > 0)) max = 1;
    var html = "";
    for (var d = 1; d <= last; d++) {
      var past = d < today, isToday = d === today;
      var v = past ? (spent[d] || 0) : s.perDay;
      if (isToday) v = Math.max(spent[d] || 0, s.perDay);
      var h = Math.max(4, Math.round(Math.min(1, v / max) * 100));
      var over = past && s.perDay > 0 && (spent[d] || 0) > s.perDay * 1.5;
      html += '<span class="day' + (past ? " is-past" : " is-ahead") + (isToday ? " is-today" : "") + (over ? " is-big" : "") +
              '" style="--h:' + h + '%;--i:' + (d - 1) + '"></span>';
    }
    strip.innerHTML = html;
    $("dayLegend").hidden = false;
    if (!reduce) { strip.classList.remove("is-in"); void strip.offsetWidth; strip.classList.add("is-in"); }
    else strip.classList.add("is-in");
  }

  /* ---------------------------------------------------------------- this week */
  function renderWeek(payments, now) {
    var total = $("weekTotal"), cmp = $("weekCompare"), list = $("weekMovers");
    if (payments === null) {
      total.textContent = "\u2014";
      cmp.textContent = "This needs the latest database update.";
      list.innerHTML = "";
      return;
    }
    var w = L.weekSummary(payments, now);
    total.textContent = money(w.thisWeek.total);
    $("weekSub").textContent = "Since Monday, " + w.start.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    if (!w.usual) {
      cmp.textContent = "After two full weeks of entries, this compares each week with a usual one.";
      list.innerHTML = "";
      return;
    }
    var dayWord = now.toLocaleDateString("en-GB", { weekday: "long" });
    if (Math.abs(w.diff) < Math.max(1, w.usual.total * 0.05)) cmp.textContent = "About the same as a usual week by " + dayWord + ".";
    else cmp.innerHTML = '<strong class="' + (w.diff > 0 ? "up" : "down") + '">' + esc(money(Math.abs(w.diff))) + (w.diff > 0 ? " more" : " less") +
      "</strong> than a usual week by " + esc(dayWord) + " (" + esc(money(w.usual.total)) + ").";
    list.innerHTML = w.movers.map(function (m) {
      var up = m.diff > 0;
      return '<li class="' + (up ? "up" : "down") + '"><i class="fas ' + (up ? "fa-arrow-trend-up" : "fa-arrow-trend-down") + '" aria-hidden="true"></i>' +
        "<span><strong>" + esc(m.category) + "</strong> " + esc(money(Math.abs(m.diff))) + (up ? " higher" : " lower") + " than usual</span></li>";
    }).join("");
  }

  /* ---------------------------------------------------------------- coming up */
  function renderSoon(now, hasRepeats) {
    var list = $("soonList"), items = [];
    var horizon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
    var cur = thisMonthKey(now);
    state.repeats.forEach(function (r) {
      var done = r.last_month && String(r.last_month).slice(0, 10) >= cur;
      if (done) return;
      var due = dueDate(r, now);
      var today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (due > horizon) return;
      items.push({ kind: "repeat", r: r, when: due, overdue: due < today0 });
    });
    state.bills.forEach(function (b) {
      var due = new Date(b.due_date + "T00:00:00");
      var today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (due > horizon || due < new Date(today0.getTime() - 7 * 86400000)) return;
      items.push({ kind: "bill", b: b, when: due, overdue: due < today0 });
    });
    items.sort(function (a, b) { return a.when - b.when; });
    $("soonIcs").hidden = !(state.repeats.length || state.bills.length);
    if (!items.length) {
      list.innerHTML = '<li class="soon-empty"><p>Nothing due in the next 10 days.</p>' +
        (hasRepeats ? '<a class="link small" href="repeat.html#add">Add rent, a SIP or a subscription so PennyWise remembers it</a>' : "") + "</li>";
      return;
    }
    list.innerHTML = items.slice(0, 6).map(function (it, i) {
      if (it.kind === "bill") {
        return '<li class="soon-item" style="--i:' + i + '"><span class="soon-icon is-bill" aria-hidden="true"><i class="fas fa-file-invoice"></i></span>' +
          '<span class="soon-main"><a href="recharge.html">' + esc(it.b.bill_name || "Bill") + "</a><span class=\"soon-when" + (it.overdue ? " is-late" : "") + '">' +
          esc(money(it.b.amount)) + " \u00b7 " + (it.overdue ? "was due " : "due ") + esc(dayName(it.when, now)) + "</span></span></li>";
      }
      var r = it.r;
      var auto = r.mode === "auto";
      var whenText = auto ? "added " + dayName(it.when, now) + " by itself" : (it.overdue ? "was due " : "due ") + dayName(it.when, now);
      var actions = auto ? "" :
        '<span class="soon-actions"><button type="button" class="btn btn-primary btn-sm" data-add="' + esc(r.id) + '">Add</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-skip="' + esc(r.id) + '" aria-label="Skip ' + esc(r.name) + ' this month">Skip</button></span>';
      return '<li class="soon-item" style="--i:' + i + '"><span class="soon-icon" aria-hidden="true"><i class="fas fa-repeat"></i></span>' +
        '<span class="soon-main"><a href="repeat.html">' + esc(r.name) + "</a><span class=\"soon-when" + (it.overdue ? " is-late" : "") + '">' +
        esc(money(r.amount)) + " \u00b7 " + esc(whenText) + "</span></span>" + actions + "</li>";
    }).join("");
  }

  $("soonList").addEventListener("click", function (e) {
    var add = e.target.closest("[data-add]"), skip = e.target.closest("[data-skip]");
    var btn = add || skip, c = client();
    if (!btn || !c) return;
    var id = btn.getAttribute(add ? "data-add" : "data-skip");
    var r = state.repeats.filter(function (x) { return x.id === id; })[0];
    PW.setLoading(btn, true);
    c.rpc(add ? "pw_repeat_now" : "pw_repeat_skip", { p_repeat: id }).then(function (res) {
      PW.setLoading(btn, false);
      if (res.error) { PW.toastError(res.error.message || "That did not work. Try again."); return; }
      if (add) {
        PW.toastSuccess((r ? r.name + ": " + money(r.amount) : "It") + " added to your spending.");
        window.dispatchEvent(new CustomEvent("pw:payment", { detail: { repeat: id } }));
      } else {
        PW.toast((r ? r.name : "It") + " is skipped this month. It comes back next month.", "info");
        load();
      }
    }, function () { PW.setLoading(btn, false); PW.toastError("You seem to be offline. Try again when you are back."); });
  });

  $("soonIcs").addEventListener("click", function () {
    var now = new Date(), events = [];
    state.repeats.forEach(function (r) {
      var due = dueDate(r, now);
      events.push({ uid: "repeat-" + r.id, title: r.name + " " + money(r.amount), date: due, monthlyDay: r.day_of_month,
                    notes: r.mode === "auto" ? "PennyWise adds this to your spending by itself." : "Open PennyWise to add it to your spending." });
    });
    state.bills.forEach(function (b) {
      events.push({ uid: "bill-" + b.id, title: (b.bill_name || "Bill") + " " + money(b.amount), date: new Date(b.due_date + "T00:00:00"), notes: "Bill due (PennyWise)" });
    });
    var text = L.buildIcs(events, now);
    PW.saveFile(new Blob([text], { type: "text/calendar;charset=utf-8" }), "pennywise-reminders.ics");
    PW.toast("Open the file to add the reminders to your calendar. Each one reminds you the day before and on the day.", "info", 6000);
  });

  window.addEventListener("pw:payment", function () {
    load();
    if (typeof window.loadDashboardData === "function") window.loadDashboardData();
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && Date.now() - (load.at || 0) > 60000) { load.at = Date.now(); load(); } });

  function start() { load.at = Date.now(); load(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
