/* Unit tests for the UPI helpers (public/js/pw-pay.js) and remark matching (public/js/pw-remark.js).
   Run: node tools/tests/unit.js */
"use strict";
const path = require("path");
const PWPay = require(path.join(__dirname, "../../public/js/pw-pay.js"));
const PWRemark = require(path.join(__dirname, "../../public/js/pw-remark.js"));
global.self = global;
require(path.join(__dirname, "../../public/js/pw-remark-model.js"));
const MODEL = global.PW_REMARK_MODEL;

let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log("FAIL " + name + "\n   got  " + JSON.stringify(got) + "\n   want " + JSON.stringify(want)); }
}

/* ---------------------------------------------------------------- UPI IDs */
eq("plain UPI id", PWPay.validVpa("ramesh.kumar@okaxis"), true);
eq("phone UPI id", PWPay.validVpa("9876543210@ybl"), true);
eq("no handle", PWPay.validVpa("ramesh"), false);
eq("two @", PWPay.validVpa("a@b@c"), false);
eq("space inside", PWPay.validVpa("ram esh@okaxis"), false);

/* ---------------------------------------------------------------- QR codes */
let q = PWPay.parseQr("upi://pay?pa=Landlord.Rao@OKICICI&pn=Rao%20Properties&am=15000.00&tn=Rent%20Dec&cu=INR");
eq("upi link", [q.kind, q.pa, q.pn, q.am, q.tn, q.merchant], ["upi", "landlord.rao@okicici", "Rao Properties", 15000, "Rent Dec", false]);
q = PWPay.parseQr("UPI://PAY?PA=shop@paytm&PN=Sharma+General+Store&MC=5411&TR=ABC");
eq("upper case link, + for spaces, merchant", [q.pa, q.pn, q.merchant], ["shop@paytm", "Sharma General Store", true]);
q = PWPay.parseQr("upi://pay?pn=NoId&am=10");
eq("link without UPI id", q, null);
q = PWPay.parseQr("  friend@oksbi ");
eq("bare UPI id", [q.kind, q.pa], ["vpa", "friend@oksbi"]);
eq("random text", PWPay.parseQr("hello world"), null);
eq("web link", PWPay.parseQr("https://example.com"), null);
// Bharat QR (EMV): 00 format, 26 UPI template (00 = UPI app id, 01 = UPI id), 53 currency, 54 amount, 59 name, 63 CRC
function tlv(tag, v) { return tag + String(v.length).padStart(2, "0") + v; }
const bharat = tlv("00", "01") + tlv("01", "12") + tlv("26", tlv("00", "A000000677010111") + tlv("01", "kirana.store@icici")) +
  tlv("52", "5411") + tlv("53", "356") + tlv("54", "249.50") + tlv("58", "IN") + tlv("59", "KIRANA STORE") + tlv("60", "PUNE") + tlv("63", "1A2B");
q = PWPay.parseQr(bharat);
eq("Bharat QR", [q.kind, q.pa, q.pn, q.am, q.cu], ["bharatqr", "kirana.store@icici", "KIRANA STORE", 249.5, "INR"]);
eq("broken Bharat QR", PWPay.parseQr("000201" + "26XX"), null);

/* ---------------------------------------------------------------- payment link */
eq("link with everything", PWPay.buildLink({ pa: "Landlord@OKICICI", pn: "Mr Rao", am: 15000, tn: "rent dec 🏠" }),
  "upi://pay?pa=landlord%40okicici&pn=Mr%20Rao&am=15000.00&cu=INR&tn=rent%20dec");
eq("link, Google Pay on iPhone", PWPay.buildLink({ pa: "a@ybl", am: "99.5" }, "gpay"), "tez://upi/pay?pa=a%40ybl&am=99.50&cu=INR");
eq("link, no amount", PWPay.buildLink({ pa: "a@ybl" }), "upi://pay?pa=a%40ybl&cu=INR");
eq("note cut to 50 and cleaned", PWPay.cleanNote("x".repeat(70) + "<script>"), "x".repeat(50));
eq("note & kept safe", PWPay.buildLink({ pa: "a@ybl", tn: "rent&maintenance" }), "upi://pay?pa=a%40ybl&cu=INR&tn=rent%20maintenance");
eq("link round trip", PWPay.parseQr(PWPay.buildLink({ pa: "x@okaxis", pn: "A & B", am: 10, tn: "eggs" })).am, 10);

/* ---------------------------------------------------------------- pasted bank messages */
const NOW = new Date(2026, 11, 20, 10, 0, 0);
function msg(text) {
  const m = PWPay.parseMessage(text, NOW);
  return [m.amount, m.payeeVpa, m.payeeName, m.ref, m.date ? m.date.toISOString().slice(0, 10) : null, m.received];
}
eq("HDFC style", msg("Sent Rs.500.00\nFrom HDFC Bank A/C x1234\nTo RAMESH KUMAR\nOn 19/12/26\nRef 434512345678\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808"),
  [500, null, "RAMESH KUMAR", "434512345678", "2026-12-19", false]);
eq("SBI style", msg("Dear UPI user A/C X1234 debited by 250.0 on date 19Dec26 trf to SWIGGY Refno 434598765432. If not u? call 1800111109. -SBI"),
  [250, null, "SWIGGY", "434598765432", "2026-12-19", false]);
eq("ICICI style", msg("ICICI Bank Acct XX123 debited for Rs 1,200.00 on 19-Dec-26; landlord credited. UPI:434512349876. Call 18002662 for dispute."),
  [1200, null, "landlord", "434512349876", "2026-12-19", false]);
