/* ==========================================================================
   Get paid (Pay with UPI page, third mode): a QR code of the person's own UPI ID, with the amount and note
   filled in, for someone else to scan with their own UPI app. Scanning inside one's own UPI app is the usual way
   people pay each other, so it works where a payment started from a website is refused.
   The UPI ID is kept on the profile (profiles.upi_id, upi_name; only the person can read it). Before the 21 Dec
   database update it is kept on this device instead.
   Opened directly with pay.html?get=1&am=1200&tn=Goa%20trip (shared budgets: "Arjun pays you").
   ========================================================================== */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var me = { id: null, vpa: "", name: "", local: false, fallbackName: "" };
  var drawTimer = null;

  function localKey() { return "pw_my_upi_" + me.id; }
  function setError(input, message) {
    var wrap = input.closest(".pw-field");
    var out = wrap && wrap.querySelector(".pw-error-text");
    if (wrap) wrap.classList.toggle("has-error", !!message);
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (out) out.textContent = message || "";
    return !message;
  }
  function amountValue() {
    var v = $("getAmount").value.trim();
    if (!v) return 0;
    var n = Math.round(Number(v) * 100) / 100;
    return isFinite(n) ? n : NaN;
  }
  function link() {
    var am = amountValue();
    return PWPay.buildLink({ pa: me.vpa, pn: me.name, am: am > 0 ? am : null, tn: $("getNote").value.trim() });
  }

  /* ------------------------------------------------------------ showing and hiding the mode */
  function showMode(on) {
    $("payForm").hidden = on;
    $("getPanel").hidden = !on;
    if (!on) return;
    if (me.vpa) showQr(); else showSetup(false);
  }
  function showSetup(editing) {
    $("getShow").hidden = true;
    $("getSetup").hidden = false;
    $("myVpa").value = me.vpa || "";
    $("myName").value = me.name || me.fallbackName || "";
    $("cancelMyVpa").hidden = !editing;
    $("getLocalNote").hidden = !me.local;
    setError($("myVpa"), ""); setError($("myName"), "");
    if (!editing && !$("myVpa").value) $("myVpa").focus({ preventScroll: true });
  }
  function showQr() {
    $("getSetup").hidden = true;
    $("getShow").hidden = false;
    draw();
  }

  /* ------------------------------------------------------------ the QR code */
  function qrFor(text) {
    var qr = qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    return qr;
  }
  function draw() {
    var am = amountValue();
    var bad = isNaN(am) || am < 0 ? "Enter the amount in numbers, like 250." : am > 100000 ? "UPI takes up to \u20b91,00,000 in one payment." : "";
    setError($("getAmount"), bad);
    $("getWho").textContent = me.name;
    $("getVpaShow").textContent = me.vpa;
    $("getAmtShow").textContent = !bad && am > 0 ? PW.formatINR(am, am % 1 ? 2 : 0) : "Any amount";
    if (bad) return;
    try {
      $("getQr").innerHTML = qrFor(link()).createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      var svg = $("getQr").querySelector("svg");
      if (svg) { svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false"); }
      var who = me.name + " (" + me.vpa + ")" + (am > 0 ? ", " + PW.formatINR(am, am % 1 ? 2 : 0) : "");
      $("getQr").setAttribute("aria-label", "QR code to pay " + who);
    } catch (e) {
      $("getQr").innerHTML = "";
      PW.toastError("Could not draw the QR code. Copy your UPI ID instead.");
    }
  }

  // A picture to send: white card, the QR code, the name, UPI ID and amount under it.
  function picture() {
    var qr = qrFor(link()), n = qr.getModuleCount(), cell = Math.max(6, Math.floor(560 / (n + 8)));
    var size = cell * (n + 8), pad = 48, w = size + pad * 2, h = size + pad * 2 + 170;
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#111111";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(pad + (k + 4) * cell, pad + (r + 4) * cell, cell, cell);
    var y = pad + size + 40, am = amountValue();
    g.textAlign = "center";
    g.font = "600 34px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(me.name, w / 2, y);
    g.fillStyle = "#555555"; g.font = "26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(me.vpa, w / 2, y + 40);
    if (am > 0) { g.fillStyle = "#111111"; g.font = "700 38px system-ui, -apple-system, Segoe UI, Roboto, sans-serif"; g.fillText(PW.formatINR(am, am % 1 ? 2 : 0), w / 2, y + 92); }
    g.fillStyle = "#777777"; g.font = "22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(window.PWI18N ? window.PWI18N.t("Scan with any UPI app to pay") : "Scan with any UPI app to pay", w / 2, h - 28);
    return new Promise(function (resolve) { c.toBlob(resolve, "image/png"); });
  }

  /* ------------------------------------------------------------ saving the UPI ID */
  function load() {
    return supabase.from("profiles").select("upi_id, upi_name, first_name, last_name").eq("id", me.id).maybeSingle().then(function (r) {
      if (r.error) {
        // before the 21 Dec database update: keep it on this device
        me.local = true;
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(localKey()) || "null"); } catch (e) { /* none */ }
        if (saved && PWPay.validVpa(saved.vpa || "")) { me.vpa = saved.vpa; me.name = saved.name || ""; }
        return supabase.from("profiles").select("first_name, last_name").eq("id", me.id).maybeSingle().then(function (r2) {
          var d2 = r2.data || {};
          me.fallbackName = [d2.first_name, d2.last_name].filter(Boolean).join(" ");
        });
      }
      var d = r.data || {};
      me.vpa = d.upi_id || "";
      me.name = d.upi_name || "";
      me.fallbackName = [d.first_name, d.last_name].filter(Boolean).join(" ");
    });
  }
  function save() {
    var vpa = $("myVpa").value.trim().replace(/\s+/g, ""), name = PWPay.cleanName($("myName").value.trim()).slice(0, 60);
    var ok = setError($("myVpa"), !vpa ? "Enter your UPI ID." : !PWPay.validVpa(vpa) ? "That does not look like a UPI ID. It looks like yourname@okaxis." : "");
    ok = setError($("myName"), !name ? "Enter the name people see when they pay you." : "") && ok;
    if (!ok) { ($("myVpa").getAttribute("aria-invalid") === "true" ? $("myVpa") : $("myName")).focus(); return; }
    vpa = PWPay.normVpa(vpa);
    var btn = $("saveMyVpa");
    var done = function () {
      me.vpa = vpa; me.name = name;
      PW.setLoading(btn, false);
      PW.toastSuccess("Your QR code is ready.");
      showQr();
    };
    PW.setLoading(btn, true);
    if (me.local) {
      try { localStorage.setItem(localKey(), JSON.stringify({ vpa: vpa, name: name })); } catch (e) { /* storage off */ }
      done();
      return;
    }
    supabase.from("profiles").update({ upi_id: vpa, upi_name: name }).eq("id", me.id).then(function (r) {
      if (r.error) {
        PW.setLoading(btn, false);
        PW.toastError(r.error.code === "23514" ? "That UPI ID could not be saved. Check it and try again." : "Could not save your UPI ID. Please try again.");
        return;
      }
      done();
    });
  }

  /* ------------------------------------------------------------ start */
  function fromUrl() {
    var params = new URLSearchParams(window.location.search);
    if (params.get("get") !== "1") return false;
    var am = Number(params.get("am"));
    if (am > 0 && am <= 100000) $("getAmount").value = String(Math.round(am * 100) / 100);
    var tn = params.get("tn");
    if (tn) $("getNote").value = PWPay.cleanNote(tn).slice(0, 50);
    ["get", "am", "tn"].forEach(function (k) { params.delete(k); });
    var rest = params.toString();
    history.replaceState(null, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
    return true;
  }

  function start() {
    if (!$("getPanel") || !window.PWPay || typeof qrcode !== "function") return;
    var radio = $("modeGet");
    var wanted = fromUrl();
    if (PW.currency() !== "INR") {        // UPI is rupees only
      radio.disabled = true;
      return;
    }
    document.querySelectorAll('input[name="payMode"]').forEach(function (r) {
      r.addEventListener("change", function () { if (r.checked) showMode(r.value === "get"); });
    });
    $("saveMyVpa").addEventListener("click", save);
    $("cancelMyVpa").addEventListener("click", showQr);
    $("getEdit").addEventListener("click", function () { showSetup(true); });
    ["myVpa", "myName"].forEach(function (id) {
      $(id).addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } });
    });
    ["getAmount", "getNote"].forEach(function (id) {
      $(id).addEventListener("input", function () { clearTimeout(drawTimer); drawTimer = setTimeout(draw, 120); });
    });
    $("getCopy").addEventListener("click", function () {
      var ok = function () { PW.toastSuccess("Copied " + me.vpa); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(me.vpa).then(ok, function () { PW.toastError("Could not copy. Your UPI ID is " + me.vpa); });
      else PW.toastError("Could not copy. Your UPI ID is " + me.vpa);
    });
    $("getSaveImg").addEventListener("click", function () {
      var btn = $("getSaveImg");
      if (isNaN(amountValue())) return;
      PW.setLoading(btn, true);
      picture().then(function (blob) {
        PW.setLoading(btn, false);
        if (!blob) { PW.toastError("Could not make the picture."); return; }
        PW.saveFile(blob, "pennywise-pay-me-qr.png");
      }, function () { PW.setLoading(btn, false); PW.toastError("Could not make the picture."); });
    });

    supabase.auth.getUser().then(function (u) {
      var user = u.data && u.data.user;
      if (!user) return;
      me.id = user.id;
      return load().then(function () {
        if (wanted) { radio.checked = true; radio.dispatchEvent(new Event("change", { bubbles: true })); }
        else if (radio.checked) showMode(true);
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
