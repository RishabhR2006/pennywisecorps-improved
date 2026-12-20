/* ==========================================================================
   PennyWise: reading bank SMS in the Android app.

   The app's native part (PennyWiseSmsPlugin.java) hands over only messages from senders with a name, like
   "JD-HDFCBK-S" (banks, cards, wallets), never from a phone number, and only ones that mention an amount. This
   file decides which of them are money going out (a UPI payment, a card spend, a cash withdrawal, an e-mandate)
   and reads the amount, who was paid, the reference and the time. OTPs, reminders ("will be debited", "is due"),
   payment requests, failed payments and money coming in are left out.

   Nothing here leaves the phone: the person checks the list and picks what to save.
   The app's "new bank payment" notification uses the same rules in Java (BankSms.java); tools/tests/unit.js
   runs both on the same sample messages.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PWSms = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX_AMOUNT = 100000000;

  /* ---------------------------------------------------------------- who sent it */
  // "JD-HDFCBK-S", "VM-HDFCBK", "HDFCBK" -> "HDFCBK". A phone number (no letters) gives "": never read.
  function senderId(from) {
    var s = String(from == null ? "" : from).trim().toUpperCase();
    if (!/[A-Z]/.test(s) || s.indexOf("@") >= 0 || s.length > 24) return "";
    var m = s.match(/^(?:[A-Z0-9]{2}-)?([A-Z0-9]{3,12})(?:-[A-Z])?$/);
    return m ? m[1] : s.replace(/[^A-Z0-9]/g, "").slice(0, 12);
  }

  var BANKS = [
    [/^(SBICRD|SBICARD|SBIPSG)/, "SBI Card"], [/^HDFC/, "HDFC Bank"], [/^ICICI/, "ICICI Bank"],
    [/^(SBI|CBSSBI|ATMSBI|SBMSMS|SBIINB|SBIUPI|SBYONO)/, "SBI"], [/^AXIS/, "Axis Bank"], [/^KOTAK/, "Kotak Bank"],
    [/^YESB/, "Yes Bank"], [/^IDFC/, "IDFC First Bank"], [/^INDUS/, "IndusInd Bank"], [/^PNB/, "PNB"],
    [/^BOB/, "Bank of Baroda"], [/^(CANBNK|CANARA)/, "Canara Bank"], [/^(UNIONB|UBOI)/, "Union Bank"],
    [/^IOB/, "Indian Overseas Bank"], [/^(BOIIND|BOISMS)/, "Bank of India"], [/^CENTBK/, "Central Bank"],
    [/^(PAYTMB|PYTMBK|PPBL)/, "Paytm Payments Bank"], [/^PAYTM/, "Paytm"], [/^AIRBNK/, "Airtel Payments Bank"],
    [/^FED/, "Federal Bank"], [/^RBL/, "RBL Bank"], [/^AUB/, "AU Bank"], [/^SCB/, "Standard Chartered"],
    [/^CITI/, "Citi"], [/^HSBC/, "HSBC"], [/^DBS/, "DBS Bank"], [/^IDBI/, "IDBI Bank"], [/^INDBNK/, "Indian Bank"],
    [/^UCO/, "UCO Bank"], [/^AMEX/, "Amex"], [/^ONECRD/, "OneCard"], [/^(PHONPE|PHNPE)/, "PhonePe"],
    [/^(AMZPAY|AMAZON)/, "Amazon Pay"], [/^(JUPITR|FIMONY|SLCEIT)/, "your bank"]
  ];
  function bankName(id) {
    for (var i = 0; i < BANKS.length; i++) if (BANKS[i][0].test(id)) return BANKS[i][1];
    return id;
  }

  /* ---------------------------------------------------------------- the rules */
  // "Rs.250", "Rs:250", "INR250", "₹ 250" all become "Rs 250"
  function norm(body) {
    return String(body == null ? "" : body).replace(/\u20B9/g, " Rs ")
      .replace(/\b(?:rs|inr)\s*[.:]?\s*(?=\d)/gi, "Rs ")
      .replace(/\s+/g, " ").trim();
  }
  var FAILED = /\b(?:failed|failure|declined|unsuccessful|not successful|not been successful|could not be (?:processed|completed)|was not processed|timed out)\b/i;
  var REQUEST = /\b(?:has|have) requested\b|\brequested (?:money|payment|rs)\b|\b(?:collect|payment|money) request\b|\brequest(?:ing)? (?:for )?rs\b/i;
  // things that have not happened yet ("will be debited on 22-12", "to be paid by")
  var LATER = /\b(?:will|shall|would|to|may|might|can|could)\s+(?:soon\s+)?be\s+(?:auto[- ]?)?(?:debited|deducted|charged|paid|sent|transferred|withdrawn|processed|presented|reversed|refunded|credited|collected)\b/gi;
  var OUT = /\b(?:debited|spent|withdrawn|sent|paid|transferred|purchased|deducted|charged)\b|\bdr\.?(?=\s+(?:from|to|a\/c|ac)\b)|\bdebit(?:ed)?\s+(?:of|for|by|with)\b/i;
  var IN = /\b(?:credited|received|deposited|refund(?:ed)?|reversed|reversal|cashback)\b|\bcr\.?(?=\s+(?:to|in|a\/c|ac)\b)/i;
  var STRONG = /\b(?:debited|spent|withdrawn)\b|\b(?:sent|paid|transferred)\s+rs\b/i;
  var OTP = /\b(?:otp|one[ -]?time[ -]?pass(?:word|code)|verification code|auth(?:entication)? code|secure code)\b/i;
  var OTP_CODE = /\b(?:otp|code|password|passcode)\b\D{0,30}\b\d{4,8}\b|\b\d{4,8}\b\D{0,30}\b(?:otp|one[ -]?time|verification code)\b/i;
  var ACCT = /\b(?:a\/?c|acct|account|card|upi|vpa|imps|neft|rtgs|ref(?:no)?|utr|txn|wallet)\b|[x*]{2,}\s?\d{2,6}\b/i;
  var CARD_BILL = /\b(?:credit\s*card|cc)\b[^.]{0,40}\b(?:bill|payment|dues?)\b|\b(?:bill\s*payment|payment)\b[^.]{0,30}\bcredit\s*card\b|\bcc\s*(?:bill|pymt|payment)\b|\/cred\b|\bto cred\b/i;

  // The first amount that is not a balance or a limit ("Avl Bal Rs 10,000").
  function amountOf(t) {
    var re = /\bRs (\d[\d,]*(?:\.\d{1,2})?)/g, m;
    while ((m = re.exec(t))) {
      var before = t.slice(Math.max(0, m.index - 30), m.index);
      if (/(?:bal(?:ance)?|limit|avl|avail(?:able)?|outstanding|due|o\/s)\W*(?:[a-z.]{0,10}\W*){0,2}$/i.test(before)) continue;
      return toAmount(m[1]);
    }
    m = t.match(/\b(?:debited|dr\.?)\s+(?:by|for|with|of)?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/i);   // SBI: "debited by 60.0"
    return m ? toAmount(m[1]) : null;
  }
  function toAmount(v) {
    var n = Number(String(v).replace(/,/g, ""));
    return isFinite(n) && n > 0 && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : null;
  }

  /* Is this message money going out? { spend: true, amount, bank } or { spend: false, why }.
     why: "person" (not a bank), "failed", "request", "otp", "in" (money coming in), "other". */
  function classify(from, body) {
    var id = senderId(from);
    if (!id) return { spend: false, why: "person" };
    var t = norm(body);
    if (FAILED.test(t)) return { spend: false, why: "failed" };
    if (REQUEST.test(t)) return { spend: false, why: "request" };
    var done = t.replace(LATER, " ");
    var o = done.search(OUT), i = done.search(IN);
    if (OTP.test(done) && OTP_CODE.test(done) && !STRONG.test(done)) return { spend: false, why: "otp" };
    if (o < 0) return { spend: false, why: i >= 0 ? "in" : "other" };
    if (i >= 0 && i < o) return { spend: false, why: "in" };
    if (/\b(?:refund(?:ed)?|reversed|reversal|cashback)\b/i.test(done) && !/\bdebited\b/i.test(done)) return { spend: false, why: "in" };
    if (!ACCT.test(done)) return { spend: false, why: "other" };
    var amount = amountOf(t);
    if (!amount) return { spend: false, why: "other" };
    return { spend: true, amount: amount, bank: bankName(id), sender: id, text: t };
  }

  /* ---------------------------------------------------------------- who was paid */
  var VPA_G = /[a-z0-9][a-z0-9._-]{0,255}@[a-z][a-z0-9.-]{1,63}/gi;
  var END = "(?=\\s*(?:Rs\\b|\\(|$)|\\s+(?:on|via|ref|refno|upi|using|from|at|for|thru|through|a\\/c|ac|txn|rs|inr|utr|not|dated|avl|bal|info|-)\\b|[.,;:])";
  var NOT_NAME = /^(?:your|you|the|a|an|account|a\/c|ac|vpa|bank|beneficiary|upi id|card|mobile|wallet|merchant|rs|inr|dispute|txn|transaction|more|any|queries|details|help|assistance|self|block)\b/i;
  var MONTH = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;

  function titleCase(s) {
    if (/[a-z]/.test(s)) return s;                                    // already mixed case: keep it
    return s.toLowerCase().replace(/(^|[\s.&'-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function tidyName(s) {
    s = String(s || "").replace(/\(upi id\)/gi, " ").replace(/[*_]+/g, " ").replace(/\s+/g, " ").replace(/^[\s.,;:'-]+|[\s.,;:'-]+$/g, "");
    if (!s || s.length < 2 || NOT_NAME.test(s) || MONTH.test(s) || !/[a-z]{2}/i.test(s) || /\d{5,}/.test(s)) return "";
    return titleCase(s.slice(0, 60));
  }

  function payeeOf(t) {
    var out = { payee: "", vpa: "", kind: "bank" };
    if (/\b(?:atm|cash withdrawal|cash wdl)\b/i.test(t) || (/\bwithdrawn\b/i.test(t) && !/\bupi\b/i.test(t))) {
      out.kind = "atm"; out.payee = "Cash withdrawal"; return out;
    }
    if (/\bcard\b/i.test(t) && !/\bupi\b/i.test(t)) out.kind = "card";
    else if (/\b(?:upi|vpa)\b/i.test(t) || /@[a-z]/i.test(t)) out.kind = "upi";

    // a UPI handle has no dot after the @ (x@okaxis); an email address does. "to x@icici." ends a sentence.
    var vpas = (t.match(VPA_G) || []).map(function (v) { return v.replace(/[.-]+$/, ""); })
      .filter(function (v) { return v.split("@")[1].indexOf(".") === -1; });
    if (vpas.length) out.vpa = vpas[0].toLowerCase();

    var blanked = t.replace(VPA_G, " (upi id) ");
    var tries = [
      // "UPI/P2M/434512341111/SWIGGY", "towards UPI/434512341111/Swiggy", "Info: UPI/DR/4345.../EGGS SHOP/YESB"
      /\b(?:UPI|IMPS|NEFT)[\/:-](?:[A-Z0-9]{2,4}[\/:-])?\d{6,16}[\/:-]([^\/]{2,60}?)(?=\/|\.\s|\.$|\s+(?:not|avl|bal|ref|on|-)\b|\s*$)/i,
      new RegExp("\\b(?:paid to|sent to|trf to|transferred to|transfer to|to)\\s+(?:vpa\\s+)?([A-Za-z][A-Za-z0-9 .&'-]{1,60}?)" + END, "i"),
      /[;,.]\s*([A-Za-z][A-Za-z0-9 .&'-]{1,60}?)\s+credited\b/i,
      /\bat\s+([A-Za-z][A-Za-z0-9 .&'*_@-]{1,50}?)(?=\s+on\b|\s+dated\b|\s+via\b|\s+using\b|\s+for\b|\s+txn\b|\s+ref\b|\s+avl\b|\s+bal\b|\s*\.\s|\s*\.?$|[,;:]|\s+-)/i,
      /\btowards\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?=\s+(?:via|on|using|ref|from|through|avl|bal)\b|[.,;]|$)/i,
      /\bfor\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?=\s+(?:via|on|using|ref|from|through|avl|bal)\b|[.,;]|$)/i
    ];
    for (var k = 0; k < tries.length && !out.payee; k++) {
      var m = blanked.match(tries[k]);
      if (m) out.payee = tidyName(m[1]);
    }
    // ICICI cards: "... on 20-Dec-26 on AMAZON. Avl Limit ..."
    if (!out.payee) {
      var on = /\bon\s+([A-Za-z][A-Za-z0-9 .&'*_-]{1,40}?)(?=\s*\.\s|\s*\.?$|[,;]|\s+avl\b|\s+bal\b|\s+-)/gi, mm;
      while (!out.payee && (mm = on.exec(blanked))) {
        if (!/\b(?:your|card|a\/c|account|bank|date|behalf)\b/i.test(mm[1])) out.payee = tidyName(mm[1]);
      }
    }
    return out;
  }

  function refOf(t) {
    var m = t.match(/\b(?:upi\s*ref(?:erence)?(?:\s*no)?|ref(?:erence)?(?:\s*(?:no|num(?:ber)?))?|refno|utr(?:\s*no)?|rrn|txn\s*(?:id|no)?|transaction\s*id)\W{0,3}(\d{9,16})\b/i) ||
            t.match(/\bUPI[:\/](?:[A-Z0-9]{2,4}\/)?(\d{12})\b/i) ||
            t.match(/\b(?:UPI|IMPS|NEFT)[\/:-](?:[A-Z0-9]{2,4}[\/:-])?(\d{6,16})[\/:-]/i);
    return m ? m[1] : "";
  }

  /* The note typed when paying, when the bank puts it in the message ("Remarks: rent dec", or the piece after the
     payee in "UPI/P2A/434512341111/Ramesh/rent dec"). Most bank SMS leave it out. */
  var BANK_CODE = /^(?:YESB|SBIN|HDFC|ICIC|UTIB|KKBK|PYTM|IDIB|PUNB|BARB|CNRB|UBIN|IOBA|BKID|CBIN|FDRL|RATN|AUBL|SCBL|CITI|HSBC|DBSS|IBKL|INDB|UCBA|AIRP|IDFB|JIOP|FINO|ESFB|USFB)$|^[A-Z]{4}0[A-Z0-9]{6}$/i;
  function remarkOf(t, payee) {
    var r = "", m = t.match(/\b(?:remarks?|note|narration|message|msg|purpose|info)\s*[:\-]\s*([^.;]{2,60})/i);
    if (m && !/^(?:UPI|IMPS|NEFT)\b/i.test(m[1].trim())) r = m[1].replace(/\s+(?:not you|avl|bal|ref|call|sms)\b.*$/i, "");
    if (!r) {
      var u = t.match(/\b(?:UPI|IMPS|NEFT)[\/:-](?:[A-Z0-9]{2,4}[\/:-])?\d{6,16}[\/:-][^\/]{2,60}[\/:-]([^\/]{2,50}?)(?=\/|\.\s|\.$|\s+(?:not|avl|bal|ref|on|-)\b|\s*$)/i);
      if (u && !BANK_CODE.test(u[1].trim()) && !/@|^\d+$|^(?:upi|na|payment|pay|paid via|sent using)$/i.test(u[1].trim())) r = u[1];
    }
    r = r.replace(/\s+/g, " ").trim();
    if (r && payee && r.toLowerCase() === payee.toLowerCase()) r = "";
    return r.slice(0, 50);
  }

  /* One message -> a payment, or null when it is not money going out.
     msg: { from, body, at (ms) }. Result: { amount, payee, vpa, remark, ref, upiRef, bank, sender, kind, cardBill, at (Date) } */
  function read(msg) {
    var c = classify(msg && msg.from, msg && msg.body);
    if (!c.spend) return null;
    var p = payeeOf(c.text);
    var ref = refOf(c.text);
    return {
      amount: c.amount, payee: p.payee, vpa: p.vpa, remark: remarkOf(c.text, p.payee), kind: p.kind, ref: ref, upiRef: /^\d{12}$/.test(ref) ? ref : "",
      bank: c.bank, sender: c.sender, cardBill: CARD_BILL.test(c.text),
      at: new Date(Number(msg.at) || Date.now())
    };
  }

  /* Many messages -> payments, newest first. The same payment told twice (the bank and a wallet, or two SMS with
     one UPI reference) is kept once; same amount within 3 minutes from two senders is marked .twin (the other). */
  function readAll(msgs) {
    var out = [], skipped = { in: 0, other: 0 }, byRef = {};
    (msgs || []).forEach(function (m) {
      var c = classify(m && m.from, m && m.body);
      if (!c.spend) { if (c.why === "in") skipped.in++; else if (c.why !== "person") skipped.other++; return; }
      var p = read(m);
      if (p.upiRef) {
        if (byRef[p.upiRef]) { skipped.other++; return; }
        byRef[p.upiRef] = true;
      }
      p.id = String(m.id == null ? "" : m.id);
      p.clientRef = refFor(m);
      p.body = c.text;                       // shown to the person in the list (title), never saved
      out.push(p);
    });
    out.sort(function (a, b) { return b.at - a.at; });
    out.forEach(function (p, i) {
      for (var j = i + 1; j < out.length; j++) {
        var q = out[j];
        if (p.at - q.at > 180000) break;
        if (q.amount === p.amount && q.sender !== p.sender && !q.twin) { p.twin = q; break; }
      }
    });
    return { payments: out, skipped: skipped };
  }

  /* A stable reference for a message, so reading it again never adds it twice (payments.client_ref). */
  function refFor(msg) {
    var key = [senderId(msg.from), Number(msg.at) || 0, norm(msg.body).toLowerCase()].join("|");
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (var i = 0; i < key.length; i++) {
      var c = key.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
    return "sms-" + ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + h2.toString(16)).slice(-8);
  }

  return { senderId: senderId, bankName: bankName, classify: classify, read: read, readAll: readAll, refFor: refFor, norm: norm };
});
