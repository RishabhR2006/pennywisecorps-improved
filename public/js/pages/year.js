/* year.html: the year in review. Month totals come from the saved month records (MonthlySummaries: saved when a month
   ends; the month in progress is worked out live from the budget, as Monthly review does), the details from the
   entries (payments). PWLogic.yearReview does the arithmetic. The picture to share is drawn on a canvas on the device;
   without "Show amounts" it has months, shares and counts only. ?y=2025 opens another year. */
var supabase = window.supabase.createClient(window.PW_CONFIG.SUPABASE_URL, window.PW_CONFIG.SUPABASE_ANON_KEY);

(function () {
  "use strict";
  var L = window.PWLogic;
  var SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var state = { user: null, year: null, first: null, r: null, loading: 0 };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return PW.escapeHtml(s); }
  function money(n) { return PW.money(n, Number(n) % 1 ? 2 : 0); }
  function today() { return new Date(); }
  // ₹950, ₹52.3K, ₹1.2L (or $120K): for the bars, where there is little room; in the person's own currency
  function compact(n) {
    try {
      return new Intl.NumberFormat(PW.numberLocale(PW.currency()), { style: "currency", currency: PW.currency(), notation: "compact",
        minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(Math.round(Number(n) || 0));
    } catch (e) { return money(Math.round(Number(n) || 0)); }
  }
  function day(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function pct(share) { var p = share * 100; return (p >= 10 || p === 0 ? Math.round(p) : Math.round(p * 10) / 10) + "%"; }

  /* ---------------------------------------------------------------- which year */
  function defaultYear() { var t = today(); return t.getMonth() === 0 ? t.getFullYear() - 1 : t.getFullYear(); }   // January: the year just ended
  function startYear() {
    var q = Number(new URLSearchParams(location.search).get("y"));
    return q >= 2000 && q <= today().getFullYear() ? q : defaultYear();
  }

  /* ---------------------------------------------------------------- loading */
  async function load() {
    var s = await supabase.auth.getSession();
    if (!s.data || !s.data.session) { PW.toLogin(); return; }
    state.user = s.data.session.user;
    state.year = startYear();
    loadAvatar();
    // the earliest year with anything in it, for the Earlier button
    var firsts = await Promise.all([
      supabase.from("MonthlySummaries").select("month_year").order("month_year").limit(1),
      supabase.from("payments").select("paid_at").order("paid_at").limit(1)
    ]);
    var ys = [];
    if (!firsts[0].error && firsts[0].data && firsts[0].data[0]) ys.push(Number(String(firsts[0].data[0].month_year).slice(0, 4)));
    if (!firsts[1].error && firsts[1].data && firsts[1].data[0]) ys.push(new Date(firsts[1].data[0].paid_at).getFullYear());
    state.first = ys.length ? Math.min.apply(null, ys) : today().getFullYear();
    if (state.year < state.first) state.year = state.first;
    showYear(state.year);
  }
  function loadAvatar() {
    supabase.from("profiles").select("avatar_base64").eq("id", state.user.id).maybeSingle().then(function (r) {
      var pic = $("profilePicture");
      if (r.data && pic && r.data.avatar_base64 && r.data.avatar_base64 !== "PFP.png") pic.src = r.data.avatar_base64;
    });
  }

  async function payments(y) {
    var out = [], from = 0, start = new Date(y, 0, 1).toISOString(), end = new Date(y + 1, 0, 1).toISOString();
    for (var page = 0; page < 30; page++) {          // 1000 a time, up to 30,000 entries in a year
      var r = await supabase.from("payments").select("amount, category, remark, payee_name, paid_at, client_ref, method")
        .gte("paid_at", start).lt("paid_at", end).order("paid_at").range(from, from + 999);
      if (r.error) return out.length ? out : null;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
      from += 1000;
    }
    return out;
  }
  // the month in progress, as Monthly review works it out: the budget's "spent", salary as income
  async function liveMonth() {
    var res = await Promise.all([
      supabase.from("budgets").select("category, amount, spent"),
      supabase.from("profiles").select("salary").eq("id", state.user.id).maybeSingle()
    ]);
    if (res[0].error) return null;
    var rows = (res[0].data || []).filter(function (b) { return String(b.category).toLowerCase() !== "income"; });
    if (!rows.length) return null;
    var spent = 0, planned = 0;
    rows.forEach(function (b) { spent += Number(b.spent) || 0; planned += Number(b.amount) || 0; });
    var t = today();
    return { month_year: t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-01",
             total_expense: spent, total_income: (res[1].data && Number(res[1].data.salary)) || 0, budget_variance: planned - spent };
  }

  async function showYear(y) {
    var ticket = ++state.loading;
    state.year = y;
    var t = today(), current = y === t.getFullYear();
    $("yearTitle").textContent = "Your " + y + (current ? " so far" : "");
    $("yearLede").textContent = current ? "From January to today: month by month, where the money went, and what stood out."
      : "Month by month, where the money went, and what stood out.";
    document.title = "Your " + y + " | PennyWise";
    $("prevYearText").textContent = String(y - 1);
    $("nextYearText").textContent = String(y + 1);
    $("prevYear").disabled = y <= state.first;
    $("nextYear").disabled = y >= t.getFullYear();
    $("prevYear").setAttribute("aria-label", "Show " + (y - 1));
    $("nextYear").setAttribute("aria-label", "Show " + (y + 1));
    try { history.replaceState(null, "", location.pathname + (y === defaultYear() ? "" : "?y=" + y)); } catch (e) { /* not allowed here */ }
    $("yearBody").setAttribute("aria-busy", "true");

    var res = await Promise.all([
      supabase.from("MonthlySummaries").select("month_year, total_expense, total_income, budget_variance")
        .gte("month_year", y + "-01-01").lte("month_year", y + "-12-01"),
      payments(y),
      current ? liveMonth() : Promise.resolve(null)
    ]);
    if (ticket !== state.loading) return;              // a newer year was asked for meanwhile
    $("yearBody").removeAttribute("aria-busy");
    if (res[0].error) { PW.toastError("Could not load your year: " + res[0].error.message); }
    var months = (res[0].data || []).slice();
    if (res[2]) {
      months = months.filter(function (m) { return String(m.month_year).slice(0, 7) !== res[2].month_year.slice(0, 7); });
      months.push(res[2]);
    }
    state.r = L.yearReview(y, months, res[1] || [], t);
    state.r.entriesMissing = res[1] === null;
    render();
  }

  /* ---------------------------------------------------------------- the page */
  function render() {
    var r = state.r;
    var empty = !r.recorded && !r.entries;
    $("yearEmpty").hidden = !empty;
    $("yearBody").hidden = empty;
    if (empty) {
      $("yearEmptyText").innerHTML = r.current
        ? "Nothing recorded for " + r.year + " yet. Plan a budget and record what you spend on the <a href=\"BudgetTrack.html\">Spending</a> page; each month is saved here when it ends."
        : "Nothing was recorded in " + r.year + ".";
      return;
    }
    // the numbers
    $("yearSpent").textContent = money(r.spent);
    $("yearSpentNote").textContent = r.recorded > 1 ? "Over " + r.recorded + " months, about " + money(Math.round(r.average)) + " a month"
      : r.recorded === 1 ? "In the one month on record" : "No month on record yet";
    if (r.kept === null) {
      $("yearKept").textContent = "\u2013";
      $("yearKeptNote").innerHTML = "Add your monthly salary or pocket money in <a href=\"pf.html\">Profile</a> to see this";
      $("yearKept").className = "stat-value num";
    } else {
      $("yearKept").textContent = (r.kept < 0 ? "\u2212" : "") + money(Math.abs(r.kept));
      $("yearKept").className = "stat-value num" + (r.kept < 0 ? " is-bad" : "");
      $("yearKeptNote").textContent = "From " + money(r.income) + " of income";
    }
    $("yearUnder").textContent = r.judged ? r.under + " of " + r.judged : "\u2013";
    $("yearUnderNote").textContent = r.judged ? (r.judged === 1 ? "finished month" : "finished months") + (r.current ? "; this one is not over yet" : "")
      : "Counted once a month has ended";
    $("yearEntries").textContent = String(r.entries);
    $("yearEntriesNote").textContent = r.entries ? money(r.entriesTotal) + " recorded, from " + day(r.firstEntry)
      : r.entriesMissing ? "Could not load your entries" : "Payments you add show up here";
    renderBars(r);
    renderCats(r);
    renderFacts(r);
    drawPicture();
  }

  function renderBars(r) {
    var max = 0;
    r.months.forEach(function (m) { if (m.spent > max) max = m.spent; });
    $("yearBars").innerHTML = r.months.map(function (m) {
      // the month in progress: coloured by how it is going so far, striped because it is not over
      var cls = m.future ? "is-future" : m.spent === null ? "is-empty"
        : (m.variance === null ? "" : m.variance >= 0 ? "is-under" : "is-over") + (m.now ? " is-now" : "");
      var h = m.spent && max ? Math.max(2, Math.round(m.spent / max * 100)) : 0;
      var said = m.name + ": " + (m.future ? "still to come" : m.spent === null ? "no record" : money(m.spent) + " spent" +
        (m.now ? " so far" : m.variance === null ? "" : m.variance >= 0 ? ", " + money(m.variance) + " under budget" : ", " + money(-m.variance) + " over budget"));
      return '<li class="year-bar ' + cls + '"><span class="sr-only">' + esc(said) + "</span>" +
        '<span class="year-bar-val" aria-hidden="true">' + (m.spent ? compact(m.spent) : "") + "</span>" +
        '<span class="year-bar-track" aria-hidden="true"><span class="year-bar-fill" style="--h:' + h + '%"></span></span>' +
        '<span class="year-bar-name" aria-hidden="true">' + SHORT[m.m] + "</span></li>";
    }).join("");
    var notes = [];
    if (r.biggestMonth) notes.push("Biggest month: " + r.biggestMonth.name + (r.biggestMonth.now ? " (so far)" : "") + ", " + money(r.biggestMonth.spent) + ".");
    if (r.quietestMonth) notes.push("Quietest: " + r.quietestMonth.name + ", " + money(r.quietestMonth.spent) + ".");
    var gaps = r.months.filter(function (m) { return !m.future && m.spent === null; }).length;
    if (gaps) notes.push(plural(gaps, "month has", "months have") + " no record (before you started, or with no budget planned).");
    $("yearMonthsNote").textContent = notes.join(" ");
  }

  function renderCats(r) {
    var list = r.byCategory.slice(0, 6);
    var rest = r.byCategory.slice(6);
    if (rest.length) {
      var amt = rest.reduce(function (a, c) { return a + c.amount; }, 0);
      list.push({ category: "Everything else", amount: amt, share: r.entriesTotal ? amt / r.entriesTotal : 0, count: rest.reduce(function (a, c) { return a + c.count; }, 0), rest: true });
    }
    $("yearCatsSub").textContent = r.entries ? "From the " + plural(r.entries, "entry", "entries") + " you recorded this year." : "From the entries you record.";
    if (!r.entries) {
      $("yearCats").innerHTML = '<li class="year-none">' + (r.entriesMissing ? "Your entries could not be loaded. Try again in a moment."
        : "No entries yet this year. Pay with UPI, quick add (the + button) or an imported statement fill this in.") + "</li>";
      return;
    }
    $("yearCats").innerHTML = list.map(function (c) {
      return '<li class="year-cat' + (c.rest ? " is-rest" : "") + '"><div class="year-cat-top"><span class="year-cat-name">' + esc(c.category) + "</span>" +
        '<span class="year-cat-amt num">' + money(c.amount) + ' <small>' + pct(c.share) + "</small></span></div>" +
        '<span class="year-cat-meter" aria-hidden="true"><span style="width:' + Math.max(1, Math.round(c.share * 100)) + '%"></span></span></li>';
    }).join("");
  }

  function renderFacts(r) {
    var f = [];
    if (r.biggest) f.push(["fa-arrow-up-wide-short", "Biggest payment", money(r.biggest.amount) + " \u00b7 " + r.biggest.what + " \u00b7 " + day(r.biggest.at)]);
    if (r.places.length) f.push(["fa-location-dot", "Where you went most", r.places.map(function (p) { return p.what + " (" + plural(p.count, "time") + ", " + money(p.amount) + ")"; }).join(", ")]);
    if (r.busiestDay) f.push(["fa-calendar-week", "Busiest day of the week", r.busiestDay + "s: more money went out on this day than any other."]);
    if (r.noSpendDays !== null) f.push(["fa-leaf", "Days with no spending", r.noSpendDays + " of the " + r.daysSinceFirst + " days since your first entry this year."]);
    if (r.upi || r.cash) f.push(["fa-qrcode", "How you paid", [r.upi ? plural(r.upi, "payment") + " by UPI through PennyWise" : "", r.cash ? plural(r.cash, "payment") + " in cash" : ""].filter(Boolean).join(", ") + "."]);
    if (r.goals > 0) f.push(["fa-piggy-bank", "Put toward goals", money(r.goals) + " moved to your wishes and long-term goals."]);
    $("yearFacts").innerHTML = f.length ? f.map(function (x) {
      return '<li class="year-fact"><span class="year-fact-icon" aria-hidden="true"><i class="fas ' + x[0] + '"></i></span><div><p class="year-fact-title">' +
        esc(x[1]) + '</p><p class="year-fact-line">' + esc(x[2]) + "</p></div></li>";
    }).join("") : '<li class="year-none">Nothing stood out yet: add a few entries and come back.</li>';
  }

  /* ---------------------------------------------------------------- the picture */
  var C = { bg: "#0b0a0c", ink: "#f7f2ee", muted: "#9a918e", line: "rgba(255,240,235,0.14)", accent: "#ff3366", green: "#4caf50", red: "#ff5a5f", dim: "rgba(255,240,235,0.10)" };
  var DISPLAY = '"Bricolage Grotesque", "Geist", system-ui, sans-serif', TEXT = '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif';
  function fit(ctx, text, max, size, weight, family) {
    var s = size;
    do { ctx.font = weight + " " + s + "px " + family; s -= 2; } while (ctx.measureText(text).width > max && s > 18);
    return text;
  }
  function pictureLines(r, amounts) {
    var lines = [];
    if (amounts) lines.push([money(r.spent), r.current ? "spent so far" : "spent in the year"]);
    if (amounts && r.kept !== null) lines.push([(r.kept < 0 ? "\u2212" : "") + money(Math.abs(r.kept)), "kept from income"]);
    if (r.judged) lines.push([r.under + " of " + r.judged, "months under budget"]);
    if (r.byCategory[0]) lines.push([r.byCategory[0].category, "most of it went here: " + pct(r.byCategory[0].share)]);
    if (r.noSpendDays !== null) lines.push([String(r.noSpendDays), r.noSpendDays === 1 ? "day with no spending" : "days with no spending"]);
    if (r.entries) lines.push([String(r.entries), r.entries === 1 ? "entry recorded" : "entries recorded"]);
    if (r.biggestMonth && lines.length < 4) lines.push([r.biggestMonth.name, "the biggest month"]);
    return lines.slice(0, 4);
  }
  function drawPicture() {
    var r = state.r, cv = $("yearCanvas");
    if (!r || !cv || !cv.getContext) return;
    var amounts = $("yearAmounts").checked;
    var ctx = cv.getContext("2d"), W = 1080, H = 1350;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    var g = ctx.createRadialGradient(900, 120, 20, 900, 120, 760);
    g.addColorStop(0, "rgba(255,51,102,0.32)"); g.addColorStop(1, "rgba(255,51,102,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";
    // brand and title
    ctx.fillStyle = C.ink; ctx.font = "600 44px " + DISPLAY; ctx.fillText("PennyWise", 80, 128);
    ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(80 + ctx.measureText("PennyWise").width + 14, 112, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.ink; ctx.font = "700 170px " + DISPLAY; ctx.fillText(String(r.year), 72, 330);
    ctx.fillStyle = C.muted; ctx.font = "500 42px " + TEXT; ctx.fillText(r.current ? "My year so far, in money" : "My year, in money", 80, 396);
    // the months
    var x0 = 80, y0 = 470, bw = 920, bh = 250, gap = 14, colW = (bw - gap * 11) / 12, max = 0;
    r.months.forEach(function (m) { if (m.spent > max) max = m.spent; });
    r.months.forEach(function (m, i) {
      var x = x0 + i * (colW + gap), h = m.spent && max ? Math.max(6, m.spent / max * bh) : 0;
      ctx.fillStyle = C.dim; roundRect(ctx, x, y0, colW, bh, 12); ctx.fill();
      if (h) {
        ctx.fillStyle = m.variance === null ? C.muted : m.variance >= 0 ? C.green : C.red;
        roundRect(ctx, x, y0 + bh - h, colW, h, 12); ctx.fill();
        if (m.now) { ctx.fillStyle = stripes(ctx); ctx.fill(); }
      }
      ctx.fillStyle = m.future || m.spent === null ? "rgba(154,145,142,0.55)" : C.muted;
      ctx.font = "600 30px " + TEXT; ctx.textAlign = "center"; ctx.fillText(SHORT[i].charAt(0), x + colW / 2, y0 + bh + 44); ctx.textAlign = "left";
    });
    // legend
    var lx = 80, ly = y0 + bh + 98;
    [[C.green, "under budget"], [C.red, "over budget"], [C.muted, "this month so far"]].forEach(function (k) {
      if (k[1] === "this month so far" && !r.current) return;
      ctx.fillStyle = k[0]; roundRect(ctx, lx, ly - 20, 22, 22, 6); ctx.fill();
      if (k[1] === "this month so far") { ctx.fillStyle = stripes(ctx); ctx.fill(); }
      ctx.fillStyle = C.muted; ctx.font = "500 28px " + TEXT; ctx.fillText(k[1], lx + 34, ly);
      lx += 34 + ctx.measureText(k[1]).width + 40;
    });
    // the numbers
    var lines = pictureLines(r, amounts), top = 900;
    ctx.strokeStyle = C.line; ctx.lineWidth = 2;
    lines.forEach(function (l, i) {
      var col = i % 2, row = Math.floor(i / 2), x = 80 + col * 470, y = top + row * 165;
      ctx.beginPath(); ctx.moveTo(x, y - 52); ctx.lineTo(x + 420, y - 52); ctx.stroke();
      ctx.fillStyle = C.ink; fit(ctx, l[0], 420, 64, "700", DISPLAY); ctx.fillText(l[0], x, y + 20);
      ctx.fillStyle = C.muted; fit(ctx, l[1], 420, 30, "500", TEXT); ctx.fillText(l[1], x, y + 66);
    });
    ctx.fillStyle = C.muted; ctx.font = "500 28px " + TEXT; ctx.fillText("Budgeting with PennyWise \u00b7 pennywisecorps.pages.dev", 80, H - 72);
    cv.setAttribute("aria-label", "Picture of " + r.year + ": a bar for each month" + (lines.length ? ", and " + lines.map(function (l) { return l[0] + " " + l[1]; }).join(", ") : "") + ".");
  }
  // light diagonal stripes, laid over the month in progress
  function stripes(ctx) {
    var p = document.createElement("canvas"), c;
    p.width = p.height = 18;
    c = p.getContext("2d");
    c.strokeStyle = "rgba(255,255,255,0.38)"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-9, 9); c.lineTo(9, -9); c.moveTo(0, 18); c.lineTo(18, 0); c.moveTo(9, 27); c.lineTo(27, 9); c.stroke();
    return ctx.createPattern(p, "repeat");
  }
  function roundRect(ctx, x, y, w, h, rad) {
    rad = Math.min(rad, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y); ctx.lineTo(x + w - rad, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad); ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x + rad, y); ctx.closePath();
  }
  function pictureBlob() {
    return new Promise(function (ok, no) {
      $("yearCanvas").toBlob(function (b) { if (b) ok(b); else no(new Error("The picture could not be made")); }, "image/png");
    });
  }
  function fileName() { return "PennyWise-" + state.r.year + ".png"; }
  function say(t, bad) { var m = $("yearShareMsg"); m.textContent = t; m.className = "year-note" + (bad ? " is-bad" : ""); }

  /* ---------------------------------------------------------------- wiring */
  document.addEventListener("DOMContentLoaded", function () {
    $("prevYear").addEventListener("click", function () { if (state.year > state.first) showYear(state.year - 1); });
    $("nextYear").addEventListener("click", function () { if (state.year < today().getFullYear()) showYear(state.year + 1); });
    $("yearAmounts").addEventListener("change", function () {
      drawPicture();
      $("yearAmountsNote").textContent = this.checked ? "On: the picture shows how much you spent and kept. Check it before you send it."
        : "Off: the picture shows months, shares and counts, not how much you spend.";
    });
    $("yearSave").addEventListener("click", function () {
      if (!state.r) return;
      var btn = this;
      PW.setLoading ? PW.setLoading(btn, true) : null;
      pictureBlob().then(function (b) { return PW.saveFile(b, fileName()); }).then(function (res) {
        say(res && res.how === "downloads" ? "Saved to Downloads as " + fileName() + "." : res && res.how === "shared" ? "Ready to save or send." : "Saved as " + fileName() + ".");
      }, function (e) { if (!(e && e.cancelled)) say((e && e.message) || "The picture could not be saved.", true); })
        .then(function () { PW.setLoading ? PW.setLoading(btn, false) : null; });
    });
    // Share: phones' browsers can hand the picture to WhatsApp, Instagram and so on
    var probe = null;
    try { probe = new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" }); } catch (e) { probe = null; }
    var inApp = window.PWNative && window.PWNative.isApp;
    if (!inApp && probe && navigator.canShare && navigator.share && navigator.canShare({ files: [probe] })) {
      $("yearShare").hidden = false;
      $("yearShare").addEventListener("click", function () {
        if (!state.r) return;
        pictureBlob().then(function (b) {
          return navigator.share({ files: [new File([b], fileName(), { type: "image/png" })], title: "My " + state.r.year + " with PennyWise" });
        }).then(function () { say("Shared."); }, function (e) { if (!(e && e.name === "AbortError")) say("Sharing did not work here. Save the picture instead.", true); });
      });
    }
    // draw again once the fonts are in, so the picture uses PennyWise's letters
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load('700 64px "Bricolage Grotesque"'), document.fonts.load('500 30px "Geist"')]).then(drawPicture, function () { /* system font */ });
    }
    load();
  });
})();
