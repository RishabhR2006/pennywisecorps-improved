/* ==========================================================================
   PennyWise craft layer (website-craft)
   Loaded on every page right after pw-ui.js. Nothing here changes what a page
   saves; it adds how the app feels and how it survives real life.

   Feel
     - Tap pill glide: one highlight slides between sidebar links, segmented
       choices and the bill sort chips.
     - Search (Ctrl/Cmd K): a compact field widens into a panel, the key hint
       fades, the placeholder cycles examples, results drop in 20 ms apart.
     - Quick add: a menu that scales in from the button that opened it.
     - Magnetic primary buttons (mouse only).
     - Hold to delete: every delete button fills while held (about 1.2 s) and
       drains back if let go early; replaces the "Are you sure?" dialog.
     - Slider with a value bubble that tilts with drag speed (wish and goal
       timelines).
     - Toggle switch with squash, skeleton loaders, scroll reveal.

   Real life (website-craft section B)
     - Drafts: what you type in a form is kept on this device and put back,
       with a toast, if the tab is closed or the phone kills it (row 7).
     - Offline banner, and saving is held back while offline (offline row).
     - Double clicks and double submits are ignored (row 12, double-click row).
     - Login expired while using the app: sign in again in a dialog, without
       leaving the page (row 8); the log-in page returns you to the page you
       were on (row 13).
     - Videos and animations pause while the tab is hidden (rows 9, 11).
   ========================================================================== */
