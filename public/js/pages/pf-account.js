/* pf.html, "Account and privacy": log-in email, password, download my data, delete my account.
   Uses the page's Supabase client (var supabase, made in pf.js, which loads first). */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var currentUser = null;

  function show(el, text, kind) {
    el.textContent = text;
    el.style.display = text ? "" : "none";
    el.className = "form-message" + (text ? " notice " + (kind === "error" ? "is-danger" : kind === "info" ? "is-accent" : "is-good") : "");
  }

  // Accounts made before December 2026 have a made-up "<username>@gmail.com" address (see Login.js).
  function isLegacy(user, username) {
    if (!user || !user.email || !username) return false;
    var made = new Date(user.created_at || 0).getTime();
    return made < Date.UTC(2026, 11, 20) && user.email.toLowerCase() === String(username).toLowerCase() + "@gmail.com";
  }

  async function load() {
    var res = await supabase.auth.getUser();
    var user = res && res.data ? res.data.user : null;
    if (!user) return;          // pf.js already sends the visitor to log in
    currentUser = user;
    var prof = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
    var username = prof && prof.data ? prof.data.username : null;
    var legacy = isLegacy(user, username);
    $("legacyNotice").hidden = !legacy;
    $("newEmail").value = legacy ? "" : (user.email || "");
    $("pwAccount").value = user.email || "";
    if (user.new_email) {
      show($("emailMessage"), "Waiting for you to confirm " + user.new_email + ": open the link we sent there.", "info");
    }
  }

  /* ------------------------------------------------------------ email */
  $("emailForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var input = $("newEmail");
    if (!PW.validateControl(input)) return;
    var email = input.value.trim().toLowerCase();
    if (currentUser && currentUser.email && email === currentUser.email.toLowerCase()) {
      show($("emailMessage"), "That is already your log-in email.", "info");
      return;
    }
    var btn = $("emailBtn");
    PW.setLoading(btn, true);
    var res = await supabase.auth.updateUser({ email: email }, { emailRedirectTo: new URL("pf.html", PW.linkBase()).href });
    PW.setLoading(btn, false);
    if (res.error) {
      var t = res.error.message || "";
      var msg = /already been registered|already registered|already exists/i.test(t)
        ? "That email already belongs to another PennyWise account."
        : /rate limit|too many|security purposes/i.test(t)
          ? "Too many tries just now. Wait a while and try again."
          : /not authorized|not allowed/i.test(t)
            ? "Email changes need the site's email service, which is not switched on yet. Write to pennywisecorps@gmail.com."
            : /is invalid/i.test(t)
              // Supabase checks that mail can be delivered (to the new address, and to the old one too)
              ? "Mail cannot be delivered to " + ((t.match(/"([^"]+)"/) || [])[1] || "that address") + ", so nothing was changed. Check the address for typos, or write to pennywisecorps@gmail.com."
              : (t || "Could not change the email. Try again.");
      show($("emailMessage"), msg, "error");
      PW.toastError(msg);
      return;
    }
    var user = res.data && res.data.user;
    if (user && user.email && user.email.toLowerCase() === email) {
      currentUser = user;
      $("legacyNotice").hidden = true;
      $("pwAccount").value = user.email;
      PW.setDone(btn, "Saved", 3000);
      show($("emailMessage"), "Saved. From now on you log in with " + email + ".", "success");
    } else {
      show($("emailMessage"), "Almost done: we sent a link to " + email + ". Your log-in email changes once you open it.", "info");
    }
  });

  /* ------------------------------------------------------------ password */
  $("passwordForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var p1 = $("newPassword"), p2 = $("newPassword2");
    if (!PW.validateControl(p1) || !PW.validateControl(p2)) return;
    var pw = p1.value;
    if (pw.length < 8 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) {
      show($("passwordMessage"), "Password needs at least 8 characters, upper and lower case letters, and a number.", "error");
      p1.focus();
      return;
    }
    if (pw !== p2.value) {
      show($("passwordMessage"), "The two passwords are not the same.", "error");
      p2.focus();
      return;
    }
    var btn = $("passwordBtn");
    PW.setLoading(btn, true);
    var res = await supabase.auth.updateUser({ password: pw });
    PW.setLoading(btn, false);
    if (res.error) {
      var t = res.error.message || "";
      // Supabase's "Secure password change": a log-in older than a day must be repeated first.
      if (res.error.code === "reauthentication_needed" || /reauthenticat/i.test(t)) {
        var box = $("passwordMessage");
        show(box, "For your safety, log in again before changing the password. You come straight back here.", "error");
        var again = document.createElement("button");
        again.type = "button"; again.className = "btn btn-outline btn-sm"; again.style.marginTop = "10px"; again.style.display = "flex";
        again.innerHTML = '<i class="fas fa-right-to-bracket" aria-hidden="true"></i>Log in again';
        again.addEventListener("click", async function () {
          PW.setLoading(again, true);
          try { await supabase.auth.signOut({ scope: "local" }); } catch (e2) { /* go to log-in anyway */ }
          window.location.hash = "passwordTitle";
          PW.toLogin();
        });
        box.appendChild(again);
        return;
      }
      var msg = /different from the old/i.test(t) ? "That is your current password. Pick a new one."
        : (t || "Could not change the password. Try again.");
      show($("passwordMessage"), msg, "error");
      PW.toastError(msg);
      return;
    }
    p1.value = ""; p2.value = "";
    PW.setDone(btn, "Changed", 3000);
    show($("passwordMessage"), "Password changed. Use the new one next time you log in.", "success");
  });

  /* ------------------------------------------------------------ download my data */
  var TABLES = ["budgets", "MonthlySummaries", "wishes", "aspirations", "bills", "payments", "category_rules", "repeats", "household_members", "shared_spends"];
  var ORDER = { category_rules: ["updated_at", "kind", "key"], household_members: ["joined_at", "household_id"] };   // others: created_at, then id
  var PAGE = 1000;   // the database hands out at most 1000 rows at a time
  async function allRows(table) {
    var rows = [], from = 0, order = ORDER[table] || ["created_at", "id"];
    for (;;) {
      var q = supabase.from(table).select("*").eq("user_id", currentUser.id);
      order.forEach(function (c) { q = q.order(c, { ascending: true }); });
      var r = await q.range(from, from + PAGE - 1);
      if (r.error) return { error: r.error };
      rows = rows.concat(r.data || []);
      if (!r.data || r.data.length < PAGE) return { data: rows };
      from += PAGE;
    }
  }
  // Tables added after launch (payments, remembered categories, repeating payments, shared budgets) may not exist yet in an older database.
  var LATER = { payments: true, category_rules: true, repeats: true, household_members: true, shared_spends: true };
  function tableMissing(e) {
    return !!e && (e.code === "PGRST205" || e.code === "42P01" || /could not find the table|does not exist/i.test(e.message || ""));
  }
  $("exportBtn").addEventListener("click", async function () {
    var btn = $("exportBtn");
    if (!currentUser) { PW.toLogin(); return; }
    PW.setLoading(btn, true);
    try {
      var out = {
        exported_at: new Date().toISOString(),
        about: "Everything PennyWise stores for this account. Amounts are in the currency in profile.currency (rupees if it is not there). household_members and shared_spends are your own rows in shared budgets; shared_budgets lists the shared budgets you are in.",
        account: { id: currentUser.id, email: currentUser.email, created_at: currentUser.created_at, last_sign_in_at: currentUser.last_sign_in_at }
      };
      var prof = await supabase.from("profiles").select("*").eq("id", currentUser.id).maybeSingle();
      if (prof.error) throw prof.error;
      out.profile = prof.data || null;
      for (var i = 0; i < TABLES.length; i++) {
        var r = await allRows(TABLES[i]);
        if (r.error && LATER[TABLES[i]] && tableMissing(r.error)) { out[TABLES[i]] = []; continue; }
        if (r.error) throw r.error;
        out[TABLES[i]] = r.data || [];
      }
      var houses = await supabase.rpc("pw_my_households");
      out.shared_budgets = houses.error ? [] : houses.data || [];
      var blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
      var name = "pennywise-data-" + (function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })(new Date()) + ".json"; // today's date where the person is, not in UTC
    } catch (err) {
      PW.setLoading(btn, false);
      PW.toastError("Could not gather your data: " + (err.message || err) + ". Try again.");
      return;
    }
    try {
      var saved = await PW.saveFile(blob, name);
      PW.setDone(btn, saved.how === "shared" ? "Ready" : "Downloaded", 3000);
      if (saved.how === "downloads") PW.toast("Saved to your phone's Downloads folder as " + name + ".", "success", 4500);
    } catch (err) {
      PW.setLoading(btn, false);
      if (!err || !err.cancelled) PW.toastError(err && err.message ? err.message : "Could not save the file. Try again.");
    }
  });

  /* ------------------------------------------------------------ delete my account */
  var agree = $("deleteAgree"), del = $("deleteBtn");
  agree.addEventListener("change", function () { del.disabled = !agree.checked; });
  // pw-craft.js turns [data-hold] into "press and hold": this click only arrives after a full hold.
  del.addEventListener("click", async function () {
    if (!agree.checked || del.disabled) return;
    PW.setLoading(del, true);
    var res = await supabase.rpc("delete_my_account");
    if (res.error) {
      PW.setLoading(del, false);
      var t = res.error.message || "";
      var msg = /could not find the function|does not exist|schema cache/i.test(t)
        ? "Account deletion is not set up on the server yet. Write to pennywisecorps@gmail.com and we will delete it for you."
        : "Could not delete the account: " + t;
      show($("deleteMessage"), msg, "error");
      PW.toastError(msg);
      return;
    }
    PW._loggingOut = true;     // no "log in again" box for this sign-out
    try {                      // kept through log-outs, but not after deleting the account: group plans (Split page) and
                               // the "Not a repeat" codes (Repeating payments)
      var gone = (await supabase.auth.getSession()).data.session;
      if (gone && gone.user) { localStorage.removeItem("pennywise_splits_" + gone.user.id); localStorage.removeItem("pennywise_repeat_no_" + gone.user.id); localStorage.removeItem("pennywise_cash_hide_" + gone.user.id);
        Object.keys(localStorage).forEach(function (k) { if (k.indexOf("pennywise_year_hide_" + gone.user.id + "_") === 0) localStorage.removeItem(k); }); }
    } catch (e) { /* storage blocked */ }
    try { await supabase.auth.signOut({ scope: "local" }); } catch (e) { /* the account is gone anyway */ }
    PW.clearPrivateData();
    try { localStorage.removeItem("pw_forget_on_close"); localStorage.removeItem("pennywise_had_login"); sessionStorage.clear(); } catch (e) { /* ignore */ }
    window.location.replace("Login.html?deleted=1");
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
