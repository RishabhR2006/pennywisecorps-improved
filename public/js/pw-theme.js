/* ==========================================================================
   PennyWise: light and dark mode
   Loaded first in <head> on every page, before the stylesheets, so each page is painted in the right
   colours from the very first frame.
   - The visitor's choice is kept in this browser ("pw_theme": "light" or "dark"). With no choice, the
     device's own light/dark setting decides, and a change to it is followed straight away.
   - <html data-theme="light|dark"> drives css/app.css. The address-bar colour follows too.
   - The PennyWise logo is white for dark mode; light mode swaps in img/wordmark-dark.svg (as the page is
     read, so the white logo never shows on the light page).
   - Charts: PWTheme.chart(config) turns the dark-mode colours in a Chart.js config into their light-mode
     partners (PAIRS below), and charts already on the page are recoloured when the mode changes.
     PWTheme.c(colour) does the same for one colour, for code that draws on a chart itself.
   - Adds the switch: a "Light mode / Dark mode" button in the sidebar, a sun/moon button on the sign-in
     and setup pages. The Profile page also offers "Match my device".
   ========================================================================== */
(function () {
  "use strict";
  var KEY = "pw_theme", root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  var LOGO = "img/wordmark.svg", LOGO_DARK = "img/wordmark-dark.svg";
  var BAR = { dark: "#0b0a0c", light: "#ebe5df" };

  // Dark-mode chart colours (as written in the page scripts) and their light-mode partners.
  // Tooltips stay dark in both modes, so their colours are not listed.
  var PAIRS = [
    ["#f7f2ee", "#211c1f"], ["#cfc8c4", "#4a4245"], ["#c9cdd2", "#4a4245"], ["#9a918e", "#675e61"],
    ["#0b0a0c", "#ebe5df"], ["#141216", "#f3eee9"], ["#161616", "#f3eee9"],
    ["#ff3366", "#e62e64"], ["#ff5c85", "#cc1f58"], ["#c2185b", "#ad1450"], ["#ffb3c6", "#f08aa6"],
    ["#ffcf4a", "#d49a00"], ["#ffe033", "#b98600"], ["#e9c46a", "#c49a2c"],
    ["#4cc9f0", "#178fbd"], ["#7dd8f5", "#127aa3"], ["#8ecae6", "#4f9fc6"],
    ["#4caf50", "#3a9a48"], ["#2a9d8f", "#22867a"], ["#ff8a3d", "#e2702a"],
    ["#3a3d42", "#d8d0c9"], ["#4a4e54", "#c9c0b8"], ["#33363b", "#d8d0c9"], ["#9aa0a6", "#8a8f95"],
    ["#6b7280", "#7a7f88"],
    ["rgba(255,255,255,0.16)", "rgba(60,30,40,0.16)"], ["rgba(255,255,255,0.24)", "rgba(60,30,40,0.26)"],
    ["rgba(255,255,255,0.06)", "rgba(60,30,40,0.09)"], ["rgba(255,240,235,0.06)", "rgba(60,30,40,0.09)"],
    ["rgba(255,51,102,0.35)", "rgba(230,46,100,0.3)"]
  ];
  var TO_LIGHT = {}, TO_DARK = {};
  PAIRS.forEach(function (p) { TO_LIGHT[p[0]] = p[1]; TO_DARK[p[1]] = p[0]; });
  function norm(v) { return String(v).toLowerCase().replace(/\s+/g, ""); }

  function stored() {
    try { var v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : null; } catch (e) { return null; }
  }
  function device() { return mq && mq.matches ? "light" : "dark"; }
  function mode() { return stored() || device(); }
  var current = mode();

  function translate(value, map) {
    if (typeof value === "string") { var t = map[norm(value)]; return t === undefined ? value : t; }
    if (Array.isArray(value)) { for (var i = 0; i < value.length; i++) value[i] = translate(value[i], map); return value; }
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      for (var k in value) if (Object.prototype.hasOwnProperty.call(value, k) && typeof value[k] !== "function") value[k] = translate(value[k], map);
    }
    return value;
  }

  function swapLogo(img) {
    var src = img.getAttribute("src") || "";
    if (current === "light" && /(^|\/)img\/wordmark\.svg$/.test(src)) img.setAttribute("src", src.replace(/wordmark\.svg$/, "wordmark-dark.svg"));
    else if (current === "dark" && /(^|\/)img\/wordmark-dark\.svg$/.test(src)) img.setAttribute("src", src.replace(/wordmark-dark\.svg$/, "wordmark.svg"));
  }
  function swapAllLogos() {
    Array.prototype.forEach.call(document.querySelectorAll('img[src$="wordmark.svg"], img[src$="wordmark-dark.svg"]'), swapLogo);
  }

  function setBarColour() {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", BAR[current]);
    // Android app: the strip behind the phone's clock and buttons takes the same colour, with icons that show on it.
    var cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && cap.getPlatform && cap.getPlatform() === "android") {
      var app = cap.Plugins && cap.Plugins.PennyWiseUpi;
      if (app && typeof app.setBars === "function") {
        try { app.setBars({ color: BAR[current], dark: current !== "light" }).catch(function () { /* older app */ }); } catch (e) { /* older app */ }
      }
    }
  }

  function recolourCharts(from, to) {
    var C = window.Chart;
    if (!C || !C.instances) return;
    var map = to === "light" ? TO_LIGHT : TO_DARK;
    if (C.defaults) { C.defaults.color = translate(C.defaults.color, map); C.defaults.borderColor = translate(C.defaults.borderColor, map); }
    Object.keys(C.instances).forEach(function (id) {
      var chart = C.instances[id];
      if (!chart || !chart.config) return;
      translate(chart.config.data, map);
      translate(chart.config.options, map);
      try { chart.update("none"); } catch (e) { /* a chart being torn down */ }
    });
  }

  function apply(next, quiet) {
    var prev = current;
    current = next;
    root.setAttribute("data-theme", next);
    root.style.colorScheme = next;
    setBarColour();
    swapAllLogos();
    if (prev !== next) recolourCharts(prev, next);
    labelToggles();
    if (document.readyState !== "loading") syncChoice();
    if (!quiet) {
      try { document.dispatchEvent(new CustomEvent("pw-themechange", { detail: { theme: next } })); } catch (e) { /* old browser */ }
    }
  }

  // ---- public helpers
  window.PWTheme = {
    get: function () { return current; },
    choice: function () { return stored() || "device"; },
    isLight: function () { return current === "light"; },
    // "light", "dark" or "device" (follow the device again)
    set: function (choice) {
      try {
        if (choice === "light" || choice === "dark") localStorage.setItem(KEY, choice);
        else localStorage.removeItem(KEY);
      } catch (e) { /* storage blocked: the change still applies to this page */ }
      apply(choice === "light" || choice === "dark" ? choice : device());
    },
    toggle: function () { this.set(current === "light" ? "dark" : "light"); },
    c: function (colour) { return current === "light" ? translate(colour, TO_LIGHT) : colour; },
    chart: function (config) { return current === "light" ? translate(config, TO_LIGHT) : config; }
  };

  // ---- first paint
  root.setAttribute("data-theme", current);
  root.style.colorScheme = current;
  setBarColour();   // the theme-color meta comes just before this script

  // Swap the logo as the page is read, before it is drawn.
  if (window.MutationObserver) {
    var watch = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === "IMG") swapLogo(n);
          else if (n.querySelectorAll) Array.prototype.forEach.call(n.querySelectorAll("img"), swapLogo);
        }
      }
    });
    watch.observe(root, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { watch.disconnect(); });
  }

  if (mq) {
    var follow = function () { if (!stored()) apply(device()); };
    if (mq.addEventListener) mq.addEventListener("change", follow);
    else if (mq.addListener) mq.addListener(follow);
  }
  // Another tab changed the choice: follow it here too.
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(mode()); });

  // ---- the switch buttons
  // Sun and moon drawn here (not icon-font glyphs), so the switch also works on pages without the font.
  var SUN = '<svg class="theme-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5"/></svg>';
  var MOON = '<svg class="theme-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.2 14.6A8.4 8.4 0 0 1 9.4 3.8a8.4 8.4 0 1 0 10.8 10.8z"/></svg>';
  function labelToggles() {
    var light = current === "light";
    Array.prototype.forEach.call(document.querySelectorAll("[data-theme-toggle]"), function (b) {
      var label = light ? "Dark mode" : "Light mode";
      b.setAttribute("aria-label", "Switch to " + label.toLowerCase());
      b.setAttribute("title", "Switch to " + label.toLowerCase());
      var ico = b.querySelector(".theme-ico-slot"); if (ico) ico.innerHTML = light ? MOON : SUN;
      var t = b.querySelector(".theme-toggle-text"); if (t) t.textContent = label;
    });
  }
  // The Profile page's Appearance choice (radio buttons named "pw-theme").
  function syncChoice() {
    var choice = window.PWTheme.choice();
    Array.prototype.forEach.call(document.querySelectorAll('input[name="pw-theme"]'), function (r) {
      var on = r.value === choice;
      if (r.checked !== on) { r.checked = on; if (on) r.dispatchEvent(new Event("change", { bubbles: true })); }
    });
  }
  function wireChoice() {
    Array.prototype.forEach.call(document.querySelectorAll('input[name="pw-theme"]'), function (r) {
      r.addEventListener("change", function () { if (r.checked && r.value !== window.PWTheme.choice()) window.PWTheme.set(r.value); });
    });
    syncChoice();
  }
  function makeToggle(kind) {
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-theme-toggle", "");
    if (kind === "nav") {
      b.className = "nav-link theme-toggle";
      b.innerHTML = '<span class="theme-ico-slot"></span><span class="theme-toggle-text">Light mode</span>';
    } else {
      b.className = "bar-btn theme-toggle theme-toggle-icon";
      b.innerHTML = '<span class="theme-ico-slot"></span>';
    }
    b.addEventListener("click", function () { window.PWTheme.toggle(); });
    return b;
  }
  function addToggles() {
    var foot = document.querySelector(".app-nav .nav-foot");
    if (foot && !foot.querySelector("[data-theme-toggle]")) foot.insertBefore(makeToggle("nav"), foot.firstChild);
    var bar = document.querySelector(".focus-bar");
    if (bar && !bar.querySelector("[data-theme-toggle]")) bar.appendChild(makeToggle("icon"));
    var slot = document.querySelector("[data-theme-slot]");   // simple pages (privacy notice)
    if (slot && !slot.querySelector("[data-theme-toggle]")) slot.appendChild(makeToggle("icon"));
    var auth = document.querySelector(".auth-panel");
    if (auth && !auth.querySelector("[data-theme-toggle]")) {
      var t = makeToggle("icon"); t.classList.add("auth-theme-toggle"); auth.insertBefore(t, auth.firstChild);
    }
    labelToggles();
  }
  function ready() { setBarColour(); swapAllLogos(); addToggles(); wireChoice(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
  else ready();
})();
