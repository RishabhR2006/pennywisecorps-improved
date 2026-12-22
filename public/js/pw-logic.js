/* PennyWise: the arithmetic and reading behind the everyday features, with no page or network code, so it runs
   the same in the browser and in the tests (tools/tests/unit.js).

   parseQuick      "120 eggs" -> { amount: 120, remark: "eggs" }
   spokenText      what voice typing heard, made ready for parseQuick: "two hundred for lunch" -> "200 for lunch",
                   "1.5 lakh" -> "150000", Devanagari digits -> 0-9
   safeToSpend     what can still be spent today: money left this month, minus repeating payments still to come,
                   shared over the days left
   weekSummary     this week so far against a usual week by the same point (needs two weeks of history)
   settleUp        who should pay whom so a shared budget comes out even
   buildIcs        a calendar file (.ics) with reminders, for bills and repeating payments
   statement       reading bank statements: amounts, dates, the header row, rows -> transactions, UPI narrations
   findRepeats     repeating charges hidden in the spending (a subscription, rent, a gym): same payee, about the
                   same amount, about once a month, still going, and not yet a repeating payment
   categoryAlerts  categories that need a look this month (over, nearly used up early, running out at this pace)
   yearReview      a year in numbers: month totals from the saved month records (as Monthly review shows them),
                   the details (categories, places, biggest payment, days with no spending) from the entries */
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
  var LEAD_WORDS = { paid: 1, spent: 1, spend: 1, pay: 1, "for": 1, on: 1, at: 1, to: 1, rs: 1, "rs.": 1, rupees: 1, inr: 1, of: 1,
                     i: 1, "i've": 1, ive: 1, just: 1, the: 1, a: 1, an: 1 };
  // left at the end once the amount is taken out: "lunch for 300" -> "lunch", "taxi 500 rupees only" -> "taxi"
  var TAIL_WORDS = { "for": 1, on: 1, at: 1, to: 1, of: 1, rs: 1, "rs.": 1, rupee: 1, rupees: 1, inr: 1, only: 1, bucks: 1 };
  /* Hindi letters with a dot (ज़, ड़, फ़) can be typed as one character or as the letter plus the dot: compare words
     without the dot. */
  function wordKey(w) {
    var s = String(w).toLowerCase();
    if (s.normalize) s = s.normalize("NFC");
    return s.replace(/[\u093c\u200c\u200d]/g, "");
  }
  // the same in Hindi: "120 रुपये का दूध" -> "दूध", "दूध के लिए 120" -> "दूध"
  ("का की के लिए लिये में पर को रुपये रुपए रुपया रु रु. रू सिर्फ केवल दिए दिया").split(" ")
    .forEach(function (w) { LEAD_WORDS[wordKey(w)] = 1; TAIL_WORDS[wordKey(w)] = 1; });

  /* "250 pizza yesterday": the word sets the day and leaves the note. Not on the 1st, when yesterday is in a month
     that has closed. */
  var YESTERDAY = /(^|\s)(yesterday|\u0915\u0932)(?=$|[\s,.;:])/i;
  function parseQuick(text, now) {
    var s = String(text == null ? "" : text), day = 0;
    if (YESTERDAY.test(s) && (now || new Date()).getDate() > 1) {
      var without = s.replace(YESTERDAY, " ").trim();
      if (without) { s = without; day = 1; }
    }
    var r = readSpend(s);
    if (day && r.amount != null) r.daysAgo = day;
    return r;
  }
  function readSpend(text) {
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
    while (words.length > 1 && LEAD_WORDS[wordKey(words[0])]) words.shift();
    while (words.length > 1 && TAIL_WORDS[wordKey(words[words.length - 1].replace(/[,.;:\u0964]+$/, ""))]) words.pop();
    return words.join(" ").replace(/[\s,.;:\-]+$/, "").slice(0, 140);
  }

  /* ------------------------------------------------------------------ voice: spoken numbers */
  var UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  var TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  var SCALES = { hundred: 100, thousand: 1000, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
  var DEVANAGARI = "\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f";
  /* Hindi number words a speech service may write out ("एक सौ बीस" -> 120): 1-20, the tens and the big ones.
     Prices like "पच्चीस" (25) mostly come back as digits already. */
  var HI_NUM = {};
  ("एक=one दो=two तीन=three चार=four पांच=five पाँच=five छह=six छः=six सात=seven आठ=eight नौ=nine दस=ten " +
   "ग्यारह=eleven बारह=twelve तेरह=thirteen चौदह=fourteen पंद्रह=fifteen सोलह=sixteen सत्रह=seventeen अठारह=eighteen " +
   "उन्नीस=nineteen बीस=twenty तीस=thirty चालीस=forty पचास=fifty साठ=sixty सत्तर=seventy अस्सी=eighty नब्बे=ninety " +
   "सौ=hundred हजार=thousand लाख=lakh करोड=crore")
    .split(" ").forEach(function (p) { var i = p.indexOf("="); HI_NUM[wordKey(p.slice(0, i))] = p.slice(i + 1); });

  /* Speech services mostly write amounts as digits already; this covers the rest. Number words are read only when
     the text has no digits at all (so "one plus charger 999" keeps its words), and only in the order people say
     them: "twenty five" is 25, "fifteen hundred" 1500, "two lakh fifty thousand" 250000, and prices said in pairs
     the Indian way: "two fifty" is 250, "one twenty five" 125, "nine ninety nine" 999. "2 lakh" and "1.5 thousand"
     always become digits. */
  function spokenText(text) {
    var s = String(text == null ? "" : text).replace(/[\u0966-\u096f]/g, function (d) { return String(DEVANAGARI.indexOf(d)); });
    s = s.replace(/\s+/g, " ").trim();
    if (!s) return "";
    var words = !/\d/.test(s);
    var toks = s.replace(/\b([a-z]+)-([a-z]+)\b/gi, function (m, a, b) {
      return TENS[a.toLowerCase()] !== undefined && UNITS[b.toLowerCase()] !== undefined ? a + " " + b : m;
    }).split(" ");
    function kind(t, next) {
      var k = t.toLowerCase().replace(/[,.!?\u0964]+$/, "");
      if (HI_NUM[wordKey(k)] !== undefined) k = HI_NUM[wordKey(k)];
      if (/^\d+(?:\.\d+)?$/.test(k)) return { k: "num", v: parseFloat(k) };
      if (words && UNITS[k] !== undefined) return { k: UNITS[k] < 10 ? "unit" : "teen", v: UNITS[k] };
      if (words && TENS[k] !== undefined) return { k: "ten", v: TENS[k] };
      if (SCALES[k] !== undefined) return { k: "scale", v: SCALES[k] };
      if (words && (k === "a" || k === "an") && next && SCALES[next.toLowerCase().replace(/[,.!?]+$/, "")] !== undefined) return { k: "unit", v: 1 };
      if (k === "and") return { k: "and" };
      return null;
    }
    // which kind may follow which inside one number
    var NEXT = { start: { unit: 1, teen: 1, ten: 1, num: 1 }, unit: { scale: 1 }, teen: { scale: 1 }, num: { scale: 1 },
                 ten: { unit: 1, scale: 1 }, scale: { unit: 1, teen: 1, ten: 1, num: 1, scale: 1, and: 1 }, and: { unit: 1, teen: 1, ten: 1, num: 1 } };
    var out = [], i = 0;
    while (i < toks.length) {
      var run = [], last = "start", j = i, pair = false;
      while (j < toks.length) {
        var c = kind(toks[j], toks[j + 1]);
        if (!c) break;
        // "two fifty": a first word alone, then the tens (no "hundred" said); after it only "fifty five"-like words
        var startsPair = run.length === 1 && (last === "unit" || last === "teen") && (c.k === "ten" || c.k === "teen") && run[0].v > 0;
        if (startsPair) { pair = true; run.push(c); last = c.k; j++; continue; }
        if (!NEXT[last][c.k] || (pair && c.k !== "unit" && !(c.k === "scale" && c.v > 100))) break;   // "two fifty thousand"
        if (c.k === "scale" && last === "scale" && !(c.v > 100 && run[run.length - 1].v === 100)) break;   // "hundred thousand" only
        run.push(c); last = c.k; j++;
      }
      while (run.length && run[run.length - 1].k === "and") { run.pop(); j--; }
      var hasWord = run.some(function (c) { return c.k !== "num"; });
      if (!run.length || !hasWord || (run.length === 1 && run[0].k === "scale")) {
        out.push(toks[i]); i++; continue;
      }
      var total = 0, cur = 0;
      if (pair) { cur = run[0].v * 100; run = run.slice(1); }
      run.forEach(function (c) {
        if (c.k === "and") return;
        if (c.k === "scale") {
          if (c.v === 100) cur = (cur || 1) * 100;
          else { total += (cur || 1) * c.v; cur = 0; }
        } else cur += c.v;
      });
      var end = toks[j - 1].match(/[,.!?]+$/);
      out.push(String(round2(total + cur)) + (end ? end[0] : ""));
      i = j;
    }
    return out.join(" ");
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

  /* ------------------------------------------------------------------ category alerts mid-month */
  /* Which categories need a look (the Overview's "Heads-up" card and the phone's mid-month check).
     budgets: [{ id, category, amount, spent }]; repeats: [{ budget_id, category, amount, active }];
     payments this month (may be empty): [{ budget_id, client_ref }], to count everyday spends (not repeats);
     today: Date (local). Result, most pressing first:
       { id, category, level: "over" | "high" | "pace", amount, spent, used (share), left, over, daysLeft (today
         counts), perDay (to last the month), runOut (Date, "pace" only) }
     over: a rupee or more past the budget. high: 80% or more used while the month is 15 points less far along, with
     3 or more days left. pace: from the 8th, half or more used over 3 or more everyday spends, and at that rate it
     runs out 2 or more days before the month ends. A category that is mostly one bill (a repeating payment of half
     its budget or more, like rent) only gets "over", and one used exactly up (rent paid) gets nothing. */
  function categoryAlerts(budgets, repeats, payments, today) {
    today = today || new Date();
    var lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    var day = today.getDate(), daysLeft = lastDay - day + 1, passed = day / lastDay;
    var bill = {}, count = {};
    (repeats || []).forEach(function (r) {
      if (r.active === false) return;
      [r.budget_id, "c:" + String(r.category || "").trim().toLowerCase()].forEach(function (k) {
        if (k && k !== "c:") bill[k] = Math.max(bill[k] || 0, Number(r.amount) || 0);
      });
    });
    (payments || []).forEach(function (p) {
      if (!p || /^rep-/.test(p.client_ref || "")) return;
      count[p.budget_id] = (count[p.budget_id] || 0) + 1;
    });
    var out = [];
    (budgets || []).forEach(function (b) {
      if (!isSpendCategory(b.category)) return;
      var plan = round2(b.amount), spent = round2(b.spent);
      if (!(plan > 0) || !(spent > 0)) return;
      var used = spent / plan;
      var a = { id: b.id, category: b.category, level: "", amount: plan, spent: spent, used: used,
                left: round2(Math.max(plan - spent, 0)), over: round2(Math.max(spent - plan, 0)), daysLeft: daysLeft, perDay: 0, runOut: null };
      if (spent - plan >= 1) a.level = "over";
      else {
        var oneBill = Math.max(bill[b.id] || 0, bill["c:" + String(b.category).trim().toLowerCase()] || 0) >= plan * 0.5;
        if (oneBill || used >= 0.995) return;
        if (used >= 0.8 && used - passed >= 0.15 && daysLeft >= 3) a.level = "high";
        else if (day >= 8 && used >= 0.5 && (count[b.id] || 0) >= 3) {
          var runOutDay = Math.ceil(plan / (spent / day));       // the day of the month it would run out
          if (runOutDay <= lastDay - 2) { a.level = "pace"; a.runOut = new Date(today.getFullYear(), today.getMonth(), Math.max(runOutDay, day + 1)); }
        }
        if (!a.level) return;
        a.perDay = Math.floor(a.left / daysLeft * 100) / 100;
      }
      out.push(a);
    });
    var rank = { over: 0, high: 1, pace: 2 };
    out.sort(function (x, y) { return rank[x.level] - rank[y.level] || (x.level === "over" ? y.over - x.over : y.used - x.used) || String(x.category).localeCompare(String(y.category)); });
    return out;
  }
  /* The words for one alert. money(n) formats an amount, day(d) a date. */
  function alertText(a, money, day) {
    // today counts as a day left, here and everywhere on the Overview: that is how perDay shares the money
    var left = a.daysLeft <= 1 ? "on the last day of the month" : "with " + a.daysLeft + " days left";
    if (a.level === "over") return { title: a.category + " is " + money(a.over) + " over its budget", line: money(a.spent) + " spent of " + money(a.amount) + ", " + left + "." };
    if (a.level === "high") return { title: a.category + " is " + Math.floor(a.used * 100) + "% used " + left, line: money(a.left) + " left: about " + money(a.perDay) + " a day to make it last." };
    return { title: "At this pace, " + a.category + " runs out around " + day(a.runOut), line: money(a.spent) + " of " + money(a.amount) + " used. To make it last: about " + money(a.perDay) + " a day." };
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

  /* ---------------------------------------------------------------- repeating charges in the spending */
  var NAME_JUNK = /\b(?:pvt|private|ltd|limited|llp|inc|india|technologies|technology|services|solutions|payments?|online|digital|retail|the|mr|mrs|ms|shri|smt)\b/g;
  function normName(s) {
    return String(s || "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(NAME_JUNK, " ").replace(/\s+/g, " ").trim();
  }
  function groupKey(p) {
    var vpa = String(p.payee_vpa || "").trim().toLowerCase();
    if (vpa) return "v:" + vpa;
    var n = normName(p.payee_name);
    if (n.length >= 3) return "n:" + n;
    var r = normName(p.remark).split(" ").filter(function (w) { return w.length > 1; }).slice(0, 3).join(" ");
    return r.length >= 3 ? "r:" + r : "";
  }
  function dayGap(a, b) { return (b - a) / 86400000; }
  // the dates of one amount, oldest first: about a month apart (one month may be missing), nothing in between
  function monthly(dates) {
    if (dates.length < 2) return false;
    var one = 0, two = 0;
    for (var i = 1; i < dates.length; i++) {
      var g = dayGap(dates[i - 1], dates[i]);
      if (g >= 24 && g <= 38) one++;
      else if (g >= 52 && g <= 72) two++;
      else return false;
    }
    return one >= 1 && two <= 1;
  }
  function addMonth(d, day) {
    var y = d.getFullYear(), m = d.getMonth() + 1, last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, last));
  }
  function nameFor(p) {
    var n = String(p.payee_name || "").replace(/\s+/g, " ").trim();
    // a name written with care (JioHotstar, McDonald's) stays as it is; ALL CAPS or all small letters are tidied
    if (n && !/@/.test(n) && /[a-z]{2}/i.test(n)) return /[a-z]/.test(n) && /[A-Z]/.test(n) ? n.slice(0, 60) : titleCase(n);
    var r = String(p.remark || "").replace(/\s+/g, " ").trim();
    if (r && /[a-z]{2}/i.test(r)) return r.charAt(0).toUpperCase() + r.slice(1, 60);
    var v = String(p.payee_vpa || "").split("@")[0].replace(/[._-]+/g, " ").trim();
    return v ? titleCase(v) : "Repeating payment";
  }
  // already a repeating payment: the same UPI ID; or about the same amount and the same name, note or category
  function alreadyRepeat(s, repeats) {
    var n = normName(s.name), key = s.key.slice(2), note = s.note;
    return (repeats || []).some(function (r) {
      var rv = String(r.payee_vpa || "").trim().toLowerCase();
      if (rv && s.vpa && rv === s.vpa) return true;
      var ra = Number(r.amount), gap = Math.abs(ra - s.amount), big = Math.max(ra, s.amount);
      if (r.budget_id && s.budgetId && r.budget_id === s.budgetId && gap <= big * 0.03) return true;
      if (gap > big * 0.2) return false;
      var rn = normName(r.name), rr = normName(r.remark);
      var same = function (a, b) { return !!a && !!b && (a === b || (a.length >= 4 && b.indexOf(a) >= 0) || (b.length >= 4 && a.indexOf(b) >= 0)); };
      return same(rn, n) || same(rn, note) || same(rr, note) || same(rr, key) || same(rr, n);
    });
  }
  function findRepeats(payments, repeats, now, skip) {
    now = now || new Date();
    var no = {}; (skip || []).forEach(function (k) { no[k] = true; });
    var groups = {};
    (payments || []).forEach(function (p) {
      var ref = String(p.client_ref || ""), amt = round2(p.amount), at = new Date(p.paid_at);
      if (/^(rep|split)-/.test(ref) || !(amt > 0) || isNaN(at) || at > now) return;   // made by a repeat or a split
      var k = groupKey(p);
      if (!k || no[k]) return;
      (groups[k] = groups[k] || []).push({ p: p, amt: amt, at: at });
    });
    var out = [];
    Object.keys(groups).forEach(function (k) {
      var list = groups[k];
      if (list.length < 2) return;
      // the same amount, give or take 10% (a price rise, a tip), counts as one charge
      list.sort(function (a, b) { return a.amt - b.amt; });
      var clusters = [], cur = null;
      list.forEach(function (x) {
        if (cur && x.amt <= cur[0].amt * 1.1 + 1) cur.push(x);
        else clusters.push(cur = [x]);
      });
      var best = null;
      clusters.forEach(function (c) {
        if (c.length < 2) return;
        c.sort(function (a, b) { return a.at - b.at; });
        var latest = c[c.length - 1];
        if (dayGap(latest.at, now) > 45) return;                                       // stopped
        if (!monthly(c.map(function (x) { return x.at; }))) return;
        if (!best || c.length > best.length || (c.length === best.length && latest.amt > best[best.length - 1].amt)) best = c;
      });
      if (!best) return;
      var last = best[best.length - 1], day = last.at.getDate();
      var s = {
        key: k, name: nameFor(last.p), note: normName(last.p.remark), amount: last.amt, day: day, vpa: String(last.p.payee_vpa || "").trim().toLowerCase(),
        budgetId: last.p.budget_id || "", category: last.p.category || "", count: best.length, last: last.at,
        next: addMonth(last.at, day), amounts: best.map(function (x) { return x.amt; })
      };
      if (!alreadyRepeat(s, repeats)) out.push(s);
    });
    out.sort(function (a, b) { return b.amount - a.amount || a.name.localeCompare(b.name); });
    return out;
  }

  /* ------------------------------------------------------------------ year in review
     months:   saved month records { month_year: "YYYY-MM-01", total_expense, total_income, budget_variance } (the
               month in progress worked out live, like Monthly review does);
     payments: the year's entries { amount, category, remark, payee_name, paid_at, client_ref, method }.
     Income is not spending, and money put toward goals (Goal Savings) is counted apart. */
  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function yearReview(year, months, payments, today) {
    today = today || new Date();
    var y = Number(year), nowY = today.getFullYear(), nowM = today.getMonth();
    var list = [];
    for (var m = 0; m < 12; m++) {
      list.push({ m: m, name: MONTH_NAMES[m], spent: null, income: null, variance: null,
                  done: y < nowY || (y === nowY && m < nowM), now: y === nowY && m === nowM, future: y > nowY || (y === nowY && m > nowM) });
    }
    (months || []).forEach(function (r) {
      var k = String((r && r.month_year) || "").slice(0, 7).split("-");
      var i = Number(k[1]) - 1;
      if (Number(k[0]) !== y || !(i >= 0 && i < 12) || list[i].future) return;
      list[i].spent = round2(r.total_expense);
      list[i].income = r.total_income == null ? null : round2(r.total_income);
      list[i].variance = r.budget_variance == null ? null : round2(r.budget_variance);
    });
    var rec = list.filter(function (x) { return x.spent !== null; });
    var fin = rec.filter(function (x) { return x.done; });
    var spent = round2(rec.reduce(function (a, x) { return a + x.spent; }, 0));
    var withIncome = rec.filter(function (x) { return x.income > 0; });
    var income = round2(withIncome.reduce(function (a, x) { return a + x.income; }, 0));
    var kept = withIncome.length ? round2(withIncome.reduce(function (a, x) { return a + x.income - x.spent; }, 0)) : null;
    var judged = fin.filter(function (x) { return x.variance !== null && x.spent > 0; });
    var biggest = null, quietest = null;
    rec.forEach(function (x) { if (x.spent > 0 && (!biggest || x.spent > biggest.spent)) biggest = x; });
    fin.forEach(function (x) { if (x.spent > 0 && (!quietest || x.spent < quietest.spent)) quietest = x; });
    if (quietest && biggest && quietest.m === biggest.m) quietest = null;

    // the entries
    var start = new Date(y, 0, 1), end = new Date(y + 1, 0, 1);
    var spend = [], goals = 0, goalCount = 0;
    (payments || []).forEach(function (p) {
      var amt = Number(p && p.amount), at = new Date(p && p.paid_at);
      if (!(amt > 0) || isNaN(at) || at < start || at >= end) return;
      var cat = String(p.category || "").trim(), low = cat.toLowerCase();
      if (low === "income") return;
      if (low === "goal savings") { goals += amt; goalCount++; return; }
      spend.push({ amount: amt, category: cat || "Other", what: String(p.payee_name || p.remark || "").replace(/\s+/g, " ").trim(),
                   at: at, cash: /^cash-/.test(String(p.client_ref || "")), upi: p.method === "upi" });
    });
    var total = round2(spend.reduce(function (a, p) { return a + p.amount; }, 0));
    var cats = {};
    spend.forEach(function (p) { var c = cats[p.category] || (cats[p.category] = { category: p.category, amount: 0, count: 0 }); c.amount += p.amount; c.count++; });
    var byCategory = Object.keys(cats).map(function (k) { var c = cats[k]; return { category: c.category, amount: round2(c.amount), count: c.count, share: total ? c.amount / total : 0 }; })
      .sort(function (a, b) { return b.amount - a.amount || (a.category < b.category ? -1 : 1); });
    var places = {};
    spend.forEach(function (p) {
      if (!p.what) return;
      var k = p.what.toLowerCase(), e = places[k] || (places[k] = { what: p.what, amount: 0, count: 0 });
      e.amount += p.amount; e.count++;
    });
    var topPlaces = Object.keys(places).map(function (k) { return places[k]; }).filter(function (e) { return e.count >= 2; })
      .sort(function (a, b) { return b.count - a.count || b.amount - a.amount || (a.what < b.what ? -1 : 1); })
      .slice(0, 3).map(function (e) { return { what: e.what, count: e.count, amount: round2(e.amount) }; });
    var big = null;
    spend.forEach(function (p) { if (!big || p.amount > big.amount) big = p; });
    var wd = [0, 0, 0, 0, 0, 0, 0];
    spend.forEach(function (p) { wd[p.at.getDay()] += p.amount; });
    var busiest = spend.length ? wd.indexOf(Math.max.apply(null, wd)) : null;
    // days with no spending, counted from the first entry of the year to today (or the year's end)
    var noSpend = null, sinceFirst = null, first = null;
    if (spend.length) {
      first = spend.reduce(function (a, p) { return p.at < a ? p.at : a; }, spend[0].at);
      var from = new Date(first.getFullYear(), first.getMonth(), first.getDate());
      var last = y < nowY ? new Date(y, 11, 31) : new Date(nowY, nowM, today.getDate());
      var days = Math.round((Date.UTC(last.getFullYear(), last.getMonth(), last.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 864e5) + 1;
      var seen = {};
      spend.forEach(function (p) { seen[p.at.getFullYear() + "-" + p.at.getMonth() + "-" + p.at.getDate()] = 1; });
      if (days >= 7) { sinceFirst = days; noSpend = Math.max(0, days - Object.keys(seen).length); }
    }
    return {
      year: y, current: y === nowY, months: list,
      recorded: rec.length, finished: fin.length, spent: spent, income: income, kept: kept,
      average: rec.length ? round2(spent / rec.length) : 0,
      judged: judged.length, under: judged.filter(function (x) { return x.variance >= 0; }).length,
      biggestMonth: biggest ? { m: biggest.m, name: biggest.name, spent: biggest.spent, now: biggest.now } : null,
      quietestMonth: quietest ? { m: quietest.m, name: quietest.name, spent: quietest.spent } : null,
      entries: spend.length, entriesTotal: total, byCategory: byCategory, places: topPlaces,
      biggest: big ? { amount: round2(big.amount), what: big.what || big.category, category: big.category, at: big.at } : null,
      busiestDay: busiest === null ? null : DAY_NAMES[busiest],
      noSpendDays: noSpend, daysSinceFirst: sinceFirst, firstEntry: first,
      cash: spend.filter(function (p) { return p.cash; }).length, upi: spend.filter(function (p) { return p.upi; }).length,
      goals: round2(goals), goalCount: goalCount
    };
  }

  return {
    findRepeats: findRepeats, categoryAlerts: categoryAlerts, alertText: alertText,
    parseQuick: parseQuick, spokenText: spokenText, yearReview: yearReview, safeToSpend: safeToSpend, weekSummary: weekSummary, weekStart: weekStart,
    settleUp: settleUp, buildIcs: buildIcs, isSpendCategory: isSpendCategory, round2: round2,
    statement: {
      parseAmount: parseAmount, parseDate: parseDate, dateOrder: dateOrder, findHeader: findHeader,
      readTransactions: readTransactions, narration: narration, lineRef: lineRef, ymd: ymdDash
    }
  };
});
