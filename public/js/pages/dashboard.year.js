/* dashboard.html: from 15 December to the end of January, a note that the year in review is ready (year.html), when
   there is something to look back on: a finished month that year, or at least 10 payments. The x hides it for that year (pennywise_year_hide_<account id>_<year>: kept after
   log-out, as it says nothing about the money; removed when the account is deleted). */
(function () {
  "use strict";
  var box = document.getElementById("yearInvite");
  if (!box) return;
  function $(id) { return document.getElementById(id); }
  var now = new Date();
  var year = now.getMonth() === 0 ? now.getFullYear() - 1 : (now.getMonth() === 11 && now.getDate() >= 15 ? now.getFullYear() : null);
  var c = window.supabase && window.supabase.auth ? window.supabase : null;
  if (!year || !c) return;
  c.auth.getSession().then(function (r) {
    var s = r && r.data && r.data.session;
    if (!s) return null;
    var key = "pennywise_year_hide_" + s.user.id + "_" + year;
    try { if (localStorage.getItem(key) === "1") return null; } catch (e) { /* storage off: show it */ }
    var start = new Date(year, 0, 1).toISOString(), end = new Date(year + 1, 0, 1).toISOString();
    var asks = [
      // in December the month in progress is not a finished month (Monthly review saves a record of it as it goes)
      c.from("MonthlySummaries").select("id").gte("month_year", year + "-01-01").lte("month_year", year + (year === now.getFullYear() ? "-11-01" : "-12-01")).limit(1),
      c.from("payments").select("id").gte("paid_at", start).lt("paid_at", end).limit(10)
    ];
    return Promise.all(asks).then(function (a) {
      var got = a.map(function (x) { return x && !x.error && x.data ? x.data.length : 0; });
      var any = got[0] >= 1 || got[1] >= 10;
      if (!any) return;
      $("yearInviteYear").textContent = String(year);
      box.hidden = false;
      $("yearInviteHide").addEventListener("click", function () {
        try { localStorage.setItem(key, "1"); } catch (e) { /* storage off: hidden until the page is opened again */ }
        var next = $("todayRow") && $("todayRow").querySelector("a[href], button:not([disabled])");
        box.hidden = true;
        if (next) next.focus({ preventScroll: true });
        if (PW.toastInfo) PW.toastInfo("Hidden. Your year in review is always on the Monthly review page, under Year.");
      });
    });
  }).catch(function () { /* offline: no note */ });
})();
