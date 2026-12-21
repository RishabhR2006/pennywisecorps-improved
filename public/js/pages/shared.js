/* shared.html: budgets shared with a household, flatmates or a trip (households, household_members,
   shared_categories, shared_spends). Everything goes through the pw_* functions in the database, which check that
   the person belongs to the budget; people in it see its spending and each other's chosen names, nothing else. */
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  "use strict";
  var L = window.PWLogic;
  var KEY = "pw_shared_last";
  var state = { user: null, houses: [], id: null, month: null, sum: null, budgets: [], editingCat: null, myName: "" };
  // The name boxes start with the person's first name, also after a form is cleared.
  function fillNames() { if (!$("myNameCreate").value) $("myNameCreate").value = state.myName; if (!$("myNameJoin").value) $("myNameJoin").value = state.myName; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function cur() { return state.sum && state.sum.household ? state.sum.household.currency : PW.currency(); }
  function money(n) { return PW.money(n, Number(n) % 1 ? 2 : 0, cur()); }
  function isOwner() { return state.sum && state.sum.me && state.sum.me.role === "owner"; }
  function missing(err) { return err && /pw_|households|schema cache|does not exist|function/i.test(err.message || ""); }
  function setErr(id, text) {
    var input = $(id), out = $(id + "-error");
    if (out) out.textContent = text || "";
    if (input) { input.classList.toggle("is-invalid", !!text); input.setAttribute("aria-invalid", text ? "true" : "false"); }
  }
  function monthName(m) { var d = new Date(m + "T00:00:00"); return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }
  function shiftMonth(m, k) { var d = new Date(m + "T00:00:00"); d.setMonth(d.getMonth() + k); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }
  function initials(n) { return String(n || "?").trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join("") || "?"; }

  /* ---------------------------------------------------------------- loading */
  async function loadHouses(pick) {
    var res = await supabase.rpc("pw_my_households");
    if (res.error) {
      if (missing(res.error)) { $("dbNotice").hidden = false; $("howSection").hidden = false; return; }
      PW.toastError("Could not load your shared budgets: " + res.error.message);
      return;
    }
    state.houses = res.data || [];
    var last = null;
    try { last = localStorage.getItem(KEY); } catch (e) { last = null; }
    var want = pick || state.id || last;
    state.id = state.houses.some(function (h) { return h.id === want; }) ? want : (state.houses[0] ? state.houses[0].id : null);
    renderSwitch();
    if (!state.id) { showStart(true); return; }
    showStart(false);
    state.month = null;
    await loadSummary();
  }
  async function loadSummary() {
    if (!state.id) return;
    try { localStorage.setItem(KEY, state.id); } catch (e) { /* ignore */ }
    var res = await supabase.rpc("pw_shared_summary", { p_household: state.id, p_month: state.month });
    if (res.error) {
      if (res.error.code === "42501" || /not in that shared budget/i.test(res.error.message || "")) { state.id = null; await loadHouses(); return; }
      PW.toastError("Could not load this shared budget: " + res.error.message);
      return;
    }
    state.sum = res.data;
    state.month = state.sum.month;
    render();
  }

  /* ---------------------------------------------------------------- switcher and start */
  function renderSwitch() {
    var box = $("houseSwitch");
    box.hidden = state.houses.length < 2;
    box.innerHTML = state.houses.map(function (h) {
      return '<button type="button" class="pw-chip" role="tab" aria-selected="' + (h.id === state.id) + '" aria-pressed="' + (h.id === state.id) + '" data-id="' + esc(h.id) + '">' +
        esc(h.name) + ' <span class="muted">\u00b7 ' + h.members + "</span></button>";
    }).join("");
    $("headActions").hidden = !state.houses.length;
  }
  $("houseSwitch").addEventListener("click", function (e) {
    var b = e.target.closest("[data-id]");
    if (!b || b.dataset.id === state.id) return;
    state.id = b.dataset.id; state.month = null;
    renderSwitch();
    loadSummary();
  });
  function showStart(on) {
    $("startBox").hidden = !on;
    $("houseView").hidden = on || !state.id;
    $("howSection").hidden = !on;
  }
  $("newHouseBtn").addEventListener("click", function () {
    var open = $("startBox").hidden;
    $("startBox").hidden = !open;
    $("newHouseBtn").setAttribute("aria-expanded", String(open));
    if (open) { $("startBox").scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(function () { $("houseName").focus(); }, 300); }
  });
  // After the page changes under the person (new, joined, left), put the screen reader on the budget's name.
  function focusTitle() {
    var t = $("houseView").hidden ? $("createTitle") : $("houseTitle");
    t.setAttribute("tabindex", "-1");
    try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); }
  }
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; } }

  $("createForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var name = $("houseName").value.trim(), me = $("myNameCreate").value.trim(), ok = true;
    if (!name) { setErr("houseName", "Give it a name, like Flat 302."); ok = false; }
    if (!me) { setErr("myNameCreate", "Add your name, so the others know who paid."); ok = false; }
    if (!ok) return;
    var btn = $("createBtn");
    PW.setLoading(btn, true);
    var res = await supabase.rpc("pw_create_household", { p_name: name, p_display_name: me, p_time_zone: tz() });
    PW.setLoading(btn, false);
    if (res.error) { setErr("houseName", missing(res.error) ? "Shared budgets need the latest database update." : res.error.message); return; }
    PW.toastSuccess(name + " is ready. Make an invite code below to bring people in.");
    $("createForm").reset();
    fillNames();
    await loadHouses(res.data);
    focusTitle();
    $("inviteBox").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("joinForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var code = $("joinCode").value.toUpperCase().replace(/[^A-Z0-9]/g, ""), me = $("myNameJoin").value.trim(), ok = true;
    if (code.length !== 8) { setErr("joinCode", "The code has 8 letters and numbers."); ok = false; }
    if (!me) { setErr("myNameJoin", "Add your name, so the others know who paid."); ok = false; }
    if (!ok) return;
    var btn = $("joinBtn");
    PW.setLoading(btn, true);
    var res = await supabase.rpc("pw_join_household", { p_code: code, p_display_name: me });
    PW.setLoading(btn, false);
    if (res.error) { setErr("joinCode", missing(res.error) ? "Shared budgets need the latest database update." : res.error.message); return; }
    PW.toastSuccess("You are in. Add what you pay and it shows up for everyone.");
    $("joinForm").reset();
    fillNames();
    await loadHouses(res.data);
    focusTitle();
  });
  ["houseName", "myNameCreate", "joinCode", "myNameJoin", "spAmount"].forEach(function (id) { $(id).addEventListener("input", function () { setErr(id, ""); }); });

  /* ---------------------------------------------------------------- one shared budget */
  function render() {
    var s = state.sum, h = s.household;
    $("houseView").hidden = false;
    $("houseTitle").textContent = h.name;
    $("monthLabel").textContent = monthName(s.month);
    $("nextMonth").disabled = s.month >= s.this_month;
    var isNow = s.month === s.this_month;
    $("addCard").hidden = !isNow;
    var members = s.members || [];
    var mine = members.filter(function (m) { return m.user_id === state.user.id; })[0];
    var budget = (s.categories || []).reduce(function (t, c) { return t + Number(c.amount || 0); }, 0);
    var share = members.length ? Number(s.total) / members.length : 0;
    $("sTotal").textContent = money(s.total);
    $("sTotalNote").textContent = s.count === 1 ? "1 spend" : s.count + " spends";
    $("sMine").textContent = money(mine ? mine.paid : 0);
    var diff = (mine ? Number(mine.paid) : 0) - share;
    $("sMineNote").textContent = members.length < 2 ? "Invite people to split it" : Math.abs(diff) < 1 ? "Exactly your share" : (diff > 0 ? money(diff) + " more than your share" : money(-diff) + " less than your share");
    $("sBudget").textContent = budget ? money(budget) : "Not set";
    $("sBudgetNote").textContent = budget ? (Number(s.total) > budget ? money(Number(s.total) - budget) + " over" : money(budget - Number(s.total)) + " left") : (isOwner() ? "Add categories below" : "The owner sets categories");
    if (PW.applyCurrency) document.documentElement.style.setProperty("--money-sym", JSON.stringify(PW.moneySymbol(h.currency)));

    // who paid what
    var max = Math.max.apply(null, members.map(function (m) { return Number(m.paid); }).concat([1]));
    $("whoSub").textContent = members.length < 2 ? "Only you so far" : "Split equally: " + money(share) + " each";
    $("memberPaid").innerHTML = members.map(function (m) {
      return '<li class="member"><span class="member-dot" aria-hidden="true">' + esc(initials(m.name)) + "</span>" +
        "<span><strong>" + esc(m.name) + "</strong>" + (m.user_id === state.user.id ? ' <span class="muted small">(you)</span>' : "") +
        '<span class="member-bar" aria-hidden="true" style="color:var(--accent)"><span style="--w:' + Math.round(Number(m.paid) / max * 100) + '%"></span></span></span>' +
        '<span class="row-amount num">' + esc(money(m.paid)) + "</span></li>";
    }).join("") + (Number(s.former_paid) > 0 ? '<li class="muted small">People who left paid ' + esc(money(s.former_paid)) + " this month.</li>" : "");
    var moves = L.settleUp(members.map(function (m) { return { user_id: m.user_id, name: m.name, paid: Number(m.paid) }; }));
    $("settleList").innerHTML = members.length < 2 ? '<li>Invite someone to share with first.</li>'
      : moves.length ? moves.map(function (x) {
          return "<li><strong>" + esc(x.from === state.user.id ? "You" : x.fromName) + "</strong>" + (x.from === state.user.id ? " pay " : " pays ") +
            "<strong>" + esc(x.to === state.user.id ? "you" : x.toName) + '</strong> <span class="arrow" aria-hidden="true">\u2192</span> <strong class="num">' + esc(money(x.amount)) + "</strong>" +
            (x.from === state.user.id && h.currency === "INR" ? ' <a class="link small" href="pay.html?tn=' + encodeURIComponent(h.name + " share") + "&am=" + encodeURIComponent(x.amount) + '">Pay with UPI</a>' : "") +
            (x.to === state.user.id && h.currency === "INR" ? ' <a class="link small" href="pay.html?get=1&tn=' + encodeURIComponent(h.name + " share") + "&am=" + encodeURIComponent(x.amount) + '">Show my QR code</a>' : "") + "</li>";
        }).join("")
      : "<li>Everyone has paid the same. Nothing to settle.</li>";

    // categories
    var cats = s.categories || [];
    $("addCatBtn").hidden = !isOwner();
    $("catSub").textContent = isOwner() ? "What the household plans to spend each month. Only you can change these." : "Set by " + (members.filter(function (m) { return m.role === "owner"; })[0] || { name: "the owner" }).name + ".";
    $("catList").innerHTML = cats.length ? cats.map(function (c) {
      var amt = Number(c.amount), sp = Number(c.spent), pct = amt > 0 ? Math.min(100, Math.round(sp / amt * 100)) : 0, over = amt > 0 && sp > amt;
      return '<div class="budget-item' + (over ? " is-over" : "") + '"><div class="budget-item-head"><h3 class="budget-item-name">' + esc(c.name) + "</h3>" +
        '<span class="budget-item-amounts num"><strong>' + esc(money(sp)) + "</strong>" + (amt > 0 ? " of " + esc(money(amt)) : "") + "</span></div>" +
        (amt > 0 ? '<div class="pw-progress"><div class="pw-progress-bar ' + (over ? "is-danger" : pct >= 80 ? "is-warning" : "") + '" style="width:' + pct + '%"></div></div>' : "") +
        (isOwner() ? '<div class="page-tools" style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" data-editcat="' + esc(c.id) + '">Change</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-delcat="' + esc(c.id) + '" data-hold>Hold to remove</button></div>' : "") + "</div>";
    }).join("") : '<p class="muted small">No categories yet.' + (isOwner() ? " Add groceries, rent, utilities or whatever you share." : " Spends go in as Other until the owner adds some.") + "</p>";
    $("spCat").innerHTML = cats.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + "</option>"; }).join("") + '<option value="">Other</option>';

    // spends
    var spends = s.spends || [];
    $("spendsTitle").textContent = isNow ? "Spending this month" : "Spending in " + monthName(s.month);
    $("spendsSub").textContent = spends.length ? (spends.length >= 300 ? "The newest 300" : spends.length + (spends.length === 1 ? " spend" : " spends")) : "Nothing yet";
    $("spendList").innerHTML = spends.map(function (x, i) {
      var can = x.mine || isOwner();
      return '<li class="row-item" style="--i:' + Math.min(i, 12) + '"><span class="member-dot" aria-hidden="true">' + esc(initials(x.member_name)) + "</span>" +
        '<span style="min-width:0"><span class="row-title">' + esc(x.remark || x.category || "Spend") + "</span>" +
        '<span class="row-sub"><span>' + esc(x.member_name || "Former member") + "</span><span>" + esc(x.category || "Other") + "</span><span>" +
        esc(new Date(x.spent_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + "</span></span></span>" +
        '<span class="row-end"><span class="row-amount num">' + esc(money(x.amount)) + "</span>" +
        (can ? '<button type="button" class="icon-btn" data-delspend="' + esc(x.id) + '" data-hold aria-label="Remove this spend (hold)"><i class="fas fa-trash-can" aria-hidden="true"></i></button>' : "") + "</span></li>";
    }).join("") || '<li class="soon-empty" style="padding:16px 18px">' + (isNow ? "Add the first one with the form above." : "No spending that month.") + "</li>";

    // people and invites
    $("peopleSub").textContent = members.length + (members.length === 1 ? " person" : " people") + " \u00b7 up to 12";
    $("peopleList").innerHTML = members.map(function (m) {
      return '<li class="member"><span class="member-dot" aria-hidden="true">' + esc(initials(m.name)) + "</span><span><strong>" + esc(m.name) + "</strong>" +
        (m.user_id === state.user.id ? ' <span class="muted small">(you)</span>' : "") + (m.role === "owner" ? ' <span class="tag is-owner">Owner</span>' : "") + "</span>" +
        (isOwner() && m.user_id !== state.user.id ? '<button type="button" class="btn btn-ghost btn-sm" data-remove="' + esc(m.user_id) + '" data-name="' + esc(m.name) + '" data-hold>Hold to remove</button>' : "<span></span>") + "</li>";
    }).join("");
    $("inviteBox").hidden = false;
    $("makeCode").hidden = !isOwner();
    $("ownerDanger").hidden = !isOwner();
    $("inviteText").textContent = isOwner() ? "Make a code and send it to them. They join from this page with \u201cJoin with a code\u201d." :
      "Only the owner can invite people. Ask them for a code.";
    showCode(h.invite_code, h.invite_expires);
    $("leaveBtn").textContent = "";
    $("leaveBtn").insertAdjacentHTML("beforeend", '<i class="fas fa-right-from-bracket" aria-hidden="true"></i>' + (isOwner() && members.length === 1 ? "Leave (deletes it)" : "Leave"));
  }
  function showCode(code, expires) {
    $("inviteCode").hidden = !code;
    $("stopCode").hidden = !code;
    $("inviteValue").textContent = code || "";
    $("inviteExpires").textContent = code ? "Works until " + new Date(expires).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) + ". Making a new one stops this one." : "";
    $("makeCode").innerHTML = '<i class="fas fa-link" aria-hidden="true"></i>' + (code ? "Make a new code" : "Make an invite code");
  }

  $("prevMonth").addEventListener("click", function () { state.month = shiftMonth(state.month, -1); loadSummary(); });
  $("nextMonth").addEventListener("click", function () { if (state.month < state.sum.this_month) { state.month = shiftMonth(state.month, 1); loadSummary(); } });

  /* adding a spend */
  function fillMyCats() {
    var cats = state.budgets.filter(function (b) { return L.isSpendCategory(b.category); });
    $("spMyCat").innerHTML = cats.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>"; }).join("");
    $("spMine").disabled = !cats.length;
  }
  $("spMine").addEventListener("change", function () {
    $("spMyCatBox").hidden = !this.checked;
    if (this.checked && window.PWRemark) {
      var cats = state.budgets.filter(function (b) { return L.isSpendCategory(b.category); });
      var text = $("spRemark").value || ($("spCat").selectedOptions[0] || {}).textContent || "";
      var r = PWRemark.resolve(text, { categories: cats.map(function (b) { return b.category; }), model: window.PW_REMARK_MODEL });
      var row = r && r.category ? cats.filter(function (b) { return b.category === r.category; })[0] : null;
      if (row) $("spMyCat").value = row.id;
    }
  });
  var spendRef = null;
  $("spendForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var btn = $("spBtn");
    if (btn.classList.contains("is-loading")) return;
    var amount = Math.round((parseFloat($("spAmount").value) || 0) * 100) / 100;
    if (!(amount > 0)) { setErr("spAmount", "Enter the amount, above zero."); $("spAmount").focus(); return; }
    var remark = $("spRemark").value.trim().slice(0, 140);
    var catId = $("spCat").value || null;
    if (!spendRef) spendRef = PWPay.newRef();
    PW.setLoading(btn, true);
    var res = await supabase.rpc("pw_add_shared_spend", { p_household: state.id, p_category: catId, p_amount: amount, p_remark: remark || null, p_client_ref: spendRef });
    if (res.error) { PW.setLoading(btn, false); $("spMsg").className = "form-message notice is-danger"; $("spMsg").textContent = res.error.message; return; }
    var also = $("spMine").checked && $("spMyCat").value;
    if (also) {
      var row = state.budgets.filter(function (b) { return b.id === $("spMyCat").value; })[0];
      try {
        await PWPay.record(supabase, { ref: spendRef + "-me", budgetId: $("spMyCat").value, amount: amount, remark: remark || (state.sum.household.name + " share"), method: "shared" });
        if (row && PW.budgetWarning) PW.budgetWarning(row, amount);
      } catch (err) { PW.toastWarning("Added to the shared budget, but not to your own: " + (err.message || "try again from Spending")); }
    }
    spendRef = null;
    PW.setDone(btn, "Added");
    $("spMsg").className = "form-message"; $("spMsg").textContent = "";
    PW.toastSuccess(money(amount) + " added to " + state.sum.household.name + (also ? " and to your own budget." : "."));
    $("spAmount").value = ""; $("spRemark").value = "";
    loadSummary();
  });

  /* categories (owner) */
  function openCat(c) {
    state.editingCat = c || null;
    $("catForm").hidden = false;
    $("catName").value = c ? c.name : ""; $("catAmount").value = c ? Number(c.amount) : "";
    $("catName").focus();
  }
  $("addCatBtn").addEventListener("click", function () { openCat(null); });
  $("catCancel").addEventListener("click", function () { $("catForm").hidden = true; state.editingCat = null; });
  $("catForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var name = $("catName").value.trim().slice(0, 40), amount = Math.max(0, Math.round(parseFloat($("catAmount").value) || 0));
    if (!name) { $("catName").focus(); return; }
    var btn = $("catSave");
    PW.setLoading(btn, true);
    var res = state.editingCat
      ? await supabase.from("shared_categories").update({ name: name, amount: amount }).eq("id", state.editingCat.id)
      : await supabase.from("shared_categories").insert({ household_id: state.id, name: name, amount: amount });
    PW.setLoading(btn, false);
    if (res.error) { PW.toastError(/duplicate|unique/i.test(res.error.message) ? "There is already a category called " + name + "." : res.error.message); return; }
    $("catForm").hidden = true; state.editingCat = null;
    loadSummary();
  });
  $("catList").addEventListener("click", async function (e) {
    var ed = e.target.closest("[data-editcat]"), del = e.target.closest("[data-delcat]");
    if (ed) { openCat((state.sum.categories || []).filter(function (c) { return c.id === ed.dataset.editcat; })[0]); return; }
    if (!del) return;
    var res = await supabase.from("shared_categories").delete().eq("id", del.dataset.delcat);
    if (res.error) { PW.toastError(res.error.message); return; }
    PW.toast("Category removed. Its spends stay, under its old name.", "info");
    loadSummary();
  });

  /* removing a spend (own, or any for the owner) */
  $("spendList").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-delspend]");
    if (!b) return;
    var res = await supabase.from("shared_spends").delete().eq("id", b.dataset.delspend);
    if (res.error) { PW.toastError(res.error.message); return; }
    PW.toast("Removed from the shared budget. If you also added it to your own budget, remove it on Pay with UPI too.", "info", 6000);
    loadSummary();
  });

  /* people */
  $("makeCode").addEventListener("click", async function () {
    var btn = this;
    PW.setLoading(btn, true);
    var res = await supabase.rpc("pw_household_invite", { p_household: state.id });
    PW.setLoading(btn, false);
    if (res.error) { PW.toastError(res.error.message); return; }
    showCode(res.data.code, res.data.expires);
    PW.toastSuccess("New code made. Send it to the people you want to invite.");
  });
  $("stopCode").addEventListener("click", async function () {
    var res = await supabase.rpc("pw_household_uninvite", { p_household: state.id });
    if (res.error) { PW.toastError(res.error.message); return; }
    showCode(null);
    PW.toast("That code no longer works.", "info");
  });
  $("copyCode").addEventListener("click", function () {
    var code = $("inviteValue").textContent;
    var text = "Join my PennyWise shared budget \u201c" + state.sum.household.name + "\u201d with the code " + code + " at " + (window.PW_CONFIG.SITE_URL || location.origin + "/") + "shared";
    var done = function () { PW.toastSuccess("Copied. Paste it into a message."); };
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ text: text }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { PW.toast(text, "info", 9000); });
    else PW.toast(text, "info", 9000);
  });
  $("peopleList").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-remove]");
    if (!b) return;
    var res = await supabase.rpc("pw_remove_member", { p_household: state.id, p_user: b.dataset.remove });
    if (res.error) { PW.toastError(res.error.message); return; }
    PW.toast(b.dataset.name + " is no longer in this budget. What they added stays.", "info");
    loadSummary();
  });
  $("renameMe").addEventListener("click", async function () {
    var me = (state.sum.members || []).filter(function (m) { return m.user_id === state.user.id; })[0];
    var box = document.createElement("div");
    box.className = "pw-modal is-open";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "rnTitle");
    box.innerHTML = '<div class="pw-modal-content"><div class="pw-modal-header"><h2 class="pw-modal-title" id="rnTitle">Your name here</h2>' +
      '<button type="button" class="pw-modal-close" aria-label="Close dialog">&times;</button></div>' +
      '<form class="pw-modal-body form-grid" id="rnForm" novalidate><div class="pw-field"><label for="rnName">Name the others see</label>' +
      '<input type="text" id="rnName" maxlength="40" required value="' + esc(me ? me.name : "") + '"></div></form>' +
      '<div class="pw-modal-footer"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button type="submit" form="rnForm" class="btn btn-primary" id="rnSave">Save</button></div></div>';
    document.body.appendChild(box);
    PW.enhanceModals(document.body);
    var close = function () { box.remove(); $("renameMe").focus(); };
    box.querySelector(".pw-modal-close").addEventListener("click", close);
    box.querySelector("[data-x]").addEventListener("click", close);
    setTimeout(function () { box.querySelector("#rnName").focus(); }, 30);
    box.querySelector("#rnForm").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var v = box.querySelector("#rnName").value.trim();
      if (!v) return;
      PW.setLoading(box.querySelector("#rnSave"), true);
      var res = await supabase.rpc("pw_rename_member", { p_household: state.id, p_display_name: v });
      if (res.error) { PW.setLoading(box.querySelector("#rnSave"), false); PW.toastError(res.error.message); return; }
      close();
      loadSummary();
    });
  });
  $("leaveBtn").addEventListener("click", async function () {
    var alone = (state.sum.members || []).length === 1;
    var ok = await PW.confirm(alone ? "You are the only one in \u201c" + state.sum.household.name + "\u201d, so leaving deletes it and its spending." :
      "You will no longer see \u201c" + state.sum.household.name + "\u201d. What you added stays for the others" + (isOwner() ? ", and the person who joined first becomes the owner." : "."),
      { title: "Leave this shared budget?", confirmLabel: alone ? "Leave and delete it" : "Leave" });
    if (!ok) return;
    var res = await supabase.rpc("pw_leave_household", { p_household: state.id });
    if (res.error) { PW.toastError(res.error.message); return; }
    PW.toast("You left " + state.sum.household.name + ".", "info");
    state.id = null;
    await loadHouses();
    focusTitle();
  });
  $("deleteHouse").addEventListener("click", async function () {
    var res = await supabase.rpc("pw_delete_household", { p_household: state.id });
    if (res.error) { PW.toastError(res.error.message); return; }
    PW.toast(state.sum.household.name + " is deleted for everyone.", "info");
    state.id = null;
    await loadHouses();
    focusTitle();
  });

  document.addEventListener("DOMContentLoaded", async function () {
    var s = await supabase.auth.getSession();
    if (!s.data || !s.data.session) { PW.toLogin(); return; }
    state.user = s.data.session.user;
    supabase.from("budgets").select("id, category, amount, spent").order("category").then(function (r) { state.budgets = r.data || []; fillMyCats(); });
    supabase.from("profiles").select("avatar_base64, first_name").eq("id", state.user.id).maybeSingle().then(function (r) {
      var pic = $("profilePicture");
      if (r.data && pic && r.data.avatar_base64 && r.data.avatar_base64 !== "PFP.png") pic.src = r.data.avatar_base64;
      if (r.data && r.data.first_name) { state.myName = String(r.data.first_name).slice(0, 40); fillNames(); }
    });
    var code = new URLSearchParams(location.search).get("code");
    if (code) { $("joinCode").value = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); history.replaceState(null, "", location.pathname); }
    await loadHouses();
    if (code && state.houses.length) { $("startBox").hidden = false; $("joinCode").focus(); }
  });
})();
