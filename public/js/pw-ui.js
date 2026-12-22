/* ==========================================================================
   PennyWise — Shared UI Runtime
   Progressive enhancement layer. Every function is opt-in and guarded so it
   never interferes with the existing per-page scripts.
   Exposed as a global `PW` namespace (no modules, so file:// still works).
   ========================================================================== */
(function (global) {
  "use strict";

  var PW = global.PW || {};
  global.PW = PW;

  /* ------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------ */
  PW.qs = function (sel, root) {
    return (root || document).querySelector(sel);
  };

  PW.qsa = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  PW.ready = function (fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else {
      fn();
    }
  };

  /* "Remember me" was unticked at login: on the first page of a new browser session, drop the saved
     Supabase login before the page creates its client. Runs as soon as this file loads. */
  PW.applyRememberMe = function () {
    try {
      if (localStorage.getItem("pw_forget_on_close") !== "1") return;
      if (sessionStorage.getItem("pw_session_alive") === "1") return;
      Object.keys(localStorage).forEach(function (k) {
        if (/^sb-.*-auth-token$/.test(k)) localStorage.removeItem(k);
      });
      localStorage.removeItem("pw_forget_on_close");
    } catch (e) { /* storage blocked */ }
  };
  PW.applyRememberMe();

  /* Everything PennyWise keeps in this browser about the person: unsent form drafts, chosen streaming plans,
     the goal or wish picked on Ideas, recent searches, the login itself. Logging out (or being signed out for
     being idle) removes all of it, so the next person on a shared computer finds nothing. */
  PW.clearPrivateData = function () {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k === "pw_theme") return;                 // light or dark: a choice for this device, not private
        if (/^pw(_|[A-Z])/.test(k) || k === "selectedWish" || k === "selectedAspiration" || /^sb-.*-auth-token$/.test(k)) {
          localStorage.removeItem(k);
        }
      });
      sessionStorage.removeItem("pw_return_to");
    } catch (e) { /* storage blocked */ }
    // The Android app's home-screen widget shows what can be spent today: blank it too.
    try {
      var cap = window.Capacitor, app = cap && cap.Plugins ? cap.Plugins.PennyWiseApp : null;
      if (app && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && typeof app.clearWidget === "function") {
        var done = app.clearWidget();
        if (done && typeof done.catch === "function") done.catch(function () { /* older app */ });
      }
    } catch (e) { /* older app */ }
  };

  /* Idle lock: when "Keep me logged in" was NOT ticked, 15 minutes without a click, key press, scroll or touch
     in any PennyWise tab signs the person out and clears their data from this browser. Logging back in returns
     to the same page (Login.html?next=...). */
  PW.IDLE_LIMIT_MS = 15 * 60 * 1000;
  PW.startIdleLock = function () {
    var forget;
    try { forget = localStorage.getItem("pw_forget_on_close") === "1"; } catch (e) { forget = false; }
    if (!forget || !document.getElementById("logoutLink")) return;   // remembered login, or not an app page
    var KEY = "pw_last_active";
    var lastWrite = 0;
    function touch() {
      var now = Date.now();
      if (now - lastWrite < 15000) return;                             // at most one write every 15 s
      lastWrite = now;
      try { localStorage.setItem(KEY, String(now)); } catch (e) { /* ignore */ }
    }
    function lastActive() {
      var v;
      try { v = Number(localStorage.getItem(KEY)); } catch (e) { v = 0; }
      return v || lastWrite;
    }
    function lock() {
      var here = (PW.pageFile() || "dashboard.html") + window.location.search;
      var client = window.supabase && window.supabase.auth ? window.supabase : null;
      var done = function () {
        PW.clearPrivateData();
        try { localStorage.removeItem(KEY); localStorage.removeItem("pw_forget_on_close"); } catch (e) { /* ignore */ }
        window.location.replace("Login.html?next=" + encodeURIComponent(here));
      };
      if (client) client.auth.signOut().catch(function () {}).then(done); else done();
    }
    lastWrite = 0; touch();
    ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(function (t) {
      window.addEventListener(t, touch, { passive: true, capture: true });
    });
    var timer = setInterval(function () {
      if (Date.now() - lastActive() > PW.IDLE_LIMIT_MS) { clearInterval(timer); lock(); }
    }, 30000);
  };

  /* This page's file name, e.g. "dashboard.html". Hosts with "pretty" addresses (Cloudflare Pages) serve
     dashboard.html at /dashboard, so a name without an extension gets ".html" back. "" at the site root. */
  PW.pageFile = function () {
    var name = window.location.pathname.split("/").pop() || "";
    try { name = decodeURIComponent(name); } catch (e) { /* keep as is */ }
    if (!name) return "";
    return /\.[A-Za-z0-9]+$/.test(name) ? name : name + ".html";
  };

  PW.escapeHtml = function (value) {
    var entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return entities[ch];
    });
  };

  /* ------------------------------------------------------------------
     Money in the person's own currency (Profile > Currency). Amounts are never converted: changing the
     currency only changes the symbol. Rupees keep Indian grouping (1,23,456); every other currency uses
     1,234,567.89 so numbers read the same everywhere in the app.
     ------------------------------------------------------------------ */
  var CURRENCY_KEY = "pw_currency";
  var moneyFormats = {};
  PW.currency = function () {
    var c = "";
    try { c = localStorage.getItem(CURRENCY_KEY) || ""; } catch (e) { /* storage blocked */ }
    return /^[A-Z]{3}$/.test(c) ? c : "INR";
  };
  PW.numberLocale = function (code) { return (code || PW.currency()) === "INR" ? "en-IN" : "en-US"; };
  function moneyFormat(code, decimals) {
    var key = code + ":" + decimals;
    if (moneyFormats[key]) return moneyFormats[key];
    var f;
    try {
      var plain = new Intl.NumberFormat(PW.numberLocale(code), { style: "currency", currency: code });
      var most = plain.resolvedOptions().maximumFractionDigits;          // 2 for most, 0 for yen, 3 for dinar
      var d = decimals == null ? most : Math.min(decimals, most);
      f = new Intl.NumberFormat(PW.numberLocale(code), { style: "currency", currency: code, minimumFractionDigits: d, maximumFractionDigits: d });
    } catch (e) {
      f = { format: function (n) { return code + " " + Number(n).toFixed(decimals == null ? 2 : decimals); },
            formatToParts: function () { return [{ type: "currency", value: code }]; } };
    }
    moneyFormats[key] = f;
    return f;
  }
  PW.money = function (value, decimals, code) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    return moneyFormat(code || PW.currency(), decimals == null ? 2 : decimals).format(n);
  };
  PW.formatINR = PW.money;          // older name, used all over the pages
  PW.moneySymbol = function (code) {
    var parts = moneyFormat(code || PW.currency(), 0).formatToParts(0);
    for (var i = 0; i < parts.length; i++) if (parts[i].type === "currency") return parts[i].value;
    return code || PW.currency();
  };
  /* Plain number with the right grouping, no symbol (for "per day" bits and inputs' hints). */
  PW.moneyNumber = function (value, decimals) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    var d = decimals == null ? 2 : decimals;
    return n.toLocaleString(PW.numberLocale(), { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  var CURRENCY_ICONS = { INR: "fa-indian-rupee-sign", USD: "fa-dollar-sign", CAD: "fa-dollar-sign", AUD: "fa-dollar-sign",
    NZD: "fa-dollar-sign", SGD: "fa-dollar-sign", HKD: "fa-dollar-sign", EUR: "fa-euro-sign", GBP: "fa-sterling-sign",
    JPY: "fa-yen-sign", CNY: "fa-yen-sign", KRW: "fa-won-sign", TRY: "fa-turkish-lira-sign", RUB: "fa-ruble-sign",
    ILS: "fa-shekel-sign", PHP: "fa-peso-sign", NGN: "fa-naira-sign", BRL: "fa-brazilian-real-sign", PKR: "fa-rupee-sign",
    LKR: "fa-rupee-sign", NPR: "fa-rupee-sign", MUR: "fa-rupee-sign" };
  PW.currencyIcon = function (code) { return CURRENCY_ICONS[code || PW.currency()] || "fa-money-bill-wave"; };
  /* Puts the symbol into the amount boxes (.money) and the rupee icons into the person's currency. */
  PW.applyCurrency = function (root) {
    var code = PW.currency();
    try { document.documentElement.style.setProperty("--money-sym", JSON.stringify(PW.moneySymbol(code))); } catch (e) { /* ignore */ }
    document.documentElement.classList.toggle("money-wide", PW.moneySymbol(code).length > 1);
    if (code === "INR") return;
    PW.qsa(".fa-indian-rupee-sign", root).forEach(function (i) {
      i.classList.remove("fa-indian-rupee-sign");
      i.classList.add(PW.currencyIcon(code));
    });
  };
  /* Remember the currency from the profile. Returns true if it changed (the page then shows old symbols). */
  PW.setCurrency = function (code) {
    if (!/^[A-Z]{3}$/.test(code || "")) return false;
    var before = PW.currency();
    try { localStorage.setItem(CURRENCY_KEY, code); } catch (e) { return false; }
    if (before !== code) { moneyFormats = {}; PW.applyCurrency(); return true; }
    return false;
  };

  PW.formatNumber = function (value, decimals) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    return n.toLocaleString(PW.numberLocale(), {
      minimumFractionDigits: decimals || 0,
      maximumFractionDigits: decimals == null ? 0 : decimals,
    });
  };

  /* Streaming logos, matched by name ("Netflix", "Amazon Prime Video", "YouTube Premium" ...).
     Netflix and YouTube: SVG Logos by Gil Barbara (CC0). Prime Video: Wikimedia Commons,
     "Amazon Prime Video logo (2024).svg" (public domain; the marks stay their owners' trademarks).
     JioHotstar: the star from Wikimedia Commons, "JioHotstar 2025.png" (public domain), on a dark square.
     JioCinema bills get it too (JioCinema became JioHotstar in 2025); a plain "Jio" recharge does not.
     fill: the logo has its own square background, so it fills the whole tile. */
  var BRAND_LOGOS = [
    { test: /netflix/, src: "img/brands/netflix.svg", fill: false },
    { test: /prime ?video|amazon ?prime|^prime\b/, src: "img/brands/prime-video.svg", fill: true },
    { test: /youtube/, src: "img/brands/youtube.svg", fill: false },
    { test: /hotstar|jio ?cinema/, src: "img/brands/jiohotstar.png", fill: true },
  ];

  PW.brandLogo = function (name) {
    var key = String(name == null ? "" : name).toLowerCase().replace(/\s+/g, " ").trim();
    if (!key) return null;
    for (var i = 0; i < BRAND_LOGOS.length; i++) {
      if (BRAND_LOGOS[i].test.test(key)) return { src: BRAND_LOGOS[i].src, fill: BRAND_LOGOS[i].fill };
    }
    return null;
  };

  var ICONS = {
    success: "fa-circle-check",
    error: "fa-circle-exclamation",
    warning: "fa-triangle-exclamation",
    info: "fa-circle-info",
  };

  /* ------------------------------------------------------------------
     Toast notifications
     Non-blocking replacement for alert() used across the app.
     ------------------------------------------------------------------ */
  PW.getToastRegion = function () {
    var region = document.querySelector(".pw-toast-region");
    if (!region) {
      region = document.createElement("div");
      region.className = "pw-toast-region";
      region.setAttribute("role", "region");
      region.setAttribute("aria-label", "Notifications");
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
    }
    return region;
  };

  /**
   * @param {string} message
   * @param {"success"|"error"|"warning"|"info"} [type]
   * @param {number} [duration] ms before auto-dismiss (0 = sticky)
   */
  PW.toast = function (message, type, duration) {
    type = type || "info";
    duration = duration == null ? 3600 : duration;

    var region = PW.getToastRegion();
    var toast = document.createElement("div");
    toast.className = "pw-toast is-" + type;
    toast.setAttribute("role", type === "error" ? "alert" : "status");

    var icon = document.createElement("i");
    icon.className = "fas " + (ICONS[type] || ICONS.info);
    icon.setAttribute("aria-hidden", "true");

    var body = document.createElement("div");
    body.className = "pw-toast-body";
    body.textContent = message;

    var close = document.createElement("button");
    close.type = "button";
    close.className = "pw-toast-close";
    close.setAttribute("aria-label", "Dismiss notification");
    close.innerHTML = "&times;";

    toast.appendChild(icon);
    toast.appendChild(body);
    toast.appendChild(close);
    region.appendChild(toast);

    function dismiss() {
      if (!toast.parentNode) return;
      toast.classList.add("is-leaving");
      window.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }

    close.addEventListener("click", dismiss);

    if (duration > 0) {
      window.setTimeout(dismiss, duration);
    }

    if (typeof noteToast === "function") noteToast(type);
    return dismiss;
  };

  PW.toastSuccess = function (m, d) { return PW.toast(m, "success", d); };
  PW.toastError = function (m, d) { return PW.toast(m, "error", d == null ? 5200 : d); };
  PW.toastWarning = function (m, d) { return PW.toast(m, "warning", d); };
  PW.toastInfo = function (m, d) { return PW.toast(m, "info", d); };

  /* ------------------------------------------------------------------
     Navbar accessibility enhancement
     Syncs ARIA state with the EXISTING toggle logic (which lives in each
     page's inline script). A MutationObserver is used so we never attach
     a second click handler and accidentally double-toggle the menus.
     ------------------------------------------------------------------ */
  PW.enhanceNavbar = function () {
    var plusButton = document.querySelector(".plus-button");
    var profileDropdown = document.querySelector(".profile-dropdown");
    var profileTrigger = document.querySelector(".profile-pic-container");

    if (plusButton) {
      if (!plusButton.id) plusButton.id = "pwPlusButton";
      plusButton.setAttribute("role", "button");
      plusButton.setAttribute("tabindex", "0");
      plusButton.setAttribute("aria-haspopup", "true");
      plusButton.setAttribute("aria-expanded", "false");
      plusButton.setAttribute("aria-controls", "pwPlusMenu");

      var plusMenu = plusButton.querySelector(".dropdown-menu");
      if (plusMenu) {
        if (!plusMenu.id) plusMenu.id = "pwPlusMenu";
        plusMenu.setAttribute("role", "menu");
        PW.qsa("a", plusMenu).forEach(function (a) { a.setAttribute("role", "menuitem"); });
      }

      // Keyboard activation (Enter / Space) — delegates to the existing click handler
      plusButton.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
          e.preventDefault();
          plusButton.click();
        }
      });

      observeExpanded(plusButton);
    }

    if (profileDropdown) {
      if (!profileDropdown.id) profileDropdown.id = "pwProfileDropdown";
      profileDropdown.setAttribute("aria-haspopup", "true");

      var profileMenu = profileDropdown.querySelector(".profile-menu");
      if (profileMenu) {
        if (!profileMenu.id) profileMenu.id = "pwProfileMenu";
        profileMenu.setAttribute("role", "menu");
        PW.qsa("a", profileMenu).forEach(function (a) { a.setAttribute("role", "menuitem"); });
      }

      if (profileTrigger) {
        profileTrigger.setAttribute("role", "button");
        profileTrigger.setAttribute("tabindex", "0");
        profileTrigger.setAttribute("aria-haspopup", "true");
        profileTrigger.setAttribute("aria-expanded", "false");
        profileTrigger.setAttribute("aria-controls", profileMenu ? profileMenu.id : "");

        profileTrigger.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
            e.preventDefault();
            profileTrigger.click();
          }
        });

        observeExpanded(profileDropdown, profileTrigger);
      }
    }

    // Escape closes any open menu
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var open = document.querySelector(".plus-button.active, .profile-dropdown.active");
      if (!open) return;
      if (open.classList.contains("plus-button")) {
        open.classList.remove("active");
      } else {
        open.classList.remove("active");
      }
      var trigger = open.querySelector(".profile-pic-container") || open;
      if (trigger && typeof trigger.focus === "function") trigger.focus();
    });
  };

  function observeExpanded(container, trigger) {
    var target = trigger || container;
    var sync = function () {
      target.setAttribute("aria-expanded", container.classList.contains("active") ? "true" : "false");
    };
    sync();
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver(sync).observe(container, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  }

  /* ------------------------------------------------------------------
     Mark the current page in the navigation
     ------------------------------------------------------------------ */
  PW.markCurrentNav = function () {
    // A page can name the menu item it belongs to (the Explore pages belong to Wishes and Goals).
    var path = (document.body && document.body.getAttribute("data-nav")) ||
      PW.pageFile() || "dashboard.html";
    PW.qsa(".navbar a[href]").forEach(function (a) {
      var href = a.getAttribute("href");
      if (!href) return;
      var target = href.split("/").pop().split("?")[0];
      var current = target.toLowerCase() === path.toLowerCase();
      // "Home" maps to dashboard
      if (!current && target.toLowerCase() === "dashboard.html" && path.toLowerCase() === "index.html") {
        current = true;
      }
      if (current) a.setAttribute("aria-current", "page");
    });
  };

  /* ------------------------------------------------------------------
     Password visibility toggle
     ------------------------------------------------------------------ */
  PW.enhancePasswordFields = function (root) {
    PW.qsa(".pw-password", root || document).forEach(function (wrap) {
      if (wrap.dataset.pwEnhanced === "1") return;
      wrap.dataset.pwEnhanced = "1";

      var input = wrap.querySelector("input");
      if (!input) return;

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pw-password-toggle";
      btn.setAttribute("aria-label", "Show password");
      btn.innerHTML = '<i class="fas fa-eye" aria-hidden="true"></i>';

      btn.addEventListener("click", function () {
        var showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
        btn.innerHTML = showing
          ? '<i class="fas fa-eye" aria-hidden="true"></i>'
          : '<i class="fas fa-eye-slash" aria-hidden="true"></i>';
        input.focus();
      });

      wrap.appendChild(btn);
    });
  };

  /* ------------------------------------------------------------------
     Inline form validation
     Usage: attach via data attributes on inputs.
       data-pw-required
       data-pw-type="number|email|text"
       data-pw-min / data-pw-max
       data-pw-message
     ------------------------------------------------------------------ */
  PW.enhanceForms = function (root) {
    PW.qsa("form", root || document).forEach(function (form) {
      if (form.dataset.pwEnhanced === "1") return;
      form.dataset.pwEnhanced = "1";

      var controls = PW.qsa("input, select, textarea", form).filter(function (el) {
        return el.type !== "hidden" && !el.disabled;
      });

      controls.forEach(function (control) {
        // Tick boxes and radio buttons sit in their own rows; they get no field wrapper or error line.
        if (control.type === "checkbox" || control.type === "radio") return;
        if (!control.dataset.pwMessage && control.hasAttribute("required")) {
          control.dataset.pwMessage = control.getAttribute("data-pw-label")
            ? control.getAttribute("data-pw-label") + " is required."
            : "This field is required.";
        }

        var target = control.closest(".pw-field") || control.parentElement;
        if (target && !target.classList.contains("pw-field")) {
          target.classList.add("pw-field");
        }

        if (control.dataset.pwMessage && target && !target.querySelector(".pw-error-text")) {
          var err = document.createElement("span");
          err.className = "pw-error-text";
          err.id = (control.id || "") + "-error";
          if (control.id) control.setAttribute("aria-describedby", err.id);
          target.appendChild(err);
        }
      });

      form.addEventListener(
        "blur",
        function (e) {
          if (!e.target.matches("input, select, textarea")) return;
          // Leaving an empty, untouched field is not an error yet (submit still checks it). Without this,
          // a form cleared after saving showed "required" errors as soon as you clicked anywhere else,
          // and the error vanishing on the next click made the buttons below jump away from the pointer.
          var t = e.target.closest(".pw-field");
          if ((e.target.value || "").trim() || (t && t.classList.contains("has-error"))) PW.validateControl(e.target);
        },
        true
      );

      form.addEventListener(
        "input",
        function (e) {
          if (e.target.matches("input, select, textarea")) {
            var t = e.target.closest(".pw-field");
            if (t && t.classList.contains("has-error")) PW.validateControl(e.target);
          }
        },
        true
      );

      form.addEventListener("submit", function (e) {
        var invalid = null;
        controls.forEach(function (control) {
          if (!PW.validateControl(control)) invalid = invalid || control;
        });
        if (invalid) {
          e.preventDefault();
          e.stopPropagation();
          invalid.focus();
          invalid.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
    });
  };

  PW.validateControl = function (control) {
    if (!control || control.type === "hidden" || control.disabled) return true;

    var wrap = control.closest(".pw-field") || control.parentElement;
    var errEl = wrap ? wrap.querySelector(".pw-error-text") : null;
    // A checkbox always has a value ("on"); what counts is whether it is ticked.
    var value = control.type === "checkbox" ? (control.checked ? "on" : "") : (control.value || "").trim();
    var message = "";

    var required = control.hasAttribute("required") || control.dataset.pwRequired === "true";
    if (required && !value) {
      message = control.dataset.pwMessage || "This field is required.";
    }

    if (!message && value && control.dataset.pwPattern &&
        !new RegExp("^(?:" + control.dataset.pwPattern + ")$").test(value)) {
      message = control.dataset.pwPatternMessage || "Please check the format.";
    }

    if (!message && value) {
      var type = control.dataset.pwType || control.type;
      if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
        message = "Enter a valid email address.";
      } else if (type === "number" || control.type === "number") {
        var num = Number(value);
        if (!isFinite(num)) {
          message = "Enter a valid number.";
        } else if (control.dataset.pwMin !== undefined && num < Number(control.dataset.pwMin)) {
          message = control.dataset.pwMinMessage || control.dataset.pwMessage || "Value must be at least " + control.dataset.pwMin + ".";
        } else if (control.dataset.pwMax !== undefined && num > Number(control.dataset.pwMax)) {
          message = control.dataset.pwMaxMessage || "Value must be " + control.dataset.pwMax + " or less.";
        }
      }
    }

    if (wrap) {
      wrap.classList.toggle("has-error", !!message);
      wrap.classList.toggle("has-success", !message && value);
    }
    control.classList.toggle("is-invalid", !!message);
    control.classList.toggle("is-valid", !message && !!value);
    control.setAttribute("aria-invalid", message ? "true" : "false");
    if (errEl) errEl.textContent = message;

    return !message;
  };

  /* Clear error and success marks from every field inside root (after a form is reset or refilled). */
  PW.resetValidation = function (root) {
    PW.qsa("input, select, textarea", root || document).forEach(function (control) {
      var wrap = control.closest(".pw-field");
      if (wrap) {
        wrap.classList.remove("has-error", "has-success");
        var errEl = wrap.querySelector(".pw-error-text");
        if (errEl) errEl.textContent = "";
      }
      control.classList.remove("is-invalid", "is-valid");
      control.removeAttribute("aria-invalid");
    });
  };

  /* ------------------------------------------------------------------
     Button loading state
     ------------------------------------------------------------------ */
  /* Button to progress: the button keeps its size and becomes the progress bar
     ("Saving..."), then PW.setDone turns it into a tick. A success toast that
     arrives while (or just after) a button is busy marks that button done, so
     pages that already call PW.toastSuccess get the tick without extra code;
     an error toast shakes it instead. */
  var BUSY_WORDS = [
    [/^log ?in/i, "Logging in"], [/^create/i, "Creating"], [/^sign ?up/i, "Creating"],
    [/^add/i, "Adding"], [/^save/i, "Saving"], [/^continue/i, "Saving"], [/^update/i, "Saving"],
    [/^delete|^remove/i, "Removing"], [/^search/i, "Searching"], [/^mark/i, "Recording"]
  ];
  function busyLabel(button) {
    if (button.dataset.busyLabel) return button.dataset.busyLabel;
    var text = (button.textContent || "").replace(/\s+/g, " ").trim();
    for (var i = 0; i < BUSY_WORDS.length; i++) if (BUSY_WORDS[i][0].test(text)) return BUSY_WORDS[i][1] + "\u2026";
    return "Working\u2026";
  }
  var busyButton = null, lastFreed = null, lastFreedAt = 0, pendingDone = null;

  PW.setLoading = function (button, loading, labelWhenDone) {
    if (!button) return;
    if (loading) {
      if (button.classList.contains("is-loading")) return;
      var wasDone = button.classList.contains("is-done");
      clearTimeout(button._pwDoneTimer);
      button.classList.remove("is-done", "is-error");
      if (!wasDone || button.dataset.pwOriginalText == null) button.dataset.pwOriginalText = button.innerHTML;
      // keep the footprint: the label changes, the button does not resize
      var r = button.getBoundingClientRect();
      if (r.width) button.style.minWidth = Math.ceil(r.width) + "px";
      button.innerHTML = '<span class="btn-busy"><span class="btn-busy-dot" aria-hidden="true"></span>' + PW.escapeHtml(busyLabel(button)) + "</span>";
      button.classList.add("is-loading");
      button.setAttribute("aria-busy", "true");
      button.disabled = true;
      busyButton = button;
    } else {
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
      button.disabled = false;
      if (busyButton === button) busyButton = null;
      if (labelWhenDone) {
        button.dataset.pwOriginalText = labelWhenDone;
      }
      if (button.dataset.pwOriginalText != null && !button.classList.contains("is-done")) button.innerHTML = button.dataset.pwOriginalText;
      button.style.minWidth = "";
      lastFreed = button; lastFreedAt = Date.now();
      if (pendingDone === button) { pendingDone = null; PW.setDone(button); }
    }
  };

  /* Show a tick in the button for a moment, then put its label back. */
  /* After a save: empty a box only if it still holds what was saved. On a slow connection people type the next entry
     while the last one is saving, and that must not disappear. */
  PW.clearIf = function (input, saved) {
    if (input && input.value === saved) { input.value = ""; return true; }
    return false;
  };

  PW.setDone = function (button, text, ms) {
    if (!button) return;
    if (button.classList.contains("is-loading")) PW.setLoading(button, false);
    if (button.dataset.pwOriginalText == null) button.dataset.pwOriginalText = button.innerHTML;
    var r = button.getBoundingClientRect();
    if (r.width) button.style.minWidth = Math.ceil(r.width) + "px";
    button.classList.remove("is-error");
    button.classList.add("is-done");
    button.innerHTML = '<span class="btn-done"><i class="fas fa-check" aria-hidden="true"></i>' + PW.escapeHtml(text || doneWord(button)) + "</span>";
    clearTimeout(button._pwDoneTimer);
    button._pwDoneTimer = setTimeout(function () {
      button.classList.remove("is-done");
      button.innerHTML = button.dataset.pwOriginalText;
      button.style.minWidth = "";
    }, ms || 1400);
  };

  var DONE_WORDS = [[/^log ?in/i, "Logged in"], [/^create|^sign ?up/i, "Created"], [/^add/i, "Added"], [/^save|^continue|^update/i, "Saved"], [/^delete|^remove/i, "Removed"]];
  function doneWord(button) {
    var tmp = document.createElement("div");
    tmp.innerHTML = button.dataset.pwOriginalText || button.innerHTML;
    var text = (tmp.textContent || "").replace(/\s+/g, " ").trim();
    for (var i = 0; i < DONE_WORDS.length; i++) if (DONE_WORDS[i][0].test(text)) return DONE_WORDS[i][1];
    return "Done";
  }

  function noteToast(type) {
    var recent = lastFreed && Date.now() - lastFreedAt < 900 ? lastFreed : null;
    if (type === "success") {
      if (busyButton) pendingDone = busyButton;
      else if (recent && document.contains(recent)) { PW.setDone(recent); lastFreed = null; }
    } else if (type === "error") {
      var b = busyButton || recent;
      if (b) { pendingDone = null; b.classList.remove("is-error"); void b.offsetWidth; b.classList.add("is-error"); setTimeout(function () { b.classList.remove("is-error"); }, 400); }
    }
  }

  /* The address that email links should be built on: this page on the website, or the website itself when
     PennyWise runs as the phone app (the app's own pages are not on the web, so a link to them would not open). */
  PW.linkBase = function () {
    var cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) {
      return (window.PW_CONFIG && window.PW_CONFIG.SITE_URL) || "https://pennywisecorps.pages.dev/";
    }
    return window.location.href;
  };

  /* Save a file the page made (data download, PDF). Browsers download it as before. Inside the phone app the web
     view cannot download, so the Android app saves it into Downloads with PennyWise's own code, and the iPhone app
     opens the share sheet (Save to Files, AirDrop, mail...). Resolves to { how: "download" | "downloads" | "shared" };
     rejects with err.cancelled = true when the person closes the share sheet. */
  function fileToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(",")[1] || ""); };
      reader.onerror = function () { reject(new Error("The file could not be read")); };
      reader.readAsDataURL(blob);
    });
  }
  function shareCancelled(err) {
    var msg = String((err && (err.message || err.errorMessage)) || "");
    if ((err && err.name === "AbortError") || /cancel/i.test(msg)) { var c = new Error("Cancelled"); c.cancelled = true; return c; }
    return err;
  }
  PW.saveFile = function (blob, name) {
    var cap = window.Capacitor;
    var inApp = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    if (!inApp) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return Promise.resolve({ how: "download" });
    }
    var plugins = cap.Plugins || {};
    var saver = plugins.PennyWiseUpi;
    if (saver && typeof saver.saveFile === "function") {
      return fileToBase64(blob).then(function (data) {
        return saver.saveFile({ name: name, mime: blob.type, data: data });
      }).then(function (r) {
        return { how: r && r.saved ? "downloads" : "shared" };
      });
    }
    var files = plugins.Filesystem, share = plugins.Share;
    if (files && share && typeof files.writeFile === "function" && typeof share.share === "function") {
      return fileToBase64(blob).then(function (data) {
        return files.writeFile({ path: "exports/" + name, data: data, directory: "CACHE", recursive: true });
      }).then(function (written) {
        return share.share({ title: name, files: [written.uri], dialogTitle: "Save or send " + name });
      }).then(function () { return { how: "shared" }; }, function (err) { throw shareCancelled(err); });
    }
    return Promise.reject(new Error("This app cannot save files on this phone. Open pennywisecorps.pages.dev in your browser to download it."));
  };

  /* Send the visitor to log in and bring them back to this exact page afterwards. */
  PW.toLogin = function () {
    var here = PW.pageFile() + window.location.search + window.location.hash;
    if (/^(Login|SignUp|reset|privacy)\.html/i.test(here) || !here) { window.location.href = "Login.html"; return; }
    try { sessionStorage.setItem("pw_return_to", here); } catch (e) { /* storage blocked */ }
    window.location.href = "Login.html?next=" + encodeURIComponent(here);
  };
  /* Where to go after logging in: a page of this app only (never another site). */
  PW.returnTarget = function (fallback) {
    var next = new URLSearchParams(window.location.search).get("next");
    if (!next) { try { next = sessionStorage.getItem("pw_return_to"); } catch (e) { next = null; } }
    try { sessionStorage.removeItem("pw_return_to"); } catch (e) { /* ignore */ }
    if (next && /^[A-Za-z_]+\.html([?#][^\s]*)?$/.test(next) && !/^(Login|SignUp|reset)\.html/i.test(next)) return next;
    return fallback || "dashboard.html";
  };

  /* ------------------------------------------------------------------
     Accessible modal controller
     Adds focus trapping, Escape-to-close and focus restoration to any
     element styled as .pw-modal / .modal that contains .pw-modal-content
     or .modal-content.
     ------------------------------------------------------------------ */
  PW.enhanceModals = function (root) {
    PW.qsa(".pw-modal, .modal", root || document).forEach(function (modal) {
      if (modal.dataset.pwEnhanced === "1") return;
      modal.dataset.pwEnhanced = "1";

      var panel = modal.querySelector(".pw-modal-content, .modal-content");
      var lastFocused = null;

      function visible() {
        var style = window.getComputedStyle(modal);
        var shown =
          style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
        return shown || modal.classList.contains("is-open");
      }

      function focusables() {
        if (!panel) return [];
        return PW.qsa(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          panel
        ).filter(function (el) {
          var style = window.getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden";
        });
      }

      function onKeydown(e) {
        if (e.key === "Escape" && visible()) {
          var closeBtn = modal.querySelector(".pw-modal-close, .close-btn");
          if (closeBtn) {
            closeBtn.click();
          }
          e.stopPropagation();
          return;
        }
        if (e.key !== "Tab" || !visible()) return;

        var items = focusables();
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }

      document.addEventListener("keydown", onKeydown, true);

      // Watch for open/close to manage focus
      if (typeof MutationObserver !== "undefined") {
        new MutationObserver(function () {
          if (visible()) {
            lastFocused = document.activeElement;
            window.setTimeout(function () {
              var items = focusables();
              (items[0] || panel).focus();
            }, 30);
          } else if (lastFocused && typeof lastFocused.focus === "function") {
            lastFocused.focus();
            lastFocused = null;
          }
        }).observe(modal, { attributes: true, attributeFilter: ["style", "class"] });
      }
    });
  };

  /* ------------------------------------------------------------------
     Accessible confirmation dialog
     Promise-based replacement for window.confirm(). Focus is trapped,
     Escape cancels, and focus returns to the trigger on close.
     ------------------------------------------------------------------ */
  PW.confirm = function (message, options) {
    options = options || {};
    var title = options.title || "Please confirm";
    var confirmLabel = options.confirmLabel || "Confirm";
    var cancelLabel = options.cancelLabel || "Cancel";
    var variant = options.variant === "primary" ? "btn-primary" : "btn-danger";

    return new Promise(function (resolve) {
      var overlay = document.createElement("div");
      overlay.className = "pw-modal";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-labelledby", "pwConfirmTitle");
      overlay.setAttribute("aria-describedby", "pwConfirmMessage");

      var content = document.createElement("div");
      content.className = "pw-modal-content";

      var header = document.createElement("div");
      header.className = "pw-modal-header";
      var heading = document.createElement("h2");
      heading.className = "pw-modal-title";
      heading.id = "pwConfirmTitle";
      heading.textContent = title;
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "pw-modal-close";
      closeBtn.setAttribute("aria-label", "Close dialog");
      closeBtn.innerHTML = "&times;";
      header.appendChild(heading);
      header.appendChild(closeBtn);

      var body = document.createElement("div");
      body.className = "pw-modal-body";
      var text = document.createElement("p");
      text.id = "pwConfirmMessage";
      text.style.margin = "0";
      text.textContent = message;
      body.appendChild(text);

      var footer = document.createElement("div");
      footer.className = "pw-modal-footer";
      var cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-outline";
      cancelBtn.textContent = cancelLabel;
      var okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = "btn " + variant;
      okBtn.textContent = confirmLabel;
      footer.appendChild(cancelBtn);
      footer.appendChild(okBtn);

      content.appendChild(header);
      content.appendChild(body);
      content.appendChild(footer);
      overlay.appendChild(content);
      document.body.appendChild(overlay);

      var lastFocused = document.activeElement;

      function closeDialog(result) {
        overlay.classList.remove("is-open");
        document.removeEventListener("keydown", onKeydown, true);
        window.setTimeout(function () {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
          resolve(result);
        }, 180);
      }

      function onKeydown(e) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeDialog(false);
          return;
        }
        if (e.key !== "Tab") return;
        var items = PW.qsa(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          content
        ).filter(function (el) {
          return el.offsetParent !== null;
        });
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }

      closeBtn.addEventListener("click", function () { closeDialog(false); });
      cancelBtn.addEventListener("click", function () { closeDialog(false); });
      okBtn.addEventListener("click", function () { closeDialog(true); });
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) closeDialog(false);
      });
      document.addEventListener("keydown", onKeydown, true);

      window.requestAnimationFrame(function () {
        overlay.classList.add("is-open");
        okBtn.focus();
      });
    });
  };

  /* ------------------------------------------------------------------
     Profile photos: shrink to a small square JPEG before saving.
     Photos are stored inside the profile row and loaded by every page,
     so a 2 MB original slowed every page down; ~256 px is plenty for an avatar.
     ------------------------------------------------------------------ */
  PW.resizeImageFile = function (file, size, quality) {
    size = size || 256;
    quality = quality || 0.85;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) { reject(new Error("Please choose an image file.")); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var side = Math.min(img.naturalWidth, img.naturalHeight);   // centre square crop
        var sx = (img.naturalWidth - side) / 2;
        var sy = (img.naturalHeight - side) / 2;
        var out = Math.min(size, side);
        var canvas = document.createElement("canvas");
        canvas.width = out;
        canvas.height = out;
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";                                   // transparent PNGs get a white background
        ctx.fillRect(0, 0, out, out);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That image could not be read.")); };
      img.src = url;
    });
  };

  /* ------------------------------------------------------------------
     Number count-up animation
     ------------------------------------------------------------------ */
  PW.countUp = function (element, to, options) {
    if (!element) return;
    options = options || {};
    var duration = options.duration || 900;
    var decimals = options.decimals == null ? 0 : options.decimals;
    var prefix = options.prefix || "";
    var suffix = options.suffix || "";
    var from = Number(options.from || 0);
    var target = Number(to);
    if (!isFinite(target)) target = 0;

    var reduced = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

    // Indian digit grouping for rupees (1,23,456.00), 1,234,567.00 otherwise; { grouping: false } opts out;
    // { money: true } writes it in the person's currency (prefix is then ignored).
    function fmt(v) {
      if (options.money) return PW.money(v, decimals);
      if (options.grouping === false) return v.toFixed(decimals);
      return v.toLocaleString(PW.numberLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }
    if (options.money) prefix = "";

    if (reduced) {
      element.textContent = prefix + fmt(target) + suffix;
      return;
    }

    var start = null;
    function step(ts) {
      if (start === null) start = ts;
      var progress = Math.min((ts - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      var value = from + (target - from) * eased;
      element.textContent = prefix + fmt(value) + suffix;
      if (progress < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  };

  /* ------------------------------------------------------------------
     Scroll-reveal for cards (subtle, respects reduced motion)
     ------------------------------------------------------------------ */
  PW.observeReveal = function (selector) {
    // Content no longer fades in on scroll: everything is shown at once.
    PW.qsa(selector || ".pw-reveal").forEach(function (el) { el.classList.add("pw-revealed"); });
    return;
    var elements = PW.qsa(selector || ".pw-reveal");
    if (!elements.length) return;
    var reduced = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

    if (reduced || typeof IntersectionObserver === "undefined") {
      elements.forEach(function (el) { el.classList.add("pw-revealed"); });
      return;
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("pw-revealed");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
    );

    elements.forEach(function (el) {
      el.classList.add("pw-reveal-init");
      io.observe(el);
    });
  };

  /* ------------------------------------------------------------------
     Bootstrap — run all safe enhancements
     ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
     App shell: the phone menu (the sidebar becomes a full-screen menu)
     and signing out from any page
     ------------------------------------------------------------------ */
  PW.initShell = function () {
    var app = document.querySelector(".app");
    var btn = document.querySelector(".menu-btn");
    if (app && btn) {
      var setOpen = function (open) {
        app.classList.toggle("nav-open", open);
        document.body.classList.toggle("nav-locked", open);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
      };
      btn.addEventListener("click", function () { setOpen(!app.classList.contains("nav-open")); });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && app.classList.contains("nav-open")) { setOpen(false); btn.focus(); }
      });
      PW.qsa(".app-nav a").forEach(function (a) { a.addEventListener("click", function () { setOpen(false); }); });
      window.addEventListener("resize", function () { if (window.innerWidth >= 1024) setOpen(false); });
    }
  };

  /* Chart.js: the app's type and quiet grid lines (charts load before this file) */
  PW.chartTheme = {
    font: "'Geist', system-ui, sans-serif",
    ink: "#f7f2ee", ink2: "#cfc8c4", muted: "#9a918e", grid: "rgba(255,240,235,0.06)",
    accent: "#ff3366", accentSoft: "rgba(255,51,102,0.35)", gold: "#ffcf4a", green: "#4caf50",
    cyan: "#4cc9f0", orange: "#ff8a3d", slate: "#6b7280", surface: "#141216",
    series: ["#ff3366", "#ffcf4a", "#4cc9f0", "#4caf50", "#ff8a3d", "#f7f2ee", "#9a918e", "#c2185b"]
  };
  if (window.Chart && window.Chart.defaults) {
    window.Chart.defaults.font.family = PW.chartTheme.font;
    var tc = window.PWTheme ? window.PWTheme.c : function (x) { return x; };
    window.Chart.defaults.color = tc(PW.chartTheme.muted);
    window.Chart.defaults.borderColor = tc(PW.chartTheme.grid);
  }

  PW.ready(function () {
    PW.applyCurrency();
    PW.qsa("[data-pw-year]").forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
    PW.initShell();
    PW.enhanceNavbar();
    PW.markCurrentNav();
    PW.enhancePasswordFields();
    PW.enhanceForms();
    PW.enhanceModals();
    PW.startIdleLock();
  });
})(window);