(function () {
  "use strict";

  var PW = window.PW || (window.PW = {});
  var doc = document;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var page = (window.location.pathname.split("/").pop() || "dashboard.html");
  if (!/\.[A-Za-z0-9]+$/.test(page)) page += ".html";   // hosts with "pretty" addresses serve dashboard.html at /dashboard
  var isAuthPage = /^(Login|SignUp|reset|privacy)\.html$/i.test(page);
  var isMac = /Mac|iPhone|iPad/i.test(navigator.platform || "");

  // A listing picked on an Ideas page is waiting to fill the form: do not restore an old draft over it.
  var prefillWaiting = false;
  try { prefillWaiting = !!(localStorage.getItem("selectedWish") || localStorage.getItem("selectedAspiration")); } catch (e) { /* storage blocked */ }

  function $(sel, root) { return (root || doc).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }
  function el(tag, cls, html) { var n = doc.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ready(fn) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", fn, { once: true }); else fn(); }
  function esc(s) { return PW.escapeHtml ? PW.escapeHtml(s) : String(s); }

  /* ------------------------------------------------------------------
     Search (Ctrl/Cmd K)
     ------------------------------------------------------------------ */
  var SEARCH_ITEMS = [
    { t: "Overview", h: "dashboard.html", i: "fa-house", k: "home dashboard month summary salary left", g: "Pages" },
    { t: "Spending", h: "BudgetTrack.html", i: "fa-wallet", k: "track expenses spend categories chart pdf export", g: "Pages" },
    { t: "Monthly review", h: "monthly_review.html", i: "fa-calendar-check", k: "month review history compare last month", g: "Pages" },
    { t: "Year in review", h: "year.html", i: "fa-calendar", k: "year review annual wrapped recap summary whole year share picture months", g: "Pages" },
    { t: "Budget plan", h: "detail.html", i: "fa-sliders", k: "plan budget categories split amounts change", g: "Pages" },
    { t: "Wishes", h: "wish.html", i: "fa-gift", k: "wish save short term phone trip laptop", g: "Pages" },
    { t: "Long-term goals", h: "aspiration.html", i: "fa-mountain-sun", k: "goals aspiration car house land long term", g: "Pages" },
    { t: "Pay with UPI", h: "pay.html", i: "fa-qrcode", k: "upi pay scan qr gpay phonepe paytm bhim send money remark rent payment add sms receipt", g: "Pages" },
    { t: "Bills and recharges", h: "recharge.html", i: "fa-file-invoice", k: "bills due this week recharge electricity mobile rent water internet pay overdue", g: "Pages" },
    { t: "Streaming plans", h: "ott.html", i: "fa-tv", k: "ott netflix prime hotstar subscriptions streaming", g: "Pages" },
    { t: "Repeating payments", h: "repeat.html", i: "fa-repeat", k: "repeat recurring monthly rent sip emi subscription autopay standing reminder calendar", g: "Pages" },
    { t: "Import a bank statement", h: "import.html", i: "fa-file-import", k: "import bank statement csv excel xlsx pdf upload passbook transactions", g: "Pages" },
    { t: "Split a bill", h: "split.html", i: "fa-people-arrows", k: "split bill divide share friends trip group party dinner who owes settle pdf", g: "Pages" },
    { t: "Shared budgets", h: "shared.html", i: "fa-people-roof", k: "shared household flatmates family split settle up together invite", g: "Pages" },
    { t: "Ideas for wishes", h: "WExplore.html", i: "fa-compass", k: "explore ideas electronics prices listings wish shopping", g: "Pages" },
    { t: "Ideas for goals", h: "AExplore.html", i: "fa-compass-drafting", k: "explore car land apartment house gold business listings goal", g: "Pages" },
    { t: "Your profile", h: "pf.html", i: "fa-user", k: "profile salary photo account settings language hindi", g: "Pages" },
    { t: "About PennyWise", h: "About.html", i: "fa-circle-info", k: "about help features contact", g: "Pages" },
    { t: "Record spending", h: "BudgetTrack.html#record", i: "fa-plus", k: "add expense spend new record", g: "Actions" },
    { t: "Pay someone with UPI", h: "pay.html", i: "fa-paper-plane", k: "upi pay send money scan qr", g: "Actions" },
    { t: "Add a bill", h: "recharge.html#add-bill", i: "fa-file-circle-plus", k: "new bill due add", g: "Actions" },
    { t: "Plan a wish", h: "wish.html#plan", i: "fa-gift", k: "new wish add plan", g: "Actions" },
    { t: "Add a long-term goal", h: "aspiration.html#plan", i: "fa-flag", k: "new goal add plan", g: "Actions" },
    { t: "Add a repeating payment", h: "repeat.html#add", i: "fa-repeat", k: "new repeat recurring monthly add rent sip", g: "Actions" },
    { t: "Cash in hand", h: "dashboard.html#cash", i: "fa-money-bill-wave", k: "cash wallet atm withdrawal in hand count notes paid in cash took out", g: "Actions" },
    { t: "Move money between categories", h: "BudgetTrack.html#move", i: "fa-right-left", k: "move transfer shift money category budget", g: "Actions" },
    { t: "Get the app", h: "download.html", i: "fa-download", k: "install download app android apk windows computer phone iphone", g: "Actions" },
    { t: "Install the app", h: "pf.html#app", i: "fa-mobile-screen", k: "install app home screen offline reminders lock", g: "Actions" },
    { t: "Log out", h: "Login.html?logout=1", i: "fa-arrow-right-from-bracket", k: "sign out logout exit", g: "Actions" }
  ];
  var SEARCH_EXAMPLES = ["bills due this week", "netflix", "add a wish", "monthly review", "salary", "car"];

  var cmdk = null;
  function buildSearch() {
    var scrim = el("div", "cmdk-scrim");
    var panel = el("div", "cmdk-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Search PennyWise");
    panel.innerHTML =
      '<div class="cmdk-field"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>' +
      '<input type="search" id="cmdkInput" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="cmdkList" aria-autocomplete="list" aria-label="Search pages and actions">' +
      '<kbd>Esc</kbd></div>' +
      '<div class="cmdk-list" id="cmdkList" role="listbox" aria-label="Results"></div>' +
      '<div class="cmdk-foot"><span><kbd>&uarr;</kbd><kbd>&darr;</kbd> to move</span><span><kbd>Enter</kbd> to open</span></div>';
    doc.body.appendChild(scrim);
    doc.body.appendChild(panel);
    var input = $("input", panel), list = $(".cmdk-list", panel);
    var state = { open: false, items: [], sel: 0, trigger: null, cycle: null, ex: 0 };

    function render() {
      var q = input.value.trim().toLowerCase();
      panel.classList.toggle("is-typing", !!q);
      var terms = q.split(/\s+/).filter(Boolean);
      var found = SEARCH_ITEMS.filter(function (it) {
        var hay = (it.t + " " + it.k).toLowerCase();
        return terms.every(function (t) { return hay.indexOf(t) >= 0; });
      }).sort(function (a, b) {
        var as = a.t.toLowerCase().indexOf(q) === 0 ? 0 : 1, bs = b.t.toLowerCase().indexOf(q) === 0 ? 0 : 1;
        return as - bs;
      });
      if (!q) found = SEARCH_ITEMS.filter(function (it) { return it.h.split("#")[0] !== page || it.h.indexOf("#") > 0; });
      state.items = found; state.sel = 0;
      if (!found.length) {
        list.innerHTML = '<p class="cmdk-empty">Nothing matches "' + esc(input.value.trim()) + '". Try "bills" or "wish".</p>';
        input.removeAttribute("aria-activedescendant");
        return;
      }
      var html = "", group = "", n = 0;
      found.forEach(function (it, idx) {
        if (it.g !== group) { group = it.g; html += '<p class="cmdk-group" role="presentation">' + group + "</p>"; }
        html += '<a class="cmdk-item" role="option" id="cmdk-' + idx + '" href="' + it.h + '" style="--i:' + Math.min(n++, 14) + '" aria-selected="' + (idx === 0) + '">' +
          '<i class="fas ' + it.i + '" aria-hidden="true"></i><span>' + esc(it.t) + "</span>" +
          (it.h.split("#")[0] === page && it.h.indexOf("#") < 0 ? "<small>You are here</small>" : "") + "</a>";
      });
      list.innerHTML = html;
      input.setAttribute("aria-activedescendant", "cmdk-0");
    }
    function select(i) {
      if (!state.items.length) return;
      state.sel = (i + state.items.length) % state.items.length;
      $$(".cmdk-item", list).forEach(function (a, idx) { a.setAttribute("aria-selected", String(idx === state.sel)); });
      var cur = $("#cmdk-" + state.sel, list);
      if (cur) { cur.scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", cur.id); }
    }
    function cyclePlaceholder() {
      clearInterval(state.cycle);
      input.placeholder = 'Search, e.g. "' + SEARCH_EXAMPLES[state.ex % SEARCH_EXAMPLES.length] + '"';
      if (reduce) return;
      state.cycle = setInterval(function () {
        if (input.value) return;
        state.ex++;
        input.placeholder = 'Search, e.g. "' + SEARCH_EXAMPLES[state.ex % SEARCH_EXAMPLES.length] + '"';
      }, 2200);
    }
    function open(trigger) {
      if (state.open) return;
      state.open = true; state.trigger = trigger || null;
      input.value = "";
      render();
      var vw = window.innerWidth;
      var w = Math.min(480, vw - 24);
      var r = trigger && trigger.getBoundingClientRect();
      var left, top;
      if (r && r.width && vw >= 1024) { left = clamp(r.left, 12, vw - w - 12); top = r.top; }
      else { left = (vw - w) / 2; top = Math.max(12, (window.visualViewport ? window.visualViewport.offsetTop : 0) + 12); }
      panel.style.left = left + "px"; panel.style.top = top + "px";
      // start clipped to the trigger's size, so the field looks like it widens and drops open
      var startW = r && r.width && vw >= 1024 ? r.width : w;
      var startH = r && r.height && vw >= 1024 ? r.height : 52;
      panel.style.transition = "none";
      panel.style.setProperty("--clip-r", Math.max(0, w - startW) + "px");
      panel.style.setProperty("--clip-b", Math.max(0, panel.offsetHeight - startH) + "px");
      void panel.offsetWidth;
      panel.style.transition = "";
      panel.classList.add("is-open");
      scrim.classList.add("is-open");
      if (trigger) trigger.setAttribute("aria-expanded", "true");
      cyclePlaceholder();
      setTimeout(function () { input.focus(); }, 10);
    }
    function close(restoreFocus) {
      if (!state.open) return;
      state.open = false;
      clearInterval(state.cycle);
      panel.classList.remove("is-open");
      scrim.classList.remove("is-open");
      if (state.trigger) state.trigger.setAttribute("aria-expanded", "false");
      if (restoreFocus !== false && state.trigger) state.trigger.focus();
    }
    input.addEventListener("input", render);
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); select(state.sel + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); select(state.sel - 1); }
      else if (e.key === "Enter") {
        e.preventDefault();
        var cur = $("#cmdk-" + state.sel, list);
        if (cur) { close(false); window.location.href = cur.getAttribute("href"); }
      } else if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab") { e.preventDefault(); select(state.sel + (e.shiftKey ? -1 : 1)); }
    });
    list.addEventListener("pointermove", function (e) {
      var a = e.target.closest(".cmdk-item");
      if (!a) return;
      var idx = Number(a.id.replace("cmdk-", ""));
      if (idx !== state.sel) select(idx);
    });
    list.addEventListener("click", function () { close(false); });
    scrim.addEventListener("click", function () { close(); });
    doc.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (state.open) close(); else open($(".cmdk-trigger"));
      }
    });
    return { open: open, close: close };
  }

  /* ------------------------------------------------------------------
     Quick add: a menu that grows out of the button that opened it
     ------------------------------------------------------------------ */
  var QUICK = [
    ["pay.html", "fa-qrcode", "Pay with UPI"],
    ["BudgetTrack.html#record", "fa-wallet", "Record spending"],
    ["recharge.html#add-bill", "fa-file-invoice", "Add a bill"],
    ["wish.html#plan", "fa-gift", "Plan a wish"],
    ["aspiration.html#plan", "fa-mountain-sun", "Add a long-term goal"],
    ["detail.html", "fa-sliders", "Change the budget plan"]
  ];
  var quickMenu = null, quickTrigger = null, quickWidth = 0;
  function fitQuick(m) {
    m.style.maxHeight = Math.max(160, window.innerHeight - (parseFloat(m.style.top) || 0) - 8) + "px";
  }
  function buildQuickMenu() {
    var m = el("div", "pop-menu");
    m.id = "quickMenu";
    m.setAttribute("role", "menu");
    m.setAttribute("aria-label", "Quick add");
    m.innerHTML = '<div class="quick-slot"></div><p>Go to</p>' + QUICK.map(function (q) {
      return '<a role="menuitem" href="' + q[0] + '"><i class="fas ' + q[1] + '" aria-hidden="true"></i>' + q[2] + "</a>";
    }).join("");
    doc.body.appendChild(m);
    if (PW.onQuickMenu) PW.onQuickMenu(m);         // pw-everyday.js puts the one-line quick add at the top
    m.addEventListener("keydown", function (e) {
      if (e.target && e.target.closest && e.target.closest(".quick-slot")) {
        if (e.key === "Escape") { e.preventDefault(); closeQuick(true); }
        return;                                       // typing in the quick-add box: arrows and Tab work as usual
      }
      var items = $$("a", m), i = items.indexOf(doc.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === "Escape") { e.preventDefault(); closeQuick(true); }
      else if (e.key === "Tab") closeQuick(false);
    });
    doc.addEventListener("pointerdown", function (e) {
      if (!m.classList.contains("is-open")) return;
      if (m.contains(e.target) || (quickTrigger && quickTrigger.contains(e.target))) return;
      closeQuick(false);
    }, true);
    // A phone's keyboard opening changes only the height: keep the menu (and what is being typed) and fit it above the
    // keyboard. A new width means the phone was turned or the window reshaped, so the menu no longer lines up: close it.
    window.addEventListener("resize", function () {
      if (!m.classList.contains("is-open")) return;
      if (window.innerWidth !== quickWidth) closeQuick(false);
      else fitQuick(m);
    });
    return m;
  }
  function openQuick(trigger) {
    quickMenu = quickMenu || buildQuickMenu();
    quickTrigger = trigger;
    quickWidth = window.innerWidth;
    quickMenu.style.maxHeight = "";
    var r = trigger.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    quickMenu.style.visibility = "hidden";
    quickMenu.classList.remove("is-open");
    quickMenu.style.left = "0px"; quickMenu.style.top = "0px";
    var mw = quickMenu.offsetWidth, mh = quickMenu.offsetHeight;
    quickMenu.style.visibility = "";
    var alignRight = r.left + mw > vw - 12;          // not enough room to the right: line up with the trigger's right edge
    var above = r.bottom + 8 + mh > vh - 12 && r.top - 8 - mh > 12;
    var left = alignRight ? r.right - mw : r.left;
    var top = above ? r.top - 8 - mh : r.bottom + 8;
    quickMenu.style.left = clamp(left, 12, vw - mw - 12) + "px";
    quickMenu.style.top = top + "px";
    // scale in from the corner nearest the trigger
    quickMenu.style.transformOrigin = (above ? "bottom " : "top ") + (alignRight ? "right" : "left");
    void quickMenu.offsetWidth;
    quickMenu.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    setTimeout(function () { var a = $(".quick-slot input", quickMenu) || $("a", quickMenu); if (a) a.focus({ preventScroll: true }); }, 20);
  }
  PW.openQuick = function () {
    var t = [].slice.call(doc.querySelectorAll(".quick-btn, .quick-bar")).filter(function (b) { return b.offsetParent; })[0];
    if (t) openQuick(t);
  };
  PW.closeQuick = function () { closeQuick(true); };
  function closeQuick(focusBack) {
    if (!quickMenu || !quickMenu.classList.contains("is-open")) return;
    quickMenu.classList.remove("is-open");          // scales back toward the same corner
    if (quickTrigger) { quickTrigger.setAttribute("aria-expanded", "false"); if (focusBack) quickTrigger.focus(); }
  }

  /* ------------------------------------------------------------------
     App shell additions: search field, quick add, sliding nav highlight
     ------------------------------------------------------------------ */
  function initShell() {
    var nav = $(".app-nav");
    if (!nav) return;
    cmdk = buildSearch();

    // Sidebar tools (wide screens)
    var tools = el("div", "nav-tools");
    tools.innerHTML =
      '<button type="button" class="cmdk-trigger" aria-haspopup="dialog" aria-expanded="false">' +
      '<i class="fas fa-magnifying-glass" aria-hidden="true"></i><span>Search</span><kbd>' + (isMac ? "&#8984;K" : "Ctrl K") + "</kbd></button>" +
      '<button type="button" class="quick-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="quickMenu" aria-label="Quick add"><i class="fas fa-plus" aria-hidden="true"></i></button>';
    var brand = $(".brand", nav);
    if (brand && brand.parentNode === nav) brand.insertAdjacentElement("afterend", tools); else nav.insertBefore(tools, nav.firstChild);

    // Phone top bar: search and quick add sit next to the menu button
    var bar = $(".app-bar"), menuBtn = bar && $(".menu-btn", bar);
    if (bar && menuBtn) {
      var s = el("button", "bar-btn", '<i class="fas fa-magnifying-glass" aria-hidden="true"></i><span class="sr-only">Search</span>');
      s.type = "button"; s.setAttribute("aria-haspopup", "dialog"); s.setAttribute("aria-expanded", "false");
      var q = el("button", "bar-btn quick-bar", '<i class="fas fa-plus" aria-hidden="true"></i><span class="sr-only">Quick add</span>');
      q.type = "button"; q.setAttribute("aria-haspopup", "menu"); q.setAttribute("aria-expanded", "false"); q.setAttribute("aria-controls", "quickMenu");
      bar.insertBefore(s, menuBtn); bar.insertBefore(q, menuBtn);
      s.addEventListener("click", function () { cmdk.open(s); });
      q.addEventListener("click", function () { if (q.getAttribute("aria-expanded") === "true") closeQuick(true); else openQuick(q); });
    }
    var trig = $(".cmdk-trigger", tools), quick = $(".quick-btn", tools);
    trig.addEventListener("click", function () { cmdk.open(trig); });
    quick.addEventListener("click", function () { if (quick.getAttribute("aria-expanded") === "true") closeQuick(true); else openQuick(quick); });

    // Sliding highlight
    var glide = el("span", "nav-glide");
    glide.setAttribute("aria-hidden", "true");
    nav.insertBefore(glide, nav.firstChild);
    nav.classList.add("has-glide");
    var links = $$(".nav-link", nav);
    function current() { return links.filter(function (a) { return a.getAttribute("aria-current") === "page"; })[0]; }
    function moveTo(a, instant) {
      if (!a || !a.offsetParent) { glide.classList.remove("is-on"); return; }
      var nr = nav.getBoundingClientRect(), ar = a.getBoundingClientRect();
      if (instant) glide.style.transition = "none";
      glide.style.width = ar.width + "px";
      glide.style.height = ar.height + "px";
      glide.style.transform = "translate(" + (ar.left - nr.left) + "px," + (ar.top - nr.top + nav.scrollTop) + "px)";
      glide.classList.add("is-on");
      glide.classList.toggle("is-current", a === current());
      if (instant) { void glide.offsetWidth; glide.style.transition = ""; }
    }
    function rest(instant) { var c = current(); if (c) moveTo(c, instant); else glide.classList.remove("is-on"); }
    links.forEach(function (a) {
      a.addEventListener("pointerenter", function () { moveTo(a); });
      a.addEventListener("focus", function () { moveTo(a); });
    });
    nav.addEventListener("pointerleave", function () { rest(); });
    nav.addEventListener("focusout", function (e) { if (!nav.contains(e.relatedTarget)) rest(); });
    setTimeout(function () { rest(true); }, 0);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { rest(true); });
    window.addEventListener("resize", function () { rest(true); });
    var app = $(".app");
    if (app && window.MutationObserver) new MutationObserver(function () { setTimeout(function () { rest(true); }, 30); }).observe(app, { attributes: true, attributeFilter: ["class"] });

    // Logging out on purpose is not an "expired session"
    $$('a[href*="logout=1"]').forEach(function (a) {
      a.addEventListener("click", function () {
        PW._loggingOut = true;
        try { sessionStorage.removeItem("pw_return_to"); } catch (e) { /* ignore */ }
      }, true);
    });
  }

  /* ------------------------------------------------------------------
     Glide pill for segmented controls and chip groups
     ------------------------------------------------------------------ */
  function initGlideGroups() {
    $$(".sort-options").forEach(function (g) { g.setAttribute("data-glide", ""); });
    $$(".segmented, [data-glide]").forEach(function (group) {
      if (group._glide) return;
      var pill = el("span", "glide-pill");
      pill.setAttribute("aria-hidden", "true");
      group.insertBefore(pill, group.firstChild);
      group._glide = pill;
      group.classList.add("has-glide");
      function activeEl() {
        var checked = $("input:checked + label", group);
        if (checked) return checked;
        return $(".pw-chip.active, .pw-chip[aria-pressed='true'], .pw-chip.selected", group);
      }
      function place(instant) {
        var a = activeEl();
        if (!a || !a.offsetWidth) { pill.classList.remove("is-on"); return; }
        if (instant || !pill.classList.contains("is-on")) pill.style.transition = "none";
        pill.style.width = a.offsetWidth + "px";
        pill.style.height = a.offsetHeight + "px";
        pill.style.transform = "translate(" + a.offsetLeft + "px," + a.offsetTop + "px)";
        void pill.offsetWidth;
        pill.style.transition = "";
        if (!pill.classList.contains("is-on")) pill.classList.add("is-on");
      }
      group._place = place;
      group.addEventListener("change", function () { place(); });
      // Pages also pick a tab from code (a shared bank message opens "Add one I paid"), which fires no event: without
      // this the highlight stayed on the old tab and the chosen one could not be read.
      var own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked");
      Array.prototype.forEach.call(group.querySelectorAll("input"), function (input) {
        Object.defineProperty(input, "checked", {
          configurable: true,
          get: function () { return own.get.call(this); },
          set: function (v) { own.set.call(this, v); setTimeout(place, 0); }
        });
      });
      var form = group.closest("form");
      if (form) form.addEventListener("reset", function () { setTimeout(place, 0); });
      // watch the chips' classes, but never react to the pill's own changes (that would loop)
      if (window.MutationObserver) new MutationObserver(function (records) {
        if (records.some(function (r) { return r.target !== pill; })) place();
      }).observe(group, { attributes: true, subtree: true, attributeFilter: ["class", "aria-pressed"] });
      window.addEventListener("resize", function () { place(true); });
      setTimeout(function () { place(true); }, 0);
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { place(true); });
    });
  }
  // offsetLeft/Top are measured from the group, so the group must be the offset parent
  // (.segmented and [data-glide] are position: relative in app.css).

  /* ------------------------------------------------------------------
     Magnetic primary buttons (mouse only)
     ------------------------------------------------------------------ */
  function initMagnetic() {
    if (!finePointer || reduce) return;
    var btns = $$("[data-magnetic]");
    if (!btns.length) return;
    btns.forEach(function (b) {
      // wrap loose text so the label can drift a little further than the button
      Array.prototype.slice.call(b.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && n.textContent.trim()) { var s = el("span", "btn-label"); s.textContent = n.textContent.trim(); b.replaceChild(s, n); }
      });
    });
    var raf = 0, lastE = null;
    doc.addEventListener("pointermove", function (e) {
      lastE = e;
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        btns.forEach(function (b) {
          if (b.disabled || b.classList.contains("is-loading")) return;
          var r = b.getBoundingClientRect();
          var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          var inside = lastE.clientX > r.left - 80 && lastE.clientX < r.right + 80 && lastE.clientY > r.top - 80 && lastE.clientY < r.bottom + 80;
          if (inside) {
            b.classList.remove("is-magnet-out");
            b.style.setProperty("--mx", clamp((lastE.clientX - cx) * 0.25, -8, 8).toFixed(1) + "px");
            b.style.setProperty("--my", clamp((lastE.clientY - cy) * 0.25, -8, 8).toFixed(1) + "px");
            b._magnet = true;
          } else if (b._magnet) {
            b._magnet = false;
            b.classList.add("is-magnet-out");
            b.style.setProperty("--mx", "0px");
            b.style.setProperty("--my", "0px");
          }
        });
      });
    }, { passive: true });
  }

  /* ------------------------------------------------------------------
     Hold to delete
     ------------------------------------------------------------------ */
  var HOLD_MS = 1200, holdOKAt = 0, tipEl = null, tipTimer = 0;
  var HOLD_SEL = ".delete-btn, [data-hold]";
  function showTip(btn, text) {
    tipEl = tipEl || doc.body.appendChild(el("div", "hold-tip"));
    tipEl.setAttribute("role", "status");
    tipEl.innerHTML = '<i class="fas fa-hand-pointer" aria-hidden="true"></i>' + esc(text);
    var r = btn.getBoundingClientRect();
    tipEl.style.left = (r.left + r.width / 2) + "px";
    tipEl.style.top = r.top + "px";
    tipEl.classList.add("is-on");
    clearTimeout(tipTimer);
    tipTimer = setTimeout(function () { tipEl.classList.remove("is-on"); }, 1700);
  }
  function hideTip() { if (tipEl) tipEl.classList.remove("is-on"); }
  function startHold(btn) {
    if (btn._holdTimer || btn.disabled) return;
    hideTip();
    btn.classList.remove("hold-done");
    void btn.offsetWidth;
    btn.classList.add("holding");
    if (reduce) showTip(btn, "Keep holding\u2026");      // no moving fill with reduced motion, so say it
    btn._holdTimer = setTimeout(function () {
      btn._holdTimer = 0;
      btn.classList.remove("holding");
      btn.classList.add("hold-done");
      setTimeout(function () { btn.classList.remove("hold-done"); }, 600);
      holdOKAt = Date.now();
      btn._holdPass = true;
      btn.click();                                    // the page's own delete handler runs now
    }, HOLD_MS);
  }
  function cancelHold(btn, showHint) {
    if (!btn || !btn._holdTimer) return;
    clearTimeout(btn._holdTimer);
    btn._holdTimer = 0;
    btn.classList.remove("holding");                  // drains back (300 ms)
    if (showHint) showTip(btn, "Keep holding to delete");
  }
  function initHold() {
    var active = null;
    doc.addEventListener("pointerdown", function (e) {
      var b = e.target.closest && e.target.closest(HOLD_SEL);
      if (!b || e.button > 0) return;
      active = b;
      startHold(b);
    }, true);
    function release() { if (active) { cancelHold(active, true); active = null; } }
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", function () { if (active) { cancelHold(active, false); active = null; } }, true);
    doc.addEventListener("pointerout", function (e) {
      if (active && e.target.closest && e.target.closest(HOLD_SEL) === active && !active.contains(e.relatedTarget)) { cancelHold(active, false); active = null; }
    }, true);
    doc.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(HOLD_SEL)) e.preventDefault(); }, true);
    // Keyboard: hold Enter or Space
    doc.addEventListener("keydown", function (e) {
      var b = e.target.closest && e.target.closest(HOLD_SEL);
      if (!b || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      if (!e.repeat) startHold(b);
    }, true);
    doc.addEventListener("keyup", function (e) {
      var b = e.target.closest && e.target.closest(HOLD_SEL);
      if (!b || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      cancelHold(b, true);
    }, true);
    // A plain click does not delete; it explains instead
    window.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(HOLD_SEL);
      if (!b) return;
      if (b._holdPass) { b._holdPass = false; return; }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (Date.now() - holdOKAt > 800) showTip(b, finePointer ? "Hold to delete" : "Press and hold to delete");
    }, true);
    // The hold already confirmed: skip the "Are you sure?" dialog that follows it
    var original = PW.confirm;
    if (typeof original === "function") {
      PW.confirm = function () {
        if (Date.now() - holdOKAt < 1500) { holdOKAt = 0; return Promise.resolve(true); }
        return original.apply(this, arguments);
      };
    }
    labelHoldButtons();
  }
  var holdHint = null;
  function labelHoldButtons() {
    if (!holdHint) {
      holdHint = el("span", "sr-only");
      holdHint.id = "pwHoldHint";
      holdHint.textContent = "Press and hold to delete.";
      doc.body.appendChild(holdHint);
    }
    $$(HOLD_SEL).forEach(function (b) {
      if (b.dataset.holdReady) return;
      b.dataset.holdReady = "1";
      b.setAttribute("aria-describedby", ((b.getAttribute("aria-describedby") || "") + " pwHoldHint").trim());
      if (!b.title) b.title = "Hold to delete";
    });
  }

  /* ------------------------------------------------------------------
     Slider with a tilting value bubble (velocity tilt)
     ------------------------------------------------------------------ */
  function initTiltSliders() {
    $$("input[data-slider-max]").forEach(function (num) {
      if (num._slider) return;
      var min = Number(num.dataset.sliderMin || num.min || 1), max = Number(num.dataset.sliderMax);
      var unit = num.dataset.sliderUnit || "";
      var wrap = el("div", "tilt-range");
      var range = el("input");
      range.type = "range"; range.min = String(min); range.max = String(max); range.step = "1";
      range.tabIndex = -1;                            // the number box stays the keyboard control; the slider is for pointers
      range.setAttribute("aria-hidden", "true");
      var bubble = el("span", "tilt-bubble");
      bubble.setAttribute("aria-hidden", "true");
      wrap.appendChild(bubble); wrap.appendChild(range);
      var field = num.closest(".pw-field") || num.parentNode;
      var err = field.querySelector(".pw-error-text");
      if (err) field.insertBefore(wrap, err); else field.appendChild(wrap);
      num._slider = range;
      var last = null;
      function words(v) { return v + " " + unit + (v === 1 ? "" : "s"); }
      function sync() {
        var v = Number(num.value);
        var has = num.value !== "" && isFinite(v);
        var shown = has ? clamp(Math.round(v), min, max) : Number(num.placeholder) || min;
        range.value = String(shown);
        var pct = (shown - min) / (max - min);
        range.style.setProperty("--fill", (has ? pct * 100 : 0) + "%");
        bubble.style.left = "calc(" + pct.toFixed(4) + " * (100% - 22px) + 13px)";
        bubble.textContent = has ? (v > max ? max + "+ " + unit + "s" : words(shown)) : "Drag to choose";
        last = num.value;
      }
      range.addEventListener("input", function () {
        num.value = range.value;
        num.dispatchEvent(new Event("input", { bubbles: true }));
        sync();
      });
      num.addEventListener("input", sync);
      // forms are also filled and cleared by the page scripts, which fires no event: keep in step
      setInterval(function () { if (num.value !== last) sync(); }, 400);
      var lastX = 0, settle = 0;
      range.addEventListener("pointerdown", function (e) { lastX = e.clientX; wrap.classList.add("is-dragging"); });
      range.addEventListener("pointermove", function (e) {
        if (!wrap.classList.contains("is-dragging") || reduce) return;
        var v = e.clientX - lastX; lastX = e.clientX;
        bubble.style.setProperty("--tilt", clamp(v * 1.5, -12, 12).toFixed(1) + "deg");
        clearTimeout(settle);
        settle = setTimeout(function () { bubble.style.setProperty("--tilt", "0deg"); }, 90);
      });
      function end() { wrap.classList.remove("is-dragging"); bubble.style.setProperty("--tilt", "0deg"); }
      range.addEventListener("pointerup", end);
      range.addEventListener("pointercancel", end);
      range.addEventListener("lostpointercapture", end);
      sync();
    });
  }

  /* ------------------------------------------------------------------
     Toggle switches, skeleton loaders, staggered arrivals, scroll reveal
     ------------------------------------------------------------------ */
  function initSwitches() {
    $$(".check input[type='checkbox']").forEach(function (c) { c.classList.add("switch"); c.setAttribute("role", "switch"); });
  }
  function initSkeletons() {
    $$(".pw-row-loader").forEach(function (l) {
      if (l.classList.contains("is-skeleton")) return;
      var text = (l.textContent || "Loading...").trim();
      l.classList.add("is-skeleton");
      l.setAttribute("role", "status");
      var rows = "";
      for (var i = 0; i < 3; i++) {
        rows += '<div class="sk-row" aria-hidden="true"><span class="pw-skeleton sk-dot"></span>' +
          '<span class="sk-lines"><span class="pw-skeleton"></span><span class="pw-skeleton"></span></span>' +
          '<span class="pw-skeleton sk-amt"></span></div>';
      }
      l.innerHTML = '<span class="sr-only">' + esc(text) + "</span>" + rows;
    });
  }
  function indexChildren(root) {
    $$(".services-grid, .results-container, .budget-list, #budgetList, [data-stagger]", root).forEach(function (c) {
      Array.prototype.forEach.call(c.children, function (k, i) { k.style.setProperty("--i", String(Math.min(i, 15))); });
    });
  }
  function initReveal() {
    if (reduce || !("IntersectionObserver" in window)) return;
    var vh = window.innerHeight;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("rv-in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.06, rootMargin: "0px 0px -30px 0px" });
    $$(".app-main .card, .app-main .stat, .app-main .section, .app-main .pw-table-wrap, .focus-main .card").forEach(function (n) {
      if (n.closest(".pw-modal") || n.closest(".rv")) return;
      var r = n.getBoundingClientRect();
      if (!r.height || r.top < vh - 20) return;      // already on screen: it entered with the page
      n.classList.add("rv");
      io.observe(n);
    });
  }

  /* ------------------------------------------------------------------
     Real life: drafts kept on the device
     ------------------------------------------------------------------ */
  // Only forms that create something new keep drafts (passwords are never kept). Forms filled from the
  // account (profile, salary) are left out: an old draft must never cover what is saved.
  var DRAFT_FORMS = /^(wishForm|aspirationForm|bill-form|signupForm|budgetForm)$/;
  function draftKey(form) { return "pw_draft:" + page + ":" + form.id; }
  function draftFields(form) {
    return Array.prototype.filter.call(form.elements, function (f) {
      if (!f.id || f.disabled || f.type === "password" || f.type === "hidden" || f.type === "file") return false;
      return /^(text|number|date|url|email|tel|textarea|select-one)$/.test(f.type);
    });
  }
  function defaultOf(f) {
    if (f.type === "select-one") {
      var d = Array.prototype.filter.call(f.options, function (o) { return o.defaultSelected; })[0] || f.options[0];
      return d ? d.value : "";
    }
    return f.defaultValue || "";
  }
  function snapshot(form) {
    var out = {}, any = false;
    draftFields(form).forEach(function (f) { if (f.value !== defaultOf(f)) { out[f.id] = f.value; any = true; } });
    return any ? out : null;
  }
  function sameAsDraft(form, draft) {
    var now = snapshot(form) || {};
    var keys = Object.keys(draft);
    if (keys.length !== Object.keys(now).length) return false;
    return keys.every(function (k) { return now[k] === draft[k]; });
  }
  function readDraft(form) {
    try { var s = localStorage.getItem(draftKey(form)); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function restoreDraft(form, quiet) {
    var d = readDraft(form);
    if (!d || !d.v) return false;
    if (Date.now() - (d.t || 0) > 14 * 864e5) { try { localStorage.removeItem(draftKey(form)); } catch (e) { /* ignore */ } return false; }
    if (snapshot(form)) return false;                // the form already has something in it
    var filled = 0;
    draftFields(form).forEach(function (f) {
      if (Object.prototype.hasOwnProperty.call(d.v, f.id)) {
        f.value = d.v[f.id];
        f.dispatchEvent(new Event("input", { bubbles: true }));
        f.dispatchEvent(new Event("change", { bubbles: true }));
        filled++;
      }
    });
    if (filled && !quiet && PW.toastInfo) PW.toastInfo("Restored what you were typing last time.", 4200);
    return filled > 0;
  }
  function initDrafts() {
    var timers = {};
    function save(form) {
      clearTimeout(timers[form.id]);
      timers[form.id] = setTimeout(function () {
        var v = snapshot(form);
        try {
          if (v) localStorage.setItem(draftKey(form), JSON.stringify({ t: Date.now(), v: v }));
          else localStorage.removeItem(draftKey(form));
        } catch (e) { /* storage full or blocked */ }
      }, 250);
    }
    function watchAfterSave(form) {
      // The page clears or resets the form once a save works. Clear the draft then; keep it if the save failed.
      var d = readDraft(form);
      if (!d || !d.v) return;
      [700, 1600, 3200, 6400].forEach(function (ms) {
        setTimeout(function () {
          var cur = readDraft(form);
          if (cur && cur.v && !sameAsDraft(form, cur.v)) { try { localStorage.removeItem(draftKey(form)); } catch (e) { /* ignore */ } }
        }, ms);
      });
    }
    function setup(form) {
      if (!form.id || form._draft || !DRAFT_FORMS.test(form.id)) return;
      form._draft = true;
      form.addEventListener("input", function (e) { if (e.isTrusted) save(form); });
      form.addEventListener("change", function (e) { if (e.isTrusted) save(form); });
      form.addEventListener("submit", function () { form._saving = true; watchAfterSave(form); });
      // some saves run from a plain button click rather than a form submit
      form.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("button")) watchAfterSave(form); });
      $$('button[form="' + form.id + '"]').forEach(function (b) { b.addEventListener("click", function () { watchAfterSave(form); }); });
      var modal = form.closest(".pw-modal");
      if (modal) {
        // pop-up forms: put the draft back when the pop-up opens for a new item (after the page resets it)
        // closed by the person (the x, Cancel, Escape, a click outside): what they typed is kept for next time
        modal.addEventListener("click", function (e) {
          var b = e.target.closest ? e.target.closest("button") : null;
          if (e.target === modal || (b && b.type !== "submit")) form._saving = false;
        }, true);
        doc.addEventListener("keydown", function (e) { if (e.key === "Escape") form._saving = false; }, true);
        new MutationObserver(function () {
          if (!modal.classList.contains("is-open")) {
            // closed by the page after a save: it is saved, so the next new one starts empty
            if (form._saving) { form._saving = false; clearTimeout(timers[form.id]); try { localStorage.removeItem(draftKey(form)); } catch (e) { /* ignore */ } }
            return;
          }
          form._saving = false;
          setTimeout(function () {
            var idField = $$('input[type="hidden"]', form).filter(function (h) { return /-id$|^id$/.test(h.id); })[0];
            if (idField && idField.value) return;   // editing an existing item: leave it alone
            restoreDraft(form);
          }, 60);
        }).observe(modal, { attributes: true, attributeFilter: ["class"] });
      } else if (!prefillWaiting) {
        setTimeout(function () { restoreDraft(form); }, 120);
      }
    }
    $$("form").forEach(setup);
    PW._setupDraftForm = setup;
  }

  /* ------------------------------------------------------------------
     Real life: offline, double submits, expired login, hidden tab
     ------------------------------------------------------------------ */
  var offlineBar = null;
  function setOffline(off) {
    if (!offlineBar) {
      offlineBar = el("div", "pw-offline", '<i class="fas fa-wifi" aria-hidden="true"></i><span>You are offline. What you type is kept on this device; saving works again once you are back.</span>');
      offlineBar.setAttribute("role", "status");
      doc.body.appendChild(offlineBar);
    }
    offlineBar.classList.toggle("is-on", off);
  }
  function initOffline() {
    if (navigator.onLine === false) setOffline(true);
    window.addEventListener("offline", function () { setOffline(true); });
    window.addEventListener("online", function () { setOffline(false); if (PW.toastSuccess) PW.toastSuccess("Back online. You can save again.", 2800); });
  }
  function initGuards() {
    // Submits: ignore a second one within a second, and hold them back while offline
    doc.addEventListener("submit", function (e) {
      var f = e.target, now = Date.now();
      if (navigator.onLine === false && !isAuthPage && !(f.hasAttribute && f.hasAttribute("data-pw-offline-ok"))) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (PW.toastWarning) PW.toastWarning("You are offline, so this was not saved yet. Your entry is kept here; try again when you are back online.", 5200);
        return;
      }
      // (data-pw-repeat-ok: a form meant to be sent again and again, like adding people one by one)
      if (f._pwLast && now - f._pwLast < 1000 && !(f.hasAttribute && f.hasAttribute("data-pw-repeat-ok"))) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      f._pwLast = now;
    }, true);
    // Double clicks on action buttons count once
    window.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".btn-primary, .btn-success, .btn-gold, .paid-btn, button[type='submit']");
      if (!b || b.matches(HOLD_SEL) || (b.form && b.form.hasAttribute("data-pw-repeat-ok"))) return;
      var now = Date.now();
      if (b._pwLastClick && now - b._pwLastClick < 450) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      b._pwLastClick = now;
    }, true);
  }

  var reauthOpen = false;
  function showReauth(client) {
    if (reauthOpen || !client) return;
    reauthOpen = true;
    var m = el("div", "pw-modal is-open");
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.setAttribute("aria-labelledby", "reauthTitle");
    m.innerHTML =
      '<div class="pw-modal-content"><div class="pw-modal-header"><h2 class="pw-modal-title" id="reauthTitle">Log in again to keep going</h2></div>' +
      '<form class="pw-modal-body form-grid" id="reauthForm" novalidate>' +
      '<p style="margin:0">Your login ran out. Everything on this page stays as it is; log in and carry on.</p>' +
      '<div class="pw-field"><label for="reauthUser">Email or username</label><input type="text" id="reauthUser" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" required></div>' +
      '<div class="pw-field"><label for="reauthPass">Password</label><input type="password" id="reauthPass" autocomplete="current-password" required></div>' +
      '<p class="form-message" id="reauthMsg" role="status"></p></form>' +
      '<div class="pw-modal-footer"><button type="button" class="btn btn-ghost" id="reauthLeave">Go to the log-in page</button>' +
      '<button type="submit" form="reauthForm" class="btn btn-primary" id="reauthBtn">Log in</button></div></div>';
    doc.body.appendChild(m);
    var form = $("#reauthForm", m), msg = $("#reauthMsg", m), btn = $("#reauthBtn", m);
    setTimeout(function () { $("#reauthUser", m).focus(); }, 30);
    $("#reauthLeave", m).addEventListener("click", function () { PW.toLogin(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var u = $("#reauthUser", m).value.trim().toLowerCase(), p = $("#reauthPass", m).value;
      if (!u || !p) { msg.className = "form-message notice is-danger"; msg.textContent = "Enter your email (or username) and password."; return; }
      PW.setLoading(btn, true);
      // The same rule as the log-in page: an email as typed, or an older account's username (kept as <username>@gmail.com)
      client.auth.signInWithPassword({ email: u.indexOf("@") >= 0 ? u : u + "@gmail.com", password: p }).then(function (res) {
        PW.setLoading(btn, false);
        if (res.error) { msg.className = "form-message notice is-danger"; msg.textContent = /invalid/i.test(res.error.message) ? "Wrong email, username or password." : res.error.message; btn.classList.add("is-error"); return; }
        m.parentNode.removeChild(m);
        reauthOpen = false;
        if (PW.toastSuccess) PW.toastSuccess("Logged in again. Your page is just as you left it.");
      }).catch(function () { PW.setLoading(btn, false); msg.className = "form-message notice is-danger"; msg.textContent = "Could not reach PennyWise. Check your connection and try again."; });
    });
  }
  function initSession() {
    if (isAuthPage) return;
    var client = window.supabase;
    // Some pages keep their client to themselves, leaving window.supabase as the library: listen with one of our own,
    // so logging out in another tab is noticed on every page.
    if (client && !client.auth && typeof client.createClient === "function" && window.PW_CONFIG) {
      client = client.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);
    }
    if (!client || !client.auth || typeof client.auth.onAuthStateChange !== "function") return;
    client.auth.onAuthStateChange(function (event) {
      if (event === "SIGNED_OUT" && !PW._loggingOut) showReauth(client);
    });
  }
  function initMediaPause() {
    var paused = [];
    doc.addEventListener("visibilitychange", function () {
      if (doc.hidden) {
        paused = $$("video").filter(function (v) { return !v.paused; });
        paused.forEach(function (v) { v.pause(); });
      } else if (!reduce) {
        paused.forEach(function (v) { var p = v.play(); if (p && p.catch) p.catch(function () { /* autoplay refused */ }); });
        paused = [];
      }
    });
  }

  /* ------------------------------------------------------------------
     Links with an action: #add-bill, #plan, #record (from search / quick add)
     ------------------------------------------------------------------ */
  function initHashActions() {
    var h = window.location.hash;
    if (!h) return;
    function clearHash() { try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) { /* ignore */ } }
    function when(sel, fn, tries) {
      var n = $(sel);
      if (n && n.offsetParent !== null) { fn(n); return; }
      if ((tries || 0) > 40) return;
      setTimeout(function () { when(sel, fn, (tries || 0) + 1); }, 150);
    }
    if (h === "#add-bill") when("#add-bill-btn", function (b) { setTimeout(function () { b.click(); clearHash(); }, 250); });
    else if (h === "#plan") when("#aspiration", function (i) { i.scrollIntoView({ block: "center" }); i.focus({ preventScroll: true }); clearHash(); });
    else if (h === "#record") when("#spendingInput", function (i) { i.scrollIntoView({ block: "center" }); i.focus({ preventScroll: true }); clearHash(); });
  }
  window.addEventListener("hashchange", initHashActions);

  /* ------------------------------------------------------------------
     Count-up numbers: when a page fills in a big figure (a stat card, the
     overview's percentage), it rolls up to its value instead of appearing.
     The pages just set textContent ("₹34,300", "82%"); this watches for it.
     First value: from 0, if the figure is on screen when it arrives (one
     further down simply appears). Later changes: from the old value, quicker.
     Skipped for reduced motion; text with no number ("Not set") is left
     alone. The final text is always exactly what the page wrote.
     ------------------------------------------------------------------ */
  var COUNT_SEL = ".stat-value, .glance-pct, [data-count-up]";
  function initCountUp() {
    if (reduce || !window.MutationObserver || !window.requestAnimationFrame) return;
    var NUM = /-?\d[\d,]*(?:\.\d+)?/;
    var state = new WeakMap();   // el -> { value, seen, wrote, frame }
    var mo;
    function parse(text) {
      var m = NUM.exec(text || "");
      if (!m) return null;
      var raw = m[0], dec = (raw.split(".")[1] || "").length;
      var money = PW.moneySymbol ? text.indexOf(PW.moneySymbol()) >= 0 : /₹/.test(text);
      return { pre: text.slice(0, m.index), post: text.slice(m.index + raw.length), value: parseFloat(raw.replace(/,/g, "")), dec: dec, group: raw.indexOf(",") >= 0 || money };
    }
    function fmt(p, v) {
      var loc = PW.numberLocale ? PW.numberLocale() : "en-IN";
      var n = p.group ? v.toLocaleString(loc, { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) : v.toFixed(p.dec);
      return p.pre + n + p.post;
    }
    function run(el, finalText) {
      var p = parse(finalText), st = state.get(el) || {};
      if (!p || !isFinite(p.value)) { cancelAnimationFrame(st.frame); st.value = null; st.wrote = null; state.set(el, st); return; }
      var from = st.value == null ? 0 : st.value;
      st.value = p.value; state.set(el, st);
      if (from === p.value) return;
      var dur = st.seen ? 420 : 900, t0 = 0;
      st.seen = true;
      cancelAnimationFrame(st.frame);
      function step(now) {
        if (!t0) t0 = now;
        var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        st.wrote = k < 1 ? fmt(p, from + (p.value - from) * e) : finalText;
        el.textContent = st.wrote;
        mo.takeRecords();   // our own write: not a new value from the page
        if (k < 1) st.frame = requestAnimationFrame(step);
      }
      st.frame = requestAnimationFrame(step);
    }
    function onScreen(el) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < (window.innerHeight || document.documentElement.clientHeight);
    }
    function changed(el) {
      var st = state.get(el);
      var text = el.textContent, p = parse(text);
      if (st && st.wrote != null && text === st.wrote) return;
      if (st && st.seen) { run(el, text); return; }
      if (!p) return;
      if (onScreen(el) && !document.hidden) run(el, text);
      else state.set(el, { value: p.value, seen: true });   // appears as is; later changes still roll
    }
    mo = new MutationObserver(function (records) {
      records.forEach(function (r) {
        var el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (el && el.closest) { var host = el.closest(COUNT_SEL); if (host) changed(host); }
      });
    });
    $$(COUNT_SEL).forEach(function (el) { mo.observe(el, { childList: true, characterData: true, subtree: true }); });
  }

  /* ------------------------------------------------------------------
     Start
     ------------------------------------------------------------------ */
  ready(function () {
    initShell();
    initGlideGroups();
    initSwitches();
    initMagnetic();
    initHold();
    initTiltSliders();
    initSkeletons();
    initDrafts();
    initOffline();
    initGuards();
    initMediaPause();
    initHashActions();
    initCountUp();
    // Rows, cards and delete buttons are drawn later by the page scripts
    if (window.MutationObserver) {
      var t = 0;
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () { labelHoldButtons(); indexChildren(); initGlideGroups(); initSkeletons(); $$("form").forEach(function (f) { if (PW._setupDraftForm) PW._setupDraftForm(f); }); }, 60);
      }).observe(doc.body, { childList: true, subtree: true });
    }
    indexChildren();
    setTimeout(initReveal, 80);
    // Charts measure their legends with whatever font is ready; once Geist has loaded, let them lay out again
    // (otherwise a legend that wraps onto one more line can sit under the doughnut on phones).
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () {
      setTimeout(function () {
        if (!window.Chart || !window.Chart.getChart) return;
        $$("canvas").forEach(function (c) { var ch = window.Chart.getChart(c); if (ch) { ch.resize(); ch.update("none"); } });
      }, 60);
    });
    setTimeout(initSession, 0);                       // after the page script has created its Supabase client
  });
})();
