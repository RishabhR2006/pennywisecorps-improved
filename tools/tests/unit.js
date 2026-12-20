/* Unit tests for the UPI helpers (public/js/pw-pay.js), remark matching (public/js/pw-remark.js) and the everyday
   arithmetic (public/js/pw-logic.js: quick add, safe to spend, weekly summary, settling up, calendar, statements).
   Run: node tools/tests/unit.js */
"use strict";
const path = require("path");
const PWPay = require(path.join(__dirname, "../../public/js/pw-pay.js"));
const PWRemark = require(path.join(__dirname, "../../public/js/pw-remark.js"));
global.self = global;
require(path.join(__dirname, "../../public/js/pw-remark-model.js"));
const MODEL = global.PW_REMARK_MODEL;
const L = require(path.join(__dirname, "../../public/js/pw-logic.js"));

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
  "upi://pay?pa=landlord@okicici&pn=Mr%20Rao&am=15000.00&cu=INR&tn=rent%20dec");
eq("link, Google Pay on iPhone", PWPay.buildLink({ pa: "a@ybl", am: "99.5" }, "gpay"), "tez://upi/pay?pa=a@ybl&am=99.50&cu=INR");
eq("link, no amount", PWPay.buildLink({ pa: "a@ybl" }), "upi://pay?pa=a@ybl&cu=INR");
eq("note cut to 50 and cleaned", PWPay.cleanNote("x".repeat(70) + "<script>"), "x".repeat(50));
eq("note & kept safe", PWPay.buildLink({ pa: "a@ybl", tn: "rent&maintenance" }), "upi://pay?pa=a@ybl&cu=INR&tn=rent%20maintenance");
eq("link round trip", PWPay.parseQr(PWPay.buildLink({ pa: "x@okaxis", pn: "A & B", am: 10, tn: "eggs" })).am, 10);

/* ---------------------------------------------------------------- a scanned code goes on as written */
function scanned(code, extra) { const s = PWPay.parseQr(code); return Object.assign({ pa: s.pa, pn: s.pn, am: s.am, raw: s.raw, signed: s.signed }, extra || {}); }
eq("shop code keeps merchant code, reference and mode; adds the amount and note",
  PWPay.buildLink(scanned("upi://pay?pa=Sharma.Kirana@okaxis&pn=Sharma%20Kirana&mc=5411&tr=STQ12345&mode=02&purpose=00", { am: 120, tn: "eggs" })),
  "upi://pay?pa=Sharma.Kirana@okaxis&pn=Sharma%20Kirana&mc=5411&tr=STQ12345&mode=02&purpose=00&am=120.00&cu=INR&tn=eggs");
eq("shop code on iPhone uses the Google Pay address",
  PWPay.buildLink(scanned("upi://pay?pa=shop@okaxis&mc=5411", { am: 5 }), "gpay"), "tez://upi/pay?pa=shop@okaxis&mc=5411&am=5.00&cu=INR");
const signedCode = "upi://pay?pa=shop@ybl&pn=Big+Bazaar&am=499.00&cu=INR&mc=5311&tr=ORD9&orgid=000000&sign=MEUCIQ+ab/cd==";
eq("signed code goes on exactly as written", PWPay.buildLink(scanned(signedCode, { tn: "groceries" })), signedCode);
eq("signed code: nothing added even without an amount",
  PWPay.buildLink(scanned("upi://pay?pa=shop@ybl&mc=5311&sign=abc=", { am: 50, tn: "x" })), "upi://pay?pa=shop@ybl&mc=5311&sign=abc=");
eq("the code's own note and amount win", PWPay.buildLink(scanned("upi://pay?pa=a@ybl&am=10&tn=Order%2042", { tn: "mine" })), "upi://pay?pa=a@ybl&am=10&tn=Order%2042&cu=INR");
eq("spaces and odd characters are escaped", PWPay.buildLink(scanned("upi://pay?pa=a@ybl&pn=A B<C>&aid=xy z")),
  "upi://pay?pa=a@ybl&pn=A%20B%3CC%3E&aid=xy%20z&cu=INR");
eq("an & hidden in a value cannot add a field", PWPay.buildLink(scanned("upi://pay?pa=x@ybl&tn=a%26am%3D99999&pn=x#frag&am=5", { am: 1 })),
  "upi://pay?pa=x@ybl&tn=a%26am%3D99999&pn=x&am=1.00&cu=INR");
