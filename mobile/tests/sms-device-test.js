// Bank SMS on a real Android (emulator): PennyWiseSmsPlugin (status, asking, reading the inbox), the
// "new bank payment" notification (SmsReceiver) and what tapping it opens. Needs an emulator with a Google APIs
// image (not "Google Play"), because test messages are put into the inbox as root.
//   node sms-device-test.js <folder for screenshots>   (see README.md)
// It wipes the PennyWise app's data and adds test messages to the emulator's SMS inbox (removed again at the end).
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ADB = (process.env.ANDROID_HOME || (process.env.LOCALAPPDATA + "/Android/Sdk")) + "/platform-tools/adb";
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync(ADB, a, { encoding: "utf8" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const APP = "com.pennywisecorps.app";
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : "  -> " + detail}`); }
function shot(name) { fs.writeFileSync(path.join(OUT, name + ".png"), execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 })); }
function screenXml() {
  for (let i = 0; i < 4; i++) {
    try { adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); return adb("shell", "cat", "/sdcard/ui.xml"); }
    catch (e) { execFileSync(process.execPath, ["-e", "setTimeout(() => {}, 1500)"]); }
  }
  return "";
}
function tapWhere(re) {
  const xml = screenXml();
  for (const m of xml.matchAll(/<node [^>]*>/g)) {
    const node = m[0];
    const text = (node.match(/ text="([^"]*)"/) || [])[1] || "";
    const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b && re.test(text)) { adb("shell", "input", "tap", String((+b[1] + +b[3]) >> 1), String((+b[2] + +b[4]) >> 1)); return text; }
  }
  return "";
}
const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const TAG = "PWTEST";                 // every test message ends with this, so they can be removed afterwards
function addSms(from, body, at) {
  // the content tool splits on ":", so colons in the text are written as "\:" (stored as plain ":")
  const esc = (v) => q(String(v).replace(/:/g, "\\:"));
  const r = adb("shell", "content insert --uri content://sms/inbox --bind address:s:" + esc(from) + " --bind body:s:" + esc(body + " " + TAG) +
    " --bind date:l:" + at + " --bind read:i:1 --bind type:i:1");
  if (/ERROR|usage:/.test(r)) throw new Error("could not add a test SMS: " + r.slice(-160));
}
// An incoming SMS. The emulator's "sms send" is tried first (recent emulators take a sender name like "HDFCBK");
// otherwise it is sent as the phone network delivers it (SMS-DELIVER PDU, GSM 7-bit). Test texts use letters, digits,
// space and . / * only, which have the same codes in the GSM alphabet as in ASCII.
function pack7(text) {
  const out = []; let acc = 0, bits = 0;
  for (const ch of text) { acc |= (ch.charCodeAt(0) & 0x7f) << bits; bits += 7; while (bits >= 8) { out.push(acc & 0xff); acc >>= 8; bits -= 8; } }
  if (bits > 0) out.push(acc & 0xff);
  return out;
}
function deliverPdu(from, body, withSmsc) {
  const hex = (a) => a.map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  let addr;
  if (/^\d+$/.test(from)) {
    const d = from.length % 2 ? from + "F" : from; const sw = [];
    for (let i = 0; i < d.length; i += 2) sw.push(parseInt(d[i + 1] + d[i], 16));
    addr = [from.length, 0x81, ...sw];
  } else {
    const p = pack7(from); addr = [Math.ceil(from.length * 7 / 4), 0xD0, ...p];
  }
  const ts = [0x62, 0x21, 0x02, 0x51, 0x00, 0x00, 0x00];     // 26-12-20 15:00:00 (swapped digits), time zone 0
  return (withSmsc ? "00" : "") + hex([0x04, ...addr, 0x00, 0x00, ...ts, body.length, ...pack7(body)]);
}
let pduWithSmsc = null;     // which form this emulator takes, found on the first message
function receiveSms(from, body) {
  const full = body + " " + TAG;
  if (full.length > 160) throw new Error("test SMS too long");
  const inboxCount = () => Number((adb("shell", "content query --uri content://sms/inbox --projection _id --where " + q("body LIKE '%" + TAG + "'")).match(/Row:/g) || []).length);
  let before = inboxCount();
  const r0 = adb("emu", "sms", "send", from, full);
  if (/OK/.test(r0) && !/KO/.test(r0)) {
    for (let i = 0; i < 10; i++) { execFileSync(process.execPath, ["-e", "setTimeout(() => {}, 500)"]); if (inboxCount() > before) return "ok"; }
  }
  const tries = pduWithSmsc === null ? [true, false] : [pduWithSmsc];
  for (const w of tries) {
    before = inboxCount();
    const r = adb("emu", "sms", "pdu", deliverPdu(from, full, w));
    if (/KO/.test(r)) continue;
    for (let i = 0; i < 10; i++) { execFileSync(process.execPath, ["-e", "setTimeout(() => {}, 500)"]); if (inboxCount() > before) { pduWithSmsc = w; return "ok"; } }
  }
  return "not delivered";
}
function removeTestSms() {
  try { adb("shell", "content delete --uri content://sms --where " + q("body LIKE '%" + TAG + "'")); } catch (e) { /* none */ }
}

// A minimal DevTools connection to the app's web view (as in device-test.js).
async function connect() {
  const pid = adb("shell", "pidof", APP).trim();
  adb("forward", "tcp:9334", "localabstract:webview_devtools_remote_" + pid);
  const list = await (await fetch("http://127.0.0.1:9334/json")).json();
  const t = list.find(x => x.type === "page");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waits = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waits.has(d.id)) { waits.get(d.id)(d); waits.delete(d.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable");
  return {
    close: () => ws.close(),
    // starts the call and returns its promise's result (the page keeps it in window.__r while a dialog is open)
    run: async (code, wait = 30000) => {
      const r = await Promise.race([send("Runtime.evaluate", { expression: "(async () => { " + code + " })()", awaitPromise: true, returnByValue: true }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("no answer in " + wait / 1000 + " s")), wait))]);
      if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result.result.value;
    }
  };
}

(async () => {
  adb("root"); await sleep(4000); adb("wait-for-device");
  removeTestSms();
  adb("shell", "am", "force-stop", APP);
  adb("shell", "pm", "clear", APP);
  adb("shell", "am", "start", "-W", "-n", APP + "/.MainActivity");
  await sleep(15000);
  let page = await connect();
  const now = Date.now();
  try {
    // ---------------------------------------------------------------- status and asking
    let st = await page.run("return await Capacitor.Plugins.PennyWiseSms.status();");
    check("Status: available on a phone with SMS", st.available === true, JSON.stringify(st));
    check("Status: not asked yet", st.state === "prompt" || st.state === "prompt-with-rationale", JSON.stringify(st));
    check("Status: notifications for new payments off at first", st.notify === false);
    let refused = "";
    try { await page.run("return await Capacitor.Plugins.PennyWiseSms.read({ since: 0 });"); } catch (e) { refused = e.message; }
    check("Read without access is refused", /SMS access is off/.test(refused), refused);

    await page.run("window.__r = null; Capacitor.Plugins.PennyWiseSms.requestAccess().then(r => window.__r = r); return 1;");
    await sleep(2500);
    shot("sms-01-ask");
    const dialog = screenXml();
    check("Android asks: allow PennyWise to send and view SMS messages", /SMS/i.test(dialog) && /PennyWise/.test(dialog), (dialog.match(/text="[^"]*SMS[^"]*"/i) || [""])[0]);
    const tapped = tapWhere(/^(Allow|ALLOW)$/);
    check("Tapped Allow", !!tapped, tapped);
    await sleep(2500);
    st = await page.run("return window.__r;");
    check("Access granted", st && st.state === "granted", JSON.stringify(st));

    // ---------------------------------------------------------------- reading the inbox
    const H = 3600000;
    addSms("JD-HDFCBK-S", "Sent Rs.120.00 From HDFC Bank A/C *1234 To SWIGGY On 20/12/26 Ref 434512349001 Not You? Call 18002586161", now - 1 * H);
    addSms("+919876543210", "Hey, sent Rs.500 to you on GPay for dinner", now - 2 * H);                  // a person
    addSms("VM-AXISBK", "Your Axis Bank statement for November is ready. Check your email.", now - 3 * H);  // no amount
    addSms("BZ-KOTAKB", "Received Rs.500.00 in your Kotak Bank AC X1234 from friend@oksbi on 20-12-26.UPI Ref:434512349002.", now - 4 * H);
    addSms("VM-ICICIB", "INR 1,250.00 spent using ICICI Bank Card XX1234 on 20-Dec-26 on AMAZON. Avl Limit: INR 50,000.00.", now - 50 * H);
    let msgs = await page.run("return (await Capacitor.Plugins.PennyWiseSms.read({ since: " + (now - 24 * H) + " })).messages.filter(m => / " + TAG + "$/.test(m.body));");
    check("Read: only bank messages with an amount, since the time asked, newest first",
      msgs.length === 2 && msgs[0].from === "JD-HDFCBK-S" && msgs[1].from === "BZ-KOTAKB", JSON.stringify(msgs.map(m => m.from)));
    check("Read: a person's message is never handed to the page", !msgs.some(m => /^\+?\d+$/.test(m.from)));
    check("Read: each has its time and text", msgs.length && msgs[0].at === now - 1 * H && /SWIGGY/.test(msgs[0].body), msgs.length && msgs[0].at);
    msgs = await page.run("return (await Capacitor.Plugins.PennyWiseSms.read({ since: " + (now - 72 * H) + ", limit: 2 })).messages;");
    check("Read: the limit is kept", msgs.length === 2, msgs.length);
    await page.run("if (!window.PWSms) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/pw-sms.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return 1;");
    const found = await page.run("const m = (await Capacitor.Plugins.PennyWiseSms.read({ since: " + (now - 72 * H) + " })).messages.filter(m => / " + TAG + "$/.test(m.body)); " +
      "return PWSms.readAll(m).payments.map(p => [p.amount, p.payee, p.bank]);");
    check("The page reads them: Swiggy 120 (HDFC) and Amazon 1,250 (ICICI card); money in left out",
      JSON.stringify(found) === JSON.stringify([[120, "Swiggy", "HDFC Bank"], [1250, "Amazon", "ICICI Bank"]]), JSON.stringify(found));

    // ---------------------------------------------------------------- the new-payment notification
    adb("shell", "pm", "grant", APP, "android.permission.POST_NOTIFICATIONS");
    st = await page.run("return await Capacitor.Plugins.PennyWiseSms.setNotify({ on: true });");
    check("Notifications for new payments on", st.notify === true, JSON.stringify(st));
    adb("shell", "input", "keyevent", "KEYCODE_HOME"); await sleep(1500);
    const sent = receiveSms("HDFCBK", "Sent Rs.75.00 From HDFC Bank A/C *1234 To CHAI POINT On 20/12/26 Ref 434512349003");
    check("The test SMS reached the phone", sent === "ok", sent);
    await sleep(3000);
    let notes = adb("shell", "dumpsys", "notification", "--noredact");
    const mine = notes.split(/\n(?=\s*NotificationRecord)/).filter(b => b.includes("pkg=" + APP) && /bank_payments/.test(b));
    check("A new bank SMS shows a notification", mine.length === 1 && /75\.00 paid/.test(mine[0]) && /HDFC Bank/.test(mine[0]), (sent.trim() || "sent") + " / " + mine.length);
    check("The notification is private on the lock screen", mine.length === 1 && /vis=PRIVATE/.test(mine[0]) && /publicVersion/.test(mine[0]) !== false);
    adb("shell", "cmd", "statusbar", "expand-notifications"); await sleep(2000);
    shot("sms-02-notification");
    // a person's message and an OTP: no notification
    receiveSms("9876543210", "Sent Rs.500 to you for dinner");
    receiveSms("HDFCBK", "123456 is the OTP for your transaction of Rs.999.00 at AMAZON on HDFC Bank card ending 1234.");
    await sleep(4000);
    notes = adb("shell", "dumpsys", "notification", "--noredact");
    const count = notes.split(/\n(?=\s*NotificationRecord)/).filter(b => b.includes("pkg=" + APP) && /bank_payments/.test(b)).length;
    check("A person's SMS and an OTP: no new notification", count === 1, count);
    const hit = tapWhere(/75\.00 paid/);
    check("Tapping the notification", !!hit, hit);
    await sleep(6000);
    page.close(); page = await connect();
    const action = await page.run("return (await Capacitor.Plugins.PennyWiseApp.takeLaunchAction()).action;");
    check("It opens PennyWise with the bank messages list to show", action === "sms", action);
    shot("sms-03-opened");

    // switched off: no notification
    await page.run("return await Capacitor.Plugins.PennyWiseSms.setNotify({ on: false });");
    receiveSms("HDFCBK", "Sent Rs.60.00 From HDFC Bank A/C *1234 To EGGS On 20/12/26 Ref 434512349004");
    await sleep(4000);
    notes = adb("shell", "dumpsys", "notification", "--noredact");
    check("Switched off: no notification", !notes.split(/\n(?=\s*NotificationRecord)/).some(b => b.includes("pkg=" + APP) && /60\.00 paid/.test(b)));

    // stop: access given back when the app closes (Android 13+)
    const stop = await page.run("return await Capacitor.Plugins.PennyWiseSms.stop();");
    check("Stop: access ends when the app closes", stop.later === true, JSON.stringify(stop));
    page.close();
    adb("shell", "am", "force-stop", APP);
    let perms = "", granted = true;
    for (let i = 0; i < 10 && granted; i++) { await sleep(1000); perms = adb("shell", "dumpsys", "package", APP); granted = /android\.permission\.READ_SMS: granted=true/.test(perms); }
    check("Stop: after closing, PennyWise no longer has SMS access", !granted, (perms.match(/android\.permission\.READ_SMS: granted=\w+/) || [""])[0]);
  } catch (e) {
    check("No unexpected error", false, e.message);
  } finally {
    try { page.close(); } catch (e) { /* closed */ }
    removeTestSms();
    adb("shell", "cmd", "statusbar", "collapse");
    adb("unroot");
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
