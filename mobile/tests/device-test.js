// Drives the real PennyWise Android app on the emulator (test build with page debugging on) through adb + CDP.
//   node device-test.js <folder for screenshots>   (see mobile/tests/README.md)
// It sets a test PIN on the test phone for the app-lock checks and removes it again at the end.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ADB = (process.env.ANDROID_HOME || (process.env.LOCALAPPDATA + "/Android/Sdk")) + "/platform-tools/adb";
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync(ADB, a, { encoding: "utf8" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : "  -> " + detail}`); }
function shot(name) { fs.writeFileSync(path.join(OUT, name + ".png"), execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 })); }
// colour of one screen pixel (raw RGBA screencap: 16-byte header on Android 16, 12 on older)
function pixel(x, y) {
  const raw = execFileSync(ADB, ["exec-out", "screencap"], { maxBuffer: 64 * 1024 * 1024 });
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  const head = raw.length - w * h * 4;
  const i = head + (y * w + x) * 4;
  return "#" + [raw[i], raw[i + 1], raw[i + 2]].map(v => v.toString(16).padStart(2, "0")).join("");
}
function screenText() {
  // uiautomator sometimes cannot read a screen that is still moving: try a few times
  for (let i = 0; i < 4; i++) {
    try {
      adb("shell", "uiautomator", "dump", "/sdcard/ui.xml");
      return [...adb("shell", "cat", "/sdcard/ui.xml").matchAll(/text="([^"]*)"/g)].map(m => m[1]).filter(Boolean).join(" | ");
    } catch (e) { execFileSync(process.execPath, ["-e", "setTimeout(() => {}, 1500)"]); }
  }
  return "(screen could not be read)";
}
function focused() { return (adb("shell", "dumpsys", "window").match(/mCurrentFocus=.*$/m) || [""])[0]; }
function secureFlag() {
  const w = adb("shell", "dumpsys", "window", "windows");
  const i = w.indexOf("com.pennywisecorps.app/com.pennywisecorps.app.MainActivity");
  return i >= 0 && /\bSECURE\b/.test(w.slice(i, i + 3000).split(/\n\s*Window #/)[0]);
}
const PIN = "4826";   // a throwaway PIN for the test phone only
// waits (up to 15 s) for the phone's PIN screen to be in front, then types the PIN
async function enterPin() {
  for (let i = 0; i < 15 && /pennywisecorps\.app\.MainActivity/.test(focused()); i++) await sleep(1000);
  await sleep(800);
  adb("shell", "input", "text", PIN); adb("shell", "input", "keyevent", "KEYCODE_ENTER");
}
function tapText(text) {
  adb("shell", "uiautomator", "dump", "/sdcard/ui.xml");
  const xml = adb("shell", "cat", "/sdcard/ui.xml");
  const re = new RegExp('text="' + text + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"');
  const m = xml.match(re);
  if (!m) return false;
  adb("shell", "input", "tap", String((+m[1] + +m[3]) >> 1), String((+m[2] + +m[4]) >> 1));
  return true;
}
// A minimal DevTools connection to the app's web view (Playwright cannot attach to an Android WebView).
const problems = [];
let lastPid = "";
async function connect() {
  const pid = adb("shell", "pidof", "com.pennywisecorps.app").trim();
  // Turning the console on replays its earlier messages: keep them for a new app process, skip them when
  // reconnecting to the same one (they were counted the first time).
  let live = pid !== lastPid;
  lastPid = pid;
  adb("forward", "tcp:9333", "localabstract:webview_devtools_remote_" + pid);
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const t = list.find(x => x.type === "page");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waits = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waits.has(d.id)) { waits.get(d.id)(d); waits.delete(d.id); return; }
    if (!live && (d.method === "Runtime.consoleAPICalled" || d.method === "Log.entryAdded" || d.method === "Runtime.exceptionThrown")) return;
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") problems.push(d.params.args.map(a => a.preview ? JSON.stringify(a.preview.properties.map(p => p.name + "=" + p.value)) : (a.value || a.description)).join(" ").slice(0, 300) + " @ " + ((d.params.stackTrace && d.params.stackTrace.callFrames[0] && (d.params.stackTrace.callFrames[0].url + ":" + d.params.stackTrace.callFrames[0].lineNumber)) || "?"));
    if (d.method === "Log.entryAdded" && (d.params.entry.level === "error" || /Content Security Policy|Refused/i.test(d.params.entry.text))) problems.push(d.params.entry.text.slice(0, 200));
    if (d.method === "Runtime.exceptionThrown") problems.push("exception: " + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text).slice(0, 200));
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Log.enable");
  live = true;
  const page = {
    evaluate: async (fn, arg) => {
      const expr = "(" + fn.toString() + ")(" + (arg === undefined ? "" : JSON.stringify(arg)) + ")";
      const r = await Promise.race([send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("no answer from the page in 30 s: " + fn.toString().slice(0, 80))), 30000))]);
      if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result.result.value;
    },
    url: () => page._url,
    goto: async (u) => { await send("Page.navigate", { url: u }); },
    refresh: async () => { page._url = await page.evaluate(() => location.href); }
  };
  await page.refresh();
  return { browser: { close: async () => ws.close() }, page };
}

(async () => {
  // a fresh install state every run
  adb("shell", "am", "force-stop", "com.pennywisecorps.app");
  adb("shell", "pm", "clear", "com.pennywisecorps.app");
  adb("shell", "am", "start", "-W", "-n", "com.pennywisecorps.app/.MainActivity");
  await sleep(20000);
  let { browser, page } = await connect();
  try {
    // first open, nobody logged in
    check("First open: the Log in page", /\/Login\.html$/.test(page.url()), page.url());
    check("First open: no 'login ran out' message", !(await page.evaluate(() => /ran out/i.test(document.body.innerText))));
    check("App pages carry the security policy", await page.evaluate(() => document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').length) === 1);
    check("The app's own code is there", await page.evaluate(() => ["pay", "hasSharedText", "takeSharedText", "saveFile", "setBars"].every(m => typeof Capacitor.Plugins.PennyWiseUpi[m] === "function")));

    // strip behind the clock follows the theme
    await page.evaluate(() => PWTheme.set("dark")); await sleep(1200);
    const darkTop = pixel(540, 20), darkBottom = pixel(540, 2390);
    shot("01-dark");
    check("Dark theme: strip behind the clock is the page's dark colour", darkTop === "#0b0a0c", darkTop);
    check("Dark theme: strip behind the buttons too", darkBottom === "#0b0a0c", darkBottom);
    await page.evaluate(() => PWTheme.set("light")); await sleep(1200);
    const lightTop = pixel(540, 20);
    shot("02-light");
    check("Light theme: strip is the page's light colour", lightTop === "#ebe5df", lightTop);
    // turn the phone: Capacitor resets the bars, PennyWise puts its colour back
    await page.evaluate(() => PWTheme.set("dark")); await sleep(800);
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "0");
    adb("shell", "settings", "put", "system", "user_rotation", "1"); await sleep(3000);
    const turned = pixel(20, 20);
    shot("03-turned");
    adb("shell", "settings", "put", "system", "user_rotation", "0"); await sleep(3000);
    const back = pixel(540, 20);
    check("Turning the phone keeps the dark strip", turned === "#0b0a0c" && back === "#0b0a0c", turned + " / " + back);
    await page.evaluate(() => PWTheme.set("device")); await sleep(500);

    // saving files
    adb("shell", "rm", "-f", "/sdcard/Download/pennywise-device-test.json", "/sdcard/Download/pennywise-device-test.pdf");
    const r1 = await page.evaluate(() => Capacitor.Plugins.PennyWiseUpi.saveFile({ name: "pennywise-device-test.json", mime: "application/json", data: btoa('{"ok":true}') }));
    const onPhone = adb("shell", "cat", "/sdcard/Download/pennywise-device-test.json").trim();
    check("Save file: lands in Downloads with the right content", r1.saved === true && onPhone === '{"ok":true}', JSON.stringify(r1) + " " + onPhone);
    const r2 = await page.evaluate(() => PW.saveFile(new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), "pennywise-device-test.pdf"));
    const pdfHead = adb("shell", "head", "-c", "8", "/sdcard/Download/pennywise-device-test.pdf");
    check("Save file through the site's helper: PDF in Downloads", r2.how === "downloads" && pdfHead.startsWith("%PDF-1.4"), JSON.stringify(r2) + " " + pdfHead);
    const bad = await page.evaluate(async () => {
      const p = Capacitor.Plugins.PennyWiseUpi, out = [];
      for (const o of [{ name: "../evil.json", mime: "application/json", data: "e30=" }, { name: "x.html", mime: "text/html", data: "e30=" }, { name: "empty.json", mime: "application/json", data: "" }]) {
        try { await p.saveFile(o); out.push("saved"); } catch (e) { out.push(e.code || e.message); }
      }
      return out;
    });
    check("Save file refuses folders, other file types and empty files", bad.join(",") === "BAD_NAME,BAD_TYPE,BAD_DATA", bad.join(","));

    // paying: the UPI app's answer comes back
    async function payWith(note) {
      adb("logcat", "-c");
      const pending = page.evaluate((n) => Capacitor.Plugins.PennyWiseUpi.pay({ url: "upi://pay?pa=landlord.rao%40okicici&pn=Rao&am=1.00&cu=INR&tn=" + n }).then(r => r, e => ({ error: e.code || e.message })), note);
      let tapped = false;
      for (let i = 0; i < 12 && !tapped; i++) { await sleep(1000); tapped = tapText("Fake UPI"); }
      const res = await pending;
      const got = (adb("logcat", "-d", "-s", "FakeUPI:I").match(/got (upi:\S+)/) || [])[1];
      return { res, tapped, got };
    }
    let p = await payWith("rent");
    check("Pay: PennyWise lists the person's UPI apps to choose from", p.tapped);
    check("Pay: the UPI app gets the payment filled in", p.got === "upi://pay?pa=landlord.rao%40okicici&pn=Rao&am=1.00&cu=INR&tn=rent", p.got);
    check("Pay: SUCCESS and the bank reference come back", p.res.status === "SUCCESS" && p.res.approvalRef === "434598760000" && p.res.txnId === "T1" && p.res.responseCode === "00", JSON.stringify(p.res));
    p = await payWith("fail");
    check("Pay: FAILURE comes back", p.res.status === "FAILURE" && p.res.responseCode === "ZD", JSON.stringify(p.res));
    p = await payWith("split");
    check("Pay: apps that send the answer field by field are read too", p.res.status === "SUCCESS" && p.res.approvalRef === "A3", JSON.stringify(p.res));
    p = await payWith("silent");
    check("Pay: no answer means UNKNOWN (PennyWise then asks)", p.res.status === "UNKNOWN", JSON.stringify(p.res));
    const notUpi = await page.evaluate(() => Capacitor.Plugins.PennyWiseUpi.pay({ url: "https://example.com" }).then(() => "opened", e => e.code));
    check("Pay: refuses anything that is not a UPI payment link", notUpi === "BAD_LINK", notUpi);
    // pressing back on the chooser
    adb("logcat", "-c");
    const cancelled = page.evaluate(() => Capacitor.Plugins.PennyWiseUpi.pay({ url: "upi://pay?pa=a%40okicici&am=1.00&cu=INR&tn=x" }).then(r => r, e => ({ error: e.code || e.message })));
    await sleep(2500); adb("shell", "input", "keyevent", "KEYCODE_BACK");
    const cr = await cancelled;
    check("Pay: closing the app picker is UNKNOWN, nothing breaks", cr.status === "UNKNOWN", JSON.stringify(cr));

    console.log("... sharing a message");
    // sharing a bank message into PennyWise
    adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-t", "text/plain", "--es", "android.intent.extra.TEXT", "'Sent Rs.120.00 to eggs.shop@okicici UPI Ref 434512341111'", "-n", "com.pennywisecorps.app/.MainActivity");
    await sleep(6000);
    await page.refresh();
    check("Share: PennyWise opens Pay with UPI (log in first when logged out)", /\/(pay|Login)\.html/.test(page.url()), page.url());
    const shared = await page.evaluate(async () => { const p = Capacitor.Plugins.PennyWiseUpi; const h = await p.hasSharedText(); const t = await p.takeSharedText(); const again = await p.hasSharedText(); return { h: h.has, t: t.text, again: again.has }; });
    check("Share: the message reaches the page once", shared.h === true && /eggs\.shop@okicici/.test(shared.t) && shared.again === false, JSON.stringify(shared));
    const ret = await page.evaluate(() => sessionStorage.getItem("pw_return_to") || new URLSearchParams(location.search).get("next"));
    check("Share while logged out: after log-in it goes on to Pay with UPI", ret === "pay.html", String(ret));
    const note = await page.evaluate(() => document.body.innerText);
    check("Share while logged out: asks to log in, without claiming a login ran out", /Log in first/.test(note) && !/ran out/i.test(note), note.slice(0, 200));

    console.log("... shortcuts, reminders, app lock");
    const plug = await page.evaluate(() => ({
      app: ["lockStatus", "setLock", "takeLaunchAction"].every(m => typeof Capacitor.Plugins.PennyWiseApp[m] === "function"),
      ln: ["schedule", "checkPermissions", "requestPermissions", "cancel", "getPending", "createChannel"].every(m => typeof Capacitor.Plugins.LocalNotifications[m] === "function") }));
    check("The new app code is there (lock, shortcuts, reminders)", plug.app && plug.ln, JSON.stringify(plug));

    // home-screen shortcuts (long-press the icon)
    const sc = adb("shell", "dumpsys", "shortcut");
    const scPart = sc.slice(sc.indexOf("Package: com.pennywisecorps.app"), sc.indexOf("Package: com.pennywisecorps.app") + 20000);
    check("Shortcuts: Add spending, Pay with UPI and Spending are on the icon", ["quick", "pay", "spending"].every(id => new RegExp("id=" + id + "\\b").test(scPart)), scPart.slice(0, 300));
    adb("shell", "am", "force-stop", "com.pennywisecorps.app");
    adb("shell", "am", "start", "-W", "-a", "com.pennywisecorps.app.QUICK", "-n", "com.pennywisecorps.app/.MainActivity");
    await sleep(15000);
    await browser.close().catch(() => {});
    ({ browser, page } = await connect());
    await page.refresh();
    const ret2 = await page.evaluate(() => sessionStorage.getItem("pw_return_to"));
    check("Shortcut 'Add spending' while logged out: log in, then the quick add opens", /Login\.html/.test(page.url()) && ret2 === "dashboard.html#quick", page.url() + " " + ret2);

    // reminders: never asks by itself; with permission they are set on the phone and show up
    await page.evaluate(() => new Promise((res, rej) => { const el = document.createElement("script"); el.src = "js/pw-native.js"; el.onload = res; el.onerror = rej; document.head.appendChild(el); }));
    const before = await page.evaluate(() => PWNative.notifications.permission(false));
    const none = await page.evaluate(() => PWNative.notifications.replaceAll([{ title: "x", body: "y", at: new Date(Date.now() + 60000) }]));
    check("Reminders: without permission nothing is set and nothing is asked", /prompt/.test(before) && none === 0 && !/Allow PennyWise/i.test(screenText()), before + " " + none);
    adb("shell", "pm", "grant", "com.pennywisecorps.app", "android.permission.POST_NOTIFICATIONS");
    const set = await page.evaluate(() => PWNative.notifications.replaceAll([
      { title: "Test: Rent is due tomorrow", body: "18,000 on the 22nd", at: new Date(Date.now() + 5000), extra: { page: "repeat.html" } },
      { title: "Test: later one", body: "z", at: new Date(Date.now() + 3600000) }]));
    const pending = await page.evaluate(() => Capacitor.Plugins.LocalNotifications.getPending().then(r => r.notifications.map(n => n.id)));
    check("Reminders: with permission both are set, with PennyWise's ids", set === 2 && pending.length >= 1 && pending.every(id => id >= 1000), set + " " + JSON.stringify(pending));
    let shown = false;
    for (let i = 0; i < 24 && !shown; i++) { await sleep(5000); shown = /Test: Rent is due tomorrow/.test(adb("shell", "dumpsys", "notification", "--noredact")); }
    check("Reminders: the reminder shows up on the phone", shown);
    const nd = adb("shell", "dumpsys", "notification", "--noredact");
    check("Reminders: in their own 'Reminders' channel", /mId='reminders'/.test(nd) || /id=reminders/.test(nd), (nd.match(/.{0,80}reminders.{0,80}/) || [""])[0]);
    shot("05-reminder");
    // (the plugin keeps reminders that already showed in its list, marked cancelled: count the ones still to come)
    const after = await page.evaluate(() => PWNative.notifications.cancelAll().then(() => Capacitor.Plugins.LocalNotifications.getPending())
      .then(r => r.notifications.filter(n => n.schedule && new Date(n.schedule.at).getTime() > Date.now()).length));
    check("Reminders: turning them off removes the ones still to come", after === 0, String(after));

    // app lock
    const st0 = await page.evaluate(() => Capacitor.Plugins.PennyWiseApp.lockStatus());
    const mark = problems.length;
    const noLock = await page.evaluate(() => Capacitor.Plugins.PennyWiseApp.setLock({ enabled: true }).then(r => "ok", e => e.code));
    await sleep(1500); problems.splice(mark);    // the debug build logs this refusal, which is on purpose
    check("Lock: a phone without a screen lock cannot turn it on, and is told why", st0.available === false && st0.enabled === false && noLock === "NO_SCREEN_LOCK", JSON.stringify(st0) + " " + noLock);
    adb("shell", "locksettings", "set-pin", PIN);
    const st1 = await page.evaluate(() => Capacitor.Plugins.PennyWiseApp.lockStatus());
    check("Lock: with a screen lock it can be turned on", st1.available === true && st1.enabled === false, JSON.stringify(st1));
    const turning = page.evaluate(() => Capacitor.Plugins.PennyWiseApp.setLock({ enabled: true }).then(r => r, e => ({ error: e.code })));
    await sleep(3500); shot("06-lock-ask"); await enterPin();
    const on = await turning;
    check("Lock: turning it on asks for the phone's PIN first", on.enabled === true, JSON.stringify(on));
    await sleep(1500);
    check("Lock: while on, PennyWise is kept out of screenshots and the recent-apps picture", secureFlag());

    adb("shell", "input", "keyevent", "KEYCODE_HOME"); await sleep(5000);
    adb("shell", "am", "start", "-n", "com.pennywisecorps.app/.MainActivity"); await sleep(4000);
    const quick = screenText();
    check("Lock: back within a minute, no PIN asked", !/PennyWise is locked/.test(quick) && /pennywisecorps/.test(focused()), quick.slice(0, 200));

    adb("shell", "input", "keyevent", "KEYCODE_HOME");
    console.log("... a minute away");
    await sleep(65000);
    adb("shell", "am", "start", "-n", "com.pennywisecorps.app/.MainActivity"); await sleep(4000);
    const asked = focused();
    adb("shell", "input", "keyevent", "KEYCODE_BACK"); await sleep(2500);      // say no to the PIN screen
    const cover = screenText(); shot("07-locked");
    check("Lock: after a minute away the PIN is asked; saying no leaves PennyWise covered", !/pennywisecorps\.app\.MainActivity/.test(asked) && /PennyWise is locked/.test(cover) && /Unlock/.test(cover), asked + " || " + cover.slice(0, 200));
    check("Lock: the pages behind the cover are not readable", !/Log in|Username|Email/.test(cover), cover.slice(0, 200));
    adb("shell", "input", "keyevent", "KEYCODE_BACK"); await sleep(2500);
    check("Lock: Back on the cover leaves the app (no way to the pages behind)", !/pennywisecorps/.test(focused()), focused());
    adb("shell", "am", "start", "-n", "com.pennywisecorps.app/.MainActivity"); await sleep(4000);
    await enterPin(); await sleep(3000);
    const open2 = screenText();
    check("Lock: the right PIN unlocks it", !/PennyWise is locked/.test(open2) && /pennywisecorps\.app\.MainActivity/.test(focused()), open2.slice(0, 200));

    await browser.close().catch(() => {});
    ({ browser, page } = await connect());
    const turningOff = page.evaluate(() => Capacitor.Plugins.PennyWiseApp.setLock({ enabled: false }).then(r => r, e => ({ error: e.code })));
    await sleep(3500); await enterPin();
    const off = await turningOff;
    await sleep(1500);
    check("Lock: turning it off asks for the PIN too, and lifts the screenshot block", off.enabled === false && !secureFlag(), JSON.stringify(off));

    // back button walks back through pages
    await page.goto("https://localhost/privacy.html"); await sleep(2500);
    adb("shell", "input", "keyevent", "KEYCODE_BACK"); await sleep(2500); await page.refresh();
    check("Back button goes to the previous page", !/privacy/.test(page.url()), page.url());
    shot("04-end");
  } catch (e) {
    fail++; console.log("FAIL  stopped: " + (e && e.stack || e));
  } finally {
    // Capacitor's debug build logs every refused call; the refusals above are on purpose.
    const real = problems.filter(p => !/code=(BAD_NAME|BAD_TYPE|BAD_DATA|BAD_LINK|NO_SCREEN_LOCK)"/.test(p));
    try { adb("shell", "locksettings", "clear", "--old", PIN); } catch (e) { /* no PIN was set */ }
    check("No errors or blocked scripts in the app", real.length === 0, real.length + ": " + real.slice(0, 6).join("\n   "));
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "1");
    await browser.close().catch(() => {});
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