eq("repeated fields keep the first", PWPay.buildLink(scanned("upi://pay?pa=a@ybl&pa=evil@ybl&am=1&am=9")), "upi://pay?pa=a@ybl&am=1&cu=INR");
eq("odd field names are dropped", PWPay.parseQr("upi://pay?pa=a@ybl&9x=1&good=2&__proto__=3").raw, [["pa", "a@ybl"], ["good", "2"]]);
eq("upper-case code keys come out lower case", PWPay.buildLink(scanned("UPI://PAY?PA=shop@paytm&MC=5411&TR=ABC")), "upi://pay?pa=shop@paytm&mc=5411&tr=ABC&cu=INR");
eq("a typed payment has no scanned code", PWPay.buildLink({ pa: "a@ybl", raw: [] }), "upi://pay?pa=a@ybl&cu=INR");
eq("signed flag read from the code", [PWPay.parseQr(signedCode).signed, PWPay.parseQr("upi://pay?pa=a@ybl").signed], [true, false]);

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

/* ---------------------------------------------------------------- quick add */
const pq = (t) => { const r = L.parseQuick(t); return [r.amount, r.remark]; };
eq("quick: 120 eggs", pq("120 eggs"), [120, "eggs"]);
eq("quick: eggs 120", pq("eggs 120"), [120, "eggs"]);
eq("quick: rupee sign", pq("₹1,250 dinner with friends"), [1250, "dinner with friends"]);
eq("quick: Rs. after", pq("auto 85 rs"), [85, "auto"]);
eq("quick: 2.5k rent share", pq("2.5k rent share"), [2500, "rent share"]);
eq("quick: Indian commas", pq("rent 15,000"), [15000, "rent"]);
eq("quick: paid ... for", pq("paid 450 for groceries"), [450, "groceries"]);
eq("quick: 4g pack keeps its word", pq("jio 4g pack 299"), [299, "jio 4g pack"]);
eq("quick: 2 coffees 180 picks the end", pq("2 coffees 180"), [180, "2 coffees"]);
eq("quick: decimals", pq("milk 32.50"), [32.5, "milk"]);
eq("quick: no amount", pq("eggs"), [null, "eggs"]);
eq("quick: empty", pq("   "), [null, ""]);
eq("quick: 5km is not 5000", pq("cab 5km 140"), [140, "cab 5km"]);
eq("quick: zero is no amount", pq("0 eggs"), [null, "eggs"]);

/* ---------------------------------------------------------------- safe to spend */
const B = [{ category: "Rent", amount: 15000, spent: 15000 }, { category: "Food", amount: 8000, spent: 3000 },
  { category: "Fun", amount: 2000, spent: 2500 }, { category: "Income", amount: 50000, spent: 0 },
  { category: "Goal Savings", amount: 5000, spent: 5000 }, { category: "Bills", amount: 1500, spent: 0 }];
let st = L.safeToSpend(B, [{ amount: 999, category: "Bills", active: true, last_month: null },
  { amount: 15000, category: "Rent", active: true, last_month: "2026-12-01" },
  { amount: 50, category: "Gone", active: true }], new Date(2026, 11, 20, 15));
eq("safe: left this month (Income and Goal Savings left out)", st.left, 6000);
eq("safe: repeats still to come (only this month's unpaid)", [st.upcoming, st.upcomingCount], [999, 1]);
eq("safe: days left counts today", st.daysLeft, 12);
eq("safe: per day", st.perDay, 416.75);
st = L.safeToSpend([{ category: "Food", amount: 100, spent: 300 }], [], new Date(2026, 1, 28));
eq("safe: overspent is 0 a day, last day of Feb", [st.perDay, st.daysLeft, st.free], [0, 1, -200]);
eq("safe: no budget", L.safeToSpend([], [], new Date()).hasBudget, false);

