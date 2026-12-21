/* download.html: the Android app file and installing PennyWise on Windows. Works without logging in.

   Android: mobile/scripts/sign-download.ps1 puts the signed app at app/PennyWise.apk and describes it in
   app/android.json { file, version, code, bytes, sha256 }. Without that file the page offers the home screen instead,
   so there is never a button that leads nowhere.
   Windows: Edge and Chrome install the site as an app (its own window, Start menu). When the browser lets the page ask,
   the button asks; otherwise it shows where the browser's own menu has it. */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  var ua = navigator.userAgent;
  var isAndroid = /Android/i.test(ua);
  var isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isWindows = /Windows NT/i.test(ua);
  var isEdge = /\bEdg\//.test(ua);
  var isChrome = /\bChrome\//.test(ua) && !/\b(Edg|OPR|Opera|Vivaldi|YaBrowser|SamsungBrowser)\b/.test(ua);
  var cap = window.Capacitor;
  var inApp = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  var ownWindow = !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  var ask = null;                                        // the browser's "install this site" question, once it offers it

  if (inApp) { $("inApp").hidden = false; $("getGrid").hidden = true; $("ios").hidden = true; return; }
  $("getGrid").classList.add(isAndroid || isIos ? "phone-first" : "computer-first");

  /* ---------------------------------------------------------------- asking the browser to install */
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    ask = e;
    if (isAndroid) $("homeBtn").hidden = false;
  });
  function install() {
    var p = ask; ask = null;
    p.prompt();
    return p.userChoice.then(function (c) { return !!c && c.outcome === "accepted"; }, function () { return false; });
  }
  window.addEventListener("appinstalled", function () {
    if (isAndroid) $("apkSay").textContent = "Added. Open PennyWise from your home screen.";
    else { $("winSteps").hidden = true; $("winSay").textContent = "Installed. PennyWise is in your Start menu."; }
  });

  /* ---------------------------------------------------------------- Windows */
  function showSteps() {
    $("stepsEdge").hidden = !isEdge;
    $("stepsChrome").hidden = isEdge;
    $("winSteps").hidden = false;
  }
  if (isAndroid || isIos) {
    $("winMeta").textContent = "On your computer, open pennywisecorps.pages.dev/download in Edge or Chrome.";
  } else if (ownWindow) {
    $("winMeta").textContent = "You are using the installed app.";
  } else if (isEdge || isChrome) {
    if (!isWindows) $("winMeta").textContent = "Also works on a Mac, Linux or Chromebook, in Edge or Chrome.";
    $("winBtn").hidden = false;
    $("winBtn").addEventListener("click", function () {
      if (!ask) { showSteps(); return; }
      install().then(function (yes) { if (!yes) $("winSay").textContent = "Not installed. Press the button again when you want it."; });
    });
  } else {
    $("edgeLink").hidden = !isWindows;
    $("winMeta").textContent = isWindows ? "This browser cannot install it. Edge comes with Windows, and Chrome works too."
      : "This browser cannot install it. Open this page in Edge or Chrome.";
  }

  /* ---------------------------------------------------------------- Android */
  $("homeBtn").addEventListener("click", function () { if (ask) { $("homeBtn").hidden = true; install(); } });
  function good(a) {
    return a && /^app\/[A-Za-z0-9._-]+\.apk$/.test(a.file) && /^[0-9.]{1,12}$/.test(a.version) && a.bytes > 0 && /^[0-9a-f]{64}$/.test(a.sha256);
  }
  fetch("app/android.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (a) {
    if (!good(a)) throw new Error("no app file");
    $("apkLink").href = a.file;
    $("apkMeta").textContent = "Version " + a.version + " \u00b7 " + Math.round(a.bytes / 1048576) + " MB \u00b7 Android 7 or newer";
    $("apkSha").textContent = a.sha256;
    $("apkReady").hidden = false;
    $("apkHelp").hidden = false;
  }).catch(function () { $("apkSoon").hidden = false; });
  $("apkLink").addEventListener("click", function () {
    $("apkSay").textContent = isAndroid ? "Downloading. Open PennyWise.apk when it finishes." : "Downloading. This file is for an Android phone.";
  });

  /* ---------------------------------------------------------------- a computer: this page on the phone */
  if (!isAndroid && !isIos && typeof qrcode === "function") {
    try {
      var qr = qrcode(0, "M");
      qr.addData("https://pennywisecorps.pages.dev/download");
      qr.make();
      var n = qr.getModuleCount(), quiet = 3, cell = 6, size = (n + quiet * 2) * cell;
      var cv = $("qrCanvas"), g = cv.getContext("2d");
      cv.width = cv.height = size;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, size, size);
      g.fillStyle = "#0b0a0c";
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
      $("phoneQr").hidden = false;
    } catch (e) { /* the page works without it */ }
  }
})();
