/* PennyWise: the pages in another language (Hindi first).
   Loaded by pw-theme.js only when a language other than English is chosen (Profile > Language, or the switch on
   the log-in pages), together with that language's words (js/i18n/hi.js). English pages never load either file.
   - The page is hidden until it has been translated once, so English never flashes (pw-theme.js shows it after
     1.5 s whatever happens).
   - Every piece of text the pages show, now or later (toasts, lists, messages), is looked up as a whole sentence
     in the word list; sentences with numbers or names in them have patterns. Placeholders, aria-labels, titles
     and alt texts too.
   - What people typed (their remarks, names, categories) is never translated: only whole sentences in the list
     change, and anything inside [translate="no"] is left alone.
   - Text that has no translation yet stays in English.
   PWI18N.t(text) translates one string, for text that is not on the page (reminders, the home-screen widget). */
(function (w) {
  "use strict";
  var doc = document, root = doc.documentElement;
  var lang = w.PW_LANG || "en";
  var data = lang === "hi" ? w.PW_I18N_HI : null;
  var words = (data && data.words) || {};
  var patterns = (data && data.patterns) || [];
  var has = Object.prototype.hasOwnProperty;
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1, PRE: 1, CANVAS: 1, KBD: 1, svg: 1, SVG: 1 };   // KBD: key names as printed on keyboards
  var ATTRS = ["placeholder", "aria-label", "title", "alt"];
  var SKIP_SEL = "script,style,textarea,noscript,code,pre,[translate='no'],.notranslate,[contenteditable='true'],[contenteditable='']";
  var miss = new Map();                                    // sentences already looked up and not found

  function lookup(k) {
    if (has.call(words, k)) return words[k];
    if (miss.has(k)) return null;
    for (var i = 0; i < patterns.length; i++) {
      var m = patterns[i][0].exec(k);
      if (!m) continue;
      var to = patterns[i][1];
      return typeof to === "function" ? to(m, t) : to.replace(/\$(\d)/g, function (x, n) { return m[n] == null ? "" : m[n]; });
    }
    if (miss.size > 5000) miss.clear();
    miss.set(k, true);
    return null;
  }

  /* One string: the same string in the chosen language, or as it was when there is no translation. */
  function t(s) {
    if (!data || s == null) return s;
    var str = String(s);
    if (!/[A-Za-z]{2}/.test(str)) return s;                // amounts, dates, Hindi already
    var k = str.replace(/\s+/g, " ").trim();
    var v = lookup(k);
    if (v == null) return s;
    var lead = /^\s*/.exec(str)[0], trail = /\s*$/.exec(str)[0];
    return lead + v + trail;                               // keeps the space next to an icon or a link
  }

  function skipEl(el) {
    var ce = el.getAttribute("contenteditable");
    return !!(SKIP_TAGS[el.tagName] || el.getAttribute("translate") === "no" || (el.classList && el.classList.contains("notranslate")) ||
      (ce != null && ce !== "false"));
  }
  function inSkipped(n) {
    var el = n.nodeType === 1 ? n : n.parentElement;
    return !el || !!el.closest(SKIP_SEL) || (el.ownerSVGElement != null);
  }
  function text(n) {
    var v = t(n.data);
    if (v !== n.data) n.data = v;
  }
  function attrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute(ATTRS[i]);
      if (a) { var v = t(a); if (v !== a) el.setAttribute(ATTRS[i], v); }
    }
    if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value) {
      var b = t(el.value); if (b !== el.value) el.value = b;
    }
  }
  var FILTER = {
    acceptNode: function (n) {
      if (n.nodeType === 1) return skipEl(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      return NodeFilter.FILTER_ACCEPT;
    }
  };
  /* Translates a node and everything in it. */
  function walk(node) {
    if (!data || !node) return;
    if (node.nodeType === 3) { if (!inSkipped(node)) text(node); return; }
    if (node.nodeType !== 1 || inSkipped(node)) return;
    attrs(node);
    var tw = doc.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, FILTER), n;
    while ((n = tw.nextNode())) { if (n.nodeType === 3) text(n); else attrs(n); }
  }

  if (data) {
    // Everything added or changed later (lists, messages, toasts, the + menu) is translated as it arrives.
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === "childList") {
          for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
        } else if (r.type === "characterData") {
          if (!inSkipped(r.target)) text(r.target);
        } else if (r.type === "attributes" && r.target.nodeType === 1 && !inSkipped(r.target)) {
          var a = r.target.getAttribute(r.attributeName);
          if (a) { var v = t(a); if (v !== a) r.target.setAttribute(r.attributeName, v); }
        }
      }
    }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function first() {
    var title = doc.querySelector("title");
    if (title) walk(title);
    if (doc.body) walk(doc.body);
    root.style.visibility = "";
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", first);
  else first();

  w.PWI18N = { lang: data ? lang : "en", t: t, translate: walk };
})(window);
