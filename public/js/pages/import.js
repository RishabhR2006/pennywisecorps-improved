/* import.html: add spending from a bank or card statement (CSV, Excel, PDF), read on this device, or (Android app)
   from the bank SMS on the phone (js/pw-sms.js decides which messages are payments; PennyWiseSmsPlugin.java reads
   them, only from banks, never from people).
   The file never leaves the browser: it is turned into lines here (js/pw-logic.js reads dates, amounts, columns and
   UPI narrations), each line gets a category from the remark model, and only the lines the person keeps are sent,
   through pw_import_payments (this month: into the budget; earlier months: history only; already there: skipped).
   Excel is read with SheetJS and PDF with Mozilla's pdf.js, both in /vendor and loaded only when needed. */
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  "use strict";
  var L = window.PWLogic, S = L.statement;
  var MAX_BYTES = 10 * 1024 * 1024;
  var state = { user: null, budgets: [], rules: { remark: {}, payee: {} }, lines: [], credits: 0, file: null, pdfData: null,
                source: "", smsSkipped: null, smsHidden: 0, bills: [], cashOk: false };
  /* Cash taken out at an ATM is not spending: with the cash wallet (21 Dec 2026 database update) such a line goes to
     cash in hand (a cash_moves "in" row with the line's ref, so it is added once). What is paid with that cash is
     spending, added with "Paid in cash" on. Without the update, an ATM line is spending as before. */
  var CASH = "__cash";
  function isCash(l) { return l.budgetId === CASH; }
  function setCash(l) { l.budgetId = CASH; l.category = "Cash in hand"; l.sure = true; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n) { return PW.money(n, Number(n) % 1 ? 2 : 0); }
  function fmtTime(d) { return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).replace(/\s?(am|pm)$/i, function (m) { return " " + m.trim().toLowerCase(); }); }
  function fmtDate(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); }
  function monthNo(d) { return d.getFullYear() * 12 + d.getMonth(); }
  function spendBudgets() { return state.budgets.filter(function (b) { return L.isSpendCategory(b.category); }); }

  function step(n) {
    [1, 2, 3].forEach(function (i) {
      var li = $("step" + i);
      li.classList.toggle("is-on", i === n);
      li.classList.toggle("is-done", i < n);
      if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }
  function say(text, kind) {
    var m = $("pickMsg");
    m.className = "form-message" + (text ? " notice " + (kind === "bad" ? "is-danger" : kind === "warn" ? "is-warn" : "is-good") : "");
    m.textContent = text || "";
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }

  /* ---------------------------------------------------------------- reading files */
  function readCsv(text) {
    text = String(text || "").replace(/^\uFEFF/, "");
    var sample = text.split(/\r?\n/).slice(0, 30).join("\n");
    var delims = [",", ";", "\t", "|"], best = ",", bestN = -1;
    delims.forEach(function (d) {
      var n = sample.split("\n").map(function (l) { return l.split(d).length - 1; }).filter(function (c) { return c > 0; }).length;
      if (n > bestN) { bestN = n; best = d; }
    });
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (q) {
        if (ch === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell.trim() === "") { q = true; cell = ""; }
      else if (ch === best) { row.push(cell.trim()); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell.trim()); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell.trim() !== "" || row.length) { row.push(cell.trim()); rows.push(row); }
    return rows;
  }

  function readExcel(buf) {
    var go = window.XLSX ? Promise.resolve() : loadScript("vendor/sheetjs/xlsx.full.min.js");
    return go.then(function () {
      var wb = window.XLSX.read(new Uint8Array(buf), { type: "array", cellDates: true, dense: true, WTF: false });
      var tables = wb.SheetNames.map(function (n) {
        return window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "", blankrows: false });
      });
      // the sheet that looks like a statement
      for (var i = 0; i < tables.length; i++) if (S.findHeader(tables[i])) return tables[i];
      return tables[0] || [];
    });
  }

  var pdfLib = null;
  function readPdf(buf, password) {
    var go = pdfLib ? Promise.resolve(pdfLib) : import(new URL("vendor/pdfjs/pdf.min.js", location.href).href).then(function (m) {
      m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.js", location.href).href;
      pdfLib = m;
      return m;
    });
    var task = null;
    return go.then(function (lib) {
      // pdf.js takes the bytes over; keep our own copy for a retry with a password
      task = lib.getDocument({ data: new Uint8Array(buf.slice(0)), password: password || undefined, isEvalSupported: false,
                                   disableFontFace: true, useSystemFonts: false, enableXfa: false, stopAtErrors: false });
      return task.promise;
    }).then(function (pdf) {
      var pages = [];
      for (var p = 1; p <= Math.min(pdf.numPages, 80); p++) pages.push(p);
      return pages.reduce(function (acc, p) {
        return acc.then(function (all) {
          return pdf.getPage(p).then(function (page) { return page.getTextContent(); }).then(function (tc) {
            all.push(tc.items.filter(function (it) { return it.str && it.str.trim(); }).map(function (it) {
              return { s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8 };
            }));
            return all;
          });
        });
      }, Promise.resolve([])).then(function (all) { task.destroy(); return pdfRows(all); });
    }, function (err) {
      if (task) task.destroy();
      throw err;
    });
  }

  /* PDF text comes as pieces with positions. Pieces at the same height make a line; the header line says where each
     column is; every later piece goes to the column it sits under. */
  function linesOf(items) {
    var sorted = items.slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    sorted.forEach(function (it) {
      var line = lines.length ? lines[lines.length - 1] : null;
      if (line && Math.abs(line.y - it.y) <= Math.max(2, it.h * 0.45)) line.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    });
    lines.forEach(function (l) { l.items.sort(function (a, b) { return a.x - b.x; }); });
    return lines;
  }
  function cellsOf(line) {
    var cells = [];
    line.items.forEach(function (it) {
      var last = cells[cells.length - 1];
      if (last && it.x - (last.x1) < Math.max(3, it.h * 0.6)) { last.s += (it.x - last.x1 > 0.8 ? " " : "") + it.s; last.x1 = it.x + it.w; }
      else cells.push({ s: it.s, x0: it.x, x1: it.x + it.w });
    });
    return cells;
  }
  function pdfRows(pages) {
    var all = [];
    pages.forEach(function (items) { linesOf(items).forEach(function (l) { all.push(cellsOf(l)); }); });
    var asText = all.map(function (cells) { return cells.map(function (c) { return c.s; }); });
    var head = S.findHeader(asText);
    if (!head) return asText;                                  // no header found: let the reader say so
    var cols = all[head.index];
    var headKey = asText[head.index].join("|").toLowerCase();
    var out = [asText[head.index]];
    for (var i = head.index + 1; i < all.length; i++) {
      if (asText[i].join("|").toLowerCase() === headKey) continue;   // the header again on the next page
      var row = cols.map(function () { return ""; });
      all[i].forEach(function (c) {
        var best = -1, bestScore = -Infinity;
        cols.forEach(function (h, k) {
          var overlap = Math.min(c.x1, h.x1 + 6) - Math.max(c.x0, h.x0 - 6);
          var dist = Math.abs((c.x0 + c.x1) / 2 - (h.x0 + h.x1) / 2);
          var score = overlap > 0 ? 1000 + overlap : -dist;
          if (score > bestScore) { bestScore = score; best = k; }
        });
        row[best] = row[best] ? row[best] + " " + c.s : c.s;
      });
      out.push(row);
    }
    return out;
  }

  /* ---------------------------------------------------------------- from rows to lines */
  function buildLines(rows) {
    var head = S.findHeader(rows);
    if (!head) return null;
    var tx = S.readTransactions(rows, head);
    var seen = {}, out = [], credits = 0, now = new Date();
    tx.forEach(function (t) {
      var key = [S.ymd(t.date), t.amount, t.desc, t.ref].join("|");
      var n = seen[key] = (seen[key] || 0) + 1;
      if (t.direction === "in") { credits++; return; }
      var nr = S.narration(t.desc);
      var upiRef = nr.upiRef || (/^\d{12}$/.test(String(t.ref).replace(/^0+(?=\d{12}$)/, "")) ? String(t.ref).replace(/^0+(?=\d{12}$)/, "") : "");
      var noon = new Date(t.date.getFullYear(), t.date.getMonth(), t.date.getDate(), 12);
      var paidAt = noon > now ? new Date(now.getTime() - 60000) : noon;
      out.push({
        ref: S.lineRef(t, n - 1), date: t.date, paidAt: paidAt, amount: t.amount, desc: t.desc, guessed: !!t.guessed,
        payee: nr.payee, vpa: nr.vpa, upiRef: upiRef, remark: (nr.remark || nr.payee || t.desc || "").slice(0, 140), kind: nr.kind || "",
        budgetId: "", category: "", sure: false, picked: false, include: true, note: "", noteKind: ""
      });
    });
    state.credits = credits;
    return out;
  }
  function guessLine(l) {
    if (l.picked) return;
    if (l.kind === "atm" && state.cashOk) { setCash(l); if (!l.held) l.include = true; return; }
    var cats = spendBudgets(), names = cats.map(function (b) { return b.category; });
    var text = [l.remark, l.payee].filter(Boolean).join(" ");
    var res = window.PWRemark && names.length && text ? PWRemark.resolve(text, { categories: names, rules: state.rules, payee: l.vpa, model: window.PW_REMARK_MODEL }) : null;
    var row = res && res.category ? cats.filter(function (b) { return b.category === res.category; })[0] : null;
    // A bank message has no note most of the time: PennyWise asks rather than guesses (a sure match, like a
    // payee chosen before or "Swiggy", is still filled in).
    if (l.sms && !(res && res.sure)) row = null;
    l.budgetId = row ? row.id : ""; l.category = row ? row.category : ""; l.sure = !!(res && res.sure && row);
    if (!row) l.include = false;
    else if (l.sms && !l.held) l.include = true;
  }
  function guessAll() { state.lines.forEach(guessLine); }
  /* Lines that are already in PennyWise. Sure: the same line imported before, or the same UPI reference. Likely: the
     same amount within a day and a word in common (the note or payee), e.g. "Swiggy" typed in by hand. Same amount
     within a day with nothing in common is only pointed out, and stays ticked. */
  var COMMON = { upi: 1, pay: 1, paid: 1, payment: 1, the: 1, and: 1, for: 1, from: 1, ltd: 1, india: 1, bank: 1, transfer: 1, imps: 1, neft: 1, rtgs: 1, pvt: 1, private: 1, limited: 1, com: 1, okaxis: 1, okhdfc: 1, oksbi: 1, okicici: 1, ybl: 1, paytm: 1 };
  function words(text) {
    var out = {};
    String(text || "").toLowerCase().split(/[^a-z]+/).forEach(function (w) { if (w.length >= 3 && !COMMON[w]) out[w] = 1; });
    return out;
  }
  function overlap(a, b) { for (var k in a) if (b[k]) return true; return false; }
  function markDuplicates(existing, cashIn) {
    var used = {}, sureHit = {}, usedCash = {};
    cashIn = cashIn || [];
    var thisMonth = monthNo(new Date());
    // First the sure matches for every line (the same line or message, the same UPI reference), so a "looks like"
    // match for one line can never take the payment that another line surely is.
    state.lines.forEach(function (l, k) {
      for (var i = 0; i < existing.length; i++) {
        var p = existing[i];
        if (used[p.id]) continue;
        if (p.client_ref === l.ref || (l.upiRef && p.upi_ref && p.upi_ref === l.upiRef)) { used[p.id] = true; sureHit[k] = p; break; }
      }
    });
    state.lines.forEach(function (l, k) {
      l.note = ""; l.noteKind = ""; l.dupe = false; l.sureDupe = false; l.held = false;
      if (isCash(l) && !sureHit[k]) { cashNote(l); return; }
      var hit = sureHit[k] || null, sure = !!hit, maybe = null;
      var mine = words([l.payee, l.remark, l.vpa, l.desc].join(" "));
      for (var j = 0; j < existing.length && !hit; j++) {
        var q = existing[j];
        if (used[q.id] || Math.abs(Number(q.amount) - l.amount) > 0.005) continue;
        if (Math.abs(new Date(q.paid_at) - l.paidAt) > 36 * 3600000) continue;
        if (l.upiRef && q.upi_ref) continue;                       // both have UPI references, and they differ
        // a bank SMS has the exact time: the same amount within 45 minutes is the payment already added
        if (l.exact && Math.abs(new Date(q.paid_at) - l.paidAt) <= 45 * 60000) hit = q;
        else if (overlap(mine, words([q.remark, q.payee_name, q.payee_vpa, q.category].join(" ")))) hit = q;
        else if (!maybe) maybe = q;
      }
      var what = function (x) { return money(x.amount) + (x.remark ? " \u201c" + x.remark + "\u201d" : "") + " on " + fmtDate(new Date(x.paid_at)); };
      if (hit) {
        used[hit.id] = true;
        l.include = false; l.dupe = true; l.sureDupe = sure; l.noteKind = "is-dupe";
        l.note = (sure ? "Already in PennyWise: " : "Looks like what you added: ") + what(hit);
      } else if (l.twin) {
        l.include = false; l.held = true; l.noteKind = "is-maybe";
        l.note = "Probably the same payment as the " + l.twin.bank + " message at " + fmtTime(l.twin.at) + ". Tick it if it was not.";
      } else if (l.cardBill) {
        l.include = false; l.held = true; l.noteKind = "is-maybe";
        l.note = "Looks like a credit card bill. Card spends are counted when they happen, so this is left out. Tick it to add it anyway.";
      } else if (maybe) {
        l.noteKind = "is-maybe";
        l.note = "Same amount as " + what(maybe) + ". Untick it if that was this payment.";
      } else if (monthNo(l.date) < thisMonth) {
        l.noteKind = "is-history"; l.note = "Earlier month: saved to history, this month's budget does not change";
      }
      if (!l.note && !l.budgetId) { l.noteKind = "is-bad"; l.note = l.sms ? "What was it for? Pick a category to add it" : "Pick a category to include it"; }
    });
    function cashNote(l) {
      var same = null, maybe = null;
      for (var i = 0; i < cashIn.length; i++) {
        var m = cashIn[i];
        if (usedCash[m.id]) continue;
        if (m.client_ref && m.client_ref === l.ref) { same = m; break; }
        if (!maybe && Math.abs(Number(m.amount) - l.amount) <= 0.005 && Math.abs(new Date(m.moved_at) - l.paidAt) <= 36 * 3600000) maybe = m;
      }
      if (same) {
        usedCash[same.id] = true;
        l.include = false; l.dupe = true; l.sureDupe = true; l.noteKind = "is-dupe";
        l.note = "Already in your cash in hand: " + money(same.amount) + " on " + fmtDate(new Date(same.moved_at));
      } else if (l.twin) {
        l.include = false; l.held = true; l.noteKind = "is-maybe";
        l.note = "Probably the same withdrawal as the " + l.twin.bank + " message at " + fmtTime(l.twin.at) + ". Tick it if it was not.";
      } else if (maybe) {
        // the same amount added by hand within a day and a half is almost surely this withdrawal
        usedCash[maybe.id] = true;
        l.include = false; l.held = true; l.noteKind = "is-maybe";
        l.note = "Looks like the cash you added on " + fmtDate(new Date(maybe.moved_at)) + ", so it is left out. Tick it if this was another withdrawal.";
      } else {
        l.noteKind = "is-cash"; l.note = "Cash taken out: it goes to cash in hand, not spending";
      }
    }
  }

  /* ---------------------------------------------------------------- the review table */
  function render() {
    var cats = spendBudgets();
    var opts = '<option value="">Pick a category</option>' + cats.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.category) + "</option>"; }).join("");
    var cashOpt = '<option value="' + CASH + '">Cash in hand</option>';
    $("lineRows").innerHTML = state.lines.map(function (l, i) {
      return '<tr class="' + (l.include ? "" : "is-skip") + (l.dupe ? " is-dupe" : "") + '" data-i="' + i + '">' +
        '<td><input type="checkbox" class="line-box" ' + (l.include ? "checked " : "") + 'aria-label="Include ' + esc(l.payee || l.remark || "this line") + ", " + esc(money(l.amount)) + '"></td>' +
        "<td>" + esc(fmtDate(l.date)) + "</td>" +
        (l.sms
          ? '<td class="desc"><span title="' + esc(l.desc) + '">' + esc(l.payee || l.vpa || "Payment from " + l.bank) + "</span>" +
            "<small>" + esc(l.bank) + " \u00b7 " + "<span class=\"line-date\">" + esc(fmtDate(l.date)) + ", </span>" + esc(fmtTime(l.date)) + "</small>" +
            '<label class="sr-only" for="note' + i + '">What was it for</label><input type="text" class="line-note" id="note' + i + '" maxlength="50" autocomplete="off" enterkeyhint="done" placeholder="What was it for?" value="' + esc(l.remark) + '">'
          : '<td class="desc"><span title="' + esc(l.desc) + '">' + esc(l.payee || l.remark || l.desc) + "</span>" +
            '<small class="line-date">' + esc(fmtDate(l.date)) + "</small>" +
            (l.remark && l.remark !== l.payee ? "<small>" + esc(l.remark) + "</small>" : "")) +
        '<small class="import-note ' + l.noteKind + '"' + (l.note ? "" : " hidden") + ">" + esc(l.note) + "</small></td>" +
        '<td><label class="sr-only" for="cat' + i + '">Category</label><select id="cat' + i + '" class="line-cat' + (l.budgetId && !l.sure && !l.picked ? " is-unsure" : "") + '">' + (l.kind === "atm" && state.cashOk ? cashOpt : "") + opts + "</select></td>" +
        '<td class="amt num">' + esc(money(l.amount)) + "</td></tr>";
    }).join("");
    state.lines.forEach(function (l, i) { var s = $("cat" + i); if (s) s.value = l.budgetId; });
    count();
  }
  function count() {
    var picked = state.lines.filter(function (l) { return l.include && l.budgetId; });
    var spend = picked.filter(function (l) { return !isCash(l); }), cash = picked.filter(isCash);
    var total = spend.reduce(function (s, l) { return s + l.amount; }, 0);
    var cashTotal = cash.reduce(function (s, l) { return s + l.amount; }, 0);
    var thisMonth = monthNo(new Date());
    var now = spend.filter(function (l) { return monthNo(l.date) === thisMonth; }).length;
    $("importCount").innerHTML = picked.length
      ? "<strong>" + picked.length + (picked.length === 1 ? " line" : " lines") + "</strong>" + (spend.length ? ", " + esc(money(total)) : "") +
        (now ? " \u00b7 " + now + " into this month" : "") + (spend.length - now ? " \u00b7 " + (spend.length - now) + " to history" : "") +
        (cash.length ? " \u00b7 " + esc(money(cashTotal)) + " to cash in hand" : "")
      : "Nothing chosen yet";
    $("importBtn").disabled = !picked.length;
    var all = $("allBox"), can = state.lines.filter(function (l) { return l.budgetId; });
    all.checked = can.length > 0 && can.every(function (l) { return l.include; });
    all.indeterminate = !all.checked && picked.length > 0;
  }
  $("lineRows").addEventListener("change", function (e) {
    var tr = e.target.closest("tr"); if (!tr) return;
    var l = state.lines[+tr.dataset.i];
    if (e.target.classList.contains("line-box")) {
      if (e.target.checked && !l.budgetId) { e.target.checked = false; PW.toastWarning("Pick a category for that line first."); tr.querySelector("select").focus(); return; }
      l.include = e.target.checked;
    } else if (e.target.classList.contains("line-cat")) {
      var b = e.target.value === CASH ? { id: CASH, category: "Cash in hand" } : state.budgets.filter(function (x) { return x.id === e.target.value; })[0];
      l.budgetId = b ? b.id : ""; l.category = b ? b.category : ""; l.picked = true; l.sure = true;
      e.target.classList.remove("is-unsure");
      if (b && !l.dupe) l.include = true;
      if (!b) l.include = false;
      tr.querySelector(".line-box").checked = l.include;
      var note = tr.querySelector(".import-note.is-bad");
      if (note && b) note.hidden = true;
    }
    tr.classList.toggle("is-skip", !l.include);
    count();
  });
  var noteTimer = null;
  $("lineRows").addEventListener("input", function (e) {
    if (!e.target.classList.contains("line-note")) return;
    var tr = e.target.closest("tr"), l = state.lines[+tr.dataset.i];
    l.remark = e.target.value.replace(/\s+/g, " ").trim().slice(0, 50);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () {
      if (l.picked || l.dupe || l.held) return;
      var had = l.budgetId;
      guessLine(l);
      var sel = tr.querySelector("select");
      sel.value = l.budgetId; sel.classList.toggle("is-unsure", false);
      tr.querySelector(".line-box").checked = l.include;
      tr.classList.toggle("is-skip", !l.include);
      var note = tr.querySelector(".import-note");
      if (l.budgetId && note.classList.contains("is-bad")) { note.hidden = true; }
      else if (!l.budgetId) { note.className = "import-note is-bad"; note.textContent = "What was it for? Pick a category to add it"; note.hidden = false; }
      if (had !== l.budgetId) count();
    }, 250);
  });
  $("allBox").addEventListener("change", function () {
    var on = this.checked;
    state.lines.forEach(function (l) { if (l.budgetId) l.include = on; });
    render();
  });

  /* ---------------------------------------------------------------- choosing a file */
  function reset() {
    state.lines = []; state.file = null; state.pdfData = null;
    $("reviewCard").hidden = true; $("doneCard").hidden = true; $("pickCard").hidden = false;
    $("smsCard").hidden = !state.smsOn; smsSay("");
    $("billsCard").hidden = true; state.bills = [];
    state.source = ""; state.smsHidden = 0; state.smsSkipped = null;
    $("pdfPassForm").hidden = true; $("pdfPass").value = "";
    $("fileInput").value = "";
    $("dropTitle").textContent = "Drop the file here, or tap to choose it";
    say("");
    step(1);
  }
  function busy(on, text) {
    $("dropZone").classList.toggle("is-busy", on);
    $("dropZone").setAttribute("aria-busy", on ? "true" : "false");
    if (text) $("dropTitle").textContent = text;
  }
  function take(file) {
    if (!file) return;
    say("");
    $("pdfPassForm").hidden = true;
    if (file.size > MAX_BYTES) { say("That file is over 10 MB. Download a shorter period, like one or two months.", "bad"); return; }
    var name = file.name.toLowerCase();
    var kind = /\.pdf$/.test(name) || file.type === "application/pdf" ? "pdf" : /\.(xlsx?|xlsm|ods)$/.test(name) ? "excel" : /\.(csv|txt|tsv)$/.test(name) || /^text\//.test(file.type) ? "csv" : "";
    if (!kind) { say("PennyWise reads CSV, Excel (.xls, .xlsx) and PDF statements. That file is none of those.", "bad"); return; }
    state.file = file;
    busy(true, "Reading " + file.name + "\u2026");
    var reading = kind === "csv" ? file.text().then(readCsv)
      : file.arrayBuffer().then(function (buf) {
          if (kind === "excel") return readExcel(buf);
          state.pdfData = buf;
          return readPdf(buf);
        });
    reading.then(gotRows, failed);
  }
  function failed(err) {
    busy(false, state.file ? state.file.name : "Drop the file here, or tap to choose it");
    if (err && err.name === "PasswordException") {
      $("pdfPassForm").hidden = false;
      $("pdfPass-error").textContent = err.code === 2 ? "That password did not open it. Try again." : "";
      $("pdfPass").setAttribute("aria-invalid", err.code === 2 ? "true" : "false");
      setTimeout(function () { $("pdfPass").focus(); }, 30);
      return;
    }
    var msg = String((err && err.message) || "");
    if (/Could not load|import|module|Failed to fetch/i.test(msg)) say("Could not load the file reader. Check your connection and try again.", "bad");
    else if (/Invalid PDF|InvalidPDF|corrupt/i.test(msg) || (err && err.name === "InvalidPDFException")) say("That PDF could not be read. Try downloading the statement again, or as Excel or CSV.", "bad");
    else say("That file could not be read: " + (msg || "unknown problem") + ". Excel or CSV from your bank usually works best.", "bad");
  }
  $("pdfPassForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var pass = $("pdfPass").value;
    if (!pass || !state.pdfData) return;
    PW.setLoading($("pdfPassBtn"), true);
    busy(true, "Opening " + state.file.name + "\u2026");
    readPdf(state.pdfData, pass).then(function (rows) { PW.setLoading($("pdfPassBtn"), false); $("pdfPass").value = ""; $("pdfPassForm").hidden = true; gotRows(rows); },
      function (err) { PW.setLoading($("pdfPassBtn"), false); failed(err); });
  });

  function gotRows(rows) {
    var lines = buildLines(rows || []);
    busy(false, state.file.name);
    if (!lines) {
      say("PennyWise could not find the list of transactions in that file (it looks for columns like Date, Narration and Withdrawal). " +
          "If it is a scanned PDF, download it from net banking as Excel or CSV instead.", "bad");
      return;
    }
    if (!lines.length) { say("No spending found in that statement" + (state.credits ? " (only money coming in)." : "."), "warn"); return; }
    state.source = "file";
    review(lines);
  }

  /* Both ways in (a statement, bank messages) end here: categories, duplicates, then the list to check. */
  function review(lines) {
    var sms = state.source === "sms";
    state.lines = lines.sort(function (a, b) { return b.date - a.date; });
    guessAll();
    var from = new Date(Math.min.apply(null, lines.map(function (l) { return l.paidAt; })) - 2 * 86400000).toISOString();
    var to = new Date(Math.max.apply(null, lines.map(function (l) { return l.paidAt; })) + 2 * 86400000).toISOString();
    var atm = lines.some(function (l) { return l.kind === "atm"; });
    Promise.all([
      supabase.from("payments").select("id, client_ref, upi_ref, amount, remark, payee_name, payee_vpa, category, paid_at").gte("paid_at", from).lte("paid_at", to).limit(5000)
        .then(function (res) { return res.error ? [] : res.data || []; }, function () { return []; }),
      atm ? supabase.from("cash_moves").select("id, client_ref, amount, moved_at").eq("kind", "in").gte("moved_at", from).lte("moved_at", to).limit(2000)
        .then(function (res) { return res.error ? null : res.data || []; }, function () { return null; }) : Promise.resolve(null)
    ]).then(function (got) {
        var existing = got[0];
        state.cashOk = got[1] !== null;
        if (state.cashOk) guessAll();
        markDuplicates(existing, got[1]);
        if (sms) {
          // payments already saved (same message, or same UPI reference) are not shown again
          var all = state.lines.length;
          state.lines = state.lines.filter(function (l) { return !l.sureDupe; });
          state.smsHidden = all - state.lines.length;
          lines = state.lines;
          if (!lines.length) {
            PW.setLoading($("smsRead"), false);
            smsSay(state.smsHidden === 1 ? "The payment in your bank messages is already in PennyWise." : "All " + state.smsHidden + " payments in your bank messages are already in PennyWise.", "good");
            return;
          }
        }
        var first = lines[lines.length - 1].date, last = lines[0].date;
        $("reviewSub").textContent = sms
          ? lines.length + (lines.length === 1 ? " payment" : " payments") + " in your bank messages" + (+first === +last || fmtDate(first) === fmtDate(last) ? " on " + fmtDate(first) : " from " + fmtDate(first) + " to " + fmtDate(last)) + ". Say what each was for, or pick a category."
          : lines.length + (lines.length === 1 ? " line" : " lines") + " of spending from " + fmtDate(first) + " to " + fmtDate(last) + " in " + state.file.name + ".";
        var dupes = lines.filter(function (l) { return l.dupe; }).length;
        var noCat = lines.filter(function (l) { return !l.budgetId; }).length;
        var guessed = lines.some(function (l) { return l.guessed; });
        var sk = state.smsSkipped || { in: 0, other: 0 };
        $("importSummary").innerHTML = sms
          ? (state.smsHidden ? "<span><strong>" + state.smsHidden + "</strong> already in PennyWise, not shown</span>" : "") +
            (dupes ? "<span><strong>" + dupes + "</strong> look like ones you added, left out</span>" : "") +
            (noCat ? "<span><strong>" + noCat + "</strong> need a category</span>" : "") +
            (sk.in ? "<span><strong>" + sk.in + "</strong> " + (sk.in === 1 ? "message" : "messages") + " about money coming in, left out</span>" : "") +
            (sk.other ? "<span><strong>" + sk.other + "</strong> other bank " + (sk.other === 1 ? "message" : "messages") + " (OTPs, reminders, offers, failed payments) left out</span>" : "")
          : (dupes ? "<span><strong>" + dupes + "</strong> already in PennyWise, left out</span>" : "") +
            (noCat ? "<span><strong>" + noCat + "</strong> need a category</span>" : "") +
            (state.credits ? "<span><strong>" + state.credits + "</strong> lines of money coming in (salary, refunds) are not spending, so they are left out</span>" : "") +
            (guessed ? "<span>The file did not say which lines were money out, so every line is treated as spending. Untick any that are not.</span>" : "");
        $("lineRows").closest("table").querySelector("caption").textContent = sms ? "Payments found in your bank messages" : "Lines found in the statement";
        $("startOver").lastChild.textContent = sms ? "Start over" : "Another file";
        $("importBtn").innerHTML = '<i class="fas fa-' + (sms ? "check" : "file-import") + '" aria-hidden="true"></i>' + (sms ? "Add to spending" : "Import");
        render();
        PW.setLoading($("smsRead"), false);
        $("smsCard").hidden = true;
        $("pickCard").hidden = true;
        $("reviewCard").hidden = false;
        step(2);
        $("reviewTitle").setAttribute("tabindex", "-1");
        $("reviewTitle").focus();
      });
  }

  /* ---------------------------------------------------------------- importing */
  $("importBtn").addEventListener("click", async function () {
    var btn = this;
    if (btn.classList.contains("is-loading")) return;
    var chosen = state.lines.filter(function (l) { return l.include && l.budgetId; });
    if (!chosen.length) return;
    if (navigator.onLine === false) { PW.toastWarning("You are offline. Import once you are back online; your choices stay here."); return; }
    var picked = chosen.filter(function (l) { return !isCash(l); }), cashLines = chosen.filter(isCash);
    var result = { added: 0, history: 0, duplicate: 0, error: [], cash: 0, cashAmount: 0, cashThere: 0 };
    PW.setLoading(btn, true);
    var label = btn.querySelector(".btn-busy");
    for (var i = 0; i < picked.length; i += 200) {
      if (label) label.lastChild.textContent = "Importing " + Math.min(i + 200, picked.length) + " of " + picked.length;
      var batch = picked.slice(i, i + 200).map(function (l) {
        return { ref: l.ref, budget: l.budgetId, amount: l.amount, remark: (l.remark || (l.sms ? l.payee : "") || l.category).slice(0, 140), payee_name: l.payee || null,
                 payee_vpa: l.vpa || null, upi_ref: l.upiRef || null, paid_at: l.paidAt.toISOString() };
      });
      var res;
      try { res = await supabase.rpc("pw_import_payments", { p_rows: batch }); }
      catch (e) { res = { error: { message: "You seem to be offline" } }; }
      if (res.error) {
        PW.setLoading(btn, false);
        if (/pw_import_payments|schema cache|function/i.test(res.error.message || "")) { $("dbNotice").hidden = false; PW.toastError("Importing needs the latest database update."); }
        else PW.toastError("Stopped after " + (result.added + result.history) + " lines: " + res.error.message + ". Import again to finish; nothing is added twice.");
        return;
      }
      (res.data || []).forEach(function (r) {
        if (r.status === "added") result.added++;
        else if (r.status === "history") result.history++;
        else if (r.status === "duplicate") result.duplicate++;
        else result.error.push(r.message || "not added");
      });
    }
    if (cashLines.length) {
      var rows = cashLines.map(function (l) {
        var what = l.remark && !/^cash( withdrawal)?$/i.test(l.remark) && l.remark !== l.payee ? l.remark : "ATM";
        return { kind: "in", amount: l.amount, client_ref: l.ref, moved_at: l.paidAt.toISOString(),
                 note: (what + (l.bank ? ", " + l.bank : "")).slice(0, 60) };
      });
      var cr;
      try { cr = await supabase.from("cash_moves").upsert(rows, { onConflict: "user_id,client_ref", ignoreDuplicates: true }).select("id, amount"); }
      catch (e) { cr = { error: { message: "You seem to be offline" } }; }
      if (cr.error) result.error.push("cash in hand: " + (cr.error.message || "not added"));
      else {
        result.cash = (cr.data || []).length;
        result.cashAmount = (cr.data || []).reduce(function (s, m) { return s + Number(m.amount); }, 0);
        result.cashThere = rows.length - result.cash;
        try { localStorage.setItem("pw_cash_on_" + state.user.id, "1"); } catch (e) { /* storage off */ }
        window.dispatchEvent(new CustomEvent("pw:cash"));
      }
    }
    PW.setLoading(btn, false);
    // learn the categories that were changed by hand (a few, so one import does not flood the rules)
    var learned = 0;
    picked.forEach(function (l) {
      if (!l.picked || learned >= 25) return;
      var key = PWRemark.key(l.remark || (l.sms ? l.payee : "") || "");
      if (key) { learned++; PWPay.saveRule(supabase, "remark", key, l.category); }
      if (l.vpa) PWPay.saveRule(supabase, "payee", PWRemark.payeeKey(l.vpa), l.category);
    });
    var bits = [];
    if (result.added) bits.push(result.added + " added to this month's spending");
    if (result.history) bits.push(result.history + " saved to history (earlier months)");
    if (result.duplicate) bits.push(result.duplicate + " were already there");
    if (result.cash) bits.push(money(Math.round(result.cashAmount * 100) / 100) + " of cash taken out added to your cash in hand");
    if (result.cashThere) bits.push(result.cashThere + (result.cashThere === 1 ? " cash withdrawal was" : " cash withdrawals were") + " already in your cash in hand");
    if (result.error.length) bits.push(result.error.length + " could not be added (" + result.error.slice(0, 2).join("; ") + ")");
    var n = result.added + result.history, unit = state.source === "sms" ? (n === 1 ? " payment" : " payments") : (n === 1 ? " line" : " lines");
    $("doneTitle").textContent = n ? (state.source === "sms" ? "Added " : "Imported ") + n + unit : result.cash ? "Added to cash in hand" : "Nothing new to add";
    $("doneText").textContent = bits.length ? bits.join(", ") + "." : "Nothing was chosen.";
    $("reviewCard").hidden = true;
    $("doneCard").hidden = false;
    step(3);
    if (result.added || result.cash) window.dispatchEvent(new CustomEvent("pw:payment", { detail: { imported: result.added } }));
  });

  /* ---------------------------------------------------------------- bank messages (Android app) */
  function smsApi() { return window.PWNative && window.PWNative.sms; }
  function seenKey() { return "pw_sms_seen" + (state.user ? "_" + state.user.id : ""); }
  function getSeen() { try { return Number(localStorage.getItem(seenKey())) || 0; } catch (e) { return 0; } }
  function setSeen(ms) { try { localStorage.setItem(seenKey(), String(ms)); } catch (e) { /* private mode */ } }
  function smsSay(text, kind, html) {
    var m = $("smsMsg");
    if (!m) return;
    m.className = "form-message" + (text ? " notice " + (kind === "bad" ? "is-danger" : kind === "warn" ? "is-warn" : "is-good") : "");
    if (html) m.innerHTML = html; else m.textContent = text || "";
  }
  function smsDenied() {
    smsSay("x", "warn", "<span>SMS access is off for PennyWise. To read your bank messages, allow SMS in the phone\u2019s settings: Apps, PennyWise, Permissions, SMS.</span> " +
      '<button type="button" class="btn btn-outline btn-sm" id="smsSettings"><i class="fas fa-gear" aria-hidden="true"></i>Open settings</button>');
  }
  function showSmsState(st) {
    $("smsNotify").checked = !!st.notify;
    $("smsStop").hidden = st.state !== "granted";
    if (getSeen()) { $("smsNewOpt").hidden = false; $("smsNewOpt").disabled = false; }
  }
  // SMS access, asked for only now (after the card above has said what it is for)
  function smsAccess() {
    var api = smsApi();
    return api.status().then(function (st) {
      if (st.state === "granted" || st.state === "denied" || !st.available) return st;
      return api.ask();
    });
  }
  function notifyOn(on) {
    var api = smsApi(), N = window.PWNative;
    var ok = !on ? Promise.resolve(true) : smsAccess().then(function (st) {
      if (st.state !== "granted") { smsDenied(); return false; }
      if (!N.notifications) return true;
      return N.notifications.permission(true).then(function (p) { return p === "granted"; }, function () { return true; });
    });
    return ok.then(function (allowed) {
      return api.setNotify(on && allowed).then(function (st) {
        $("smsNotify").checked = !!st.notify;
        $("smsStop").hidden = st.state !== "granted";
        if (on && allowed === false && st.state === "granted") smsSay("Notifications are off for PennyWise, so it cannot tell you about new payments. Allow them in the phone\u2019s settings to use this.", "warn");
        return st;
      });
    });
  }
  function readSms(range) {
    var api = smsApi(), btn = $("smsRead");
    if (!api || btn.classList.contains("is-loading")) return;
    smsSay("");
    PW.setLoading(btn, true);
    var firstTime = !getSeen();
    smsAccess().then(function (st) {
      if (!st || st.state !== "granted") { PW.setLoading(btn, false); smsDenied(); return; }
      var started = Date.now();
      var since = range === "new" && getSeen() ? getSeen() : started - Number(range || 30) * 86400000;
      return api.read(since, 3000).then(function (msgs) {
        setSeen(started);
        showSmsState(st);
        // the first time, PennyWise also offers to tell about new payments as they come (switch below)
        var after = firstTime && !st.notify ? notifyOn(true).catch(function () { /* ignore */ }) : Promise.resolve();
        return after.then(function () { gotSms(msgs, range); });
      });
    }).catch(function (e) {
      PW.setLoading(btn, false);
      if (e && e.code === "NO_ACCESS") smsDenied();
      else smsSay("PennyWise could not read your messages" + (e && e.message ? " (" + e.message + ")" : "") + ". Try again.", "bad");
    });
  }
  function gotSms(msgs, range) {
    var res = PWSms.readAll(msgs);
    state.smsSkipped = res.skipped;
    showBills(PWSms.readBills ? PWSms.readBills(msgs) : []);
    if (!res.payments.length) {
      PW.setLoading($("smsRead"), false);
      smsSay((range === "new" ? "No new payments in your bank messages since you last checked."
        : "No payments found in your bank messages from the last " + (range === "90" ? "3 months." : range + " days.")) +
        (state.bills.length ? " " + (state.bills.length === 1 ? "One bill is" : state.bills.length + " bills are") + " due, below." : ""), state.bills.length ? "good" : "warn");
      return;
    }
    var now = new Date();
    state.source = "sms";
    review(res.payments.map(function (p) {
      return {
        ref: p.clientRef, date: p.at, paidAt: p.at > now ? new Date(now.getTime() - 60000) : p.at, exact: true, sms: true,
        amount: p.amount, desc: p.body, payee: p.payee, vpa: p.vpa, upiRef: p.upiRef, remark: p.remark || "",
        bank: p.bank, kind: p.kind, cardBill: p.cardBill, twin: p.twin ? { bank: p.twin.bank, at: p.twin.at } : null,
        budgetId: "", category: "", sure: false, picked: false, include: true, note: "", noteKind: ""
      };
    }));
  }
  /* ---------------------------------------------------------------- bills due, from the same messages */
  function dueText(b) {
    var days = Math.round((b.due - new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) / 86400000);
    var when = days === 0 ? "today" : days === 1 ? "tomorrow" : b.due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    return (b.auto ? "Auto-debit " : "Due ") + when + (b.min ? " \u00b7 minimum " + money(b.min) : "");
  }
  function renderBills() {
    var list = state.bills;
    $("billsList").innerHTML = list.map(function (b, i) {
      var id = "bill-" + i, off = b.have || b.added;
      return '<li class="bill-found' + (off ? " is-off" : "") + '"><input type="checkbox" id="' + id + '" data-bill="' + i + '"' + (b.pick && !off ? " checked" : "") + (off ? " disabled" : "") + ">" +
        '<label for="' + id + '"><span class="bf-emoji" aria-hidden="true">' + esc(b.emoji) + '</span>' +
        '<span class="bf-main"><strong>' + esc(b.name) + '</strong><span>' + esc(b.added ? "Added to your bills" : b.have ? "Already in your bills" : dueText(b)) + "</span></span>" +
        '<span class="bf-amt num">' + money(b.amount) + "</span></label></li>";
    }).join("");
    var n = list.filter(function (b) { return b.pick && !b.have && !b.added; }).length;
    var left = list.filter(function (b) { return !b.have && !b.added; }).length;
    $("billsCount").textContent = left ? (n ? n + (n === 1 ? " bill" : " bills") + " to add" : "None picked") : "";
    $("billsAdd").hidden = !left;
    $("billsAdd").disabled = !n;
  }
  function showBills(bills) {
    state.bills = bills.map(function (b) { b.pick = true; return b; });
    $("billsMsg").textContent = ""; $("billsMsg").className = "form-message";
    if (!bills.length) { $("billsCard").hidden = true; return; }
    $("billsSub").textContent = bills.length === 1
      ? "Your messages mention this bill. Add it to Bills and recharges to see it on the Overview and get a reminder before it is due."
      : "Your messages mention these bills. Add them to Bills and recharges to see them on the Overview and get a reminder before each is due.";
    renderBills();
    $("billsCard").hidden = false;
    // already added (same due date, and the same name or amount)? then it is shown as such
    supabase.from("bills").select("bill_name, amount, due_date").then(function (r) {
      var have = r.error ? [] : r.data || [];
      state.bills.forEach(function (b) {
        b.have = have.some(function (h) {
          return String(h.due_date || "").slice(0, 10) === b.dueYmd && (String(h.bill_name || "").toLowerCase() === b.name.toLowerCase() || Number(h.amount) === b.amount);
        });
      });
      renderBills();
    });
  }
  $("billsList").addEventListener("change", function (e) {
    var i = e.target.getAttribute("data-bill");
    if (i === null) return;
    state.bills[Number(i)].pick = e.target.checked;
    renderBills();
    var again = $("bill-" + i); if (again) again.focus();
  });
  $("billsAdd").addEventListener("click", function () {
    var btn = this, todo = state.bills.filter(function (b) { return b.pick && !b.have && !b.added; });
    if (!todo.length || btn.classList.contains("is-loading")) return;
    PW.setLoading(btn, true);
    var rows = todo.map(function (b) {
      return { bill_type: b.type, bill_name: b.name, amount: b.amount, due_date: b.dueYmd, payment_link: null, icon_emoji: b.emoji,
               notes: ("From your bank message" + (b.min ? ". Minimum due " + money(b.min) : "") + (b.auto ? ". Paid by auto-debit" : "") + ".").slice(0, 200) };
    });
    supabase.from("bills").insert(rows).then(function (r) {
      PW.setLoading(btn, false);
      if (r.error) {
        $("billsMsg").className = "form-message notice is-danger";
        $("billsMsg").textContent = "Could not add the bills. Please try again.";
        return;
      }
      todo.forEach(function (b) { b.added = true; });
      renderBills();
      $("billsMsg").className = "form-message notice is-good";
      $("billsMsg").innerHTML = esc("Added " + todo.length + (todo.length === 1 ? " bill" : " bills") + ". ") + '<a href="recharge.html">See your bills</a>';
    }, function () {
      PW.setLoading(btn, false);
      $("billsMsg").className = "form-message notice is-danger";
      $("billsMsg").textContent = "Could not add the bills. Check your connection and try again.";
    });
  });

  function smsSetup() {
    var api = smsApi();
    if (!api) return;
    api.status().then(function (st) {
      if (!st || !st.available) return;
      state.smsOn = true;
      // in the app this page also reads the bank messages
      var h1 = document.querySelector(".page-head h1"), lede = document.querySelector(".page-head .lede");
      if (h1) h1.textContent = "Add from your bank";
      if (lede) lede.textContent = "Read the payment messages your bank sends to this phone, or add weeks at once from a statement. PennyWise sorts each payment into a category and skips anything already added.";
      $("smsCard").hidden = !$("reviewCard").hidden || !$("doneCard").hidden;
      $("step1").lastChild.textContent = "Choose what to read";
      showSmsState(st);
      if (getSeen()) $("smsRange").value = "new";
      // opened from the "new bank payment" notification or the overview
      var want = new URLSearchParams(location.search).get("sms");
      if (want && st.state === "granted") readSms(want === "new" && getSeen() ? "new" : "30");
    });
  }
  $("smsRead").addEventListener("click", function () { readSms($("smsRange").value); });
  $("smsNotify").addEventListener("change", function () {
    var sw = this;
    sw.disabled = true;
    notifyOn(sw.checked).then(function () { sw.disabled = false; }, function () { sw.disabled = false; sw.checked = false; });
  });
  $("smsStop").addEventListener("click", function () {
    var api = smsApi();
    api.stop().then(function (r) {
      $("smsNotify").checked = false;
      $("smsStop").hidden = true;
      if (r && r.later) smsSay("Done. PennyWise will not tell you about new payments, and gives back SMS access when you next close the app.", "good");
      else if (r && r.settings) smsSay("Turn off SMS for PennyWise in the settings that just opened. New payments are no longer shown.", "good");
      else smsSay("Done. PennyWise is not reading your messages.", "good");
    });
  });
  $("smsMsg").addEventListener("click", function (e) {
    if (e.target.closest("#smsSettings") && smsApi()) smsApi().openSettings();
  });

  /* ---------------------------------------------------------------- wiring */
  var zone = $("dropZone");
  $("fileInput").addEventListener("change", function () { take(this.files && this.files[0]); });
  ["dragenter", "dragover"].forEach(function (t) { zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.remove("is-over"); }); });
  zone.addEventListener("drop", function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) take(f); });
  $("startOver").addEventListener("click", reset);
  $("doneAgain").addEventListener("click", reset);

  document.addEventListener("DOMContentLoaded", async function () {
    var s = await supabase.auth.getSession();
    if (!s.data || !s.data.session) { PW.toLogin(); return; }
    state.user = s.data.session.user;
    var res = await Promise.all([
      supabase.from("budgets").select("id, category, amount, spent").order("category"),
      PWPay.loadRules(supabase),
      supabase.from("profiles").select("avatar_base64").eq("id", state.user.id).maybeSingle()
    ]);
    state.budgets = res[0].data || [];
    state.rules = res[1];
    var pic = $("profilePicture");
    if (res[2].data && pic && res[2].data.avatar_base64 && res[2].data.avatar_base64 !== "PFP.png") pic.src = res[2].data.avatar_base64;
    if (!spendBudgets().length) say("Make your budget plan first, so the lines have categories to go into.", "warn");
    smsSetup();
  });
})();
