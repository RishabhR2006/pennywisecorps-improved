/* pay.html: pay a UPI ID (or add a payment already made) and file it under a budget category. */
"use strict";
// "var", not "const": supabase-js declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  var $ = function (id) { return document.getElementById(id); };
  var NEW_CAT = "__new__";
  var UPI_LIMIT = 100000;   // most UPI apps cap a payment at Rs 1 lakh

  var state = {
    userId: null,
    budgets: [],              // { id, category, amount, spent }
    scan: null,               // the last scanned UPI code: { pa, am, raw, signed } (see scannedFor)
    rules: { remark: {}, payee: {} },
    payments: [],
    historyMissing: false,
    mode: "pay",
    picked: false,            // the person chose the category by hand
    lastResolve: null,
    addRef: null,             // reference for "add one I paid", kept until it saves so a retry never doubles it
    lastSaved: null,          // { payment, fallback, budgetId, amount } for Undo
    pasteFound: null,
    plat: PWPay.platform()
  };
  var model = window.PW_REMARK_MODEL || null;   // the remark model (js/pw-remark-model.js), read on this device

  var el = {
    formStep: $("formStep"), confirmStep: $("confirmStep"), doneStep: $("doneStep"),
    form: $("payForm"), vpa: $("payeeVpa"), name: $("payeeName"), amount: $("payAmount"), remark: $("payRemark"),
    category: $("payCategory"), catWhy: $("catWhy"), catSugg: $("catSugg"), remarkHelp: $("remarkHelp"),
    paidOnField: $("paidOnField"), paidOn: $("paidOn"), pasteField: $("pasteField"), paste: $("pasteText"),
    pasteResult: $("pasteResult"), vpaOptional: $("vpaOptional"), actions: $("payActions"), recent: $("recentPayees"),
    newCat: $("newCat"), newCatName: $("newCatName"), newCatAmount: $("newCatAmount"),
    noBudget: $("noBudgetNote"), list: $("payList"), listLoader: $("listLoader"), empty: $("payEmpty"),
    total: $("monthTotal"), listSub: $("listSub")
  };

  /* ------------------------------------------------------------ small helpers */
  function esc(s) { return PW.escapeHtml(s == null ? "" : String(s)); }
  function inr(n) { return PW.formatINR(n, Number(n) % 1 ? 2 : 0); }
  function categories() { return state.budgets.map(function (b) { return b.category; }); }
  function budgetById(id) { return state.budgets.filter(function (b) { return b.id === id; })[0] || null; }
  function budgetByName(name) {
    var n = String(name || "").toLowerCase();
    return state.budgets.filter(function (b) { return b.category.toLowerCase() === n; })[0] || null;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function monthStart() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); }
  function friendlyDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var today = new Date();
    if (ymd(d) === ymd(today)) return "Today, " + d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    var y = new Date(today); y.setDate(today.getDate() - 1);
    if (ymd(d) === ymd(y)) return "Yesterday";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }
  function errText(e) {
    var m = (e && (e.message || e.error_description)) || "";
    if (/failed to fetch|network|load failed/i.test(m)) return "You seem to be offline. Nothing was saved; try again when you are connected.";
    return m || "Something went wrong. Please try again.";
  }
  function setError(input, message) {
    var wrap = input.closest(".pw-field");
    var out = wrap && wrap.querySelector(".pw-error-text");
    if (wrap) wrap.classList.toggle("has-error", !!message);
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (out) out.textContent = message || "";
    return !message;
  }
  function copy(text, what, next) {
    var done = function () { PW.toastSuccess(what + " copied" + (next ? ". " + next : "")); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text) ? done() : PW.toastError("Could not copy. Select it and copy by hand."); });
    } else if (fallbackCopy(text)) done();
    else PW.toastError("Could not copy. Select it and copy by hand.");
  }
  function fallbackCopy(text) {
    var t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    t.remove();
    return ok;
  }

  /* ------------------------------------------------------------ steps */
  function show(step) {
    el.formStep.hidden = step !== "form";
    el.confirmStep.hidden = step !== "confirm";
    el.doneStep.hidden = step !== "done";
    var target = step === "form" ? null : (step === "confirm" ? $("confirmTitle") : $("doneTitle"));
    if (target) { target.setAttribute("tabindex", "-1"); target.focus({ preventScroll: true }); }
    var card = document.querySelector(".pay-card");
    if (card && step !== "form" && card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ------------------------------------------------------------ category picker */
  function fillCategorySelect(selected) {
    var html = '<option value="">Choose a category</option>';
    state.budgets.forEach(function (b) {
      html += '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>";
    });
    html += '<option value="' + NEW_CAT + '">+ New category...</option>';
    el.category.innerHTML = html;
    if (selected && budgetById(selected)) el.category.value = selected;
  }

  function setCategory(budgetId, byHand) {
    el.category.value = budgetId || "";
    if (byHand) state.picked = true;
    setError(el.category, "");
    el.newCat.hidden = true;
  }

  var WHY = {
    remembered: function (r) { return { cls: "is-sure", icon: "fa-bookmark", text: "You filed this under " + r.category + " before." }; },
    name: function (r) { return { cls: "is-sure", icon: "fa-check", text: "Matches your " + r.category + " category." }; },
    payee: function (r) { return { cls: "is-sure", icon: "fa-user-check", text: "You filed payments to this UPI ID under " + r.category + " before." }; },
    model: function (r) {
      var kind = r.kind && r.kind.label ? r.kind.label.toLowerCase() : "";
      var same = kind && kind === r.category.toLowerCase();
      if (r.sure) return { cls: "is-sure", icon: "fa-wand-magic-sparkles", text: same ? "Looks like " + kind + "." : "Looks like " + kind + ", so " + r.category + "." };
      return { cls: "is-guess", icon: "fa-circle-question", text: "Best guess: " + r.category + ". Change it if that is wrong." };
    }
  };

  function resolveNow() {
    var remark = el.remark.value;
    if (!state.budgets.length) return;
    var r = PWRemark.resolve(remark, {
      categories: categories(), payee: el.vpa.value, rules: state.rules, model: model
    });
    state.lastResolve = r;
    if (!state.picked) {
      var b = r.category ? budgetByName(r.category) : null;
      el.category.value = b ? b.id : "";
      if (b) setError(el.category, "");
    }
    renderWhy();
  }

  function renderWhy() {
    var r = state.lastResolve;
    var chosen = budgetById(el.category.value);
    var why = null;
    if (state.picked) {
      why = chosen ? { cls: "", icon: "fa-hand-pointer", text: "You chose " + chosen.category + ". PennyWise will remember it." } : null;
    } else if (r && r.category && chosen) {
      why = WHY[r.source] ? WHY[r.source](r) : null;
    } else if (el.remark.value.trim()) {
      why = { cls: "", icon: "fa-circle-info", text: "PennyWise is not sure where this goes. Pick a category and it will remember." };
    }
    el.catWhy.className = "cat-why" + (why && why.cls ? " " + why.cls : "");
    el.catWhy.innerHTML = why ? '<i class="fas ' + why.icon + '" aria-hidden="true"></i><span>' + esc(why.text) + "</span>" : "";

    // One-tap alternatives
    var sugg = (r && r.suggestions) || [];
    var chips = sugg.filter(function (c) { return !chosen || c !== chosen.category; }).map(budgetByName).filter(Boolean);
    el.catSugg.innerHTML = chips.length && el.remark.value.trim()
      ? '<span class="muted">Or:</span> ' + chips.map(function (b) {
          return '<button type="button" class="pw-chip" data-cat="' + esc(b.id) + '">' + esc(b.category) + "</button>";
        }).join("")
      : "";
  }

  /* ------------------------------------------------------------ mode: pay now / add one I paid */
  function setMode(mode) {
    state.mode = mode;
    var add = mode === "add";
    el.pasteField.hidden = !add;
    el.paidOnField.hidden = !add;
    el.vpaOptional.hidden = !add;
    el.remarkHelp.textContent = add ? "Write what it was for, like rent, eggs or petrol." : "This note also goes to the person you pay.";
    if (add && !el.paidOn.value) el.paidOn.value = ymd(new Date());
    el.paidOn.min = ymd(monthStart());
    el.paidOn.max = ymd(new Date());
    setError(el.vpa, "");
    renderActions();
  }

  function renderActions() {
    var html = "";
    if (state.mode === "add") {
      html = '<button class="btn btn-primary btn-lg btn-block" type="submit" id="addBtn"><i class="fas fa-plus" aria-hidden="true"></i>Add to my budget</button>';
    } else if (state.plat === "app-android" || state.plat === "android") {
      html = '<button class="btn btn-primary btn-lg btn-block" type="button" data-pay="upi"><i class="fas fa-paper-plane" aria-hidden="true"></i>Pay with a UPI app</button>' +
        '<div class="row"><button class="btn btn-outline btn-sm" type="button" data-pay="qr"><i class="fas fa-qrcode" aria-hidden="true"></i>Show QR code instead</button></div>';
    } else if (state.plat === "ios" || state.plat === "app-ios") {
      html = '<div class="app-links"><span>Pay with</span>' +
        PWPay.IOS_APPS.map(function (a) {
          return '<button class="btn btn-outline btn-sm" type="button" data-pay="' + a.id + '">' + esc(a.name) + "</button>";
        }).join("") +
        '<button class="btn btn-outline btn-sm" type="button" data-pay="upi">Other UPI app</button></div>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-pay="qr"><i class="fas fa-qrcode" aria-hidden="true"></i>Show QR code instead</button>';
    } else {
      html = '<button class="btn btn-primary btn-lg btn-block" type="button" data-pay="qr"><i class="fas fa-qrcode" aria-hidden="true"></i>Show QR code to pay</button>' +
        '<p class="pay-note">Scan it with any UPI app on your phone. You approve the payment there with your UPI PIN.</p>';
    }
    el.actions.innerHTML = html;
  }

  /* ------------------------------------------------------------ checking the form */
  function readForm(forPay) {
    var ok = true;
    var vpa = PWPay.normVpa(el.vpa.value);
    if (forPay || vpa) {
      if (!vpa) ok = setError(el.vpa, "Enter the UPI ID you are paying, or scan their QR code.") && ok;
      else if (!PWPay.validVpa(vpa)) ok = setError(el.vpa, "That does not look like a UPI ID. It should look like name@bank.") && ok;
      else setError(el.vpa, "");
    } else setError(el.vpa, "");

    var amount = PWPay.toAmount(el.amount.value);
    if (!amount) ok = setError(el.amount, "Enter how much, above zero.") && ok;
    else if (amount > 100000000) ok = setError(el.amount, "That amount is too large.") && ok;
    else setError(el.amount, "");

    var budget = budgetById(el.category.value);
    if (!state.budgets.length) {
      ok = setError(el.category, "Plan your budget first, so there is a category to add this to.") && ok;
    } else if (!budget) ok = setError(el.category, "Choose a budget category.") && ok;
    else setError(el.category, "");

    var paidAt = null;
    if (!forPay) {
      var v = el.paidOn.value;
      var d = v ? new Date(v + "T12:00:00") : null;
      var today = ymd(new Date());
      if (!d || isNaN(d)) ok = setError(el.paidOn, "Choose the date you paid.") && ok;
      else if (v > today) ok = setError(el.paidOn, "That date is still to come.") && ok;
      else if (v < ymd(monthStart())) ok = setError(el.paidOn, "Only this month's payments can be added. Earlier months are closed.") && ok;
      else {
        setError(el.paidOn, "");
        paidAt = (v === today ? new Date() : d).toISOString();
      }
    }

    if (!ok) {
      var first = el.form.querySelector(".has-error input, .has-error select, .has-error textarea");
      if (first) first.focus();
      return null;
    }
    return {
      pa: vpa, pn: PWPay.cleanName(el.name.value), am: amount, remark: el.remark.value.trim().slice(0, 140),
      budgetId: budget.id, category: budget.category, paidAt: paidAt
    };
  }

  /* ------------------------------------------------------------ paying */
  // The scanned code, while this payment is still to the UPI ID it names. A changed amount replaces the code's own
  // amount, except in a signed code, which cannot change (then the plain link is used).
  function scannedFor(f) {
    var sc = state.scan;
    if (!sc || sc.pa !== f.pa) return null;
    if (sc.am == null || sc.am === f.am) return sc;
    if (sc.signed) return null;
    return { pa: sc.pa, am: f.am, signed: false, raw: sc.raw.map(function (kv) { return kv[0] === "am" ? ["am", f.am.toFixed(2)] : kv; }) };
  }
  function linkFor(p, app) {
    return PWPay.buildLink({ pa: p.pa, pn: p.pn, am: p.am, tn: p.remark, raw: p.raw || null, signed: !!p.signed }, app);
  }

  function startPay(via) {
    if (newCategoryFirst(function () { startPay(via); })) return;
    var f = readForm(true);
    if (!f) return;
    var sc = scannedFor(f);
    if (f.am > UPI_LIMIT) PW.toastWarning("Most UPI apps allow up to " + inr(UPI_LIMIT) + " in one payment.");
    var pending = {
      ref: PWPay.newRef(), pa: f.pa, pn: f.pn, am: f.am, remark: f.remark, budgetId: f.budgetId, category: f.category, repeat: state.repeatId || null,
      via: via, picked: state.picked, sure: !!(state.lastResolve && state.lastResolve.sure && !state.picked),
      source: state.lastResolve ? state.lastResolve.source : null,
      raw: sc ? sc.raw : null, signed: sc ? sc.signed : false
    };
    PWPay.savePending(pending);
    var link = linkFor(pending, via === "upi" || via === "qr" ? "" : via);

    if (via !== "qr" && state.plat === "app-android" && window.PWNative && PWNative.canPayForResult) {
      showConfirm(pending, { waiting: true });
      PWNative.pay(link).then(function (res) { onAppResult(pending, res || {}); }, function () {
        showConfirm(pending, { note: "No UPI app opened. Scan the QR code with another phone, or copy the UPI ID into your UPI app." , qr: true });
      });
      return;
    }
    showConfirm(pending, { qr: via === "qr" });
    // Leave the page for the UPI app. If nothing opens, the QR code and copy buttons are right there.
    if (via !== "qr") window.location.href = link;
  }

  function onAppResult(pending, res) {
    var status = String(res.status || "").toUpperCase();
    if (status === "SUCCESS") {
      saveFromPending(pending, "success", res.approvalRef || res.txnRef || null);
    } else if (status === "SUBMITTED") {
      showConfirm(pending, { note: "Your UPI app says the payment is still being processed. Tap Yes once your bank confirms it." });
    } else if (status === "FAILURE") {
      // Often the UPI app's fraud check on a person's UPI ID ("bank limit"): stay here with the way round it open.
      showConfirm(pending, { note: "Your UPI app says the payment failed, so no money was taken. Try again, or pay by hand below.", refused: true });
      var sum = document.querySelector("#whyRefuse summary");
      if (sum) sum.focus();
    } else if (status === "CANCELLED") {
      PWPay.clearPending();
      show("form");
      PW.toastWarning("Payment cancelled. Nothing was saved.");
    } else {
      showConfirm(pending, {});
    }
  }

  function showConfirm(p, opts) {
    opts = opts || {};
    var who = p.pn || p.pa;
    $("confirmTitle").textContent = opts.waiting ? "Finish paying in your UPI app" : "Pay " + inr(p.am) + " to " + who;
    $("confirmSub").innerHTML = esc(p.pa) + (p.remark ? " &middot; for &ldquo;" + esc(p.remark) + "&rdquo;" : "") +
      " &middot; goes under <b>" + esc(p.category) + "</b>" + (opts.note ? '<br><span class="text-warn">' + esc(opts.note) + "</span>" : "");

    var link = linkFor(p, "");
    var phone = state.plat !== "desktop";
    var qrBox = $("qrBox");
    var wantQr = opts.qr || !phone;
    if (wantQr) drawQr(link);
    qrBox.hidden = !wantQr;

    var tools = "";
    if (phone) {
      tools += '<button class="btn btn-outline btn-sm" type="button" data-tool="open"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>Open UPI app again</button>';
      tools += '<button class="btn btn-outline btn-sm" type="button" data-tool="qr" aria-expanded="' + (wantQr ? "true" : "false") + '"><i class="fas fa-qrcode" aria-hidden="true"></i>' + (wantQr ? "Hide QR code" : "Show QR code") + "</button>";
    }
    tools += '<button class="btn btn-outline btn-sm" type="button" data-tool="copy"><i class="fas fa-copy" aria-hidden="true"></i>Copy UPI ID</button>';
    tools += '<button class="btn btn-ghost btn-sm" type="button" data-tool="edit"><i class="fas fa-pen" aria-hidden="true"></i>Change details</button>';
    $("confirmTools").innerHTML = tools;
    // The help box can be missing for a minute while a new version reaches the network (older page, newer script).
    if ($("refuseSteps")) $("refuseSteps").innerHTML = refuseSteps(p, phone);
    if ($("whyRefuse")) $("whyRefuse").open = !!opts.refused;
    state.confirming = p;
    show("confirm");
  }

  // Paying a UPI ID by hand works when an app refuses one that a website opened (its fraud check, not a limit).
  function refuseSteps(p, phone) {
    var where = "choose to pay a UPI ID (in Google Pay it is <b>Pay UPI ID or number</b>)";
    var back = "<li>Come back here and tap <b>Yes, it went through</b>. PennyWise files it under <b>" + esc(p.category) + "</b>.</li>";
    if (!phone) {
      return "<li>On your phone, open your UPI app and " + where + ".</li>" +
        "<li>Type <b>" + esc(p.pa) + "</b> and enter <b>" + inr(p.am) + "</b>.</li>" + back;
    }
    return '<li><span>Copy the UPI ID.</span><br><button class="btn btn-outline btn-sm" type="button" id="refuseCopy">' +
        '<i class="fas fa-copy" aria-hidden="true"></i>Copy ' + esc(p.pa) + "</button></li>" +
      "<li>Open your UPI app and " + where + ". Paste the UPI ID and enter <b>" + inr(p.am) + "</b>.</li>" + back;
  }

  function drawQr(link) {
    try {
      var qr = qrcode(0, "M");
      qr.addData(link, "Byte");
      qr.make();
      $("qrCode").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    } catch (e) {
      $("qrCode").innerHTML = "";
      PW.toastError("Could not draw the QR code. Copy the UPI ID instead.");
    }
  }

  function saveFromPending(p, upiStatus, upiRef) {
    var yes = $("confirmYes");
    PW.setLoading(yes, true);
    PWPay.record(supabase, {
      ref: p.ref, budgetId: p.budgetId, amount: p.am, remark: p.remark, payeeName: p.pn, payeeVpa: p.pa,
      method: "upi", upiStatus: upiStatus, upiRef: upiRef
    }).then(function (res) {
      PW.setLoading(yes, false);
      PWPay.clearPending();
      learn(p.remark, p.pa, p.category, p.picked || !p.sure, p.source);
      if (p.repeat) state.repeatId = p.repeat;
      afterSave(res, p.budgetId, p.am, p.pn || p.pa, p.category);
    }, function (e) {
      PW.setLoading(yes, false);
      PW.toastError(errText(e));
    });
  }

  /* Remember the choice: next time the same remark (or this UPI ID) goes straight to that category. */
  function learn(remark, vpa, category, rememberRemark, source) {
    var key = PWRemark.key(remark);
    var jobs = [];
    if (key && rememberRemark && source !== "remembered") {
      state.rules.remark[key] = category;
      jobs.push(PWPay.saveRule(supabase, "remark", key, category));
    }
    var pk = PWRemark.payeeKey(vpa);
    if (pk && state.rules.payee[pk] !== category) {
      state.rules.payee[pk] = category;
      jobs.push(PWPay.saveRule(supabase, "payee", pk, category));
    }
    return Promise.all(jobs);
  }

  function afterSave(res, budgetId, amount, who, category) {
    state.lastSaved = { payment: res.payment || null, fallback: !!res.fallback, budgetId: budgetId, amount: amount };
    // Paid from a repeating payment (repeat.html or Coming up): this month's one is now done, so it is not added again.
    if (state.repeatId) {
      var rid = state.repeatId;
      state.repeatId = null;
      supabase.rpc("pw_repeat_skip", { p_repeat: rid }).then(function () { /* done */ }, function () { /* offline: it still shows as due */ });
    }
    $("doneTitle").textContent = inr(amount) + " added to " + category;
    $("doneSub").textContent = who ? "Paid to " + who + "." : "Saved.";
    $("undoBtn").hidden = false;
    show("done");
    resetForm();
    refreshBudgets().then(function () { showBudgetBar(budgetId); });
    loadPayments();
  }

  function showBudgetBar(budgetId) {
    var b = budgetById(budgetId);
    var box = $("doneBudget");
    if (!b) { box.hidden = true; return; }
    var spent = Number(b.spent) || 0, planned = Number(b.amount) || 0;
    var nm = $("doneBudgetName");                 // the name and " this month" apart, so a translation keeps the name as it is
    nm.textContent = b.category;
    nm.appendChild(document.createTextNode(" this month"));
    $("doneBudgetNums").textContent = planned ? inr(spent) + " of " + inr(planned) : inr(spent) + " spent";
    var pct = planned ? Math.min(100, (spent / planned) * 100) : 100;
    var bar = $("doneBudgetBar");
    bar.style.width = pct.toFixed(1) + "%";
    bar.className = "pw-progress-bar" + (planned && spent > planned ? " is-danger" : planned && spent > planned * 0.85 ? " is-warning" : " is-success");
    box.hidden = false;
  }

  function undo() {
    var s = state.lastSaved;
    if (!s) return;
    var btn = $("undoBtn");
    PW.setLoading(btn, true);
    var job;
    if (s.payment && s.payment.id) {
      job = supabase.rpc("pw_delete_payment", { p_payment: s.payment.id }).then(function (r) { if (r.error) throw r.error; });
    } else {
      job = supabase.from("budgets").select("spent").eq("id", s.budgetId).maybeSingle().then(function (cur) {
        if (cur.error) throw cur.error;
        if (!cur.data) return;
        var next = Math.max(0, Math.round(((Number(cur.data.spent) || 0) - s.amount) * 100) / 100);
        return supabase.from("budgets").update({ spent: next }).eq("id", s.budgetId).then(function (u) { if (u.error) throw u.error; });
      });
    }
    job.then(function () {
      PW.setLoading(btn, false);
      state.lastSaved = null;
      btn.hidden = true;
      $("doneTitle").textContent = "Undone";
      $("doneSub").textContent = "That payment was taken off your budget.";
      refreshBudgets().then(function () { showBudgetBar(s.budgetId); });
      loadPayments();
    }, function (e) {
      PW.setLoading(btn, false);
      PW.toastError(errText(e));
    });
  }

  /* ------------------------------------------------------------ adding a payment already made */
  function addPaid(e) {
    e.preventDefault();
    if (state.mode !== "add") return;
    if (newCategoryFirst(function () { addPaid(e); })) return;
    var f = readForm(false);
    if (!f) return;
    var btn = $("addBtn");
    if (btn && btn.classList.contains("is-loading")) return;
    if (!state.addRef) state.addRef = PWPay.newRef();
    var parsed = state.pasteFound;
    PW.setLoading(btn, true);
    var picked = state.picked, sure = !!(state.lastResolve && state.lastResolve.sure && !picked);
    var source = state.lastResolve ? state.lastResolve.source : null;
    PWPay.record(supabase, {
      ref: state.addRef, budgetId: f.budgetId, amount: f.am, remark: f.remark, payeeName: f.pn, payeeVpa: f.pa,
      method: parsed && el.paste.value.trim() ? "message" : "manual",
      upiRef: parsed && parsed.ref ? parsed.ref : null, paidAt: f.paidAt
    }).then(function (res) {
      PW.setLoading(btn, false);
      state.addRef = null;
      learn(f.remark, f.pa, f.category, picked || !sure, source);
      afterSave(res, f.budgetId, f.am, f.pn || f.pa, f.category);
    }, function (err) {
      PW.setLoading(btn, false);
      PW.toastError(errText(err));
    });
  }

  function readPaste() {
    var text = el.paste.value;
    var m = PWPay.parseMessage(text);
    state.pasteFound = text.trim() ? m : null;
    if (!text.trim()) { el.pasteResult.textContent = "PennyWise reads the amount, who was paid and the date from it. Nothing is sent anywhere."; return; }
    if (m.received) {
      el.pasteResult.innerHTML = '<span class="text-warn">This looks like money you received, not a payment. Only spending goes in your budget.</span>';
      return;
    }
    autoFill(el.amount, m.amount != null ? String(m.amount) : null);
    autoFill(el.vpa, m.payeeVpa);
    autoFill(el.name, m.payeeName);
    if (m.date && ymd(m.date) >= ymd(monthStart())) autoFill(el.paidOn, ymd(m.date));
    if (m.note) { autoFill(el.remark, m.note.slice(0, 50)); resolveNow(); }
    var bits = [];
    if (m.amount) bits.push(inr(m.amount));
    if (m.payeeName || m.payeeVpa) bits.push("paid to " + (m.payeeName || m.payeeVpa));
    if (m.date) bits.push("on " + m.date.toLocaleDateString("en-IN", { day: "numeric", month: "short" }));
    if (m.date && ymd(m.date) < ymd(monthStart())) bits.push("(an earlier month, so it cannot be added)");
    el.pasteResult.innerHTML = bits.length
      ? '<span class="text-good"><i class="fas fa-check" aria-hidden="true"></i> Found ' + esc(bits.join(" ")) + ".</span> Check the details below."
      : "Could not find an amount in that. Type the details below.";
  }

  // Fill a field from the pasted message unless the person typed something there themselves.
  function autoFill(input, value) {
    if (value == null || value === "") return;
    if (input.value && input.dataset.auto !== "1") return;
    input.value = value;
    input.dataset.auto = "1";
    setError(input, "");
  }

  /* ------------------------------------------------------------ new category */
  function saveNewCategory() {
    var name = el.newCatName.value.replace(/\s+/g, " ").trim();
    if (!name) { setError(el.newCatName, "Give the category a name."); el.newCatName.focus(); return Promise.resolve(false); }
    if (name.toLowerCase() === "income") { setError(el.newCatName, "Income is not a spending category. Pick another name."); return Promise.resolve(false); }
    var existing = budgetByName(name);
    if (existing) { setCategory(existing.id, true); renderWhy(); PW.toastInfo(existing.category + " already exists, so it is selected."); return Promise.resolve(true); }
    var amount = Math.max(0, Number(el.newCatAmount.value) || 0);
    var btn = $("newCatSave");
    PW.setLoading(btn, true);
    return supabase.from("budgets").insert({ category: name, amount: amount, spent: 0 }).select("id, category, amount, spent").single().then(function (r) {
      PW.setLoading(btn, false);
      if (r.error) { PW.toastError(errText(r.error)); return false; }
      state.budgets.push(r.data);
      fillCategorySelect(r.data.id);
      setCategory(r.data.id, true);
      el.noBudget.hidden = true;
      el.newCatName.value = ""; el.newCatAmount.value = "";
      renderWhy();
      PW.toastSuccess(name + " added to your budget");
      return true;
    }, function (e) { PW.setLoading(btn, false); PW.toastError(errText(e)); return false; });
  }
  /* Someone typed a new category and went straight to Pay or Add: make it first, then carry on. True when it took over. */
  function newCategoryFirst(then) {
    if (el.newCat.hidden || el.category.value || !el.newCatName.value.trim()) return false;
    if ($("newCatSave").classList.contains("is-loading")) return true;
    saveNewCategory().then(function (ok) { if (ok) then(); });
    return true;
  }

  /* ------------------------------------------------------------ this month's list */
  // The database hands out at most 1000 rows at a time: fetch the month in pages, so the total is always complete.
  var PAGE = 1000, MOST = 10000;
  function monthPayments() {
    var all = [];
    function page(from) {
      return supabase.from("payments")
        .select("id, budget_id, category, amount, remark, payee_name, payee_vpa, method, upi_status, paid_at, client_ref")
        .gte("paid_at", monthStart().toISOString())
        .order("paid_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + PAGE - 1)
        .then(function (r) {
          if (r.error) return r;
          all = all.concat(r.data || []);
          if ((r.data || []).length === PAGE && all.length < MOST) return page(from + PAGE);
          return { data: all, error: null };
        });
    }
    return page(0);
  }
  function loadPayments() {
    el.listLoader.hidden = state.payments.length > 0;
    return monthPayments()
      .then(function (r) {
        el.listLoader.hidden = true;
        if (r.error) {
          state.historyMissing = PWPay.missingTable(r.error);
          state.payments = [];
        } else {
          state.historyMissing = false;
          state.payments = r.data || [];
        }
        renderList();
        renderRecent();
      }, function () { el.listLoader.hidden = true; renderList(); });
  }

  var METHOD_ICON = { upi: "fa-qrcode", message: "fa-message", manual: "fa-pen" };

  function renderList() {
    var total = state.payments.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
    el.total.textContent = state.payments.length ? inr(Math.round(total * 100) / 100) : "";
    el.empty.hidden = state.payments.length > 0;
    if (state.historyMissing) el.empty.textContent = "Your payment list will show here soon. Payments you add still go into your budget.";
    el.list.innerHTML = state.payments.map(function (p) {
      var who = p.payee_name || p.payee_vpa || p.remark || "Payment";
      var cash = /^cash-/.test(p.client_ref || "");
      var meta = [p.remark && p.remark !== who ? "\u201c" + p.remark + "\u201d" : "", cash ? "Paid in cash" : "", friendlyDate(p.paid_at)].filter(Boolean).join(" \u00b7 ");
      var opts = state.budgets.map(function (b) {
        return '<option value="' + esc(b.id) + '"' + (b.id === p.budget_id ? " selected" : "") + ">" + esc(b.category) + "</option>";
      }).join("");
      if (!p.budget_id || !budgetById(p.budget_id)) opts = '<option value="" selected disabled>' + esc(p.category) + " (removed)</option>" + opts;
      return '<li class="pay-item" data-id="' + esc(p.id) + '">' +
        '<span class="pay-ico"><i class="fas ' + (cash ? "fa-money-bill-wave" : METHOD_ICON[p.method] || "fa-receipt") + '" aria-hidden="true"></i></span>' +
        '<div class="pay-main"><div class="pay-who" title="' + esc(p.payee_vpa || "") + '">' + esc(who) + "</div>" +
        '<div class="pay-meta">' + esc(meta) + "</div>" +
        '<div class="pay-cat"><label class="sr-only" for="cat-' + esc(p.id) + '">Category</label>' +
        '<select id="cat-' + esc(p.id) + '" data-move="' + esc(p.id) + '">' + opts + "</select></div></div>" +
        '<div class="pay-side"><span class="pay-amt num">' + esc(inr(p.amount)) + "</span>" +
        '<button class="btn btn-ghost btn-icon pay-del" type="button" data-del="' + esc(p.id) + '" aria-label="Delete this payment"><i class="fas fa-trash-can" aria-hidden="true"></i></button></div>' +
        "</li>";
    }).join("");
  }

  function renderRecent() {
    var seen = {}, list = [];
    state.payments.forEach(function (p) {
      if (!p.payee_vpa || seen[p.payee_vpa] || list.length >= 6) return;
      seen[p.payee_vpa] = 1;
      list.push(p);
    });
    el.recent.hidden = !list.length;
    el.recent.innerHTML = list.map(function (p) {
      return '<button type="button" class="pw-chip" data-vpa="' + esc(p.payee_vpa) + '" data-name="' + esc(p.payee_name || "") + '">' +
        esc(p.payee_name || p.payee_vpa) + (p.payee_name ? " <small>" + esc(p.payee_vpa) + "</small>" : "") + "</button>";
    }).join("");
  }

  function movePayment(id, budgetId, select) {
    var p = state.payments.filter(function (x) { return x.id === id; })[0];
    var b = budgetById(budgetId);
    if (!p || !b) return;
    select.disabled = true;
    supabase.rpc("pw_move_payment", { p_payment: id, p_budget: budgetId }).then(function (r) {
      select.disabled = false;
      if (r.error) { select.value = p.budget_id || ""; PW.toastError(errText(r.error)); return; }
      p.budget_id = budgetId; p.category = b.category;
      learn(p.remark, p.payee_vpa, b.category, true, null);
      var key = PWRemark.key(p.remark);
      PW.toastSuccess(key ? "Moved to " + b.category + ". \u201c" + p.remark + "\u201d will go there from now on." : "Moved to " + b.category + ".");
      refreshBudgets();
      renderList();
    }, function (e) { select.disabled = false; select.value = p.budget_id || ""; PW.toastError(errText(e)); });
  }

  function deletePayment(id) {
    var p = state.payments.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    PW.confirm("Delete the " + inr(p.amount) + " payment" + (p.payee_name || p.payee_vpa ? " to " + (p.payee_name || p.payee_vpa) : "") +
      "? It comes off " + p.category + "'s spending too. This does not cancel the payment itself.", { title: "Delete this payment?", confirmLabel: "Delete" })
      .then(function (ok) {
        if (!ok) return;
        supabase.rpc("pw_delete_payment", { p_payment: id }).then(function (r) {
          if (r.error) { PW.toastError(errText(r.error)); return; }
          state.payments = state.payments.filter(function (x) { return x.id !== id; });
          if (state.lastSaved && state.lastSaved.payment && state.lastSaved.payment.id === id) { state.lastSaved = null; $("undoBtn").hidden = true; }
          renderList(); renderRecent();
          refreshBudgets();
          PW.toastSuccess("Payment deleted");
        }, function (e) { PW.toastError(errText(e)); });
      });
  }

  /* ------------------------------------------------------------ QR scanner */
  var scan = { stream: null, timer: null, detector: null, busy: false };

  function loadJsQr() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "vendor/qr/jsQR.js";
      s.onload = function () { window.jsQR ? resolve(window.jsQR) : reject(new Error("no reader")); };
      s.onerror = function () { reject(new Error("no reader")); };
      document.head.appendChild(s);
    });
  }

  function getDetector() {
    if (scan.detector) return Promise.resolve(scan.detector);
    if ("BarcodeDetector" in window && BarcodeDetector.getSupportedFormats) {
      return BarcodeDetector.getSupportedFormats().then(function (f) {
        if (f.indexOf("qr_code") !== -1) { scan.detector = new BarcodeDetector({ formats: ["qr_code"] }); return scan.detector; }
        return null;
      }, function () { return null; });
    }
    return Promise.resolve(null);
  }

  // Reads a QR code from a video frame, canvas or picture: the browser's own reader if it has one, else jsQR.
  var canvas = document.createElement("canvas");
  function decode(source, w, h) {
    return getDetector().then(function (det) {
      if (det) return det.detect(source).then(function (codes) { return codes.length ? codes[0].rawValue : null; });
      return loadJsQr().then(function (reader) {
        var max = 1000, k = Math.min(1, max / Math.max(w, h));
        canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
        var ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        var code = reader(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
        return code ? code.data : null;
      });
    });
  }

  function openScanner() {
    var modal = $("scanModal"), status = $("scanStatus"), video = $("scanVideo");
    modal.classList.add("is-open");
    $("scanView").hidden = false;
    status.textContent = "Starting the camera...";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $("scanView").hidden = true;
      status.textContent = "This browser cannot use the camera here. Choose a photo or screenshot of the QR code instead.";
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(function (stream) {
      if (!modal.classList.contains("is-open")) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      scan.stream = stream;
      video.srcObject = stream;
      return video.play().then(function () {
        status.textContent = "Point the camera at a UPI QR code.";
        scan.timer = setInterval(scanFrame, 250);
      });
    }).catch(function (e) {
      $("scanView").hidden = true;
      status.textContent = e && e.name === "NotAllowedError"
        ? "Camera permission was turned down. Allow the camera for this site, or choose a photo of the QR code."
        : "No camera could be started. Choose a photo or screenshot of the QR code instead.";
    });
  }

  function scanFrame() {
    var video = $("scanVideo");
    if (scan.busy || !video.videoWidth) return;
    scan.busy = true;
    decode(video, video.videoWidth, video.videoHeight).then(function (text) {
      scan.busy = false;
      if (text) useScanned(text);
    }, function () { scan.busy = false; });
  }

  function closeScanner() {
    clearInterval(scan.timer); scan.timer = null;
    if (scan.stream) { scan.stream.getTracks().forEach(function (t) { t.stop(); }); scan.stream = null; }
    $("scanVideo").srcObject = null;
    $("scanModal").classList.remove("is-open");
  }

  function scanFile(file) {
    if (!file) return;
    var status = $("scanStatus");
    status.textContent = "Reading the picture...";
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      decode(img, img.naturalWidth, img.naturalHeight).then(function (text) {
        URL.revokeObjectURL(url);
        if (text) useScanned(text);
        else status.textContent = "No QR code found in that picture. Try a clearer or closer photo.";
      }, function () { URL.revokeObjectURL(url); status.textContent = "Could not read that picture."; });
    };
    img.onerror = function () { URL.revokeObjectURL(url); status.textContent = "That file is not a picture PennyWise can read."; };
    img.src = url;
  }

  function useScanned(text) {
    var q = PWPay.parseQr(text);
    if (!q) { $("scanStatus").textContent = "That QR code is not a UPI payment code. Try another one."; return; }
    if (q.cu && q.cu !== "INR") { $("scanStatus").textContent = "That code asks for a currency other than rupees, which UPI does not support."; return; }
    closeScanner();
    // with "Scan & pay" the camera opens before the categories have loaded: fill the form once they have
    pageReady.then(function () {
      fillFromCode(q);
      PW.toastSuccess("Scanned " + (q.pn || q.pa));
    });
  }

  function fillFromCode(q) {
    state.scan = q.raw && q.raw.length ? { pa: q.pa, am: q.am, raw: q.raw, signed: !!q.signed } : null;
    el.vpa.value = q.pa; delete el.vpa.dataset.auto; setError(el.vpa, "");
    if (q.pn) { el.name.value = q.pn; delete el.name.dataset.auto; }
    if (q.am) { el.amount.value = String(q.am); setError(el.amount, ""); }
    if (q.tn && !el.remark.value) el.remark.value = q.tn.slice(0, 50);
    resolveNow();
    (q.am ? el.remark : el.amount).focus();
  }

  /* ------------------------------------------------------------ loading data */
  function refreshBudgets() {
    return supabase.from("budgets").select("id, category, amount, spent").order("created_at", { ascending: true }).then(function (r) {
      if (r.error) throw r.error;
      state.budgets = (r.data || []).filter(function (b) { return String(b.category).toLowerCase() !== "income"; });
      var keep = el.category.value;
      fillCategorySelect(keep);
      el.noBudget.hidden = state.budgets.length > 0;
    });
  }

  function resetForm() {
    el.form.reset();
    [el.vpa, el.name, el.amount, el.remark, el.paidOn].forEach(function (i) { delete i.dataset.auto; setError(i, ""); });
    state.picked = false; state.lastResolve = null; state.pasteFound = null; state.addRef = null; state.scan = null;
    el.catWhy.innerHTML = ""; el.catSugg.innerHTML = ""; el.newCat.hidden = true;
    var add = $("modeAdd").checked;
    setMode(add ? "add" : "pay");
    if (add) el.paidOn.value = ymd(new Date());
    readPaste();
  }

  function prefillFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var upi = params.get("upi");
    var q = upi ? PWPay.parseQr(upi) : (params.get("pa") ? PWPay.parseQr("upi://pay?" + window.location.search.slice(1)) : null);
    if (q) fillFromCode(q);
    // "Pay with UPI" from a shared budget: the amount and what it is for (no UPI ID: the person types it)
    var am0 = Number(params.get("am")), tn0 = params.get("tn");
    if (!q && am0 > 0 && am0 <= 100000000) el.amount.value = String(Math.round(am0 * 100) / 100);
    if (!q && tn0 && !el.remark.value) el.remark.value = PWPay.cleanNote(tn0).slice(0, 50);
    var text = params.get("text");
    if (text) takeShared(text);
    var rep = params.get("rep");
    if (rep && /^[0-9a-f-]{36}$/i.test(rep)) state.repeatId = rep;   // paying a repeating payment (see afterSave)
    if (upi || params.get("pa") || text || rep || am0 > 0 || tn0) history.replaceState(null, "", window.location.pathname);
  }

  function takeShared(text) {
    if (!text) return;
    $("modeAdd").checked = true;
    setMode("add");
    el.paste.value = text.slice(0, 1200);
    readPaste();
    el.paste.focus();
  }

  function loadAvatar() {
    supabase.from("profiles").select("avatar_base64").eq("id", state.userId).maybeSingle().then(function (r) {
      var pic = $("profilePicture");
      if (r.data && pic && r.data.avatar_base64 && r.data.avatar_base64 !== "PFP.png") pic.src = r.data.avatar_base64;
    });
  }

  /* ------------------------------------------------------------ wiring */
  function wire() {
    document.querySelectorAll('input[name="payMode"]').forEach(function (r) {
      r.addEventListener("change", function () { if (r.checked) setMode(r.value); });
    });

    var timer = null;
    el.remark.addEventListener("input", function () {
      delete el.remark.dataset.auto;
      if (!el.remark.value.trim()) state.picked = false;   // an emptied remark starts the choice over
      clearTimeout(timer); timer = setTimeout(resolveNow, 120);
    });
    // Errors go away once the field is right (not on every key, so the form does not jump while typing).
    el.vpa.addEventListener("input", function () {
      delete el.vpa.dataset.auto;
      if (el.vpa.closest(".has-error") && (PWPay.validVpa(el.vpa.value) || (!el.vpa.value.trim() && state.mode === "add"))) setError(el.vpa, "");
    });
    el.vpa.addEventListener("blur", function () {
      var v = el.vpa.value.trim();
      if (v && !PWPay.validVpa(v) && !PWPay.parseQr(v)) setError(el.vpa, "That does not look like a UPI ID. It should look like name@bank.");
    });
    el.amount.addEventListener("blur", function () {
      if (el.amount.value.trim() && !PWPay.toAmount(el.amount.value)) setError(el.amount, "Enter how much, above zero.");
    });
    el.vpa.addEventListener("change", function () {
      var q = PWPay.parseQr(el.vpa.value);   // someone pasted a whole upi:// link
      if (q && q.kind !== "vpa") fillFromCode(q);
      else resolveNow();
    });
    el.name.addEventListener("input", function () { delete el.name.dataset.auto; });
    el.amount.addEventListener("input", function () { delete el.amount.dataset.auto; if (el.amount.closest(".has-error") && PWPay.toAmount(el.amount.value)) setError(el.amount, ""); });
    el.paidOn.addEventListener("input", function () { delete el.paidOn.dataset.auto; setError(el.paidOn, ""); });

    el.category.addEventListener("change", function () {
      if (el.category.value === NEW_CAT) {
        el.category.value = "";
        el.newCat.hidden = false;
        el.newCatName.focus();
        return;
      }
      state.picked = !!el.category.value;
      setError(el.category, "");
      renderWhy();
    });
    el.catSugg.addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat]");
      if (b) { setCategory(b.dataset.cat, true); renderWhy(); }
    });
    $("newCatSave").addEventListener("click", saveNewCategory);
    $("newCatCancel").addEventListener("click", function () { el.newCat.hidden = true; el.category.focus(); });
    el.newCatName.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); saveNewCategory(); } });
    el.newCatAmount.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); saveNewCategory(); } });

    var pt = null;
    el.paste.addEventListener("input", function () { clearTimeout(pt); pt = setTimeout(readPaste, 200); });

    el.actions.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pay]");
      if (b) startPay(b.dataset.pay);
    });
    el.form.addEventListener("submit", function (e) {
      if (state.mode === "add") addPaid(e);
      else { e.preventDefault(); startPay(state.plat === "desktop" ? "qr" : "upi"); }
    });

    el.recent.addEventListener("click", function (e) {
      var c = e.target.closest("[data-vpa]");
      if (!c) return;
      el.vpa.value = c.dataset.vpa; setError(el.vpa, "");
      if (c.dataset.name) el.name.value = c.dataset.name;
      resolveNow();
      el.amount.focus();
    });

    $("confirmTools").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tool]");
      var p = state.confirming;
      if (!b || !p) return;
      var link = linkFor(p, PWPay.IOS_APPS.some(function (a) { return a.id === p.via; }) ? p.via : "");
      if (b.dataset.tool === "copy") copy(p.pa, "UPI ID");
      else if (b.dataset.tool === "open") {
        if (state.plat === "app-android" && window.PWNative && PWNative.canPayForResult) {
          PWNative.pay(link).then(function (res) { onAppResult(p, res || {}); }, function () { PW.toastError("No UPI app opened."); });
        } else window.location.href = link;
      } else if (b.dataset.tool === "qr") {
        var box = $("qrBox"), open = box.hidden;
        if (open) drawQr(linkFor(p, ""));
        box.hidden = !open;
        b.setAttribute("aria-expanded", open ? "true" : "false");
        b.innerHTML = '<i class="fas fa-qrcode" aria-hidden="true"></i>' + (open ? "Hide QR code" : "Show QR code");
      } else if (b.dataset.tool === "edit") {
        backToForm(p);
      }
    });
    if ($("whyRefuse")) $("whyRefuse").addEventListener("click", function (e) {
      var p = state.confirming;
      if (!p || !e.target.closest("#refuseCopy")) return;
      copy(p.pa, "UPI ID", "Now pay " + inr(p.am) + " to it in your UPI app.");
    });
    $("confirmYes").addEventListener("click", function () {
      var p = state.confirming || PWPay.loadPending();
      if (p) saveFromPending(p, "confirmed", null);
    });
    $("confirmNo").addEventListener("click", function () {
      PWPay.clearPending();
      var p = state.confirming;
      state.confirming = null;
      backToForm(p);
      PW.toastInfo("Nothing was saved.");
    });
    $("againBtn").addEventListener("click", function () { show("form"); el.vpa.focus(); });
    $("undoBtn").addEventListener("click", undo);

    el.list.addEventListener("change", function (e) {
      var s = e.target.closest("[data-move]");
      if (s && s.value) movePayment(s.dataset.move, s.value, s);
    });
    el.list.addEventListener("click", function (e) {
      var d = e.target.closest("[data-del]");
      if (d) deletePayment(d.dataset.del);
    });

    $("scanBtn").addEventListener("click", openScanner);
    $("scanClose").addEventListener("click", closeScanner);
    $("scanModal").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeScanner(); });
    $("scanFile").addEventListener("change", function (e) { scanFile(e.target.files && e.target.files[0]); e.target.value = ""; });
    document.addEventListener("visibilitychange", function () { if (document.hidden && scan.stream) closeScanner(); });
  }

  // Put a started payment's details back into the form (for "Change details" or "No, it did not").
  function backToForm(p) {
    if (p) {
      $("modePay").checked = true; setMode("pay");
      el.vpa.value = p.pa; el.name.value = p.pn || ""; el.amount.value = String(p.am); el.remark.value = p.remark || "";
      resolveNow();
      if (budgetById(p.budgetId)) { el.category.value = p.budgetId; state.picked = !!p.picked; renderWhy(); }
    }
    show("form");
  }

  /* ------------------------------------------------------------ start */
  var markReady, pageReady = new Promise(function (r) { markReady = r; });

  // "Scan & pay" on the Overview opens this page with ?scan=1: the camera starts straight away (rupees only, and not
  // while a started payment is waiting to be confirmed: that question comes first).
  function scanFromUrl() {
    var params = new URLSearchParams(window.location.search);
    if (params.get("scan") !== "1") return;
    params.delete("scan");
    var rest = params.toString();
    history.replaceState(null, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
    if (PW.currency() === "INR" && !PWPay.loadPending()) openScanner();
  }

  async function init() {
    var u = await supabase.auth.getUser();
    var user = u.data && u.data.user;
    if (!user) { PW.toLogin(); return; }
    state.userId = user.id;
    wire();
    setMode("pay");
    loadAvatar();
    // UPI is rupees only: with another currency, only "Add one I paid" is offered (amounts are never converted).
    if (PW.currency() !== "INR") {
      var cn = PW.currency();
      try { cn = new Intl.DisplayNames(["en"], { type: "currency" }).of(cn) + " (" + cn + ")"; } catch (e) { /* the code is enough */ }
      document.getElementById("currencyName").textContent = cn;
      document.getElementById("currencyNote").hidden = false;
      var payRadio = document.getElementById("modePay"), addRadio = document.getElementById("modeAdd");
      payRadio.disabled = true;
      addRadio.checked = true;
      setMode("add");
    }
    scanFromUrl();

    // The new month (and repeating payments due) are handled by pw-everyday.js when the page opens, which also says
    // what happened to last month's leftover money; this page waits for it so the categories show this month.
    if (PW.whenOpened) await Promise.race([PW.whenOpened(), new Promise(function (r) { setTimeout(r, 8000); })]);
    else await PWPay.startMonth(supabase);
    try {
      await refreshBudgets();
    } catch (e) {
      PW.toastError("Could not load your budget categories. Please refresh the page.");
    }
    try { state.rules = await PWPay.loadRules(supabase); } finally { markReady(); }

    loadPayments();
    prefillFromUrl();

    // Back from the UPI app (or the page reloaded): ask whether the started payment went through.
    var pending = PWPay.loadPending();
    if (pending && budgetById(pending.budgetId)) showConfirm(pending, { qr: pending.via === "qr" });
    else if (pending) PWPay.clearPending();

    if (window.PWNative && PWNative.isApp) {
      PWNative.takeSharedText().then(function (t) { if (t) takeShared(t); });
      PWNative.onSharedText(takeShared);
    }
  }

  PW.ready(init);
})();
