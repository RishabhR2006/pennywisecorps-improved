/* dashboard.html: "Heads-up", the categories to keep an eye on this month (PWLogic.categoryAlerts): over budget,
   80% used early in the month, or running out before the month ends at the pace so far. Each row can be hidden
   for the rest of the month (pw_alerts_hidden_<account id>, cleared at log-out); it comes back if it gets worse
   (from "running out" or "80% used" to "over"). The phone app's mid-month check (pw-everyday.js) uses the same rules.
   Reloads when something is added (pw:payment). dashboard.html#alerts (from that notification) scrolls to it. */
(function () {
  "use strict";
  var L = window.PWLogic;
  if (!L || !L.categoryAlerts || !document.getElementById("alertsCard")) return;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n) { return PW.money(n, Number(n) % 1 ? 2 : 0); }
  function day(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); }
  function client() { return window.supabase && window.supabase.auth ? window.supabase : null; }
  var ICON = { over: "fa-triangle-exclamation", high: "fa-gauge-high", pace: "fa-hourglass-half" };
  var state = { user: null, alerts: [], busy: false, again: false };

  function monthKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
  function hideKey() { return "pw_alerts_hidden_" + state.user.id; }
  function hidden() {
    try {
      var h = JSON.parse(localStorage.getItem(hideKey()) || "null");
      return h && h.m === monthKey(new Date()) && Array.isArray(h.k) ? h.k : [];
    } catch (e) { return []; }
  }
  function hide(key) {
    var k = hidden().concat([key]).slice(-60);
    try { localStorage.setItem(hideKey(), JSON.stringify({ m: monthKey(new Date()), k: k })); } catch (e) { /* storage off */ }
  }

  function load() {
    var c = client();
    if (!c) return;
    if (state.busy) { state.again = true; return; }
    state.busy = true;
    var now = new Date(), first = new Date(now.getFullYear(), now.getMonth(), 1);
    c.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      if (!s) return null;
      state.user = s.user;
      var safe = function (q) { return q.then(function (res) { return res.error ? [] : res.data || []; }, function () { return []; }); };
      return Promise.all([
        c.from("budgets").select("id, category, amount, spent"),
        safe(c.from("repeats").select("budget_id, category, amount, active")),
        safe(c.from("payments").select("budget_id, client_ref").gte("paid_at", first.toISOString()).limit(3000))
      ]).then(function (a) {
        if (a[0].error) return;                        // keep what is shown
        state.alerts = L.categoryAlerts(a[0].data || [], a[1], a[2], new Date());
        render();
      });
    }).catch(function () { /* offline: keep what is shown */ }).then(function () {
      state.busy = false;
      if (state.again) { state.again = false; load(); }
    });
  }

  function render() {
    var off = hidden();
    var list = state.alerts.filter(function (a) { return off.indexOf(a.id + "|" + a.level) < 0; });
    var card = $("alertsCard");
    card.hidden = !list.length;
    if (!list.length) return;
    var now = new Date(), lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var through = Math.min(100, now.getDate() / lastDay * 100);
    var shown = list.slice(0, 4);
    $("alertsSub").textContent = list.length === 1 ? "One category to keep an eye on this month"
      : list.length + " categories to keep an eye on this month" + (list.length > shown.length ? " (the " + shown.length + " that matter most)" : "");
    $("alertList").innerHTML = shown.map(function (a) {
      var t = L.alertText(a, money, day);
      var pct = Math.min(100, a.used * 100);
      return '<li class="alert-row is-' + a.level + '">' +
        '<span class="alert-ico" aria-hidden="true"><i class="fas ' + ICON[a.level] + '"></i></span>' +
        '<span class="alert-text"><span class="alert-title">' + esc(t.title) + '</span><span class="alert-line">' + esc(t.line) + "</span></span>" +
        '<span class="alert-meter" role="img" aria-label="' + esc(Math.round(a.used * 100) + "% of the budget used, " + Math.round(through) + "% of the month gone") + '">' +
        '<span style="width:' + pct.toFixed(1) + '%"></span><i style="left:' + through.toFixed(1) + '%"></i></span>' +
        '<button type="button" class="icon-btn" data-hide="' + esc(a.id + "|" + a.level) + '" aria-label="Hide ' + esc(a.category) + ' for the rest of the month">' +
        '<i class="fas fa-xmark" aria-hidden="true"></i></button></li>';
    }).join("");
    fromHash();
  }

  $("alertList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-hide]");
    if (!b || !state.user) return;
    var at = [].indexOf.call($("alertList").children, b.closest("li"));
    hide(b.getAttribute("data-hide"));
    render();
    // the keyboard focus stays in the list (the row that took this one's place), or moves on to the next card
    var left = $("alertList").querySelectorAll("[data-hide]");
    var again = !$("alertsCard").hidden && left.length ? left[Math.min(at, left.length - 1)]
      : document.querySelector("#todayRow a:not([hidden]), #todayRow button:not([hidden])");
    if (again) again.focus();
    PW.toast("Hidden until the end of the month, unless it gets worse.", "info");
  });

  function fromHash() {
    if (location.hash !== "#alerts" || $("alertsCard").hidden) return;
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    var card = $("alertsCard");
    card.setAttribute("tabindex", "-1");
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    card.focus({ preventScroll: true });
  }

  window.addEventListener("hashchange", fromHash);         // already on the Overview (a notification tapped)
  window.addEventListener("pw:payment", load);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
