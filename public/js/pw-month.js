/* PennyWise: a fresh start each month.
   When a new month has begun, the server saves the month that ended to Monthly review and sets every
   category's spending back to zero (pw_start_month). It also remembers this device's time zone, so "a new
   month" means midnight on the 1st where the person lives. If that just happened, the page was showing the
   old month's numbers, so it reloads once to show the new month.
   Load this after the page's own script (which makes the logged-in Supabase client). */
(function (w) {
  "use strict";
  function monthNow() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1); }

  function run() {
    var client = w.supabase;
    if (!client || typeof client.rpc !== "function" || !client.auth) return;
    client.auth.getSession().then(function (r) {
      if (!r || !r.data || !r.data.session) return null;
      var tz = null;
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { tz = null; }
      return client.rpc("pw_start_month", { p_time_zone: tz }).then(function (res) {
        if (!res || res.error || res.data !== true) return;   // nothing to do (or an older database without it)
        var key = "pw_month_shown";
        try {
          if (sessionStorage.getItem(key) === monthNow()) return;
          sessionStorage.setItem(key, monthNow());
        } catch (e) { return; }
        w.location.reload();
      });
    }).catch(function () { /* offline: the server also starts the month on the next change, and every hour */ });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})(window);
