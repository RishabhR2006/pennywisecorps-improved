/* PennyWise extension popup.
   Talks only to the PennyWise database (Supabase), with the same rules as the website: an account can read and
   change only its own rows. The log-in is kept in this extension's own storage on this device. Nothing about the
   pages you browse is read or sent anywhere. Page text is set with textContent only, never as HTML. */
(function () {
  "use strict";

  var CFG = window.PW_EXT;
  var APP = CFG.APP_URL.replace(/\/+$/, "");
  var client = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: {
      storage: window.localStorage,     // this extension's own storage, separate from every website
      storageKey: "pennywise-extension-auth",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  });

  var $ = function (id) { return document.getElementById(id); };
  var budgets = [];

  /* ------------------------------------------------------------ helpers */
  function money(v) {
    var n = Number(v);
    if (!isFinite(n)) n = 0;
    return "\u20B9" + Math.round(n).toLocaleString("en-IN");
  }
  // Exact amount, for confirming what was just saved (250.5 -> "\u20B9250.5").
  function moneyExact(v) {
    return "\u20B9" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function msg(el, text, kind) {
    el.textContent = text || "";
    el.className = "msg" + (kind ? " is-" + kind : "");
  }
  function show(view) {
    ["viewLoading", "viewSignin", "viewMain"].forEach(function (id) { $(id).hidden = id !== view; });
  }
  function busy(btn, on, label) {
    btn.disabled = !!on;
    if (label) btn.textContent = label;
  }
  // Same rule as the website's log-in page: a name without "@" is an account made before real emails.
  function emailFromInput(v) {
    v = v.trim().toLowerCase();
    return v.indexOf("@") === -1 ? v + "@gmail.com" : v;
  }
  // Days from today to a "YYYY-MM-DD" date, in this computer's time zone (as on the Bills page).
  function daysUntil(dateStr) {
    var due = new Date(String(dateStr) + "T00:00:00");
    if (isNaN(due.getTime())) return null;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((due - today) / 86400000);
  }

  /* ------------------------------------------------------------ links to the website */
  function link(id, path) { $(id).href = APP + "/" + path; }
  link("openApp", "dashboard.html");
  link("signupLink", "SignUp.html");
  link("forgotLink", "reset.html");
  link("billsLink", "recharge.html");
  link("privacyLink", "privacy.html");

  /* ------------------------------------------------------------ log in / out */
  $("signinForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var who = $("email").value.trim();
    var pw = $("password").value;
    if (!who || !pw) { msg($("signinMsg"), "Enter your email and password.", "error"); return; }
    busy($("signinBtn"), true, "Logging in\u2026");
    msg($("signinMsg"), "");
    var res = await client.auth.signInWithPassword({ email: emailFromInput(who), password: pw });
    busy($("signinBtn"), false, "Log in");
    if (res.error) {
      var t = res.error.message || "";
      msg($("signinMsg"), /invalid login credentials/i.test(t) ? "Wrong email or password."
        : /email not confirmed/i.test(t) ? "Confirm your email first: open the link we sent when you signed up."
        : /rate limit|too many/i.test(t) ? "Too many tries. Wait a few minutes and try again."
        : /fetch|network/i.test(t) ? "Could not reach PennyWise. Check your internet connection."
        : (t || "Could not log in."), "error");
      return;
    }
    $("password").value = "";
    loadMain();
  });

  $("logoutBtn").addEventListener("click", async function () {
    try { await client.auth.signOut(); } catch (e) { /* clear locally anyway */ }
    try { localStorage.clear(); } catch (e) { /* ignore */ }
    budgets = [];
    show("viewSignin");
  });

  /* ------------------------------------------------------------ the logged-in view */
  async function loadMain() {
    var u = await client.auth.getUser();
    var user = u && u.data ? u.data.user : null;
    if (!user) { show("viewSignin"); return; }

    var results = await Promise.all([
      client.from("profiles").select("first_name").eq("id", user.id).maybeSingle(),
      client.from("budgets").select("id, category, amount, spent").eq("user_id", user.id).order("created_at", { ascending: true }),
      client.from("bills").select("bill_name, amount, due_date").eq("user_id", user.id).order("due_date", { ascending: true })
    ]);
    var failed = results.filter(function (r) { return r.error; })[0];
    if (failed) {
      show("viewMain");
      $("hello").textContent = "Could not load your data. Close and open this window to try again.";
      return;
    }

    var name = results[0].data && results[0].data.first_name;
    $("hello").textContent = name ? "Hi, " + name : "Hi";
    budgets = (results[1].data || []).map(function (b) {
      return { id: b.id, category: b.category, amount: Number(b.amount) || 0, spent: Number(b.spent) || 0 };
    });
    renderMonth();
    renderCategories();
    renderBills(results[2].data || []);
    show("viewMain");
  }

  // Same sums as the website's overview: the "Goal Savings" row is savings, not spending.
  function renderMonth() {
    var total = 0, spent = 0, goal = null;
    budgets.forEach(function (b) { total += b.amount; spent += b.spent; if (b.category === "Goal Savings") goal = b; });
    var expenseBudget = total - (goal ? goal.amount : 0);
    var expenseSpent = Math.max(0, spent - (goal ? goal.spent : 0));
    var left = expenseBudget - expenseSpent;
    var now = new Date();
    var daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
    var card = document.querySelector(".month");

    card.classList.toggle("is-over", left < 0);
    $("leftLabel").textContent = left < 0 ? "Over budget by" : "Left to spend";
    $("leftValue").textContent = money(Math.abs(left));
    var pct = expenseBudget > 0 ? Math.min(100, Math.round(expenseSpent / expenseBudget * 100)) : 0;
    $("meterFill").style.width = pct + "%";
    $("monthNote").textContent = expenseBudget
      ? money(expenseSpent) + " spent of " + money(expenseBudget) + " \u00B7 " + daysLeft + (daysLeft === 1 ? " day" : " days") + " left this month"
      : "No budget yet. Plan one on the website and it shows here.";
  }

  function renderCategories() {
    var sel = $("category");
    var keep = sel.value;
    sel.textContent = "";
    if (!budgets.length) {
      var o = document.createElement("option");
      o.value = ""; o.textContent = "No categories yet";
      sel.appendChild(o);
      sel.disabled = true; $("amount").disabled = true; $("addBtn").disabled = true;
      msg($("addMsg"), "Make a budget plan on the website first, then note spending here.");
      return;
    }
    sel.disabled = false; $("amount").disabled = false; $("addBtn").disabled = false;
    budgets.forEach(function (b) {
      var o = document.createElement("option");
      o.value = b.id;
      o.textContent = b.category;
      sel.appendChild(o);
    });
    if (keep && budgets.some(function (b) { return b.id === keep; })) sel.value = keep;
  }

  function renderBills(bills) {
    var list = $("billsList");
    list.textContent = "";
    var soon = bills.map(function (b) { return { b: b, d: daysUntil(b.due_date) }; })
      .filter(function (x) { return x.d !== null && x.d <= 7; })
      .slice(0, 4);
    if (!soon.length) {
      var li = document.createElement("li");
      li.className = "empty";
      li.textContent = bills.length ? "Nothing due in the next 7 days." : "No bills yet. Add them on the website.";
      list.appendChild(li);
      return;
    }
    soon.forEach(function (x) {
      var li = document.createElement("li");
      var n = document.createElement("span"); n.className = "name"; n.textContent = x.b.bill_name;
      var a = document.createElement("span"); a.className = "amt"; a.textContent = money(x.b.amount);
      var w = document.createElement("span");
      w.className = "when" + (x.d < 0 ? " is-over" : x.d <= 2 ? " is-soon" : "");
      w.textContent = x.d < 0 ? "Overdue by " + (-x.d) + (x.d === -1 ? " day" : " days")
        : x.d === 0 ? "Due today" : x.d === 1 ? "Due tomorrow" : "Due in " + x.d + " days";
      li.appendChild(n); li.appendChild(a); li.appendChild(w);
      list.appendChild(li);
    });
  }

  /* ------------------------------------------------------------ note spending */
  $("addForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var id = $("category").value;
    var amt = parseFloat($("amount").value);
    if (!id) return;
    if (!isFinite(amt) || amt <= 0) { msg($("addMsg"), "Enter an amount greater than zero.", "error"); $("amount").focus(); return; }
    amt = Math.round(amt * 100) / 100;
    busy($("addBtn"), true);
    msg($("addMsg"), "");
    // Read the latest figure first, so spending noted on the website a moment ago is not lost.
    var cur = await client.from("budgets").select("spent, category").eq("id", id).maybeSingle();
    if (cur.error || !cur.data) {
      busy($("addBtn"), false);
      msg($("addMsg"), "Could not save. " + (cur.error ? cur.error.message : "That category is gone; open the website."), "error");
      return;
    }
    var newSpent = Math.round(((Number(cur.data.spent) || 0) + amt) * 100) / 100;
    var up = await client.from("budgets").update({ spent: newSpent }).eq("id", id);
    busy($("addBtn"), false);
    if (up.error) { msg($("addMsg"), "Could not save: " + up.error.message, "error"); return; }
    budgets.forEach(function (b) { if (b.id === id) b.spent = newSpent; });
    $("amount").value = "";
    renderMonth();
    msg($("addMsg"), moneyExact(amt) + " added to " + cur.data.category + ".", "good");
  });

  /* ------------------------------------------------------------ start */
  client.auth.getSession().then(function (r) {
    if (r && r.data && r.data.session) loadMain();
    else { show("viewSignin"); setTimeout(function () { $("email").focus(); }, 30); }
  }).catch(function () { show("viewSignin"); });
})();
