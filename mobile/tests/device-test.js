// Drives the real PennyWise Android app on the emulator (test build with page debugging on) through adb + CDP.
//   node device-test.js <folder for screenshots>   (see mobile/tests/README.md)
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
function shot(name) { fs.writeFileSync(path.join(OUT, name + ".png"), execFileSync(ADB, ["exec-out", "screencap", "-p"])); }
// colour of one screen pixel (raw RGBA screencap: 16-byte header on Android 16, 12 on older)
function pixel(x, y) {
  const raw = execFileSync(ADB, ["exec-out", "screencap"], { maxBuffer: 64 * 1024 * 1024 });
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  const head = raw.length - w * h * 4;
  const i = head + (y * w + x) * 4;
  return "#" + [raw[i], raw[i + 1], raw[i + 2]].map(v => v.toString(16).padStart(2, "0")).join("");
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
async function connect() {
  const pid = adb("shell", "pidof", "com.pennywisecorps.app").trim();
  adb("forward", "tcp:9333", "localabstract:webview_devtools_remote_" + pid);
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const t = list.find(x => x.type === "page");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waits = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waits.has(d.id)) { waits.get(d.id)(d); waits.delete(d.id); return; }
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") problems.push(d.params.args.map(a => a.preview ? JSON.stringify(a.preview.properties.map(p => p.name + "=" + p.value)) : (a.value || a.description)).join(" ").slice(0, 300) + " @ " + ((d.params.stackTrace && d.params.stackTrace.callFrames[0] && (d.params.stackTrace.callFrames[0].url + ":" + d.params.stackTrace.callFrames[0].lineNumber)) || "?"));
    if (d.method === "Log.entryAdded" && (d.params.entry.level === "error" || /Content Security Policy|Refused/i.test(d.params.entry.text))) problems.push(d.params.entry.text.slice(0, 200));
    if (d.method === "Runtime.exceptionThrown") problems.push("exception: " + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text).slice(0, 200));
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Log.enable");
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
    check("Pay: Android offers the person's UPI apps to choose from", p.tapped);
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

    // back button walks back through pages
    await page.goto("https://localhost/privacy.html"); await sleep(2500);
    adb("shell", "input", "keyevent", "KEYCODE_BACK"); await sleep(2500); await page.refresh();
    check("Back button goes to the previous page", !/privacy/.test(page.url()), page.url());
    shot("04-end");
  } catch (e) {
    fail++; console.log("FAIL  stopped: " + (e && e.stack || e));
  } finally {
    // Capacitor's debug build logs every refused call; the four refusals above are on purpose.
    const real = problems.filter(p => !/code=(BAD_NAME|BAD_TYPE|BAD_DATA|BAD_LINK)"/.test(p));
    check("No errors or blocked scripts in the app", real.length === 0, real.slice(0, 6).join("\n   "));
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "1");
    await browser.close().catch(() => {});
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