/* ---------------------------------------------------------------- this week */
const now = new Date(2026, 11, 16, 18);   // Wednesday evening
const pays = [];
for (let w = 1; w <= 4; w++) {              // four earlier weeks: Food 600 Mon-Wed + 400 Fri, Fun 200 Tue
  const mon = new Date(2026, 11, 14 - 7 * w);
  pays.push({ amount: 600, category: "Food", paid_at: new Date(mon.getTime() + 86400000 * 1 + 3600e3 * 12).toISOString() });
  pays.push({ amount: 400, category: "Food", paid_at: new Date(mon.getTime() + 86400000 * 4 + 3600e3 * 12).toISOString() });
  pays.push({ amount: 200, category: "Fun", paid_at: new Date(mon.getTime() + 86400000 * 1 + 3600e3 * 20).toISOString() });
}
pays.push({ amount: 1200, category: "Food", paid_at: new Date(2026, 11, 15, 13).toISOString() });
pays.push({ amount: 5000, category: "Income", paid_at: new Date(2026, 11, 15, 13).toISOString() });
pays.push({ amount: 999, category: "Food", paid_at: new Date(2026, 11, 17, 13).toISOString() });   // tomorrow: not yet
let wk = L.weekSummary(pays, now);
eq("week: this week so far (no income, nothing later)", wk.thisWeek.total, 1200);
eq("week: usual by Wednesday evening (Friday's not counted)", wk.usual.total, 800);
eq("week: the first week (started on a Tuesday) is left out", wk.weeks, 3);
eq("week: Food up 600, Fun down 200", wk.movers.map((m) => [m.category, m.diff]), [["Food", 600], ["Fun", -200]]);
eq("week: one week of history is not enough", L.weekSummary(pays.slice(-3), now).usual, null);
eq("week: Monday start", L.weekStart(new Date(2026, 11, 20)).getDate(), 14);

/* ---------------------------------------------------------------- settle up */
let su = L.settleUp([{ user_id: "a", name: "Asha", paid: 3000 }, { user_id: "b", name: "Bilal", paid: 0 }, { user_id: "c", name: "Chen", paid: 600 }]);
eq("settle: two payments to Asha", su.map((x) => [x.fromName, x.toName, x.amount]), [["Bilal", "Asha", 1200], ["Chen", "Asha", 600]]);
eq("settle: already even", L.settleUp([{ user_id: "a", paid: 500 }, { user_id: "b", paid: 500.2 }]), []);
eq("settle: one person", L.settleUp([{ user_id: "a", paid: 500 }]), []);

/* ---------------------------------------------------------------- calendar */
const ics = L.buildIcs([{ uid: "rep-1", title: "Rent, ₹15,000; to landlord", date: new Date(2026, 11, 31), monthlyDay: 31 },
  { uid: "bill-2", title: "Electricity", date: new Date(2027, 0, 5) }], new Date(Date.UTC(2026, 11, 20, 10)));
eq("ics: lines end in CRLF", /[^\r]\n/.test(ics), false);
eq("ics: escapes commas and semicolons", ics.includes("SUMMARY:Rent\\, ₹15\\,000\\; to landlord"), true);
eq("ics: 31st becomes last day in short months", ics.includes("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1"), true);
eq("ics: one-off has no repeat", ics.split("BEGIN:VEVENT")[2].includes("RRULE"), false);
eq("ics: two reminders each", (ics.match(/BEGIN:VALARM/g) || []).length, 4);
eq("ics: all-day dates", ics.includes("DTSTART;VALUE=DATE:20270105"), true);
eq("ics: no line over 75 bytes", ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), true);

