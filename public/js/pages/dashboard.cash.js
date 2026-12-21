/* dashboard.html: "Cash in hand" (the cash wallet, from the 21 Dec 2026 database update).
   Cash in hand = cash taken out or received (cash_moves "in") + corrections after counting ("fix", either sign)
   - spending paid in cash (payments whose client_ref starts with "cash-": quick add with "Paid in cash" on).
   The database works it out (pw_cash_in_hand). Before the update the card stays hidden. Someone who has not started
   sees a one-line invite instead. Hiding it is remembered on the device for that account (pennywise_cash_hide_<id>,
   kept after log-out, removed with the account); search "Cash in hand" (dashboard.html#cash) still starts it. */
(function () {
  "use strict";
  if (!document.getElementById("cashCard")) return;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n) { return PW.money(Math.abs(n), Math.abs(n) % 1 ? 2 : 0); }
  function signed(n) { return (n < 0 ? "\u2212" : "+") + money(n); }
  function client() { return window.supabase && window.supabase.auth ? window.supabase : null; }
  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  var MAX = 100000000;
  var state = { user: null, balance: 0, started: false, mode: "in", busy: false, again: false };

  function flagKey(name) { return (name === "hide" ? "pennywise_cash_" : "pw_cash_") + name + "_" + state.user.id; }
  function getFlag(name) { try { return localStorage.getItem(flagKey(name)) === "1"; } catch (e) { return false; } }
  function setFlag(name, on) { try { if (on) localStorage.setItem(flagKey(name), "1"); else localStorage.removeItem(flagKey(name)); } catch (e) { /* storage off */ } }

  function when(d) {
    var now = new Date(), a = new Date(now.getFullYear(), now.getMonth(), now.getDate()), b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var n = Math.round((a - b) / 86400000);
    return n === 0 ? "today" : n === 1 ? "yesterday" : n < 7 ? n + " days ago" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  /* ---------------------------------------------------------------- loading */
  function load() {
    var c = client();
    if (!c) return;
    if (state.busy) { state.again = true; return; }
    state.busy = true;
    c.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      if (!s) return null;
      state.user = s.user;
      return Promise.all([
        c.rpc("pw_cash_in_hand"),
        c.from("cash_moves").select("id, kind, amount, note, moved_at").order("moved_at", { ascending: false }).limit(4),
        c.from("payments").select("id, amount, remark, category, paid_at").like("client_ref", "cash-%").order("paid_at", { ascending: false }).limit(4)
      ]).then(function (res) {
        if (res[0].error || res[1].error) { show(null); return; }   // the database update is not in yet
        state.balance = round2(res[0].data);
        var list = (res[1].data || []).map(function (m) {
          return { id: m.id, move: true, kind: m.kind, amount: Number(m.amount), text: m.kind === "fix" ? "Counted" : (m.note || "Cash in"), at: new Date(m.moved_at) };
        }).concat((res[2].data || []).map(function (p) {
          return { id: p.id, move: false, amount: -Number(p.amount), text: p.remark || p.category || "Paid in cash", sub: p.category, at: new Date(p.paid_at) };
        }));
        list.sort(function (a, b) { return b.at - a.at; });
        var was = getFlag("on");
        state.started = list.length > 0 || was;
        if (state.started && !was) { setFlag("on", true); refreshQuick(); }
        state.ready = true;
        show(list.slice(0, 4));
        fromHash();
      });
    }).catch(function () { /* offline: the card keeps what it showed */ }).then(function () {
      state.busy = false;
      if (state.again) { state.again = false; load(); }
    });
  }

  function show(list) {
    var card = $("cashCard"), invite = $("cashInvite");
    if (!list) { card.hidden = true; invite.hidden = true; return; }
    if (!state.started) { card.hidden = true; invite.hidden = getFlag("hide"); return; }
    invite.hidden = true;
    card.hidden = false;
    var b = state.balance;
    $("cashValue").textContent = (b < 0 ? "\u2212" : "") + money(b);
    card.classList.toggle("is-below", b < 0);
    $("cashNote").textContent = b < 0 ? "Below zero: more was paid in cash than was added. Count your cash to set it right."
      : b === 0 ? "No cash right now. Add it when you take some out."
      : "Taken out or received, less what you paid in cash";
    $("cashRecent").innerHTML = list.map(function (x) {
      return '<li class="cash-line"><span class="cash-what"><span class="cash-name">' + esc(x.text) + "</span>" +
        '<span class="cash-when">' + esc(when(x.at)) + (x.sub && x.sub !== x.text ? " \u00b7 " + esc(x.sub) : "") + "</span></span>" +
        '<span class="cash-amt num ' + (x.amount < 0 ? "is-out" : "is-in") + '">' + esc(signed(x.amount)) + "</span>" +
        (x.move ? '<button type="button" class="icon-btn cash-remove" data-remove="' + esc(x.id) + '" aria-label="Remove ' + esc(x.text) + ", " + esc(signed(x.amount)) + '"><i class="fas fa-xmark" aria-hidden="true"></i></button>'
                : '<span class="cash-remove-gap" aria-hidden="true"></span>') + "</li>";
    }).join("");
    $("cashRecent").hidden = !list.length;
  }

  /* ---------------------------------------------------------------- the dialog */
  var modal = $("cashModal");
  // The page's form checks (pw-ui.js) read these, so they and this file always say the same thing.
  function rules(count) {
    var a = $("cashAmount");
    a.required = true;
    a.dataset.pwMessage = count ? "Enter the cash you have now, or 0." : "Enter how much cash.";
    a.dataset.pwMin = count ? "0" : "0.01";
    a.dataset.pwMinMessage = count ? "Enter 0 or more." : "Enter an amount above zero.";
    a.dataset.pwMax = String(MAX);
    a.dataset.pwMaxMessage = "That is more than PennyWise can keep.";
  }
  function fresh(el) {                   // no leftover valid/invalid look from the last time the dialog was open
    var wrap = el.closest(".pw-field");
    el.classList.remove("is-valid", "is-invalid");
    el.removeAttribute("aria-invalid");
    if (wrap) wrap.classList.remove("has-success", "has-error");
  }
  function setErr(text) {
    var a = $("cashAmount"), wrap = a.closest(".pw-field");
    $("cashAmount-error").textContent = text || "";
    a.classList.toggle("is-invalid", !!text);
    a.classList.remove("is-valid");
    a.setAttribute("aria-invalid", text ? "true" : "false");
    if (wrap) { wrap.classList.toggle("has-error", !!text); wrap.classList.remove("has-success"); }
  }
  function open(mode, opener) {
    state.mode = mode; state.opener = opener || null;
    var count = mode !== "in";
    $("cashModalTitle").textContent = mode === "in" ? "Took out cash" : mode === "start" ? "How much cash do you have?" : "Count my cash";
    $("cashFormLede").textContent = mode === "in"
      ? "From an ATM, or cash someone gave you. It is not spending; what you pay with it is."
      : mode === "start"
        ? "Count the cash in your wallet. When you add spending with \u201cPaid in cash\u201d on, it comes off this."
        : "Count the cash in your wallet. Cash in hand is set to that, so it matches again.";
    $("cashAmountLabel").textContent = mode === "in" ? "How much?" : "Cash you have now";
    $("cashAmount").value = mode === "count" && state.balance > 0 ? String(state.balance) : "";
    $("cashAmount").placeholder = mode === "in" ? "2000" : "1500";
    $("cashNoteField").hidden = count;
    $("cashWhy").value = "";
    $("cashMsg").textContent = ""; $("cashMsg").className = "form-message";
    rules(count);
    fresh($("cashWhy"));
    setErr("");
    modal.classList.add("is-open");
    // after the dialog's own focus move (pw-ui.js puts it on the first button 30 ms after opening)
    setTimeout(function () { $("cashAmount").focus(); $("cashAmount").select(); }, 80);
  }
  function close() {
    modal.classList.remove("is-open");
    var back = state.opener && !state.opener.closest("[hidden]") ? state.opener : $("cashIn");
    if (back && !back.closest("[hidden]")) back.focus();
  }
  modal.addEventListener("click", function (e) { if (e.target === modal || e.target.closest(".pw-modal-close, [data-close]")) close(); });

  $("cashForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = $("cashSave"), c = client();
    if (!c || !state.user || btn.classList.contains("is-loading")) return;
    var raw = $("cashAmount").value.trim(), amt = round2(raw);
    var count = state.mode !== "in";
    var d = $("cashAmount").dataset;
    if (raw === "" || isNaN(Number(raw))) { setErr(d.pwMessage); $("cashAmount").focus(); return; }
    if (count ? amt < 0 : amt <= 0) { setErr(d.pwMinMessage); $("cashAmount").focus(); return; }
    if (amt > MAX) { setErr(d.pwMaxMessage); $("cashAmount").focus(); return; }
    setErr("");
    var row = count ? { kind: "fix", amount: round2(amt - state.balance), note: "Counted" }
                    : { kind: "in", amount: amt, note: $("cashWhy").value.replace(/\s+/g, " ").trim().slice(0, 60) || null };
    if (count && row.amount === 0) {
      setFlag("on", true);
      close();
      PW.toastSuccess(state.mode === "start" ? "Done. Cash in hand is " + money(amt) + "." : "Already right: " + money(amt) + ".");
      load(); refreshQuick();
      return;
    }
    PW.setLoading(btn, true);
    c.from("cash_moves").insert(row).then(function (res) {
      PW.setLoading(btn, false);
      if (res.error) {
        $("cashMsg").className = "form-message notice is-danger";
        $("cashMsg").textContent = "Could not save it" + (res.error.message ? ": " + res.error.message : "") + ". Try again.";
        return;
      }
      setFlag("on", true);
      close();
      PW.toastSuccess(count ? "Cash in hand is now " + money(amt) + "." : money(amt) + " added to your cash in hand.");
      load(); refreshQuick();
    }, function () {
      PW.setLoading(btn, false);
      $("cashMsg").className = "form-message notice is-danger";
      $("cashMsg").textContent = "Could not save it. Check your connection and try again.";
    });
  });

  // quick add shows "Paid in cash" once the wallet is in use
  function refreshQuick() { window.dispatchEvent(new CustomEvent("pw:cash")); }

  $("cashIn").addEventListener("click", function () { open("in", this); });
  $("cashCount").addEventListener("click", function () { open("count", this); });
  $("cashStart").addEventListener("click", function () { open("start", this); });
  $("cashSpent").addEventListener("click", function () { if (PW.quickAdd) PW.quickAdd("", { cash: true }); });
  $("cashHide").addEventListener("click", function () {
    setFlag("hide", true);
    $("cashInvite").hidden = true;
    PW.toast("Hidden. To track cash later, search for \u201cCash in hand\u201d.", "info");
  });

  // dashboard.html#cash (from search): start the wallet, or show it
  function fromHash() {
    if (location.hash !== "#cash" || !state.ready) return;             // not ready, or the database update is not in yet
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    if (!state.started) { open("start", null); return; }
    var card = $("cashCard");
    if (card.hidden) return;
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    $("cashIn").focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", fromHash);
  $("cashRecent").addEventListener("click", function (e) {
    var b = e.target.closest("[data-remove]"), c = client();
    if (!b || !c) return;
    var id = b.getAttribute("data-remove"), label = b.getAttribute("aria-label").replace(/^Remove /, "");
    PW.confirm(label + " comes off your cash in hand, and the total changes back.", { title: "Remove this?", confirmLabel: "Remove" }).then(function (yes) {
      if (!yes) return;
      c.from("cash_moves").delete().eq("id", id).then(function (res) {
        if (res.error) { PW.toastError("Could not remove it. Try again."); return; }
        PW.toast("Removed.", "info");
        load();
      });
    });
  });

  window.addEventListener("pw:payment", load);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
