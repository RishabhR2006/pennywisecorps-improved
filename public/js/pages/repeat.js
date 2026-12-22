/* repeat.html: payments that come back every month (table repeats; the server adds "auto" ones on their day,
   "ask" ones wait for a tap). Also opened from Bills and Streaming with the details filled in:
   repeat.html?name=Electricity&amount=1200&day=5&source=bill#add
   "Found in your spending": payments of the last 6 months that look monthly (PWLogic.findRepeats). "Not a repeat" is
   remembered on this device as a scrambled code (no names or UPI IDs), in "pennywise_repeat_no_<account id>". */
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  "use strict";
  var L = window.PWLogic;
  var state = { user: null, repeats: [], budgets: [], added: {}, editing: null, rules: { remark: {}, payee: {} }, picked: false, prefill: null,
                payments: null, found: [] };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n) { return PW.money(n, Number(n) % 1 ? 2 : 0); }
  function now() { return new Date(); }
  function curMonth() { var d = now(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }
  function yyyymm() { var d = now(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0"); }
  function lastDay() { var d = now(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
  function dueDay(r) { return Math.min(r.day_of_month, lastDay()); }
  function ordinal(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function doneThisMonth(r) { return r.last_month && String(r.last_month).slice(0, 10) >= curMonth(); }
  function missing(err) { return err && /repeats|pw_repeat|schema cache|does not exist|relation/i.test(err.message || ""); }
  function spendBudgets() { return state.budgets.filter(function (b) { return L.isSpendCategory(b.category); }); }

  /* ---------------------------------------------------------------- loading */
  async function load() {
    var s = await supabase.auth.getSession();
    if (!s.data || !s.data.session) { PW.toLogin(); return; }
    state.user = s.data.session.user;
    var d = now(), monthStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
    var res = await Promise.all([
      supabase.from("repeats").select("*").order("day_of_month").order("name"),
      supabase.from("budgets").select("id, category, amount, spent").order("category"),
      supabase.from("payments").select("client_ref, amount").like("client_ref", "rep-%").gte("paid_at", monthStart).limit(500),
      window.PWPay ? PWPay.loadRules(supabase) : Promise.resolve({ remark: {}, payee: {} })
    ]);
    if (res[0].error) {
      if (missing(res[0].error)) { $("dbNotice").hidden = false; $("addBtn").disabled = true; }
      else PW.toastError("Could not load your repeating payments: " + res[0].error.message);
      render();
      return;
    }
    state.repeats = res[0].data || [];
    state.budgets = res[1].data || [];
    state.added = {};
    (res[2].data || []).forEach(function (p) { state.added[p.client_ref] = true; });
    state.rules = res[3];
    render();
    loadAvatar();
    findCharges();
  }

  /* ---------------------------------------------------------------- found in your spending */
  function noKey() { return "pennywise_repeat_no_" + state.user.id; }
  function scramble(k) {                        // FNV-1a: the same code for the same payee, not readable
    var h = 0x811c9dc5;
    for (var i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619) >>> 0;
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function dismissed() {
    try { var v = JSON.parse(localStorage.getItem(noKey()) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  async function loadPayments() {
    var since = new Date(now().getTime() - 190 * 86400000).toISOString(), rows = [];
    for (var from = 0; from < 4000; from += 1000) {
      var r = await supabase.from("payments").select("amount, payee_name, payee_vpa, remark, paid_at, budget_id, category, client_ref")
        .gte("paid_at", since).order("paid_at", { ascending: false }).range(from, from + 999);
      if (r.error) return null;
      rows = rows.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
    }
    return rows;
  }
  async function findCharges() {
    if (!L.findRepeats || !$("dbNotice").hidden) return;
    if (!state.payments) state.payments = await loadPayments();
    if (!state.payments) { $("foundCard").hidden = true; return; }
    var no = {}; dismissed().forEach(function (k) { no[k] = true; });
    state.found = L.findRepeats(state.payments, state.repeats, now()).filter(function (s) { return !no[scramble(s.key)]; }).slice(0, 8);
    renderFound();
  }
  function renderFound() {
    var list = state.found, card = $("foundCard");
    card.hidden = !list.length;
    if (!list.length) { $("foundList").innerHTML = ""; return; }
    $("foundSub").textContent = (list.length === 1 ? "This looks like it comes" : "These look like they come") +
      " back every month. Add " + (list.length === 1 ? "it" : "them") + ", and PennyWise reminds you and keeps the money aside.";
    $("foundList").innerHTML = list.map(function (s, i) {
      var last = s.last.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      return '<li class="row-item" style="--i:' + i + '">' +
        '<span class="row-icon" aria-hidden="true"><i class="fas fa-rotate"></i></span>' +
        '<span style="min-width:0"><span class="row-title">' + esc(s.name) + "</span>" +
        '<span class="row-sub"><span>Around the ' + esc(ordinal(s.day)) + "</span><span>Paid " + s.count + " times, last on " + esc(last) + "</span>" +
        (s.category ? "<span>" + esc(s.category) + "</span>" : "") + "</span></span>" +
        '<span class="row-end"><span class="row-amount num">' + esc(money(s.amount)) + "</span>" +
        '<button type="button" class="btn btn-primary btn-sm" data-found-add="' + i + '" aria-label="Add ' + esc(s.name) + ' as a repeating payment"><i class="fas fa-plus" aria-hidden="true"></i>Add</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-found-no="' + i + '" aria-label="' + esc(s.name) + ' is not a repeating payment">Not a repeat</button></span></li>';
    }).join("");
  }
  $("foundList").addEventListener("click", function (e) {
    var add = e.target.closest("[data-found-add]"), no = e.target.closest("[data-found-no]");
    if (add) {
      var s = state.found[Number(add.getAttribute("data-found-add"))]; if (!s) return;
      openForm(null, { name: s.name, amount: s.amount, day: s.day, vpa: s.vpa, budgetId: s.budgetId, source: "manual", found: true,
                       paidThisMonth: s.last >= new Date(now().getFullYear(), now().getMonth(), 1) });
    } else if (no) {
      var t = state.found[Number(no.getAttribute("data-found-no"))]; if (!t) return;
      var keep = dismissed(); keep.push(scramble(t.key));
      try { localStorage.setItem(noKey(), JSON.stringify(keep.slice(-300))); } catch (err) { /* storage off: hidden until reload */ }
      state.found = state.found.filter(function (x) { return x !== t; });
      renderFound();
      PW.toast(t.name + " will not be suggested again.", "info");
      var next = $("foundList").querySelector("button") || $("addBtn"); if (next) next.focus();
    }
  });
  function loadAvatar() {
    supabase.from("profiles").select("avatar_base64").eq("id", state.user.id).maybeSingle().then(function (r) {
      var pic = $("profilePicture");
      if (r.data && pic && r.data.avatar_base64 && r.data.avatar_base64 !== "PFP.png") pic.src = r.data.avatar_base64;
    });
  }

  /* ---------------------------------------------------------------- list */
  function statusOf(r) {
    var today = now().getDate();
    if (!r.active) return { text: "Paused", cls: "is-done", done: true };
    if (doneThisMonth(r)) {
      var added = state.added["rep-" + r.id + "-" + yyyymm()];
      return { text: added ? "Added this month" : "Skipped this month", cls: "is-done", done: true, skipped: !added };
    }
    var dd = dueDay(r);
    if (dd < today) return { text: "Was due on the " + ordinal(dd), cls: "is-ask", due: true };
    if (dd === today) return { text: r.mode === "auto" ? "Being added today" : "Due today", cls: "is-ask", due: true };
    var n = dd - today;
    return { text: n === 1 ? "Tomorrow" : "In " + n + " days", cls: "" };
  }
  function render() {
    var list = $("repeatList"), empty = $("repeatEmpty");
    var items = state.repeats;
    $("icsBtn").hidden = !items.length;
    if (!items.length) {
      list.innerHTML = "";
      empty.hidden = !$("dbNotice").hidden;          // the empty state only when the database is ready
      summary();
      return;
    }
    empty.hidden = true;
    var upi = PW.currency() === "INR";
    list.innerHTML = items.map(function (r, i) {
      var st = statusOf(r);
      var cat = r.category ? esc(r.category) : '<span class="import-note is-bad">No category: open it to pick one</span>';
      var actions = "";
      // Not done this month yet: pay it (UPI), add it, or skip it, also ahead of its day (paid early, or not needed).
      if (r.active && !st.done) {
        var waiting = st.due && r.mode === "ask", canPay = r.mode === "ask" && upi && r.payee_vpa;
        if (canPay) {
          var link = "pay.html?pa=" + encodeURIComponent(r.payee_vpa) + "&pn=" + encodeURIComponent(r.name) + "&am=" + encodeURIComponent(r.amount) +
            "&tn=" + encodeURIComponent(r.remark || r.name) + "&rep=" + encodeURIComponent(r.id);
          actions += '<a class="btn ' + (waiting ? "btn-primary" : "btn-outline") + ' btn-sm" href="' + esc(link) + '"><i class="fas fa-qrcode" aria-hidden="true"></i>Pay</a>';
        }
        actions += '<button type="button" class="btn ' + (waiting && !canPay ? "btn-primary" : "btn-outline") + ' btn-sm" data-now="' + esc(r.id) +
                     '" aria-label="Add ' + esc(r.name) + ' to this month\u2019s spending' + (st.due ? "" : " now") + '">' + (st.due ? "Add" : "Add now") + "</button>" +
                   '<button type="button" class="btn btn-ghost btn-sm" data-skip="' + esc(r.id) + '" aria-label="Skip ' + esc(r.name) + ' this month">Skip</button>';
      } else if (r.active && st.skipped) {
        // skipped by mistake, or it came after all
        actions += '<button type="button" class="btn btn-ghost btn-sm" data-now="' + esc(r.id) + '" aria-label="Add ' + esc(r.name) + ' to this month\u2019s spending after all">Add after all</button>';
      }
      return '<li class="row-item' + (r.active ? "" : " is-off") + '" style="--i:' + i + '">' +
        '<span class="row-icon" aria-hidden="true"><i class="fas ' + (r.source === "bill" ? "fa-file-invoice" : r.source === "ott" ? "fa-tv" : "fa-repeat") + '"></i></span>' +
        '<span style="min-width:0"><span class="row-title">' + esc(r.name) + "</span>" +
        '<span class="row-sub"><span>' + esc(ordinal(r.day_of_month)) + " of each month</span><span>" + cat + "</span>" +
        '<span class="tag ' + (r.mode === "auto" ? "is-auto" : "is-ask") + '">' + (r.mode === "auto" ? "Added by itself" : "Asks first") + "</span>" +
        '<span class="tag ' + st.cls + '">' + esc(st.text) + "</span></span></span>" +
        '<span class="row-end"><span class="row-amount num">' + esc(money(r.amount)) + "</span>" + actions +
        '<button type="button" class="icon-btn" data-edit="' + esc(r.id) + '" aria-label="Change ' + esc(r.name) + '"><i class="fas fa-pen" aria-hidden="true"></i></button></span></li>';
    }).join("");
    summary();
  }
  function summary() {
    var active = state.repeats.filter(function (r) { return r.active; });
    var total = active.reduce(function (s, r) { return s + Number(r.amount); }, 0);
    var left = active.filter(function (r) { return !doneThisMonth(r); });
    var done = active.filter(doneThisMonth);
    $("sumMonthly").textContent = money(total);
    $("sumCount").textContent = active.length === 1 ? "1 payment" : active.length + " payments";
    $("sumLeft").textContent = money(left.reduce(function (s, r) { return s + Number(r.amount); }, 0));
    $("sumLeftNote").textContent = left.length ? "Kept aside in \u201cSafe to spend today\u201d" : "Nothing left this month";
    $("sumDone").textContent = String(done.length);
    $("sumDoneNote").textContent = done.length ? "of " + active.length + " this month" : "None yet this month";
  }

  $("repeatList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-now], [data-skip], [data-edit]");
    if (!b) return;
    if (b.dataset.edit) { openForm(state.repeats.filter(function (r) { return r.id === b.dataset.edit; })[0]); return; }
    var id = b.dataset.now || b.dataset.skip, add = !!b.dataset.now;
    var r = state.repeats.filter(function (x) { return x.id === id; })[0];
    PW.setLoading(b, true);
    supabase.rpc(add ? "pw_repeat_now" : "pw_repeat_skip", { p_repeat: id }).then(function (res) {
      PW.setLoading(b, false);
      if (res.error) { PW.toastError(res.error.message); return; }
      if (add) {
        PW.toastSuccess(r.name + ": " + money(r.amount) + " added to " + (r.category || "your spending") + ".");
        var row = state.budgets.filter(function (x) { return x.id === r.budget_id; })[0];
        if (row && PW.budgetWarning) PW.budgetWarning(row, Number(r.amount));
      } else PW.toast(r.name + " is skipped this month. It comes back next month.", "info");
      load();
    }, function () { PW.setLoading(b, false); PW.toastError("You seem to be offline. Try again when you are back."); });
  });

  /* ---------------------------------------------------------------- the form */
  var modal = $("repeatModal");
  var newCat = PWPay.newCategoryBox($("rCategory"), "rNewCat");
  newCat.input.addEventListener("input", function () { state.picked = true; $("rWhy").textContent = ""; $("rWhy").className = "cat-why"; });
  function fillSelects(r) {
    var cats = spendBudgets();
    $("rCategory").innerHTML = PWPay.categoryOptions(cats);
    if (r && r.budget_id) $("rCategory").value = r.budget_id;
    if ($("rCategory").selectedIndex < 0) $("rCategory").value = "";
    newCat.clear();
    var days = "";
    for (var d = 1; d <= 31; d++) days += '<option value="' + d + '">' + ordinal(d) + (d >= 29 ? " (or the last day)" : "") + "</option>";
    $("rDay").innerHTML = days;
  }
  function setErr(id, text) {
    var input = $(id), out = $(id + "-error");
    if (out) out.textContent = text || "";
    if (input) { input.classList.toggle("is-invalid", !!text); input.setAttribute("aria-invalid", text ? "true" : "false"); }
  }
  function openForm(r, prefill) {
    state.editing = r || null;
    state.fromFound = !r && prefill && prefill.found ? prefill : null;
    state.picked = !!r;
    fillSelects(r);
    $("repeatModalTitle").textContent = r ? "Change " + r.name : "Add a repeating payment";
    $("rName").value = r ? r.name : (prefill && prefill.name) || "";
    $("rAmount").value = r ? Number(r.amount) : (prefill && prefill.amount) || "";
    $("rDay").value = String(r ? r.day_of_month : (prefill && prefill.day) || Math.min(now().getDate() + 1, 28));
    $("rVpa").value = r ? (r.payee_vpa || "") : (prefill && prefill.vpa) || "";
    (r && r.mode === "auto" ? $("rModeAuto") : $("rModeAsk")).checked = true;
    $("rActive").checked = r ? !!r.active : true;
    $("rActiveRow").hidden = !r;
    $("rDelete").hidden = !r;
    ["rName", "rAmount", "rVpa"].forEach(function (id) { setErr(id, ""); });
    $("rMsg").textContent = ""; $("rMsg").className = "form-message";
    $("rVpa").closest(".pw-field").hidden = PW.currency() !== "INR";
    if (!spendBudgets().length) { $("rMsg").className = "form-message notice is-warn"; $("rMsg").innerHTML = 'Make your budget plan first, so repeating payments have categories to go into. <a href="detail.html">Plan your budget</a>'; }
    if (!r && prefill && prefill.budgetId && spendBudgets().some(function (b) { return b.id === prefill.budgetId; })) {
      $("rCategory").value = prefill.budgetId;          // the category those payments are already in
      state.picked = true;
      var cat = spendBudgets().filter(function (b) { return b.id === prefill.budgetId; })[0];
      $("rWhy").className = "cat-why is-sure";
      $("rWhy").innerHTML = '<i class="fas fa-check" aria-hidden="true"></i>Same as those payments: ' + esc(cat.category);
    } else guessCategory();
    syncNow();
    modal.classList.add("is-open");
    $("addBtn").setAttribute("aria-expanded", "true");
  }
  function closeForm() { modal.classList.remove("is-open"); $("addBtn").setAttribute("aria-expanded", "false"); state.editing = null; }
  function guessCategory() {
    if (state.picked || !window.PWRemark) { $("rWhy").textContent = ""; $("rWhy").className = "cat-why"; return; }
    var name = $("rName").value.trim();
    var cats = spendBudgets();
    if (!name || !cats.length) { $("rWhy").textContent = ""; $("rWhy").className = "cat-why"; $("rCategory").value = ""; newCat.clear(); return; }
    var res = PWRemark.resolve(name, { categories: cats.map(function (b) { return b.category; }), rules: state.rules, payee: $("rVpa").value, model: window.PW_REMARK_MODEL });
    var row = res && res.category ? cats.filter(function (b) { return b.category === res.category; })[0] : null;
    if (row) {
      $("rCategory").value = row.id;
      newCat.clear();
      $("rWhy").className = "cat-why " + (res.sure ? "is-sure" : "is-guess");
      $("rWhy").innerHTML = '<i class="fas ' + (res.sure ? "fa-check" : "fa-wand-magic-sparkles") + '" aria-hidden="true"></i>' +
        (res.sure ? "Goes to " + esc(row.category) : "Looks like " + esc(row.category) + ". Change it if not.");
    } else {
      var missing = PWPay.missingCategory(res);
      if (missing) newCat.open(missing); else { $("rCategory").value = ""; newCat.clear(); }
      $("rWhy").className = "cat-why" + (missing ? " is-guess" : "");
      $("rWhy").innerHTML = missing ? '<i class="fas fa-circle-question" aria-hidden="true"></i><span>Nothing in your plan fits this yet. Add this category, or choose another.</span>' : "";
    }
  }
  /* A new one whose day has already passed this month: start next month, or add this month's now. */
  function syncNow() {
    var day = parseInt($("rDay").value, 10) || 1;
    var passed = Math.min(day, lastDay()) < now().getDate();
    var show = !state.editing && passed;
    $("rNowBox").hidden = !show;
    if (show) $("rNowLegend").textContent = "This month's was due on the " + ordinal(Math.min(day, lastDay())) + ".";
  }
  $("rName").addEventListener("input", function () { setErr("rName", ""); guessCategory(); });
  $("rVpa").addEventListener("input", function () { setErr("rVpa", ""); });
  $("rAmount").addEventListener("input", function () { setErr("rAmount", ""); });
  $("rCategory").addEventListener("change", function () { state.picked = true; $("rWhy").textContent = ""; $("rWhy").className = "cat-why"; });
  $("rDay").addEventListener("change", syncNow);
  modal.querySelector(".pw-modal-close").addEventListener("click", closeForm);
  modal.querySelector("[data-close]").addEventListener("click", closeForm);
  modal.addEventListener("click", function (e) { if (e.target === modal) closeForm(); });
  $("addBtn").addEventListener("click", function () { openForm(null); });
  $("emptyAdd").addEventListener("click", function () { openForm(null); });

  $("repeatForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var btn = $("rSave");
    if (btn.classList.contains("is-loading")) return;
    var name = $("rName").value.trim().replace(/\s+/g, " ");
    var amount = Math.round((parseFloat($("rAmount").value) || 0) * 100) / 100;
    var vpa = $("rVpa").value.trim().toLowerCase();
    var budgetId = $("rCategory").value;
    var ok = true;
    if (!name) { setErr("rName", "Give it a name, like Rent or Netflix."); ok = false; }
    if (!(amount > 0) || amount > 100000000) { setErr("rAmount", "Enter the amount, above zero."); ok = false; }
    if (vpa && window.PWPay && !PWPay.validVpa(vpa)) { setErr("rVpa", "That does not look like a UPI ID (name@bank)."); ok = false; }
    if (!budgetId) { $("rMsg").className = "form-message notice is-danger"; $("rMsg").textContent = "Pick the budget category it belongs to."; ok = false; }
    if (!ok) { var first = modal.querySelector(".is-invalid"); if (first) first.focus(); return; }
    PW.setLoading(btn, true);
    var budget;
    try {
      budget = await newCat.resolve(supabase, spendBudgets());
      if (!state.budgets.some(function (b) { return b.id === budget.id; })) state.budgets.push(budget);   // a retry finds it
      budgetId = budget.id;
    } catch (err) {
      PW.setLoading(btn, false);
      $("rMsg").className = "form-message notice is-danger";
      $("rMsg").textContent = (err && err.message) || "That category could not be made. Try again.";
      return;
    }
    var day = parseInt($("rDay").value, 10);
    var row = {
      name: name.slice(0, 60), amount: amount, budget_id: budgetId, category: budget ? budget.category : null, day_of_month: day,
      mode: $("rModeAuto").checked ? "auto" : "ask", payee_vpa: vpa || null, remark: name.toLowerCase().slice(0, 140),
      active: state.editing ? $("rActive").checked : true
    };
    var addNow = false;
    if (!state.editing) {
      row.source = state.prefill && state.prefill.source ? state.prefill.source : "manual";
      var passed = Math.min(day, lastDay()) < now().getDate();
      if (passed) { if ($("rNowAdd").checked) addNow = true; else row.last_month = curMonth(); }
      else if (state.fromFound && state.fromFound.paidThisMonth) row.last_month = curMonth();   // found: this month's is already in the spending
    }
    var res = state.editing
      ? await supabase.from("repeats").update(row).eq("id", state.editing.id).select().maybeSingle()
      : await supabase.from("repeats").insert(row).select().maybeSingle();
    if (res.error) {
      PW.setLoading(btn, false);
      $("rMsg").className = "form-message notice is-danger";
      $("rMsg").textContent = missing(res.error) ? "Repeating payments need the latest database update." : "Could not save: " + res.error.message;
      return;
    }
    if (addNow && res.data) {
      var now2 = await supabase.rpc("pw_repeat_now", { p_repeat: res.data.id });
      if (now2.error) PW.toastWarning("Saved, but this month's could not be added: " + now2.error.message);
      else PW.toastSuccess(name + ": " + money(amount) + " added to this month's spending.");
    }
    if (window.PWPay && state.picked && budget) PWPay.saveRule(supabase, "remark", PWRemark.key(name), budget.category);
    PW.setDone(btn, "Saved");
    PW.toastSuccess(state.editing ? "Saved." : name + " now repeats on the " + ordinal(day) + " of every month.");
    state.prefill = null;
    setTimeout(closeForm, 350);
    load();
  });

  $("rDelete").addEventListener("click", async function () {
    var r = state.editing;
    if (!r) return;
    PW.setLoading(this, true);
    var res = await supabase.from("repeats").delete().eq("id", r.id);
    PW.setLoading(this, false);
    if (res.error) { PW.toastError("Could not delete: " + res.error.message); return; }
    PW.toast(r.name + " no longer repeats. What was already added stays in your spending.", "info");
    closeForm();
    load();
  });

  $("icsBtn").addEventListener("click", function () {
    var d = now(), events = state.repeats.filter(function (r) { return r.active; }).map(function (r) {
      return { uid: "repeat-" + r.id, title: r.name + " " + money(r.amount), date: new Date(d.getFullYear(), d.getMonth(), dueDay(r)), monthlyDay: r.day_of_month,
               notes: r.mode === "auto" ? "PennyWise adds this to your spending by itself." : "Open PennyWise to add, pay or skip it." };
    });
    PW.saveFile(new Blob([L.buildIcs(events, d)], { type: "text/calendar;charset=utf-8" }), "pennywise-repeating-payments.ics");
    PW.toast("Open the file to add them to your calendar. Each one reminds you the day before and on the day.", "info", 6000);
  });

  /* ---------------------------------------------------------------- start */
  function readPrefill() {
    var p = new URLSearchParams(location.search);
    if (!p.get("name") && !p.get("amount")) return null;
    var out = {
      name: (p.get("name") || "").slice(0, 60),
      amount: Math.max(0, parseFloat(p.get("amount")) || 0) || "",
      day: Math.min(31, Math.max(1, parseInt(p.get("day"), 10) || now().getDate())),
      vpa: (p.get("vpa") || "").slice(0, 100),
      source: /^(bill|ott|manual)$/.test(p.get("source") || "") ? p.get("source") : "manual"
    };
    history.replaceState(null, "", location.pathname + location.hash);
    return out;
  }
  document.addEventListener("DOMContentLoaded", async function () {
    state.prefill = readPrefill();
    await load();
    if (!$("dbNotice").hidden) return;
    if (state.prefill || location.hash === "#add") {
      openForm(null, state.prefill);
      history.replaceState(null, "", location.pathname);
    }
  });
  window.addEventListener("pw:payment", function () { state.payments = null; load(); });
})();