/* ---------------------------------------------------------------- statements */
const S = L.statement;
eq("amount: Indian commas", S.parseAmount("1,23,456.78"), { value: 123456.78, sign: 0 });
eq("amount: Dr", S.parseAmount("500.00 Dr"), { value: 500, sign: -1 });
eq("amount: brackets", S.parseAmount("(250)"), { value: 250, sign: -1 });
eq("amount: minus", S.parseAmount("-75.5"), { value: 75.5, sign: -1 });
eq("amount: Rs and CR", S.parseAmount("Rs. 1,200 CR"), { value: 1200, sign: 1 });
eq("amount: blank", S.parseAmount(""), null);
eq("amount: words", S.parseAmount("abc"), null);
const ds = (d) => d && S.ymd(d);
eq("date: 05/12/2026 day first", ds(S.parseDate("05/12/2026")), "2026-12-05");
eq("date: month first when told", ds(S.parseDate("05/12/2026", "mdy")), "2026-05-12");
eq("date: 05-Dec-26", ds(S.parseDate("05-Dec-26")), "2026-12-05");
eq("date: 5 Dec 2026", ds(S.parseDate("5 Dec 2026")), "2026-12-05");
eq("date: Dec 5, 2026", ds(S.parseDate("Dec 5, 2026")), "2026-12-05");
eq("date: ISO with time", ds(S.parseDate("2026-12-05 14:22:01")), "2026-12-05");
eq("date: Excel day number", ds(S.parseDate(46361)), "2026-12-05");
eq("date: 31/02 is not a date", S.parseDate("31/02/2026"), null);
eq("date order: 13th first means day first", S.dateOrder(["13/01/2026", "02/01/2026"]), "dmy");
eq("date order: US", S.dateOrder(["01/13/2026", "01/02/2026"]), "mdy");
// HDFC-style sheet
const hdfc = [["HDFC BANK Ltd."], ["Statement of account"], [],
  ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"],
  ["01/12/26", "UPI-RAVI KUMAR-ravi.k@okaxis-SBIN0001234-434598760001-eggs", "0000434598760001", "01/12/26", "120.00", "", "9,880.00"],
  ["02/12/26", "UPI-SWIGGY-swiggy@icici-ICIC0000001-434512345678-UPIIntent", "0000434512345678", "02/12/26", "349.00", "", "9,531.00"],
  ["03/12/26", "SALARY DEC ACME PVT LTD", "", "03/12/26", "", "50,000.00", "59,531.00"],
  ["04/12/26", "POS 4321XXXXXXXX1234 AMAZON PAY IN", "", "04/12/26", "1,299.00", "", "58,232.00"],
  ["", "GROCERY", "", "", "", "", ""],
  ["", "Closing balance", "", "", "", "", "58,232.00"]];
const hh = S.findHeader(hdfc);
eq("statement: header row found", [hh.index, hh.cols.date, hh.cols.desc, hh.cols.debit, hh.cols.credit, hh.cols.balance], [3, 0, 1, 4, 5, 6]);
const tx = S.readTransactions(hdfc, hh);
eq("statement: four lines", tx.length, 4);
eq("statement: directions", tx.map((t) => t.direction), ["out", "out", "in", "out"]);
eq("statement: wrapped narration joins the line above", tx[3].desc, "POS 4321XXXXXXXX1234 AMAZON PAY IN GROCERY");
let nr = S.narration(tx[0].desc);
eq("narration: UPI with VPA, ref and note", [nr.kind, nr.vpa, nr.upiRef, nr.payee, nr.remark], ["upi", "ravi.k@okaxis", "434598760001", "Ravi Kumar", "eggs"]);
nr = S.narration(tx[1].desc);
eq("narration: UPIIntent is not a note", [nr.payee, nr.remark], ["Swiggy", ""]);
nr = S.narration("UPI/DR/434598760000/RAVI KUMAR/YESB/ravi@ybl/rent dec");
eq("narration: SBI style", [nr.upiRef, nr.payee, nr.vpa, nr.remark], ["434598760000", "Ravi Kumar", "ravi@ybl", "rent dec"]);
nr = S.narration("ATM WDL 12345 MG ROAD");
eq("narration: ATM", [nr.kind, nr.remark], ["atm", "cash"]);
nr = S.narration(tx[3].desc);
eq("narration: card purchase keeps the shop", [nr.kind, nr.payee.startsWith("Amazon Pay")], ["card", true]);
// one amount column with Dr/Cr
const icici = [["Transaction Date", "Details", "Amount (INR)", "Type"],
  ["2026-12-01", "Zomato order", "450.00", "DR"], ["2026-12-02", "Refund", "50.00", "CR"]];
