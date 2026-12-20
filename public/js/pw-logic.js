/* PennyWise: the arithmetic and reading behind the everyday features, with no page or network code, so it runs
   the same in the browser and in the tests (tools/tests/unit.js).

   parseQuick      "120 eggs" -> { amount: 120, remark: "eggs" }
   safeToSpend     what can still be spent today: money left this month, minus repeating payments still to come,
                   shared over the days left
   weekSummary     this week so far against a usual week by the same point (needs two weeks of history)
   settleUp        who should pay whom so a shared budget comes out even
   buildIcs        a calendar file (.ics) with reminders, for bills and repeating payments
   statement       reading bank statements: amounts, dates, the header row, rows -> transactions, UPI narrations */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PWLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function isSpendCategory(name) {
    var n = String(name || "").trim().toLowerCase();
    return n !== "income" && n !== "goal savings";
  }

  /* ------------------------------------------------------------------ quick add */
  var QUICK_NUM = /(?:(₹|rs\.?|inr|\$|€|£|usd|eur|gbp)\s?)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(\s?k(?![A-Za-z]))?(\s?(?:₹|rs\.?|inr|\/-|rupees?|bucks|dollars?|euros?|pounds?)(?![A-Za-z]))?/gi;
  var LEAD_WORDS = { paid: 1, spent: 1, spend: 1, pay: 1, "for": 1, on: 1, at: 1, to: 1, rs: 1, "rs.": 1, rupees: 1, inr: 1, of: 1 };

  function parseQuick(text) {
    var s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (!s) return { amount: null, remark: "" };
    var found = [], m;
    QUICK_NUM.lastIndex = 0;
    while ((m = QUICK_NUM.exec(s))) {
      var start = m.index, end = m.index + m[0].length;
      // "4g", "jio4", "2nd", "hours 5": a number or "rs" stuck to letters is part of a word, not an amount
      var before = start > 0 ? s.charAt(start - 1) : " ";
      var raw = m[2];
      var after = s.charAt(end);
      if (/[A-Za-z0-9.]/.test(before) || /[A-Za-z0-9]/.test(after)) { QUICK_NUM.lastIndex = m.index + 1; continue; }
      var value = parseFloat(raw.replace(/,/g, ""));
      if (m[3]) value *= 1000;
      if (!isFinite(value)) continue;
      found.push({ start: start, end: end, value: round2(value), marked: !!(m[1] || m[4]) });
    }
    if (!found.length) return { amount: null, remark: cleanRemark(s) };
    var pick = null;
    found.forEach(function (f) { if (!pick && f.marked) pick = f; });
    if (!pick) {
      var edges = found.filter(function (f) { return f.start === 0 || f.end === s.length; });
      if (edges.length) pick = edges.reduce(function (a, b) { return b.value > a.value ? b : a; });
      else pick = found[0];
    }
    var rest = (s.slice(0, pick.start) + " " + s.slice(pick.end)).replace(/\s+/g, " ").trim();
    var amount = pick.value > 0 && pick.value <= 100000000 ? pick.value : null;
    return { amount: amount, remark: cleanRemark(rest) };
  }

  function cleanRemark(s) {
    var words = String(s || "").replace(/^[\s,.;:\-]+|[\s,.;:\-]+$/g, "").split(" ").filter(Boolean);
    while (words.length > 1 && LEAD_WORDS[words[0].toLowerCase()]) words.shift();
    return words.join(" ").slice(0, 140);
  }

  /* ------------------------------------------------------------------ safe to spend today */
  /* budgets: [{ category, amount, spent }], repeats: [{ amount, category, active, last_month }],
     today: Date (local). Repeating payments not yet added this month count as already spoken for. */
  function monthKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }

  function safeToSpend(budgets, repeats, today) {
    today = today || new Date();
    var spend = (budgets || []).filter(function (b) { return isSpendCategory(b.category); });
    var planned = spend.reduce(function (s, b) { return s + (Number(b.amount) || 0); }, 0);
    var spent = spend.reduce(function (s, b) { return s + (Number(b.spent) || 0); }, 0);
    var cats = {};
    spend.forEach(function (b) { cats[String(b.category)] = true; });
    var cur = monthKey(today);
    var upcoming = (repeats || []).filter(function (r) {
      return r.active !== false && cats[String(r.category)] && (!r.last_month || String(r.last_month).slice(0, 10) < cur);
    });
    var upcomingSum = upcoming.reduce(function (s, r) { return s + (Number(r.amount) || 0); }, 0);
    var lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    var daysLeft = lastDay - today.getDate() + 1;             // today counts
    var left = round2(planned - spent);
    var free = round2(left - upcomingSum);
    return {
      planned: round2(planned), spent: round2(spent), left: left, upcoming: round2(upcomingSum),
      upcomingCount: upcoming.length, free: free, daysLeft: daysLeft,
      perDay: free > 0 ? Math.floor(free / daysLeft * 100) / 100 : 0,
      hasBudget: spend.length > 0 && planned > 0
    };
  }

  /* ------------------------------------------------------------------ this week against a usual week */
  /* payments: [{ amount, category, paid_at }]. Weeks start on Monday. "Usual" is the average of up to 8 earlier
     weeks, each counted only up to the same day and time as now, so a Wednesday is compared with Wednesdays. */
  function weekStart(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var dow = (x.getDay() + 6) % 7;                            // Monday 0 ... Sunday 6
    x.setDate(x.getDate() - dow);
    return x;
  }

  function weekSummary(payments, now) {
    now = now || new Date();
    var start = weekStart(now);
    var into = now - start;
    var list = (payments || []).map(function (p) {
      return { amount: Number(p.amount) || 0, category: String(p.category || "Other"), at: new Date(p.paid_at) };
    }).filter(function (p) { return p.amount > 0 && !isNaN(p.at) && isSpendCategory(p.category); });
    var thisWeek = { total: 0, byCat: {} };
    list.forEach(function (p) {
      if (p.at >= start && p.at <= now) {
        thisWeek.total += p.amount;
        thisWeek.byCat[p.category] = (thisWeek.byCat[p.category] || 0) + p.amount;
      }
    });
    var earliest = list.reduce(function (e, p) { return !e || p.at < e ? p.at : e; }, null);
    var weeks = 0;
    if (earliest) {
      // full weeks between the week of the first payment and this week (the first, partial week does not count
      // unless the first payment was on its Monday)
      var firstFull = weekStart(earliest);
      if (earliest - firstFull > 0) firstFull = new Date(firstFull.getFullYear(), firstFull.getMonth(), firstFull.getDate() + 7);
      weeks = Math.round((start - firstFull) / (7 * 86400000));
      weeks = Math.max(0, Math.min(8, weeks));
    }
    var usual = null;
    if (weeks >= 2) {
      usual = { total: 0, byCat: {} };
      for (var w = 1; w <= weeks; w++) {
        var ws = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7 * w);
        var we = new Date(ws.getTime() + into);
        list.forEach(function (p) {
          if (p.at >= ws && p.at <= we) {
            usual.total += p.amount / weeks;
            usual.byCat[p.category] = (usual.byCat[p.category] || 0) + p.amount / weeks;
          }
        });
      }
      usual.total = round2(usual.total);
      Object.keys(usual.byCat).forEach(function (k) { usual.byCat[k] = round2(usual.byCat[k]); });
    }
    thisWeek.total = round2(thisWeek.total);
    Object.keys(thisWeek.byCat).forEach(function (k) { thisWeek.byCat[k] = round2(thisWeek.byCat[k]); });
    var movers = [];
    if (usual) {
      var cats = {};
      Object.keys(thisWeek.byCat).concat(Object.keys(usual.byCat)).forEach(function (k) { cats[k] = true; });
      Object.keys(cats).forEach(function (k) {
        var a = thisWeek.byCat[k] || 0, u = usual.byCat[k] || 0, diff = round2(a - u);
        // worth saying: at least a fifth more or less than usual, and at least 5% of a usual week
        if (Math.abs(diff) >= Math.max(0.2 * u, 0.05 * Math.max(usual.total, 1)) && Math.abs(diff) >= 1) {
          movers.push({ category: k, diff: diff, now: round2(a), usual: round2(u) });
        }
      });
      movers.sort(function (x, y) { return Math.abs(y.diff) - Math.abs(x.diff); });
      var up = movers.filter(function (x) { return x.diff > 0; })[0], down = movers.filter(function (x) { return x.diff < 0; })[0];
      movers = [up, down].filter(Boolean);
    }
    return { start: start, thisWeek: thisWeek, usual: usual, weeks: weeks, movers: movers,
             diff: usual ? round2(thisWeek.total - usual.total) : null };
  }

  /* ------------------------------------------------------------------ settling a shared budget */
  /* members: [{ user_id, name, paid }]. Everyone owes an equal share; returns the fewest simple payments that
     even it out: [{ from, fromName, to, toName, amount }]. Differences under 1 (rounding) are ignored. */
  function settleUp(members) {
    var list = (members || []).filter(Boolean);
    if (list.length < 2) return [];
    var total = list.reduce(function (s, m) { return s + (Number(m.paid) || 0); }, 0);
    var share = total / list.length;
    var bal = list.map(function (m) { return { id: m.user_id, name: m.name, b: round2((Number(m.paid) || 0) - share) }; });
    var owes = bal.filter(function (x) { return x.b < -0.5; }).sort(function (a, b) { return a.b - b.b; });
    var gets = bal.filter(function (x) { return x.b > 0.5; }).sort(function (a, b) { return b.b - a.b; });
    var out = [], i = 0, j = 0;
    while (i < owes.length && j < gets.length) {
      var amt = round2(Math.min(-owes[i].b, gets[j].b));
      if (amt >= 1) out.push({ from: owes[i].id, fromName: owes[i].name, to: gets[j].id, toName: gets[j].name, amount: amt });
      owes[i].b = round2(owes[i].b + amt);
      gets[j].b = round2(gets[j].b - amt);
      if (owes[i].b > -0.5) i++;
      if (gets[j].b < 0.5) j++;
    }
    return out;
  }

  /* ------------------------------------------------------------------ calendar file */
  function icsText(s) {
    return String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  }
  function icsFold(line) {
    // lines longer than 75 bytes continue on the next line, which starts with a space
    var out = [], cur = "", bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      var code = line.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line.charAt(++i); }
      var b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join("\r\n ");
  }
  function ymd(d) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
  function utcStamp(d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }

  /* events: [{ uid, title, date: Date (first day), monthlyDay?: 1-31, notes? }]. Each event reminds the day before
     at 9 am and on the day at 9 am. Monthly ones repeat on that day; 29-31 fall on the last day in shorter months. */
  function buildIcs(events, now) {
    now = now || new Date();
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PennyWise//Reminders//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
             "X-WR-CALNAME:PennyWise reminders"];
    (events || []).forEach(function (e) {
      var d = e.date instanceof Date ? e.date : new Date(e.date);
      if (isNaN(d)) return;
      var end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      L.push("BEGIN:VEVENT");
      L.push("UID:" + icsText(e.uid) + "@pennywisecorps.pages.dev");
      L.push("DTSTAMP:" + utcStamp(now));
      L.push("DTSTART;VALUE=DATE:" + ymd(d));
      L.push("DTEND;VALUE=DATE:" + ymd(end));
      L.push("SUMMARY:" + icsText(e.title));
      if (e.notes) L.push("DESCRIPTION:" + icsText(e.notes));
      L.push("TRANSP:TRANSPARENT");
      if (e.monthlyDay) {
        var day = Math.max(1, Math.min(31, Math.round(e.monthlyDay)));
        if (day <= 28) L.push("RRULE:FREQ=MONTHLY;BYMONTHDAY=" + day);
        else {
          var days = []; for (var k = 28; k <= day; k++) days.push(k);
          L.push("RRULE:FREQ=MONTHLY;BYMONTHDAY=" + days.join(",") + ";BYSETPOS=-1");
        }
      }
      [["-PT15H", "Tomorrow: "], ["PT9H", "Today: "]].forEach(function (a) {
        L.push("BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:" + a[0], "DESCRIPTION:" + icsText(a[1] + e.title), "END:VALARM");
      });
      L.push("END:VEVENT");
    });
    L.push("END:VCALENDAR");
    return L.map(icsFold).join("\r\n") + "\r\n";
  }

  /* ------------------------------------------------------------------ bank statements */
  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

  /* "1,23,456.78", "(500)", "-500", "500.00 Dr", "Rs. 1,200 CR" -> { value: 500, sign: -1 | 1 | 0 } (0: no hint) */
  function parseAmount(v) {
    if (typeof v === "number") return isFinite(v) ? { value: Math.abs(round2(v)), sign: v < 0 ? -1 : v > 0 ? 1 : 0 } : null;
    var s = String(v == null ? "" : v).trim();
    if (!s) return null;
    var sign = 0;
    if (/\bdr\.?$|\bdebit$|\bd$/i.test(s)) sign = -1;
    else if (/\bcr\.?$|\bcredit$|\bc$/i.test(s)) sign = 1;
    if (/^\(.*\)$/.test(s)) sign = -1;
    var t = s.replace(/^(?:rs\.?|inr|₹|usd|\$|€|£)\s*/i, "").replace(/\s*(?:dr|cr|debit|credit|d|c)\.?$/i, "").replace(/[()\s]/g, "");
    if (/^-/.test(t)) sign = -1;
    else if (/^\+/.test(t)) sign = 1;
    t = t.replace(/^[-+]/, "").replace(/^(?:rs\.?|inr|₹|usd|\$|€|£)/i, "");
    if (!/^\d[\d,]*(\.\d+)?$/.test(t)) return null;
    var n = parseFloat(t.replace(/,/g, ""));
    if (!isFinite(n)) return null;
    return { value: round2(n), sign: sign };
  }

  /* Excel day numbers (45992) and JS dates are accepted too. order: "dmy" (default) or "mdy" for 03/04/2026. */
  function parseDate(v, order) {
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
    if (typeof v === "number") {
      if (v > 20000 && v < 80000) {                          // Excel serial day (1900 system)
        var base = new Date(Date.UTC(1899, 11, 30));
        var u = new Date(base.getTime() + Math.round(v) * 86400000);
        return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
      }
      return null;
    }
    var s = String(v == null ? "" : v).trim().replace(/\s+/g, " ");
    if (!s) return null;
    var m, y, mo, d;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
    else if ((m = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/., ]+(\d{2,4})(?:\s.*)?$/.exec(s))) {
      d = +m[1]; mo = MONTHS[m[2].toLowerCase().slice(0, m[2].toLowerCase() === "sept" ? 4 : 3)]; y = +m[3];
    }
    else if ((m = /^([A-Za-z]{3,9})[ .-]?(\d{1,2}),?[ .-]?(\d{2,4})(?:\s.*)?$/.exec(s))) {
      mo = MONTHS[m[1].toLowerCase().slice(0, 3)]; d = +m[2]; y = +m[3];
    }
    else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s.*)?$/.exec(s))) {
      var a = +m[1], b = +m[2];
      if (order === "mdy") { mo = a - 1; d = b; } else { d = a; mo = b - 1; }
      y = +m[3];
    }
    else return null;
    if (mo == null || isNaN(mo)) return null;
    if (y < 100) y += 2000;
    var out = new Date(y, mo, d);
    if (out.getFullYear() !== y || out.getMonth() !== mo || out.getDate() !== d) return null;
    if (y < 2000 || y > 2100) return null;
    return out;
  }

  /* Looks at all dates in a column and decides whether 03/04/2026 means 3 April (day first, India, UK) or March 4. */
  function dateOrder(values) {
    var dayFirst = 0, monthFirst = 0;
    (values || []).forEach(function (v) {
      var m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(String(v == null ? "" : v).trim());
      if (!m) return;
      if (+m[1] > 12) dayFirst++;
      if (+m[2] > 12) monthFirst++;
    });
    return monthFirst > dayFirst ? "mdy" : "dmy";
  }

  var HEAD = {
    date: /^(?:txn\.?|tran\.?|transaction|trans\.?|posting|post(?:ed)?|value|book(?:ing)?)?\s*date$|^date(?: of transaction)?$|^txn\.? date$/,
    valueDate: /^value\s*date$/,
    desc: /narration|description|particulars|details|remarks?$|^transaction$|merchant|^payee|^memo|^name$/,
    debit: /withdraw|^debit|debit amount|^dr\.?$|^dr amount|paid out|money out|^spent|outflow|withdrawal amt/,
    credit: /deposit|^credit|credit amount|^cr\.?$|^cr amount|paid in|money in|inflow|deposit amt/,
    amount: /^amount|^txn\.? amount|^transaction amount|^amt|amount \((?:inr|rs|₹)\)|^value$/,
    type: /^(?:dr\s*\/\s*cr|cr\s*\/\s*dr|type|debit\s*\/\s*credit|txn type|transaction type|d\/c|c\/d)$/,
    balance: /balance/,
    ref: /ref(?:erence)?\.?\s*(?:no|number)?|cheque|chq|utr|instrument/
  };

  function headCell(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().toLowerCase().replace(/[:*]$/, ""); }

  /* rows: string[][] (a sheet or a PDF's lines). Finds the header row and which column is which. */
  function findHeader(rows) {
    var best = null;
    for (var i = 0; i < Math.min((rows || []).length, 60); i++) {
      var r = rows[i] || [], cols = {}, score = 0;
      for (var c = 0; c < r.length; c++) {
        var h = headCell(r[c]);
        if (!h || h.length > 40) continue;
        if (cols.date == null && HEAD.date.test(h) && !HEAD.valueDate.test(h)) { cols.date = c; score += 2; }
        else if (cols.valueDate == null && HEAD.valueDate.test(h)) cols.valueDate = c;
        else if (cols.balance == null && HEAD.balance.test(h)) { cols.balance = c; score += 1; }
        else if (cols.debit == null && HEAD.debit.test(h)) { cols.debit = c; score += 2; }
        else if (cols.credit == null && HEAD.credit.test(h)) { cols.credit = c; score += 1; }
        else if (cols.type == null && HEAD.type.test(h)) { cols.type = c; score += 1; }
        else if (cols.amount == null && HEAD.amount.test(h)) { cols.amount = c; score += 2; }
        else if (cols.desc == null && HEAD.desc.test(h)) { cols.desc = c; score += 2; }
        else if (cols.ref == null && HEAD.ref.test(h)) { cols.ref = c; }
      }
      if (cols.date == null && cols.valueDate != null) { cols.date = cols.valueDate; score += 1; }
      var hasMoney = cols.debit != null || cols.amount != null;
      if (cols.date != null && hasMoney && score >= 5 && (!best || score > best.score)) best = { index: i, cols: cols, score: score };
    }
    return best;
  }

  /* rows + header -> [{ date, desc, amount, direction: "out" | "in" | "unknown", ref, balance }].
     Lines without a date but with text continue the narration of the line above (wrapped PDF lines). */
  function readTransactions(rows, header, opts) {
    opts = opts || {};
    var cols = header.cols, out = [];
    var body = rows.slice(header.index + 1);
    var order = opts.order || dateOrder(body.map(function (r) { return r[cols.date]; }));
    var prevBalance = null;
    body.forEach(function (r) {
      if (!r) return;
      var cell = function (k) { return cols[k] == null ? "" : r[cols[k]]; };
      var date = parseDate(cell("date"), order);
      var desc = String(cell("desc") == null ? "" : cell("desc")).replace(/\s+/g, " ").trim();
      if (!date) {
        // a wrapped narration line: no date, no amount, just more words
        var anyMoney = [cell("debit"), cell("credit"), cell("amount")].some(function (x) { var a = parseAmount(x); return a && a.value > 0; });
        if (desc && !anyMoney && out.length && !/opening|closing|total|balance b\/f|brought forward|carried forward/i.test(desc)) {
          out[out.length - 1].desc = (out[out.length - 1].desc + " " + desc).trim().slice(0, 400);
        }
        return;
      }
      if (/opening balance|closing balance|balance b\/f|brought forward/i.test(desc)) return;
      var amount = null, direction = "unknown";
      var dr = parseAmount(cell("debit")), cr = parseAmount(cell("credit"));
      if (cols.debit != null || cols.credit != null) {
        if (dr && dr.value > 0) { amount = dr.value; direction = "out"; }
        else if (cr && cr.value > 0) { amount = cr.value; direction = "in"; }
      }
      if (amount == null && cols.amount != null) {
        var a = parseAmount(cell("amount"));
        if (a && a.value > 0) {
          amount = a.value;
          var t = String(cell("type") || "").trim().toLowerCase();
          if (/^(dr|debit|d|withdrawal)\.?$/.test(t)) direction = "out";
          else if (/^(cr|credit|c|deposit)\.?$/.test(t)) direction = "in";
          else if (a.sign < 0) direction = "out";
          else if (a.sign > 0 && /^\+|cr\.?$|credit$/i.test(String(cell("amount")).trim())) direction = "in";
        }
      }
      if (amount == null) return;
      var bal = parseAmount(cell("balance"));
      if (direction === "unknown" && bal && prevBalance != null) {
        var diff = round2(bal.value * (bal.sign < 0 ? -1 : 1) - prevBalance);
        if (Math.abs(Math.abs(diff) - amount) < 0.01) direction = diff < 0 ? "out" : "in";
      }
      if (bal) prevBalance = bal.value * (bal.sign < 0 ? -1 : 1);
      out.push({ date: date, desc: desc, amount: amount, direction: direction,
                 ref: String(cell("ref") == null ? "" : cell("ref")).trim(), balance: bal ? bal.value : null });
    });
    // A single amount column with no signs at all: card statements list spending as plain amounts.
    var unknown = out.filter(function (x) { return x.direction === "unknown"; }).length;
    var signed = out.length - unknown;
    if (unknown && !signed) out.forEach(function (x) { x.direction = "out"; x.guessed = true; });
    else out.forEach(function (x) { if (x.direction === "unknown") { x.direction = "out"; x.guessed = true; } });
    return out;
  }

  /* What a narration says: UPI ID, the 12-digit UPI reference, who was paid and the note, when it can tell.
     "UPI/DR/434598760000/RAVI KUMAR/YESB/ravi@ybl/eggs", "UPI-SWIGGY-swiggy@icici-ICIC0000001-434512345678-food",
     "UPI/434598760000/eggs/ravi@okicici/HDFC Bank", "POS 4321XXXX AMAZON PAY IN", "ATM WDL ..." */
  var BANKS = /^(?:sbi|sbin|hdfc|hdfc bank|icici|icici bank|icic|axis|axis bank|utib|yes|yesb|yes bank|kotak|kkbk|pnb|punb|bob|barb|canara|cnrb|union|ubin|idfc|idfb|indusind|indb|federal|fdrl|paytm|pytm|airtel|airp|fino|au bank|aubl|rbl|ratn|bank|citi|citibank|hsbc|sc|scbl|dbs|dbss|equitas|esfb|ujjivan)$/i;
  var SKIP = /^(?:upi|dr|cr|p2a|p2m|pay|payment|collect|ref|refno|null|na|n\/a|to|from|by|transfer|upiintent|upi intent|imps|neft|rtgs|ach|nach|ecs)$/i;

  function narration(desc) {
    var s = String(desc == null ? "" : desc).replace(/\s+/g, " ").trim();
    var res = { kind: "other", payee: "", vpa: "", upiRef: "", remark: "" };
    if (!s) return res;
    // Banks separate the pieces with "/" (SBI, ICICI, Axis), "|" or "-" (HDFC); a UPI ID can itself hold a "-",
    // so the separator is picked per line.
    var parts = s.split(/[\/|]/.test(s) ? /\s*[\/|]\s*/ : /\s*-\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    var VPA = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9.]{1,64}$/i;
    parts.forEach(function (p) { if (!res.vpa && VPA.test(p) && !/\.(com|in|org|net|co)$/i.test(p)) res.vpa = p.toLowerCase(); });
    if (!res.vpa) {
      var loose = /(?:^|[\s:])([a-z0-9._]{2,256}@[a-z][a-z0-9]{1,63})(?![a-z0-9@.])/i.exec(s);
      if (loose) res.vpa = loose[1].toLowerCase();
    }
    var isUpi = /\bupi\b/i.test(s) || !!res.vpa;
    if (isUpi) {
      res.kind = "upi";
      var words = [];
      parts.forEach(function (p) {
        if (/^\d{12}$/.test(p) && !res.upiRef) { res.upiRef = p; return; }
        if (/^\d+$/.test(p)) return;
        if (p.indexOf("@") >= 0) return;
        if (/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(p)) return;          // IFSC code
        if (SKIP.test(p) || BANKS.test(p)) return;
        if (/^(?:to|tran|transfer)\b/i.test(p) && p.split(" ").length <= 2) return;
        if (!/[a-z]/i.test(p)) return;
        words.push(p);
      });
      var ref12 = /\b(\d{12})\b/.exec(s);
      if (!res.upiRef && ref12) res.upiRef = ref12[1];
      if (words.length) res.payee = titleCase(words[0]);
      if (words.length > 1) res.remark = words[words.length - 1];
      if (res.remark && res.payee && res.remark.toLowerCase() === res.payee.toLowerCase()) res.remark = "";
      if (/^(?:upi|payment from phonepe|paid via|sent using|na)$/i.test(res.remark)) res.remark = "";
      return res;
    }
    if (/\b(?:atm|cash wdl|atw|nwd|cash withdrawal)\b/i.test(s)) { res.kind = "atm"; res.payee = "Cash withdrawal"; res.remark = "cash"; return res; }
    if (/\b(?:neft|rtgs|imps)\b/i.test(s)) res.kind = "transfer";
    else if (/\b(?:pos|ecom|card|vps|ips|mps)\b/i.test(s)) res.kind = "card";
    // Keep the words: drop references, long numbers, card masks and the payment-type labels.
    var cleaned = s.replace(/\b(?:pos|ecom|vps|ips|mps|neft|rtgs|imps|ach|nach|ecs|txn|ref|no|dr|cr|inr|card|debit|credit|purchase|ib|mb|bil|billpay|onl)\b\.?/gi, " ")
      .replace(/\b[x*]*\d[\dx*]{3,}\b/gi, " ").replace(/[\/|:#*_]+/g, " ").replace(/\s+/g, " ").trim();
    res.payee = titleCase(cleaned.split(" ").slice(0, 4).join(" "));
    res.remark = cleaned.toLowerCase().slice(0, 60);
    return res;
  }

  function titleCase(s) {
    return String(s || "").toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }).slice(0, 60);
  }

  /* A short fingerprint for a statement line, the same every time the same file is read. Two identical lines on the
     same day (two coffees) get different fingerprints through n, their count so far. */
  function lineRef(t, n) {
    var key = [t.date ? ymdDash(t.date) : "", round2(t.amount).toFixed(2), String(t.desc || "").toLowerCase().replace(/\s+/g, " "), t.ref || "", n || 0].join("|");
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (var i = 0; i < key.length; i++) {
      var c = key.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
    return "imp-" + ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + h2.toString(16)).slice(-8);
  }
  function ymdDash(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  return {
    parseQuick: parseQuick, safeToSpend: safeToSpend, weekSummary: weekSummary, weekStart: weekStart,
    settleUp: settleUp, buildIcs: buildIcs, isSpendCategory: isSpendCategory, round2: round2,
    statement: {
      parseAmount: parseAmount, parseDate: parseDate, dateOrder: dateOrder, findHeader: findHeader,
      readTransactions: readTransactions, narration: narration, lineRef: lineRef, ymd: ymdDash
    }
  };
});
