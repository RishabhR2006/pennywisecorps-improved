/* BudgetTrack.html: "Move money" between categories this month (pw_move_budget).
   Food has 2,000 left and Fun ran out: move 500 from Food to Fun. Both categories change for this month only;
   next month starts again from the plan. Opens from the button on the Categories card or BudgetTrack.html#move. */
(function () {
  "use strict";
  var btn = document.getElementById("moveBtn");
  if (!btn) return;
  var modal = null, rows = [];
  function client() { return window.supabase && window.supabase.auth ? window.supabase : null; }
  function esc(s) { return PW.escapeHtml(s); }
  function left(r) { return Math.round(((Number(r.amount) || 0) - (Number(r.spent) || 0)) * 100) / 100; }
  function isSpend(r) { var n = String(r.category || "").trim().toLowerCase(); return n !== "income" && n !== "goal savings"; }

  function build() {
    modal = document.createElement("div");
    modal.className = "pw-modal";
    modal.id = "moveModal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "moveTitle");
    modal.innerHTML =
      '<div class="pw-modal-content">' +
      '<div class="pw-modal-header"><h2 class="pw-modal-title" id="moveTitle">Move money</h2>' +
      '<button type="button" class="pw-modal-close" aria-label="Close dialog">&times;</button></div>' +
      '<form class="pw-modal-body form-grid" id="moveForm" novalidate>' +
      '<p class="muted small" style="margin:0">Move what is left in one category to another, for this month only. Next month both start again from your plan.</p>' +
      '<div class="move-flow">' +
      '<div class="pw-field"><label for="moveFrom">From</label><select id="moveFrom" required></select><p class="move-left" id="moveFromLeft"></p></div>' +
      '<span class="move-arrow" aria-hidden="true"><i class="fas fa-arrow-right"></i></span>' +
      '<div class="pw-field"><label for="moveTo">To</label><select id="moveTo" required></select><p class="move-left" id="moveToLeft"></p></div>' +
      "</div>" +
      '<div class="pw-field"><label for="moveAmount">Amount</label><div class="money"><input type="number" id="moveAmount" min="1" step="0.01" inputmode="decimal" required placeholder="500"></div>' +
      '<span class="pw-error-text" id="moveAmount-error"></span></div>' +
      '<p class="form-message" id="moveMsg" role="status" aria-live="polite"></p>' +
      "</form>" +
      '<div class="pw-modal-footer"><button type="button" class="btn btn-ghost" data-close>Cancel</button>' +
      '<button type="submit" form="moveForm" class="btn btn-primary" id="moveGo"><i class="fas fa-right-left" aria-hidden="true"></i>Move</button></div></div>';
    document.body.appendChild(modal);
    if (PW.enhanceModals) PW.enhanceModals(modal.parentNode);
    if (PW.applyCurrency) PW.applyCurrency(modal);
    modal.querySelector(".pw-modal-close").addEventListener("click", close);
    modal.querySelector("[data-close]").addEventListener("click", close);
    modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
    modal.querySelector("#moveFrom").addEventListener("change", sync);
    modal.querySelector("#moveTo").addEventListener("change", sync);
    modal.querySelector("#moveAmount").addEventListener("input", function () { setError(""); });
    modal.querySelector("#moveForm").addEventListener("submit", function (e) { e.preventDefault(); go(); });
  }
  function $(id) { return modal.querySelector("#" + id); }
  function setError(t) {
    var e = $("moveAmount-error");
    e.textContent = t;
    $("moveAmount").classList.toggle("is-invalid", !!t);
    $("moveAmount").setAttribute("aria-invalid", t ? "true" : "false");
  }
  function sync() {
    var from = rows.filter(function (r) { return r.id === $("moveFrom").value; })[0];
    var to = rows.filter(function (r) { return r.id === $("moveTo").value; })[0];
    $("moveFromLeft").textContent = from ? PW.money(Math.max(0, left(from)), 0) + " left" : "";
    $("moveToLeft").textContent = to ? (left(to) < 0 ? PW.money(-left(to), 0) + " over" : PW.money(left(to), 0) + " left") : "";
    if (from && !$("moveAmount").value && left(from) > 0 && to && left(to) < 0) {
      $("moveAmount").value = String(Math.min(left(from), -left(to)));      // just enough to cover the overspend
    }
  }
  function fill() {
    var spend = rows.filter(isSpend);
    var withMoney = spend.filter(function (r) { return left(r) > 0; }).sort(function (a, b) { return left(b) - left(a); });
    var needy = spend.slice().sort(function (a, b) { return left(a) - left(b); });
    $("moveFrom").innerHTML = withMoney.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.category) + "</option>"; }).join("");
    $("moveTo").innerHTML = needy.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.category) + "</option>"; }).join("");
    if ($("moveTo").value === $("moveFrom").value && needy.length > 1) {
      $("moveTo").value = needy.filter(function (r) { return r.id !== $("moveFrom").value; })[0].id;
    }
    $("moveAmount").value = "";
    $("moveMsg").textContent = ""; $("moveMsg").className = "form-message";
    setError("");
    var none = !withMoney.length || spend.length < 2;
    $("moveGo").disabled = none;
    if (none) { $("moveMsg").className = "form-message notice is-warn"; $("moveMsg").textContent = spend.length < 2 ? "You need at least two categories to move money between them." : "No category has money left to move this month."; }
    sync();
  }
  function open() {
    var c = client();
    if (!c) return;
    if (!modal) build();
    c.from("budgets").select("id, category, amount, spent").order("category").then(function (res) {
      if (res.error) { PW.toastError("Could not load your categories: " + res.error.message); return; }
      rows = res.data || [];
      fill();
      modal.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
    }, function () { PW.toastError("You seem to be offline. Try again when you are back."); });
  }
  function close() {
    if (!modal) return;
    modal.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
  }
  function go() {
    var c = client(), b = $("moveGo");
    var from = rows.filter(function (r) { return r.id === $("moveFrom").value; })[0];
    var to = rows.filter(function (r) { return r.id === $("moveTo").value; })[0];
    var amt = Math.round((parseFloat($("moveAmount").value) || 0) * 100) / 100;
    if (!from || !to) { setError("Pick both categories."); return; }
    if (from.id === to.id) { setError("Pick two different categories."); return; }
    if (!(amt > 0)) { setError("Enter an amount above zero."); return; }
    if (amt > left(from) + 0.001) { setError("That is more than " + from.category + " has left (" + PW.money(Math.max(0, left(from)), 0) + ")."); return; }
    PW.setLoading(b, true);
    c.rpc("pw_move_budget", { p_from: from.id, p_to: to.id, p_amount: amt }).then(function (res) {
      PW.setLoading(b, false);
      if (res.error) {
        var m = res.error.message || "";
        $("moveMsg").className = "form-message notice is-danger";
        $("moveMsg").textContent = /pw_move_budget|function|schema cache/i.test(m) ? "Moving money needs the latest database update." : m;
        return;
      }
      PW.setDone(b, "Moved");
      PW.toastSuccess("Moved " + PW.money(amt, amt % 1 ? 2 : 0) + " from " + from.category + " to " + to.category + " for this month.");
      setTimeout(close, 450);
      if (typeof window.loadBudgets === "function") window.loadBudgets();
    }, function () { PW.setLoading(b, false); $("moveMsg").className = "form-message notice is-danger"; $("moveMsg").textContent = "You seem to be offline. Try again when you are back."; });
  }

  btn.addEventListener("click", open);
  if (/^#move$/.test(location.hash)) setTimeout(open, 500);
  window.addEventListener("hashchange", function () { if (location.hash === "#move") open(); });
  // after the + menu adds something, show the new numbers
  window.addEventListener("pw:payment", function () { if (typeof window.loadBudgets === "function") window.loadBudgets(); });
})();