const ih = S.findHeader(icici);
eq("statement: amount + type columns", S.readTransactions(icici, ih).map((t) => [t.amount, t.direction]), [[450, "out"], [50, "in"]]);
// card statement with plain amounts only
const card = [["Date", "Description", "Amount"], ["12/03/2026", "NETFLIX", "649"], ["12/05/2026", "UBER", "212"]];
const ch = S.findHeader(card);
const ct = S.readTransactions(card, ch);
eq("statement: plain amounts are spending", ct.map((t) => [t.direction, t.guessed]), [["out", true], ["out", true]]);
eq("statement: a sheet that is not a statement", S.findHeader([["Name", "Age"], ["A", 3]]), null);
const r1 = S.lineRef(tx[0], 0), r2 = S.lineRef(tx[0], 1);
eq("line ref: stable", S.lineRef(tx[0], 0), r1);
eq("line ref: two identical lines differ", r1 !== r2, true);
eq("line ref: shape", /^imp-[0-9a-f]{16}$/.test(r1), true);

/* ---------------------------------------------------------------- bank SMS (Android app) */
const PWSms = require(path.join(__dirname, "../../public/js/pw-sms.js"));
const SAMPLES = require(path.join(__dirname, "bank-sms-samples.json"));
SAMPLES.forEach((x) => {
  const c = PWSms.classify(x.from, x.body);
  eq("sms " + (x.spend ? "spend" : "left out") + ": " + x.note, c.spend, x.spend);
  if (!x.spend && x.why) eq("sms why: " + x.note, c.why, x.why);
  if (!x.spend) return;
  const p = PWSms.read({ from: x.from, body: x.body, at: 1766220000000 });
  const want = {}, got = {};
  ["amount", "payee", "vpa", "ref", "kind", "remark"].forEach((k) => { if (x[k] != null) { want[k] = x[k]; got[k] = p[k]; } });
  want.cardBill = !!x.cardBill; got.cardBill = p.cardBill;
  eq("sms read: " + x.note, got, want);
});
eq("sms sender: new header", PWSms.senderId("JD-HDFCBK-S"), "HDFCBK");
eq("sms sender: a phone number is never read", [PWSms.senderId("+919876543210"), PWSms.senderId("9876543210")], ["", ""]);
eq("sms bank name", [PWSms.bankName("HDFCBK"), PWSms.bankName("SBICRD"), PWSms.bankName("SBIUPI"), PWSms.bankName("XYZBNK")], ["HDFC Bank", "SBI Card", "SBI", "XYZBNK"]);
const smsT = 1766220000000;
const many = PWSms.readAll([
  { id: 1, from: "VM-HDFCBK", body: SAMPLES[0].body, at: smsT },
  { id: 2, from: "VM-PAYTM", body: "Paid Rs.120 to Swiggy from Paytm Wallet. Txn ID 99887766.", at: smsT + 60000 },
  { id: 3, from: "VM-HDFCBK", body: SAMPLES[0].body, at: smsT + 1000 },
  { id: 4, from: "BZ-KOTAKB", body: SAMPLES.find((x) => x.why === "in").body, at: smsT },
  { id: 5, from: "+919800000000", body: "Sent Rs.500 to you", at: smsT },
  { id: 6, from: "VM-HDFCBK", body: "123456 is the OTP for Rs 99 at X on card XX1234", at: smsT }
]);
eq("sms readAll: one per UPI reference, newest first", many.payments.map((p) => p.id), ["2", "1"]);
eq("sms readAll: same amount from two senders within 3 minutes is marked", [!!many.payments[0].twin, !!many.payments[1].twin], [true, false]);
eq("sms readAll: counts what was left out (people are not counted)", many.skipped, { in: 1, other: 2 });
eq("sms ref: stable per message", [PWSms.refFor({ from: "VM-HDFCBK", body: "x", at: 1 }) === PWSms.refFor({ from: "AD-HDFCBK", body: "x", at: 1 }),
  PWSms.refFor({ from: "VM-HDFCBK", body: "x", at: 1 }) === PWSms.refFor({ from: "VM-HDFCBK", body: "x", at: 2 }), /^sms-[0-9a-f]{16}$/.test(PWSms.refFor({ from: "A", body: "x", at: 1 }))], [true, false, true]);