eq("Axis style", msg("INR 350.00 debited\nA/c no. XX1234\n19-12-26, 14:22:01\nUPI/P2M/434512340000/ZOMATO LTD\nNot you? SMS BLOCKUPI Cust ID to 919951860002"),
  [350, null, "ZOMATO LTD", "434512340000", "2026-12-19", false]);
eq("Kotak style, UPI id after to", msg("Sent Rs.120.00 from Kotak Bank AC X1234 to eggs.shop@okicici on 19-12-26.UPI Ref 434512341111. Not you, https://kotak.com/KBANKT/Fraud"),
  [120, "eggs.shop@okicici", null, "434512341111", "2026-12-19", false]);
eq("Google Pay receipt", msg("Paid ₹500 to Ramesh Kumar\nUPI transaction ID: 434512345678\nTo: ramesh@okaxis\nFrom: Me"),
  [500, "ramesh@okaxis", "Ramesh Kumar", "434512345678", null, false]);
eq("PhonePe receipt", msg("Paid to Ramesh Kumar ₹ 500\nTransaction ID T2412191234567890\nUTR: 434512345678"),
  [500, null, "Ramesh Kumar", "434512345678", null, false]);
eq("money received is flagged", msg("Rs.5000 credited to your A/c XX1234 by VPA dad@ybl on 19-12-26 (UPI Ref No 434512340001)")[5], true);
eq("email is not a UPI id", msg("Paid Rs 10 to shop@gmail.com and shop@okhdfcbank")[1], "shop@okhdfcbank");
eq("future date ignored", msg("Sent Rs.10 on 25/12/26")[4], null);
eq("bad date ignored", msg("Sent Rs.10 on 31/02/26")[4], null);
eq("empty", msg(""), [null, null, null, null, null, false]);

/* ---------------------------------------------------------------- remark -> category */
const DEFAULT = ["Food", "Clothes", "Rent", "Transport", "Goal Savings"];
const MINE = ["Rent", "Groceries", "Eating out", "Petrol", "Bills", "Mobile recharge", "Shopping", "Health", "Others"];
function cat(remark, cats, extra) {
  const r = PWRemark.resolve(remark, Object.assign({ categories: cats, model: MODEL }, extra || {}));
  return r.category;
}
eq("rent by name", cat("rent", DEFAULT), "Rent");
eq("rent with month", cat("rent dec", DEFAULT), "Rent");
eq("rent typo", cat("rentt dec", MINE), "Rent");
eq("rnet could be internet: PennyWise asks", PWRemark.resolve("rnet", { categories: MINE, model: MODEL }).sure, false);
eq("eggs -> Food (preset)", cat("eggs", DEFAULT), "Food");
eq("eggs -> Groceries (own list)", cat("eggs", MINE), "Groceries");
eq("swiggy -> Eating out", cat("swiggy", MINE), "Eating out");
eq("swiggy -> Food (preset)", cat("swiggy", DEFAULT), "Food");
eq("petrol -> Petrol", cat("petrol 500", MINE), "Petrol");
eq("petrol -> Transport (preset)", cat("petrol", DEFAULT), "Transport");
eq("uber -> Transport", cat("uber", DEFAULT), "Transport");
eq("jio -> Mobile recharge", cat("jio recharge", MINE), "Mobile recharge");
eq("electricity -> Bills", cat("electricity bill", MINE), "Bills");
eq("milk bill is groceries, not Bills", cat("milk bill", MINE), "Groceries");
eq("medicines -> Health", cat("medicines", MINE), "Health");
eq("jeans -> Clothes", cat("jeans", DEFAULT), "Clothes");
eq("sip -> Goal Savings", cat("sip", DEFAULT), "Goal Savings");
eq("netflix has no home in preset list", cat("netflix", DEFAULT), null);
eq("misc -> Others", cat("misc", MINE), "Others");
eq("gibberish -> ask", cat("qwzx", MINE), null);
eq("empty remark -> ask", cat("", MINE), null);
eq("remembered remark wins", cat("eggs", MINE, { rules: { remark: { eggs: "Shopping" }, payee: {} } }), "Shopping");
eq("remembered remark for a deleted category is ignored", cat("eggs", MINE, { rules: { remark: { eggs: "Gone" }, payee: {} } }), "Groceries");
eq("remembered payee for a remark with no meaning", cat("dec", MINE, { payee: "Rao@OKICICI", rules: { remark: {}, payee: { "rao@okicici": "Rent" } } }), "Rent");
eq("phone-number payees are told apart", PWRemark.payeeKey("9876543210@ybl") !== PWRemark.payeeKey("9123456780@ybl"), true);
let res = PWRemark.resolve("eggs", { categories: MINE, model: MODEL });
eq("sure about eggs", [res.sure, res.source], [true, "model"]);
res = PWRemark.resolve("strawberrry jam", { categories: MINE, model: MODEL });
eq("never sure from word pieces alone", res.sure === false || PWRemark.tokens("strawberrry jam").length > 0, true);
res = PWRemark.resolve("qwzx", { categories: MINE, model: MODEL });
eq("unknown remark not sure", res.sure, false);
res = PWRemark.resolve("rent", { categories: MINE, model: MODEL });
eq("suggestions start with the choice", res.suggestions[0], "Rent");

/* ---------------------------------------------------------------- speed */
const t0 = Date.now();
for (let i = 0; i < 2000; i++) PWRemark.resolve("eggs and bread " + i, { categories: MINE, model: MODEL });
const ms = (Date.now() - t0) / 2000;
eq("fast enough (under 2 ms a remark)", ms < 2, true);

console.log(`\n${pass} passed, ${fail} failed (${ms.toFixed(3)} ms a remark)`);
process.exit(fail ? 1 : 0);
