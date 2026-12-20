/* split.html: split one bill equally, or plan a trip or party where different people pay for different things.
   The maths is in js/pw-split.js (in paise, so shares add up exactly), the PDF in js/pw-pdf.js (made on the device).
   Plans are kept on this device (localStorage "pennywise_splits_<account id>"), never uploaded. That key is kept when
   the person logs out (a trip plan must not vanish at the 15-minute idle log-out); only that account can open it, and
   deleting the plan or the account removes it. The one-bill form (amount, names, UPI ID) is a draft
   ("pw_split_quick_<account id>") and is cleared at log-out like every other draft.
   "Add my share to my spending" is the only thing that goes to the account: one payment through pw_record_payment. */
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  "use strict";
  var S = window.PWSplit;
  var MAX_PEOPLE = 30, MAX_PLANS = 50, MAX_SPENDS = 400;
  var COLORS = ["#c2185b", "#6a1b9a", "#3949ab", "#00796b", "#d84315", "#5d4037", "#0277bd", "#2e7d32", "#ad1457", "#4527a0"];
  var state = { user: null, myName: "", budgets: [], store: null, plan: null, editing: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(p) { p = Math.round(p); return PW.money(p / 100, p % 100 ? 2 : 0); }
  function inr() { return PW.currency() === "INR"; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function today() { return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); }
  function setError(input, message) {
    var wrap = input.closest(".pw-field");
    var out = wrap && wrap.querySelector(".pw-error-text");
    if (wrap) wrap.classList.toggle("has-error", !!message);
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (out) out.textContent = message || "";
    return !message;
  }
  function validUpi(v) { return !!v && !!window.PWPay && PWPay.validVpa(v); }
  function upiLink(vpa, name, paise, note) {
    return PWPay.buildLink({ pa: PWPay.normVpa(vpa), pn: name || "", am: paise / 100, tn: note || "" });
  }

  /* ---------------------------------------------------------------- saved on this device */
  function plansKey() { return "pennywise_splits_" + state.user.id; }
  function quickKey() { return "pw_split_quick_" + state.user.id; }
  function readJson(k) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } }
  function load() {
    var s = readJson(plansKey()) || {};
    if (!Array.isArray(s.plans)) s.plans = [];
    s.plans = s.plans.filter(function (p) { return p && p.id && Array.isArray(p.people) && Array.isArray(p.expenses); });
    s.plans.forEach(function (p) { if (!Array.isArray(p.settlements)) p.settlements = []; });
    s.quick = readJson(quickKey()) || {};
    state.store = s;
  }
  function save() {
    try {
      var s = state.store;
      localStorage.setItem(plansKey(), JSON.stringify({ v: 1, mode: s.mode, plans: s.plans }));
      localStorage.setItem(quickKey(), JSON.stringify(s.quick));
      return true;
    } catch (e) { PW.toastError("Could not save on this device (storage is full or switched off)."); return false; }
  }
  function touch() { if (state.plan) state.plan.updated = Date.now(); save(); }

  /* ================================================================ one bill */
  function q() {
    var tip = document.querySelector('input[name="qTip"]:checked');
    return { amount: $("qAmount").value, people: Number($("qPeople").value), tipPct: tip ? Number(tip.value) : 0, roundUp: $("qRound").checked };
  }
  function qNames(n) {
    var names = state.store.quick.names || [], out = [];
    for (var i = 0; i < n; i++) out.push((names[i] || "").trim() || (i === 0 ? state.myName || "You" : "Person " + (i + 1)));
    return out;
  }
  function drawNameInputs() {
    var n = Math.min(Math.max(Number($("qPeople").value) || 2, 2), 100), list = $("qNames"), have = list.children.length;
    var names = state.store.quick.names || [];
    for (var i = have; i < n; i++) {
      var li = document.createElement("li");
      li.innerHTML = '<span class="n" aria-hidden="true">' + (i + 1) + '</span><input type="text" maxlength="40" autocomplete="off" data-i="' + i + '" aria-label="' + (i === 0 ? "Your name" : "Name of person " + (i + 1)) + '" placeholder="' + esc(i === 0 ? state.myName || "You" : "Person " + (i + 1)) + '">';
      li.querySelector("input").value = names[i] || "";
      list.appendChild(li);
    }
    while (list.children.length > n) list.removeChild(list.lastChild);
  }
  function quickResult() {
    var r = S.quick(q());
    var amt = $("qAmount").value.trim();
    setError($("qAmount"), !amt ? "" : r.error === "amount" ? "Enter the bill amount." : r.error === "big" ? "That is more than PennyWise can split." : "");
    return r;
  }
  function renderQuick() {
    var n = Number($("qPeople").value);
    $("qLess").disabled = !(n > 2);
    $("qMore").disabled = !(n < 100);
    drawNameInputs();
    var r = quickResult(), ok = r.ok;
    ["qPdf", "qShare", "qToPlan"].forEach(function (id) { $(id).disabled = !ok; });
    $("qUpiField").hidden = !inr();
    var upi = $("qUpi").value.trim();
    setError($("qUpi"), upi && !validUpi(upi) ? "That does not look like a UPI ID. It looks like yourname@okaxis." : "");
    if (!ok) {
      $("qEach").textContent = r.error === "people" ? "\u2014" : money(0);
      $("qDetail").textContent = r.error === "people" ? "Split between 2 and 100 people." : "Enter the bill amount.";
      $("qBreak").innerHTML = "";
      return r;
    }
    $("qEach").textContent = money(r.each);
    var parts = [];
    parts.push((r.tip ? money(r.bill) + " + " + money(r.tip) + " tip = " + money(r.total) : money(r.total)) + " split " + n + " ways.");
    if (!r.sameForAll) parts.push(plural(r.high, "person pays", "people pay") + " " + money(r.each) + ", the rest " + money(r.low) + ", so it adds up exactly.");
    if (r.extra) parts.push("Rounded up: " + money(r.extra) + " more than the bill in all.");
    $("qDetail").textContent = parts.join(" ");
    var names = qNames(n), named = (state.store.quick.names || []).some(function (x) { return x && x.trim(); });
    $("qBreak").innerHTML = (named || !r.sameForAll) && n <= 30 ? r.shares.map(function (p, i) {
      return "<li><span>" + esc(names[i]) + '</span><span class="num">' + money(p) + "</span></li>";
    }).join("") : "";
    return r;
  }
  function keepQuick() {
    var Q = state.store.quick;
    Q.amount = $("qAmount").value; Q.what = $("qWhat").value; Q.people = $("qPeople").value;
    Q.tip = (document.querySelector('input[name="qTip"]:checked') || {}).value || "0";
    Q.round = $("qRound").checked; Q.upi = $("qUpi").value.trim();
    save();
  }
  function restoreQuick() {
    var Q = state.store.quick;
    if (Q.amount) $("qAmount").value = Q.amount;
    if (Q.what) $("qWhat").value = Q.what;
    if (Q.people) $("qPeople").value = Q.people;
    if (Q.tip && $("tip" + Q.tip)) $("tip" + Q.tip).checked = true;
    $("qRound").checked = !!Q.round;
    if (Q.upi) $("qUpi").value = Q.upi;
  }
  function quickText() {
    var r = S.quick(q()), n = Number($("qPeople").value), what = $("qWhat").value.trim(), upi = $("qUpi").value.trim();
    var lines = [(what || "Bill") + ": " + money(r.total) + (r.tip ? " (" + money(r.bill) + " + " + money(r.tip) + " tip)" : "") + ", split " + n + " ways."];
    lines.push(r.sameForAll ? "Each pays " + money(r.each) + "." : plural(r.high, "person pays", "people pay") + " " + money(r.each) + ", the rest " + money(r.low) + ".");
    var named = (state.store.quick.names || []).some(function (x) { return x && x.trim(); });
    if (named) { var names = qNames(n); r.shares.forEach(function (p, i) { lines.push("\u2022 " + names[i] + ": " + money(p)); }); }
    if (inr() && validUpi(upi)) lines.push("Pay me on UPI: " + PWPay.normVpa(upi));
    return lines.join("\n");
  }

  /* ================================================================ group plans */
  function newPerson(name, me) { return { id: uid(), name: name, upi: "", me: !!me }; }
  function personById(id) { return (state.plan.people || []).filter(function (p) { return p.id === id; })[0] || null; }
  function nameOf(id) { var p = personById(id); return p ? p.name : "Someone"; }
  function colorOf(p) {
    var i = state.plan.people.indexOf(p); return COLORS[(i < 0 ? 0 : i) % COLORS.length];
  }
  function planTitle(pl) { return (pl.name || "").trim() || "Untitled plan"; }
  function planSums(pl) {
    var bals = S.balances(pl), total = 0;
    (pl.expenses || []).forEach(function (e) { if (S.shareOf(e, pl.people.map(function (p) { return p.id; })).ok) total += S.toPaise(e.amount); });
    var me = pl.people.filter(function (p) { return p.me; })[0];
    var mine = me ? bals.filter(function (b) { return b.id === me.id; })[0] : null;
    return { bals: bals, total: total, mine: mine, moves: S.settle(bals) };
  }

  function renderPlanList() {
    var plans = state.store.plans.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    $("planEmpty").hidden = plans.length > 0;
    $("planCards").innerHTML = plans.map(function (pl) {
      var s = planSums(pl), st;
      if (!pl.expenses.length) st = '<span class="state">Nothing added yet</span>';
      else if (s.mine && s.mine.net > 0) st = '<span class="state is-get">You get back ' + money(s.mine.net) + "</span>";
      else if (s.mine && s.mine.net < 0) st = '<span class="state is-owe">You owe ' + money(-s.mine.net) + "</span>";
      else st = '<span class="state">' + (s.moves.length ? plural(s.moves.length, "payment", "payments") + " to settle" : "All even") + "</span>";
      return '<li><button type="button" class="plan-card" data-plan="' + esc(pl.id) + '"><strong>' + esc(planTitle(pl)) + "</strong>" +
        '<span class="meta">' + plural(pl.people.length, "person", "people") + " \u00b7 " + money(s.total) + " spent \u00b7 " + plural(pl.expenses.length, "spend", "spends") + "</span>" + st + "</button></li>";
    }).join("");
  }

  function openPlan(id, push) {
    var pl = state.store.plans.filter(function (p) { return p.id === id; })[0];
    if (!pl) { closePlan(false); return; }
    state.plan = pl; state.editing = null;
    $("planList").hidden = true; $("planEdit").hidden = false;
    $("planName").value = pl.name || "";
    resetSpendForm();
    renderPlan();
    if (push) history.pushState({ plan: id }, "", "#plan-" + id);
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  function closePlan(fromHistory) {
    state.plan = null; state.editing = null;
    $("planEdit").hidden = true; $("planList").hidden = false;
    $("mineBox").hidden = true;
    renderPlanList();
    if (!fromHistory && /^#plan-/.test(location.hash)) history.pushState(null, "", location.pathname + location.search);
  }

  function renderPlan() {
    renderPeople();
    renderAmong();
    renderSpends();
    renderSummary();
  }

  function renderPeople() {
    var pl = state.plan, used = {};
    pl.expenses.forEach(function (e) { used[e.paidBy] = true; (e.among || []).forEach(function (id) { used[id] = true; }); Object.keys(e.values || {}).forEach(function (id) { used[id] = true; }); });
    (pl.settlements || []).forEach(function (x) { used[x.from] = true; used[x.to] = true; });
    $("peopleList").innerHTML = pl.people.map(function (p) {
      var open = state.personOpen === p.id;
      return '<li class="person" data-person="' + esc(p.id) + '"><div class="person-row">' +
        '<span class="person-dot" aria-hidden="true" style="background:' + colorOf(p) + '">' + esc((p.name || "?").trim().charAt(0).toUpperCase()) + "</span>" +
        '<span class="person-name">' + esc(p.name) + (p.me ? ' <span class="muted">(you)</span>' : "") + (p.upi ? "<small>" + esc(p.upi) + "</small>" : "") + "</span>" +
        '<button type="button" class="icon-btn" data-edit-person="' + esc(p.id) + '" aria-expanded="' + open + '" aria-label="Change ' + esc(p.name) + '"><i class="fas fa-pen" aria-hidden="true"></i></button></div>' +
        (open ? '<div class="person-edit">' +
          '<div class="pw-field"><label for="pn-' + esc(p.id) + '">Name</label><input type="text" id="pn-' + esc(p.id) + '" maxlength="40" value="' + esc(p.name) + '"><span class="pw-error-text"></span></div>' +
          (inr() ? '<div class="pw-field"><label for="pu-' + esc(p.id) + '">UPI ID <span class="muted">(optional)</span></label><input type="text" id="pu-' + esc(p.id) + '" maxlength="100" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="name@okaxis" value="' + esc(p.upi || "") + '"><span class="pw-error-text"></span></div>' : "") +
          '<div class="row"><button type="button" class="btn btn-primary btn-sm" data-save-person="' + esc(p.id) + '">Save</button>' +
          (p.me ? "" : '<button type="button" class="btn btn-ghost btn-sm" data-remove-person="' + esc(p.id) + '"' + (used[p.id] ? ' disabled title="They are in a spend or payment. Change those first."' : "") + '><i class="fas fa-user-minus" aria-hidden="true"></i>Remove</button>') +
          "</div>" + (used[p.id] && !p.me ? '<p class="muted small">To remove ' + esc(p.name) + ", first change the spends they are in.</p>" : "") + "</div>" : "") +
        "</li>";
    }).join("");
    $("addPerson").hidden = pl.people.length >= MAX_PEOPLE;
    // "Paid by" choices
    var sel = $("sPaidBy"), keep = sel.value;
    sel.innerHTML = pl.people.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + (p.me ? " (you)" : "") + "</option>"; }).join("");
    if (keep && personById(keep)) sel.value = keep;
  }

  /* ---------------------------------------------------------------- the spend form */
  function mode() { return (document.querySelector('input[name="sMode"]:checked') || {}).value || "equal"; }
  var HELP = {
    equal: "Tick who it was for. Everyone ticked pays the same.",
    shares: "Give more shares to those who had more: a couple can be 2, a child 0.5.",
    exact: "Type what each person owes. It must add up to the amount.",
    percent: "Type each person's percent. It must add up to 100."
  };
  function renderAmong(values) {
    var pl = state.plan, m = mode();
    $("sModeHelp").textContent = HELP[m];
    var cur = values || readAmong();
    $("amongList").innerHTML = pl.people.map(function (p) {
      var id = "am-" + p.id, v = cur[p.id];
      if (m === "equal") {
        var on = v === undefined ? true : !!v;
        return '<li class="among' + (on ? "" : " is-off") + '"><input type="checkbox" id="' + id + '" data-among="' + esc(p.id) + '"' + (on ? " checked" : "") + '><label for="' + id + '">' + esc(p.name) + '</label><span class="amt num" data-amt="' + esc(p.id) + '"></span></li>';
      }
      var unit = m === "percent" ? "%" : m === "shares" ? "shares" : "";
      var val = v === undefined || v === true ? (m === "shares" ? "1" : "") : v === false ? (m === "shares" ? "0" : "") : String(v);
      return '<li class="among"><span aria-hidden="true"></span><label for="' + id + '">' + esc(p.name) + '</label><span class="row" style="gap:6px;flex-wrap:nowrap">' +
        '<input type="number" id="' + id + '" data-among="' + esc(p.id) + '" min="0" step="' + (m === "shares" ? "0.5" : "0.01") + '" inputmode="decimal" value="' + esc(val) + '" aria-label="' + esc(p.name) + (unit ? " (" + unit + ")" : " (amount)") + '">' +
        (unit === "%" ? '<span class="muted small">%</span>' : "") + "</span></li>";
    }).join("");
    checkAmong();
  }
  function readAmong() {
    var out = {};
    $("amongList").querySelectorAll("[data-among]").forEach(function (el) {
      out[el.getAttribute("data-among")] = el.type === "checkbox" ? el.checked : el.value;
    });
    return out;
  }
  function draftExpense() {
    var m = mode(), raw = readAmong(), e = { amount: $("sAmount").value, mode: m };
    if (m === "equal") e.among = Object.keys(raw).filter(function (id) { return raw[id]; });
    else { e.values = {}; Object.keys(raw).forEach(function (id) { var n = Number(raw[id]); if (raw[id] !== "" && isFinite(n) && n > 0) e.values[id] = n; }); }
    return e;
  }
  function checkAmong() {
    var e = draftExpense(), out = $("amongCheck"), amount = S.toPaise(e.amount);
    var r = S.shareOf(e, state.plan.people.map(function (p) { return p.id; }));
    $("amongList").querySelectorAll("[data-amt]").forEach(function (el) {
      var id = el.getAttribute("data-amt");
      el.textContent = r.ok && r.owed[id] ? money(r.owed[id]) : "";
      el.closest(".among").classList.toggle("is-off", !(e.among || []).some(function (x) { return x === id; }));
    });
    var msg = "", kind = "";
    if (r.ok) {
      if (e.mode !== "equal") msg = Object.keys(r.owed).map(function (id) { return nameOf(id) + " " + money(r.owed[id]); }).join(" \u00b7 ");
      kind = "is-good";
    } else if (r.error === "none") { msg = e.mode === "equal" ? "Tick at least one person." : "Give at least one person a share."; kind = "is-bad"; }
    else if (r.error === "short" || r.error === "over") {
      msg = e.mode === "percent" ? (r.error === "short" ? r.diff + "% still to give out." : r.diff + "% too much.")
        : (r.error === "short" ? money(r.diff) + " still to give out." : money(r.diff) + " more than the amount.");
      kind = "is-bad";
    } else if (!(amount > 0)) { msg = ""; }
    out.textContent = msg;
    out.className = "among-check " + (msg ? kind : "");
    return r;
  }
  function resetSpendForm(keepPayer) {
    var payer = $("sPaidBy").value;
    state.editing = null;
    $("sWhat").value = ""; $("sAmount").value = "";
    setError($("sWhat"), ""); setError($("sAmount"), "");
    $("sEqual").checked = true;
    $("spendTitle").textContent = "Add a spend";
    $("spendSave").innerHTML = '<i class="fas fa-plus" aria-hidden="true"></i>Add spend';
    $("spendCancel").hidden = true;
    if (state.plan) {
      renderPeople();
      if (keepPayer && personById(payer)) $("sPaidBy").value = payer;
      else { var me = state.plan.people.filter(function (p) { return p.me; })[0]; if (me) $("sPaidBy").value = me.id; }
      renderAmong({});
    }
  }
  function editSpend(id) {
    var e = state.plan.expenses.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    state.editing = id;
    $("sWhat").value = e.what || ""; $("sAmount").value = e.amount;
    $("sPaidBy").value = e.paidBy;
    $({ equal: "sEqual", shares: "sShares", exact: "sExact", percent: "sPercent" }[e.mode] || "sEqual").checked = true;
    var vals = {};
    if (e.mode === "equal") state.plan.people.forEach(function (p) { vals[p.id] = (e.among || []).indexOf(p.id) >= 0; });
    else state.plan.people.forEach(function (p) { vals[p.id] = e.values && e.values[p.id] != null ? e.values[p.id] : (e.mode === "shares" ? 0 : ""); });
    renderAmong(vals);
    $("spendTitle").textContent = "Change a spend";
    $("spendSave").innerHTML = '<i class="fas fa-check" aria-hidden="true"></i>Save changes';
    $("spendCancel").hidden = false;
    renderSpends();
    $("spendCard").scrollIntoView({ behavior: "smooth", block: "start" });
    $("sWhat").focus({ preventScroll: true });
  }
  function submitSpend(ev) {
    ev.preventDefault();
    var what = $("sWhat").value.trim(), amt = S.toPaise($("sAmount").value);
    var ok = setError($("sWhat"), what ? "" : "Say what it was, like Hotel.");
    ok = setError($("sAmount"), amt > 0 && amt <= S.MAX ? "" : "Enter the amount.") && ok;
    var r = checkAmong();
    if (!ok) { ($("sWhat").getAttribute("aria-invalid") === "true" ? $("sWhat") : $("sAmount")).focus(); return; }
    if (!r.ok) { var firstIn = $("amongList").querySelector("input"); if (firstIn) firstIn.focus(); return; }
    var e = draftExpense();
    e.what = what.slice(0, 60); e.amount = amt / 100; e.paidBy = $("sPaidBy").value;
    if (state.editing) {
      var old = state.plan.expenses.filter(function (x) { return x.id === state.editing; })[0];
      if (old) { e.id = old.id; e.at = old.at; state.plan.expenses[state.plan.expenses.indexOf(old)] = e; }
      PW.toastSuccess("Spend changed.");
    } else {
      if (state.plan.expenses.length >= MAX_SPENDS) { PW.toastError("A plan can have up to " + MAX_SPENDS + " spends. Start a new plan."); return; }
      e.id = uid(); e.at = Date.now();
      state.plan.expenses.push(e);
      PW.toastSuccess("Added " + e.what + ", " + money(amt) + ".");
    }
    touch();
    resetSpendForm(true);
    renderSpends(); renderSummary();
    $("sWhat").focus({ preventScroll: true });
  }
  function splitWords(e) {
    var ids = e.mode === "equal" ? (e.among || []) : Object.keys(e.values || {});
    var all = ids.length === state.plan.people.length;
    var who = all ? "everyone" : ids.map(nameOf).join(", ");
    return e.mode === "equal" ? "split equally, " + who : e.mode === "shares" ? "by shares, " + who : e.mode === "exact" ? "set amounts, " + who : "by percent, " + who;
  }
  function renderSpends() {
    var pl = state.plan, list = pl.expenses.slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    $("spendEmpty").hidden = list.length > 0;
    $("spendsSub").textContent = list.length ? plural(list.length, "spend", "spends") + ", newest first." : "";
    $("spendList").innerHTML = list.map(function (e) {
      return '<li class="spend' + (state.editing === e.id ? " is-editing" : "") + '"><div class="spend-main"><strong>' + esc(e.what || "Spend") + "</strong>" +
        "<span>" + esc(nameOf(e.paidBy)) + " paid \u00b7 " + esc(splitWords(e)) + "</span></div>" +
        '<span class="spend-amt num">' + money(S.toPaise(e.amount)) + "</span>" +
        '<span class="spend-tools"><button type="button" class="icon-btn" data-edit-spend="' + esc(e.id) + '" aria-label="Change ' + esc(e.what) + '"><i class="fas fa-pen" aria-hidden="true"></i></button>' +
        '<button type="button" class="icon-btn" data-del-spend="' + esc(e.id) + '" aria-label="Delete ' + esc(e.what) + '"><i class="fas fa-trash" aria-hidden="true"></i></button></span></li>';
    }).join("");
  }

  /* ---------------------------------------------------------------- summary, settle up */
  function renderSummary() {
    var pl = state.plan, s = planSums(pl);
    var me = pl.people.filter(function (p) { return p.me; })[0];
    $("planStats").innerHTML =
      "<span><strong>" + money(s.total) + "</strong> spent</span>" +
      "<span><strong>" + pl.people.length + "</strong> " + (pl.people.length === 1 ? "person" : "people") + "</span>" +
      (s.mine ? "<span>Your share <strong>" + money(s.mine.share) + "</strong></span>" : "") +
      (s.mine && s.mine.net ? '<span class="' + (s.mine.net > 0 ? "is-get" : "is-owe") + '">' + (s.mine.net > 0 ? "You get back " : "You owe ") + "<strong>" + money(Math.abs(s.mine.net)) + "</strong></span>" : "");
    // settle up
    if (!pl.expenses.length) $("settleList").innerHTML = '<li class="settle-empty"><i class="fas fa-receipt" aria-hidden="true"></i>Add spends to see who owes whom.</li>';
    else if (pl.people.length < 2) $("settleList").innerHTML = '<li class="settle-empty"><i class="fas fa-user-plus" aria-hidden="true"></i>Add the people you are splitting with.</li>';
    else if (!s.moves.length) $("settleList").innerHTML = '<li class="settle-empty"><i class="fas fa-circle-check" aria-hidden="true"></i>All even. Nobody owes anything.</li>';
    else $("settleList").innerHTML = s.moves.map(function (m, i) {
      var to = personById(m.to), canQr = inr() && to && validUpi(to.upi), iPay = me && m.from === me.id;
      return '<li class="settle"><p><strong>' + esc(m.fromName) + "</strong> pays <strong>" + esc(m.toName) + '</strong></p><span class="settle-amt num">' + money(m.amount) + "</span>" +
        '<div class="row">' +
        (iPay && canQr ? '<a class="btn btn-primary btn-sm" href="pay.html?' + esc(upiLink(to.upi, to.name, m.amount, planTitle(pl)).replace(/^upi:\/\/pay\?/, "")) + '"><i class="fas fa-paper-plane" aria-hidden="true"></i>Pay now</a>' : "") +
        (canQr && !iPay ? '<button type="button" class="btn btn-outline btn-sm" data-qr="' + i + '"><i class="fas fa-qrcode" aria-hidden="true"></i>QR to pay ' + esc(to.name) + "</button>" : "") +
        '<button type="button" class="btn btn-ghost btn-sm" data-paid="' + i + '"><i class="fas fa-check" aria-hidden="true"></i>Mark paid</button></div></li>';
    }).join("");
    state.moves = s.moves;
    // paid back
    var done = (pl.settlements || []).slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    $("paidBackBox").hidden = !done.length;
    $("paidBackList").innerHTML = done.map(function (x) {
      return '<li class="settle"><p>' + esc(nameOf(x.from)) + " paid " + esc(nameOf(x.to)) + '</p><span class="settle-amt num">' + money(S.toPaise(x.amount)) + "</span>" +
        '<div class="row"><button type="button" class="btn btn-ghost btn-sm" data-undo="' + esc(x.id) + '"><i class="fas fa-rotate-left" aria-hidden="true"></i>Undo</button></div></li>';
    }).join("");
    // balances
    $("balRows").innerHTML = s.bals.map(function (b) {
      return "<tr><td>" + esc(b.name) + (personById(b.id) && personById(b.id).me ? ' <span class="muted">(you)</span>' : "") + '</td><td class="num">' + money(b.paid) + '</td><td class="num">' + money(b.share) + "</td>" +
        '<td class="num ' + (b.net > 0 ? "is-get" : b.net < 0 ? "is-owe" : "") + '">' + (b.net > 0 ? "+" : b.net < 0 ? "\u2212" : "") + money(Math.abs(b.net)) + "</td></tr>";
    }).join("");
    // my share into my budget
    var left = s.mine ? s.mine.share - Math.round(((pl.mine && pl.mine.amount) || 0) * 100) : 0;
    $("planMine").hidden = !(s.mine && left > 0 && state.budgets.length);
    $("planMine").innerHTML = '<i class="fas fa-wallet" aria-hidden="true"></i>' + (pl.mine && pl.mine.amount ? "Add the extra " + money(left) + " to my spending" : "Add my share to my spending");
    if ($("planMine").hidden) $("mineBox").hidden = true;
    $("planPdf").disabled = !pl.expenses.length;
    $("planShare").disabled = !pl.expenses.length;
  }

  function showQr(text, caption) {
    try {
      var qr = qrcode(0, "M"); qr.addData(text, "Byte"); qr.make();
      $("qrBig").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) { PW.toastError("Could not draw the QR code."); return; }
    $("qrBig").setAttribute("aria-label", "QR code: " + caption);
    $("qrCap").textContent = caption;
    $("qrModal").classList.add("is-open");
    $("qrClose").focus();
  }
  function closeQr() { $("qrModal").classList.remove("is-open"); }

  function planText() {
    var pl = state.plan, s = planSums(pl), lines = [planTitle(pl) + ": " + money(s.total) + " spent by " + plural(pl.people.length, "person", "people") + "."];
    if (s.moves.length) {
      lines.push("", "To settle up:");
      s.moves.forEach(function (m) { lines.push("\u2022 " + m.fromName + " pays " + m.toName + " " + money(m.amount)); });
      var upis = {}; s.moves.forEach(function (m) { var p = personById(m.to); if (p && inr() && validUpi(p.upi)) upis[p.name] = PWPay.normVpa(p.upi); });
      Object.keys(upis).forEach(function (n) { lines.push(n + "'s UPI: " + upis[n]); });
    } else lines.push("All even. Nobody owes anything.");
    lines.push("", "Who paid what:");
    s.bals.forEach(function (b) { lines.push("\u2022 " + b.name + ": paid " + money(b.paid) + ", share " + money(b.share)); });
    return lines.join("\n");
  }
  function share(text, title) {
    // phones: the share sheet (WhatsApp and the rest); computers: copy, to paste into WhatsApp Web or an email
    var phone = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (navigator.share && phone) {
      navigator.share({ title: title, text: text }).catch(function (e) { if (e && e.name !== "AbortError") copy(text); });
      return;
    }
    copy(text);
  }
  function copy(text) {
    var ok = function () { PW.toastSuccess("Copied. Paste it into WhatsApp or any chat."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { PW.toastError("Could not copy."); });
    else PW.toastError("Could not copy.");
  }

  /* ================================================================ PDF */
  var INK = "#1b1a1d", MUTED = "#6e6873", ACCENT = "#d0245e", GOOD = "#1f7a3a", WARN = "#9a6200", LINE = "#e6e2e8";
  var DISPLAY = "'Bricolage Grotesque', Geist, system-ui, sans-serif";
  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([document.fonts.load("600 40px 'Bricolage Grotesque'"), document.fonts.load("400 20px Geist"), document.fonts.load("600 20px Geist")])
      .then(function () { return document.fonts.ready; }, function () { return null; });
  }
  function header(doc, title, sub) {
    doc.newPage();
    var c = doc.page.ctx;
    c.font = "600 30px " + DISPLAY; c.fillStyle = ACCENT; c.fillText("PennyWise", doc.margin, doc.margin + 26);
    c.font = "400 19px Geist, system-ui, sans-serif"; c.fillStyle = MUTED; c.textAlign = "right"; c.fillText(today(), doc.W - doc.margin, doc.margin + 24); c.textAlign = "left";
    doc.space(66);
    doc.text(title, { size: 46, weight: 600, font: DISPLAY, color: INK, lineHeight: 1.15, gap: 8 });
    if (sub) doc.text(sub, { size: 21, color: MUTED, gap: 10 });
    doc.rule(LINE, 6, 26);
  }
  function section(doc, title) { doc.ensure(90); doc.space(10); doc.text(title, { size: 27, weight: 600, font: DISPLAY, color: INK, gap: 12 }); }
  // one table row: cols [{ text, w (share of the width), align, weight, color }]
  function row(doc, cols, o) {
    o = o || {};
    var size = o.size || 21, lh = Math.round(size * 1.35), widths = cols.map(function (c) { return Math.floor(doc.inner * c.w) - 12; });
    var wrapped = cols.map(function (c, i) { return doc.wrap(c.text, { size: size, weight: c.weight || 400, w: widths[i] }); });
    var h = Math.max.apply(null, wrapped.map(function (l) { return l.length; })) * lh + 16;
    doc.ensure(h);
    var c = doc.page.ctx, x = doc.margin;
    if (o.head) { c.fillStyle = "#f4f1f5"; c.fillRect(doc.margin, doc.y, doc.inner, h); }
    cols.forEach(function (col, i) {
      c.font = doc.font({ size: size, weight: col.weight || (o.head ? 600 : 400) });
      c.fillStyle = col.color || (o.head ? MUTED : INK);
      c.textAlign = col.align === "right" ? "right" : "left";
      wrapped[i].forEach(function (line, k) { c.fillText(line, col.align === "right" ? x + widths[i] : x + (i === 0 ? 10 : 0), doc.y + 8 + size + k * lh); });
      x += Math.floor(doc.inner * col.w);
    });
    c.textAlign = "left";
    doc.y += h;
    c.fillStyle = LINE; c.fillRect(doc.margin, doc.y, doc.inner, 1);
  }
  function qrGrid(doc, items) {          // items: [{ link, title, line }]  three to a row
    var per = 3, gap = 28, cell = Math.floor((doc.inner - gap * (per - 1)) / per), qrSize = cell - 40;
    for (var i = 0; i < items.length; i += per) {
      var chunk = items.slice(i, i + per), h = qrSize + 120;
      doc.ensure(h);
      var c = doc.page.ctx;
      chunk.forEach(function (it, k) {
        var x0 = doc.margin + k * (cell + gap);
        c.fillStyle = "#ffffff"; c.strokeStyle = LINE; c.lineWidth = 2;
        c.strokeRect(x0, doc.y, cell, h - 16);
        var qr = qrcode(0, "M"); qr.addData(it.link, "Byte"); qr.make();
        var n = qr.getModuleCount(), m = Math.floor(qrSize / (n + 4)), size = m * (n + 4), qx = x0 + Math.floor((cell - size) / 2), qy = doc.y + 18;
        c.fillStyle = "#000000";
        for (var r = 0; r < n; r++) for (var col = 0; col < n; col++) if (qr.isDark(r, col)) c.fillRect(qx + (col + 2) * m, qy + (r + 2) * m, m, m);
        c.textAlign = "center";
        c.font = doc.font({ size: 20, weight: 600 }); c.fillStyle = INK;
        c.fillText(fit(c, it.title, cell - 24), x0 + cell / 2, qy + size + 34);
        c.font = doc.font({ size: 18 }); c.fillStyle = MUTED;
        c.fillText(fit(c, it.line, cell - 24), x0 + cell / 2, qy + size + 62);
        c.textAlign = "left";
      });
      doc.y += h + 8;
    }
  }
  function fit(c, s, w) { s = String(s); if (c.measureText(s).width <= w) return s; while (s.length > 1 && c.measureText(s + "\u2026").width > w) s = s.slice(0, -1); return s + "\u2026"; }
  function savePdf(doc, name, btn) {
    return doc.toBlob().then(function (blob) {
      PW.setLoading(btn, false);
      return PW.saveFile(blob, name);
    }, function () { PW.setLoading(btn, false); PW.toastError("Could not make the PDF."); });
  }
  function fileName(s) { return "pennywise-split-" + (String(s || "bill").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "bill") + ".pdf"; }

  function quickPdf() {
    var btn = $("qPdf"), r = S.quick(q());
    if (!r.ok || btn.classList.contains("is-loading")) return;
    PW.setLoading(btn, true);
    fontsReady().then(function () {
      var n = Number($("qPeople").value), what = $("qWhat").value.trim(), names = qNames(n), upi = $("qUpi").value.trim();
      var doc = PWPdf.doc({ title: (what || "Bill") + " split", footer: "Made with PennyWise \u00b7 pennywisecorps.pages.dev" });
      header(doc, what || "Bill split", plural(n, "person", "people") + (r.tip ? " \u00b7 tip " + money(r.tip) : "") + (r.extra ? " \u00b7 rounded up to whole rupees" : ""));
      doc.text("Each person pays", { size: 22, color: MUTED });
      doc.text(r.sameForAll ? money(r.each) : money(r.low) + " to " + money(r.each), { size: 64, weight: 600, font: DISPLAY, color: INK, lineHeight: 1.2, gap: 10 });
      doc.text("Total " + money(r.total) + (r.tip ? " (bill " + money(r.bill) + " + tip " + money(r.tip) + ")" : "") + (r.extra ? ". Rounded up: " + money(r.extra) + " over the total." : "."), { size: 21, color: MUTED, gap: 18 });
      section(doc, "Who pays what");
      row(doc, [{ text: "Person", w: 0.7 }, { text: "Pays", w: 0.3, align: "right" }], { head: true });
      r.shares.forEach(function (p, i) { row(doc, [{ text: names[i], w: 0.7 }, { text: money(p), w: 0.3, align: "right", weight: 600 }]); });
      if (inr() && validUpi(upi) && n <= 31) {
        doc.space(24);
        section(doc, names[0] === "You" ? "Pay with any UPI app" : "Pay " + names[0] + " with any UPI app");
        doc.text("Scan the code with your name. The amount is filled in. UPI ID: " + PWPay.normVpa(upi), { size: 20, color: MUTED, gap: 14 });
        var items = [];
        r.shares.forEach(function (p, i) { if (i > 0) items.push({ link: upiLink(upi, names[0] === "You" ? "" : names[0], p, what || "Bill split"), title: names[i], line: money(p) }); });
        qrGrid(doc, items);
      }
      return savePdf(doc, fileName(what), btn);
    }).catch(function () { PW.setLoading(btn, false); PW.toastError("Could not make the PDF."); });
  }

  function planPdf() {
    var btn = $("planPdf"), pl = state.plan;
    if (!pl || !pl.expenses.length || btn.classList.contains("is-loading")) return;
    PW.setLoading(btn, true);
    fontsReady().then(function () {
      var s = planSums(pl);
      var doc = PWPdf.doc({ title: planTitle(pl), footer: "Made with PennyWise \u00b7 pennywisecorps.pages.dev" });
      header(doc, planTitle(pl), money(s.total) + " spent \u00b7 " + plural(pl.people.length, "person", "people") + " \u00b7 " + plural(pl.expenses.length, "spend", "spends"));
      section(doc, "Settle up");
      if (!s.moves.length) doc.text("All even. Nobody owes anything.", { size: 22, color: GOOD, gap: 10 });
      else {
        row(doc, [{ text: "Who pays", w: 0.36 }, { text: "To", w: 0.36 }, { text: "Amount", w: 0.28, align: "right" }], { head: true });
        s.moves.forEach(function (m) { row(doc, [{ text: m.fromName, w: 0.36, weight: 600 }, { text: m.toName, w: 0.36 }, { text: money(m.amount), w: 0.28, align: "right", weight: 600 }]); });
        var items = [];
        s.moves.forEach(function (m) { var to = personById(m.to); if (inr() && to && validUpi(to.upi)) items.push({ link: upiLink(to.upi, to.name, m.amount, planTitle(pl)), title: m.fromName + " \u2192 " + m.toName, line: money(m.amount) + " \u00b7 " + PWPay.normVpa(to.upi) }); });
        if (items.length) { doc.space(22); doc.text("Scan to pay with any UPI app. The amount is filled in.", { size: 20, color: MUTED, gap: 14 }); qrGrid(doc, items); }
      }
      doc.space(18);
      section(doc, "Who paid what");
      row(doc, [{ text: "Person", w: 0.34 }, { text: "Paid", w: 0.22, align: "right" }, { text: "Share", w: 0.22, align: "right" }, { text: "Balance", w: 0.22, align: "right" }], { head: true });
      s.bals.forEach(function (b) {
        row(doc, [{ text: b.name, w: 0.34 }, { text: money(b.paid), w: 0.22, align: "right" }, { text: money(b.share), w: 0.22, align: "right" },
          { text: (b.net > 0 ? "gets " : b.net < 0 ? "owes " : "") + money(Math.abs(b.net)), w: 0.22, align: "right", weight: 600, color: b.net > 0 ? GOOD : b.net < 0 ? WARN : INK }]);
      });
      doc.space(18);
      section(doc, "Spends");
      row(doc, [{ text: "What", w: 0.3 }, { text: "Paid by", w: 0.2 }, { text: "Split", w: 0.3 }, { text: "Amount", w: 0.2, align: "right" }], { head: true });
      pl.expenses.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); }).forEach(function (e) {
        row(doc, [{ text: e.what || "Spend", w: 0.3 }, { text: nameOf(e.paidBy), w: 0.2 }, { text: splitWords(e), w: 0.3, color: MUTED }, { text: money(S.toPaise(e.amount)), w: 0.2, align: "right", weight: 600 }]);
      });
      if ((pl.settlements || []).length) {
        doc.space(18);
        section(doc, "Already paid back");
        pl.settlements.forEach(function (x) { row(doc, [{ text: nameOf(x.from) + " paid " + nameOf(x.to), w: 0.75 }, { text: money(S.toPaise(x.amount)), w: 0.25, align: "right" }]); });
      }
      return savePdf(doc, fileName(planTitle(pl)), btn);
    }).catch(function () { PW.setLoading(btn, false); PW.toastError("Could not make the PDF."); });
  }

  /* ================================================================ wiring */
  function showMode(m, focus) {
    $("quickView").hidden = m !== "quick";
    $("plansView").hidden = m !== "plans";
    state.store.mode = m; save();
    if (m === "plans" && !state.plan) renderPlanList();
    if (focus && m === "quick") $("qAmount").focus({ preventScroll: true });
  }
  function createPlan(fromQuick) {
    if (state.store.plans.length >= MAX_PLANS) { PW.toastError("You have " + MAX_PLANS + " plans. Delete an old one first."); return null; }
    var me = newPerson(state.myName || "You", true), pl = { id: uid(), name: "", created: Date.now(), updated: Date.now(), people: [me], expenses: [], settlements: [] };
    if (fromQuick) {
      var n = Number($("qPeople").value), names = qNames(n), r = S.quick(q());
      pl.name = $("qWhat").value.trim().slice(0, 60);
      me.name = (state.store.quick.names || [])[0] ? names[0] : me.name;
      if (inr() && validUpi($("qUpi").value.trim())) me.upi = PWPay.normVpa($("qUpi").value.trim());
      for (var i = 1; i < Math.min(n, MAX_PEOPLE); i++) pl.people.push(newPerson(names[i]));
      pl.expenses.push({ id: uid(), at: Date.now(), what: pl.name || "Bill", amount: r.total / 100, paidBy: me.id, mode: "equal", among: pl.people.map(function (p) { return p.id; }) });
    }
    state.store.plans.push(pl); save();
    return pl;
  }

  function wire() {
    document.querySelectorAll('input[name="splitMode"]').forEach(function (r) {
      r.addEventListener("change", function () { if (r.checked) showMode(r.value); });
    });
    // one bill
    ["qAmount", "qWhat", "qPeople", "qUpi"].forEach(function (id) { $(id).addEventListener("input", function () { renderQuick(); keepQuick(); }); });
    $("qRound").addEventListener("change", function () { renderQuick(); keepQuick(); });
    document.querySelectorAll('input[name="qTip"]').forEach(function (r) { r.addEventListener("change", function () { renderQuick(); keepQuick(); }); });
    function step(d) {
      var n = Math.min(Math.max((Number($("qPeople").value) || 2) + d, 2), 100);
      $("qPeople").value = n; renderQuick(); keepQuick();
    }
    $("qLess").addEventListener("click", function () { step(-1); });
    $("qMore").addEventListener("click", function () { step(1); });
    $("qPeople").addEventListener("blur", function () { var n = Math.round(Number(this.value)); this.value = Math.min(Math.max(isFinite(n) ? n : 2, 2), 100); renderQuick(); keepQuick(); });
    $("qNames").addEventListener("input", function (e) {
      var i = Number(e.target.getAttribute("data-i"));
      var names = state.store.quick.names = state.store.quick.names || [];
      names[i] = e.target.value.slice(0, 40);
      renderQuick(); save();
    });
    $("qPdf").addEventListener("click", quickPdf);
    $("qShare").addEventListener("click", function () { share(quickText(), ($("qWhat").value.trim() || "Bill") + " split"); });
    $("qToPlan").addEventListener("click", function () {
      var pl = createPlan(true);
      if (!pl) return;
      $("modePlans").checked = true; showMode("plans");
      openPlan(pl.id, true);
      PW.toastSuccess("Group plan made. Add names, more spends, and who paid.");
    });

    // plans
    $("newPlan").addEventListener("click", function () {
      var pl = createPlan(false);
      if (!pl) return;
      openPlan(pl.id, true);
      $("planName").focus();
    });
    $("planCards").addEventListener("click", function (e) {
      var b = e.target.closest("[data-plan]"); if (b) openPlan(b.getAttribute("data-plan"), true);
    });
    $("backToPlans").addEventListener("click", function () { if (history.state && history.state.plan) history.back(); else closePlan(false); });
    window.addEventListener("popstate", function () {
      var m = /^#plan-(.+)$/.exec(location.hash);
      if (m) { $("modePlans").checked = true; showMode("plans"); openPlan(m[1], false); }
      else if (state.plan) closePlan(true);
    });
    $("planName").addEventListener("input", function () { state.plan.name = this.value.slice(0, 60); touch(); });
    $("personName").addEventListener("input", function () { $("personMsg").textContent = ""; });   // an old warning goes once they type
    $("addPerson").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("personName").value.trim().replace(/\s+/g, " ").slice(0, 40), msg = $("personMsg");
      if (!name) { msg.textContent = "Type a name first."; $("personName").focus(); return; }
      if (state.plan.people.some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })) { msg.textContent = name + " is already in this plan. Add a surname or an initial."; $("personName").focus(); return; }
      if (state.plan.people.length >= MAX_PEOPLE) { msg.textContent = "A plan can have up to " + MAX_PEOPLE + " people."; return; }
      msg.textContent = "";
      var p = newPerson(name);
      state.plan.people.push(p);
      // new people join an "equally" split being typed
      var vals = readAmong(); vals[p.id] = mode() === "equal" ? true : (mode() === "shares" ? "1" : "");
      touch(); renderPeople(); renderAmong(vals); renderSummary();
      $("personName").value = ""; $("personName").focus();
    });
    $("peopleList").addEventListener("click", function (e) {
      var ed = e.target.closest("[data-edit-person]"), sv = e.target.closest("[data-save-person]"), rm = e.target.closest("[data-remove-person]");
      if (ed) {
        var id = ed.getAttribute("data-edit-person");
        state.personOpen = state.personOpen === id ? null : id;
        renderPeople();
        if (state.personOpen) $("pn-" + id).focus();
        else { var again = document.querySelector('[data-edit-person="' + id + '"]'); if (again) again.focus(); }
      } else if (sv) {
        var pid = sv.getAttribute("data-save-person"), p = personById(pid), nIn = $("pn-" + pid), uIn = $("pu-" + pid);
        var nm = nIn.value.trim().replace(/\s+/g, " ").slice(0, 40), up = uIn ? uIn.value.trim().replace(/\s+/g, "") : p.upi;
        var ok = setError(nIn, !nm ? "Type a name." : state.plan.people.some(function (x) { return x.id !== pid && x.name.toLowerCase() === nm.toLowerCase(); }) ? "Someone in this plan already has that name." : "");
        if (uIn) ok = setError(uIn, up && !validUpi(up) ? "That does not look like a UPI ID, like name@okaxis." : "") && ok;
        if (!ok) return;
        p.name = nm; p.upi = up ? PWPay.normVpa(up) : "";
        state.personOpen = null;
        touch(); renderPeople(); renderAmong(readAmong()); renderSpends(); renderSummary();
        var btn = document.querySelector('[data-edit-person="' + pid + '"]'); if (btn) btn.focus();
      } else if (rm && !rm.disabled) {
        var rid = rm.getAttribute("data-remove-person");
        state.plan.people = state.plan.people.filter(function (x) { return x.id !== rid; });
        state.personOpen = null;
        touch(); renderPlan();
        $("personName").focus();
      }
    });
    $("peopleList").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches(".person-edit input")) { e.preventDefault(); var b = e.target.closest(".person").querySelector("[data-save-person]"); if (b) b.click(); }
      if (e.key === "Escape" && state.personOpen) { var id = state.personOpen; state.personOpen = null; renderPeople(); var x = document.querySelector('[data-edit-person="' + id + '"]'); if (x) x.focus(); }
    });
    document.querySelectorAll('input[name="sMode"]').forEach(function (r) { r.addEventListener("change", function () { renderAmong({}); }); });
    $("amongList").addEventListener("input", checkAmong);
    $("amongList").addEventListener("change", checkAmong);
    $("sAmount").addEventListener("input", checkAmong);
    $("spendForm").addEventListener("submit", submitSpend);
    $("spendCancel").addEventListener("click", function () { resetSpendForm(true); renderSpends(); });
    $("spendList").addEventListener("click", async function (e) {
      var ed = e.target.closest("[data-edit-spend]"), del = e.target.closest("[data-del-spend]");
      if (ed) editSpend(ed.getAttribute("data-edit-spend"));
      if (del) {
        var id = del.getAttribute("data-del-spend"), ex = state.plan.expenses.filter(function (x) { return x.id === id; })[0];
        if (!ex) return;
        var ok = await PW.confirm("Delete \u201c" + (ex.what || "this spend") + "\u201d (" + money(S.toPaise(ex.amount)) + ")? The balances change.", { title: "Delete this spend?", confirmLabel: "Delete" });
        if (!ok) return;
        state.plan.expenses = state.plan.expenses.filter(function (x) { return x.id !== id; });
        if (state.editing === id) resetSpendForm(true);
        touch(); renderPeople(); renderSpends(); renderSummary();
        PW.toast("Spend deleted.", "info");
      }
    });
    $("settleList").addEventListener("click", function (e) {
      var pd = e.target.closest("[data-paid]"), qb = e.target.closest("[data-qr]");
      if (pd) {
        var m = state.moves[Number(pd.getAttribute("data-paid"))]; if (!m) return;
        state.plan.settlements = state.plan.settlements || [];
        state.plan.settlements.push({ id: uid(), from: m.from, to: m.to, amount: m.amount / 100, at: Date.now() });
        touch(); renderPeople(); renderSummary();
        PW.toastSuccess(m.fromName + " paid " + m.toName + " " + money(m.amount) + ".");
        var first = $("settleList").querySelector("button, a"); (first || $("planPdf")).focus();
      }
      if (qb) {
        var mv = state.moves[Number(qb.getAttribute("data-qr"))], to = mv && personById(mv.to);
        if (to) showQr(upiLink(to.upi, to.name, mv.amount, planTitle(state.plan)), mv.fromName + " pays " + to.name + " " + money(mv.amount));
      }
    });
    $("paidBackList").addEventListener("click", function (e) {
      var u = e.target.closest("[data-undo]"); if (!u) return;
      state.plan.settlements = state.plan.settlements.filter(function (x) { return x.id !== u.getAttribute("data-undo"); });
      touch(); renderPeople(); renderSummary();
      PW.toast("Undone.", "info");
    });
    $("qrClose").addEventListener("click", closeQr);
    $("qrModal").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeQr(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("qrModal").classList.contains("is-open")) closeQr(); });
    $("planPdf").addEventListener("click", planPdf);
    $("planShare").addEventListener("click", function () { share(planText(), planTitle(state.plan)); });
    $("deletePlan").addEventListener("click", function () {
      var pl = state.plan; if (!pl) return;
      state.store.plans = state.store.plans.filter(function (x) { return x.id !== pl.id; });
      save();
      PW.toast("\u201c" + planTitle(pl) + "\u201d is deleted.", "info");
      if (history.state && history.state.plan) history.back(); else closePlan(false);
    });

    // my share into my own budget
    $("planMine").addEventListener("click", function () {
      var s = planSums(state.plan), already = Math.round(((state.plan.mine && state.plan.mine.amount) || 0) * 100), add = s.mine.share - already;
      var cats = state.budgets.filter(function (b) { return window.PWLogic ? PWLogic.isSpendCategory(b.category) : true; });
      $("mineCat").innerHTML = cats.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>"; }).join("");
      var guess = null;
      try { guess = PWRemark.resolve(planTitle(state.plan), { categories: cats.map(function (b) { return b.category; }), model: window.PW_REMARK_MODEL }).category; } catch (e) { guess = null; }
      var hit = cats.filter(function (b) { return b.category === guess; })[0] || cats.filter(function (b) { return /travel|trip|holiday|outing|food|fun|entertain/i.test(b.category); })[0];
      if (hit) $("mineCat").value = hit.id;
      $("mineText").textContent = (already ? "Your share grew by " : "Your share of \u201c" + planTitle(state.plan) + "\u201d is ") + money(add) + ". Add it to this month\u2019s spending?";
      $("mineBox").hidden = false;
      $("mineCat").focus();
    });
    $("mineCancel").addEventListener("click", function () { $("mineBox").hidden = true; $("planMine").focus(); });
    $("mineSave").addEventListener("click", function () {
      var btn = this, pl = state.plan, s = planSums(pl), already = Math.round(((pl.mine && pl.mine.amount) || 0) * 100), add = s.mine.share - already;
      if (!(add > 0) || btn.classList.contains("is-loading")) return;
      PW.setLoading(btn, true);
      PWPay.record(supabase, { ref: ("split-" + pl.id + "-" + s.mine.share).slice(0, 64), budgetId: $("mineCat").value, amount: add / 100,
        remark: (planTitle(pl) + " (my share)").slice(0, 140), method: "shared", paidAt: new Date().toISOString() })
        .then(function () {
          PW.setLoading(btn, false);
          pl.mine = { amount: s.mine.share / 100, at: Date.now() };
          touch(); renderSummary();
          $("mineBox").hidden = true;
          PW.toastSuccess(money(add) + " added to your spending.");
        }, function (err) {
          PW.setLoading(btn, false);
          PW.toastError("Could not add it" + (err && err.message ? ": " + err.message : "") + ".");
        });
    });
  }

  document.addEventListener("DOMContentLoaded", async function () {
    var s = await supabase.auth.getSession();
    if (!s.data || !s.data.session) { PW.toLogin(); return; }
    state.user = s.data.session.user;
    load();
    wire();
    restoreQuick();
    renderQuick();
    var hashPlan = /^#plan-(.+)$/.exec(location.hash);
    if (hashPlan || state.store.mode === "plans") { $("modePlans").checked = true; showMode("plans"); }
    else showMode("quick");
    if (hashPlan) openPlan(hashPlan[1], false);
    supabase.from("profiles").select("first_name, avatar_base64").eq("id", state.user.id).maybeSingle().then(function (r) {
      var d = r.data || {};
      if (d.avatar_base64 && $("profilePicture")) $("profilePicture").src = d.avatar_base64;
      state.myName = String(d.first_name || "").trim().slice(0, 40);
      if (state.myName) {
        var first = $("qNames").querySelector('input[data-i="0"]');
        if (first) first.placeholder = state.myName;
        renderQuick();
      }
    });
    supabase.from("budgets").select("id, category").order("category").then(function (r) {
      state.budgets = r.error ? [] : r.data || [];
      if (state.plan) renderSummary();
    });
  });
})();