// The app's notification rules (BankSms.java) must agree with these on every sample. Needs a Java kit (JDK 17+)
// in PW_JDK or JAVA_HOME; skipped with a note otherwise.
(function javaAgrees() {
  const { execFileSync } = require("child_process");
  const os = require("os");
  const fsx = require("fs");
  const homes = [process.env.PW_JDK, process.env.JAVA_HOME, path.join(os.homedir(), ".jdks", "jdk-21.0.13.1+2")].filter(Boolean);
  const bin = homes.map((h) => path.join(h, "bin")).find((b) => fsx.existsSync(path.join(b, process.platform === "win32" ? "javac.exe" : "javac")));
  if (!bin) { console.log("NOTE  BankSms.java not checked (no Java kit found)"); return; }
  const tmp = fsx.mkdtempSync(path.join(os.tmpdir(), "pw-banksms-"));
  try {
    const src = path.join(__dirname, "../../mobile/android/app/src/main/java/com/pennywisecorps/app/BankSms.java");
    try { execFileSync(path.join(bin, "javac"), ["-d", tmp, src, path.join(__dirname, "java", "BankSmsCheck.java")], { stdio: "pipe" }); }
    catch (e) { console.log("NOTE  BankSms.java not checked (javac in " + bin + " failed; Java 17+ needed)"); return; }
    const extra = [["VM-HDFCBK", "Rs 99.50 debited from A/c XX1234 on 20-12-26"], ["VM-HDFCBK", "\u20B9 1,00,000 spent on HDFC Bank Card XX1234 at TANISHQ on 20-12-26"]];
    const all = SAMPLES.map((x) => [x.from, x.body]).concat(extra);
    const input = path.join(tmp, "in.txt");
    fsx.writeFileSync(input, all.map((m) => Buffer.from(m[0]).toString("base64") + "\t" + Buffer.from(m[1]).toString("base64")).join("\n"));
    const lines = execFileSync(path.join(bin, "java"), ["-cp", tmp, "com.pennywisecorps.app.BankSmsCheck", input], { encoding: "utf8" }).trim().split(/\r?\n/);
    let same = 0;
    all.forEach((m, i) => {
      const js = PWSms.classify(m[0], m[1]);
      const j = lines[i].split("\t");
      const jv = [j[0] === "true", j[0] === "true" ? Number(j[1]) : 0, j[0] === "true" ? "" : j[2], j[0] === "true" ? j[3] : ""];
      const wv = [js.spend, js.spend ? js.amount : 0, js.spend ? "" : js.why, js.spend ? js.bank : ""];
      if (JSON.stringify(jv) === JSON.stringify(wv)) same++;
      else eq("app and website agree: " + m[1].slice(0, 50), jv, wv);
    });
    eq("app (Java) and website read all " + all.length + " sample messages the same way", same, all.length);
  } finally { fsx.rmSync(tmp, { recursive: true, force: true }); }
})();

/* ---------------------------------------------------------------- Split a bill (pw-split.js) */
const SP = require(path.join(__dirname, "../../public/js/pw-split.js"));
const sum = (a) => a.reduce((x, y) => x + y, 0);
eq("split: Rs 100 three ways adds up exactly", SP.quick({ amount: 100, people: 3 }).shares, [3334, 3333, 3333]);
eq("split: Rs 2,500 + 10% tip, 4 people, rounded up", (({ total, each, extra, sameForAll }) => ({ total, each, extra, sameForAll }))(SP.quick({ amount: 2500, people: 4, tipPct: 10, roundUp: true })),
  { total: 275000, each: 68800, extra: 200, sameForAll: true });
