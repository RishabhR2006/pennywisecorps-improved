/* Builds the phone app's pages (mobile/www) from the website (public/).
   The app shows the same pages as the site, with the same strict security rules: the site gets them from
   public/_headers; inside the app they are written into each page as a <meta> tag instead.
   Run: npm run build   (also part of npm run sync / android / ios) */
"use strict";
const fs = require("fs");
const path = require("path");

const SITE = path.join(__dirname, "..", "..", "public");
const OUT = path.join(__dirname, "..", "www");
const SKIP = new Set(["_headers", "_redirects", "robots.txt"]);   // web-server files, not pages
const SKIP_DIRS = new Set([path.join(SITE, "app")]);                // the app to download: never packed inside itself

// The site's Content-Security-Policy, from public/_headers, so the app never drifts from the site.
const headers = fs.readFileSync(path.join(SITE, "_headers"), "utf8");
const m = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
if (!m) throw new Error("No Content-Security-Policy in public/_headers");
const csp = m[1].trim().split(";").map(s => s.trim())
  // not allowed in a <meta> tag (pages are never framed inside the app anyway)
  .filter(s => s && !/^frame-ancestors\b/.test(s) && !/^report-uri\b/.test(s) && !/^sandbox\b/.test(s))
  .join("; ");

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const a = path.join(from, entry.name), b = path.join(to, entry.name);
    if (SKIP_DIRS.has(a)) continue;
    if (entry.isDirectory()) copyDir(a, b);
    else if (entry.name.endsWith(".html")) fs.writeFileSync(b, addCsp(fs.readFileSync(a, "utf8"), entry.name));
    else fs.copyFileSync(a, b);
  }
}

function addCsp(html, name) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${csp.replace(/"/g, "&quot;")}">`;
  // Right after <meta charset>: the app's own bridge script is put just after <head>, so it runs before the policy.
  const re = /<meta charset=["']?utf-8["']?\s*\/?>/i;
  if (!re.test(html)) throw new Error(name + " has no <meta charset>, so the security policy cannot be added");
  return html.replace(re, s => s + "\n  " + tag);
}

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(SITE, OUT);

// Start page: open Pay with UPI when a bank SMS was shared into the app, the page a home-screen shortcut asks for
// (Add spending, Pay with UPI, Spending), otherwise the overview (which sends people who are not logged in to the
// log-in page).
fs.writeFileSync(path.join(OUT, "index.html"), addCsp(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PennyWise</title>
  <style>html,body{margin:0;height:100%;background:#0b0a0c}</style>
  <script src="js/pw-theme.js"></script>
  <script src="js/app-start.js"></script>
</head>
<body></body>
</html>
`, "index.html"));
fs.writeFileSync(path.join(OUT, "js", "app-start.js"), `/* Phone app start page (made by mobile/scripts/build-www.js). */
(function () {
  "use strict";
  // Is someone logged in on this phone? (The same check pw-ui.js makes for "Keep me logged in".)
  var loggedIn = false;
  try {
    var dropped = localStorage.getItem("pw_forget_on_close") === "1" && sessionStorage.getItem("pw_session_alive") !== "1";
    loggedIn = !dropped && Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); });
  } catch (e) { loggedIn = false; }
  var go = function (page) {
    if (loggedIn) { window.location.replace(page); return; }
    // Not logged in: straight to Log in, which then opens the page that was meant.
    try { sessionStorage.setItem("pw_return_to", page); } catch (e) { /* storage blocked */ }
    window.location.replace("Login.html");
  };
  var cap = window.Capacitor;
  var upi = cap && cap.Plugins ? cap.Plugins.PennyWiseUpi : null;
  var app = cap && cap.Plugins ? cap.Plugins.PennyWiseApp : null;
  var PAGES = { quick: "dashboard.html#quick", pay: "pay.html", spending: "BudgetTrack.html",
                scan: "pay.html?scan=1", sms: "import.html?sms=new" };
  var shortcut = app && typeof app.takeLaunchAction === "function"
    ? app.takeLaunchAction().then(function (r) { return (r && PAGES[r.action]) || ""; }, function () { return ""; })
    : Promise.resolve("");
  shortcut.then(function (page) {
    if (page) { go(page); return; }
    if (!upi || typeof upi.hasSharedText !== "function") { go("dashboard.html"); return; }
    upi.hasSharedText().then(function (r) { go(r && r.has ? "pay.html" : "dashboard.html"); }, function () { go("dashboard.html"); });
  });
})();
`);

let pages = 0;
(function count(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) count(path.join(d, e.name)); else if (e.name.endsWith(".html")) pages++; } })(OUT);
console.log("Built " + path.relative(process.cwd(), OUT) + ": " + pages + " pages, security policy: " + csp.slice(0, 60) + "...");
