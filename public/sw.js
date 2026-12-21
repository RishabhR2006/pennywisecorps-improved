/* PennyWise service worker: lets the installed site open without a connection.

   What it keeps: only this site's own files (pages, scripts, styles, fonts, pictures), the same for everyone.
   It never touches Supabase (another address), so no one's records are ever stored by it.
   How: always ask the network first, so a new version shows up straight away; keep a copy of what came back;
   use that copy only when there is no connection. Entries made while offline wait in the page (js/pw-everyday.js)
   and are sent when the connection is back. */
"use strict";
var CACHE = "pennywise-v2";
var CORE = [
  "/dashboard", "/BudgetTrack", "/pay", "/repeat", "/shared", "/split", "/monthly_review", "/wish", "/aspiration", "/recharge", "/pf",
  "/css/app.css", "/css/fonts.css", "/css/pay.css", "/css/everyday.css", "/css/split.css",
  "/js/pw-theme.js", "/js/pw-intro.js", "/js/pw-ui.js", "/js/pw-craft.js", "/js/config.js", "/js/pw-everyday.js",
  "/js/pw-logic.js", "/js/pw-remark.js", "/js/pw-remark-model.js", "/js/pw-pay.js", "/js/pw-film.js",
  "/js/pw-split.js", "/js/pw-pdf.js", "/js/pages/split.js", "/vendor/qr/qrcode.js", "/js/pw-i18n.js", "/js/i18n/hi.js",
  "/vendor/supabase/supabase.js", "/vendor/fontawesome/css/all.min.css",
  "/img/favicon.svg", "/img/icon-192.png", "/manifest.webmanifest"
];
var SKIP = /\.mp4$|^\/sw\.js$|^\/app\//;      // videos, this file, and the Android app to download

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // one by one, so one missing file does not stop the rest
    return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () { return null; }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("pennywise-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* Cloudflare Pages serves /pay for /pay.html (and redirects one to the other): look under both names. */
function otherName(url) {
  var u = new URL(url);
  if (/\.html$/.test(u.pathname)) u.pathname = u.pathname.replace(/\.html$/, "");
  else if (!/\.[a-z0-9]+$/i.test(u.pathname) && u.pathname !== "/") u.pathname += ".html";
  else return null;
  return u.href;
}
/* A copy made from a redirect cannot answer a page request directly: rebuild it as a plain response. */
function plain(res) {
  if (!res || !res.redirected) return res;
  return res.blob().then(function (b) { return new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers }); });
}
function fromCache(req) {
  return caches.open(CACHE).then(function (c) {
    var opts = { ignoreSearch: req.mode === "navigate" };
    return c.match(req, opts).then(function (hit) {
      if (hit) return hit;
      var alt = otherName(req.url);
      return alt ? c.match(alt, opts) : null;
    });
  }).then(plain);
}
function offlinePage() {
  var html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Offline | PennyWise</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a0c;color:#f4f1f3;' +
    'font:16px/1.5 system-ui,sans-serif;padding:24px;text-align:center}a{color:#ff6b8f}main{max-width:420px}h1{font-size:22px;margin:0 0 8px}</style></head>' +
    '<body><main><h1>You are offline</h1><p>This page has not been opened on this device yet, so there is no copy of it. ' +
    'Pages you have opened before still work, and anything you add with the + button is saved once you are back online.</p>' +
    '<p><a href="/dashboard">Go to the overview</a></p></main></body></html>';
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // Supabase and everything else: untouched
  if (SKIP.test(url.pathname) || req.headers.has("range")) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok && res.type === "basic" && !res.redirected) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () { /* storage full: still fine online */ });
    }
    return res;
  }, function () {
    return fromCache(req).then(function (hit) {
      if (hit) return hit;
      if (req.mode === "navigate") return offlinePage();
      return Response.error();
    });
  }));
});