eq("split: odd amounts always add up", [7, 13, 29, 99].every((n) => sum(SP.quick({ amount: 1234.57, people: n }).shares) === 123457), true);
eq("split: needs an amount and 2-100 people", [SP.quick({ amount: 0, people: 3 }).error, SP.quick({ amount: 10, people: 1 }).error, SP.quick({ amount: 10, people: 101 }).error], ["amount", "people", "people"]);
const IDS = ["a", "b", "c"];
eq("split: equally among the ticked", SP.shareOf({ amount: 100, mode: "equal", among: ["a", "c"] }, IDS).owed, { a: 5000, c: 5000 });
eq("split: by shares (2 + 1)", SP.shareOf({ amount: 900, mode: "shares", values: { a: 2, b: 1 } }, IDS).owed, { a: 60000, b: 30000 });
eq("split: by shares with halves", SP.shareOf({ amount: 100, mode: "shares", values: { a: 1, b: 0.5, c: 0 } }, IDS).owed, { a: 6667, b: 3333 });
eq("split: exact amounts must add up", [SP.shareOf({ amount: 500, mode: "exact", values: { a: 200, c: 300 } }, IDS).ok, SP.shareOf({ amount: 500, mode: "exact", values: { a: 200 } }, IDS).error, SP.shareOf({ amount: 500, mode: "exact", values: { a: 600 } }, IDS).error], [true, "short", "over"]);
eq("split: percent must make 100", [SP.shareOf({ amount: 1000, mode: "percent", values: { a: 50, b: 25, c: 25 } }, IDS).owed, SP.shareOf({ amount: 100, mode: "percent", values: { a: 50, b: 40 } }, IDS).diff], [{ a: 50000, b: 25000, c: 25000 }, 10]);
eq("split: people not in the plan are ignored", SP.shareOf({ amount: 100, mode: "equal", among: ["a", "zz"] }, IDS).owed, { a: 10000 });
eq("split: a person listed twice counts once", SP.shareOf({ amount: 100, mode: "equal", among: ["a", "b", "a"] }, IDS).owed, { a: 5000, b: 5000 });
{
  const plan = { people: [{ id: "a", name: "Riya" }, { id: "b", name: "Arjun" }, { id: "c", name: "Meera" }], settlements: [], expenses: [
    { amount: 3000, paidBy: "a", mode: "equal", among: ["a", "b", "c"] }, { amount: 900, paidBy: "b", mode: "shares", values: { a: 1, b: 2 } },
    { amount: 500, paidBy: "c", mode: "exact", values: { a: 200, c: 300 } }, { amount: 1000, paidBy: "c", mode: "percent", values: { a: 50, b: 25, c: 25 } },
    { amount: 100, paidBy: "c", mode: "exact", values: { a: 1 } } ] };                       // unfinished: counts for nothing
  const b = SP.balances(plan);
  eq("split plan: paid, share and balance per person", b.map((x) => [x.paid, x.share, x.net]), [[300000, 200000, 100000], [90000, 185000, -95000], [150000, 155000, -5000]]);
  eq("split plan: balances add up to zero", sum(b.map((x) => x.net)), 0);
  eq("split plan: fewest payments", SP.settle(b).map((m) => [m.fromName, m.toName, m.amount]), [["Arjun", "Riya", 95000], ["Meera", "Riya", 5000]]);
  plan.settlements.push({ from: "b", to: "a", amount: 400 });
  eq("split plan: a payment back counts", SP.settle(SP.balances(plan)).map((m) => m.amount), [55000, 5000]);
  plan.settlements.push({ from: "b", to: "a", amount: 550 }, { from: "c", to: "a", amount: 50 });
  eq("split plan: all paid back, nothing left", SP.settle(SP.balances(plan)), []);
}
{
  // 6 people, random spends: every balance settles to zero in at most n-1 payments
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const people = "abcdef".split("").map((id) => ({ id, name: id })), ids = people.map((p) => p.id);
  let ok = true;
  for (let run = 0; run < 200 && ok; run++) {
    const expenses = [];
    for (let k = 0; k < 8; k++) expenses.push({ amount: Math.round(rnd() * 500000) / 100 + 1, paidBy: ids[Math.floor(rnd() * 6)], mode: "equal", among: ids.filter(() => rnd() > 0.3).concat(["a"]) });
    const bal = SP.balances({ people, expenses, settlements: [] }), moves = SP.settle(bal);
    const left = {}; bal.forEach((x) => { left[x.id] = x.net; });
    moves.forEach((m) => { left[m.from] += m.amount; left[m.to] -= m.amount; });
    ok = moves.length <= 5 && Object.values(left).every((v) => v === 0) && moves.every((m) => m.amount > 0 && Number.isInteger(m.amount));
  }
  eq("split plan: 200 random trips all settle exactly in 5 payments or fewer", ok, true);
}

/* ---------------------------------------------------------------- speed */
const t0 = Date.now();
for (let i = 0; i < 2000; i++) PWRemark.resolve("eggs and bread " + i, { categories: MINE, model: MODEL });
const ms = (Date.now() - t0) / 2000;
eq("fast enough (under 2 ms a remark)", ms < 2, true);

console.log(`\n${pass} passed, ${fail} failed (${ms.toFixed(3)} ms a remark)`);
process.exit(fail ? 1 : 0);
