/* ==========================================================================
   PennyWise: the maths for splitting group payments (split.html).

   Everything is counted in paise (whole numbers), so shares always add up to the exact bill: Rs 100 split three
   ways is 33.34 + 33.33 + 33.33, never 99.99.

   quick({ amount, people, tipPct, roundUp })      one bill split equally (with an optional tip or service charge)
   shareOf(expense, peopleIds)                     one spend of a group plan: who owes how much of it
                                                   (equally, by shares, by exact amounts, or by percent)
   balances(plan)                                  per person: paid, share, settled, and what they get back or owe
   settle(balances)                                the fewest payments that even it out ("Arjun pays Riya 1,250")
   ========================================================================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PWSplit = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX = 10000000000;   // Rs 10 crore in paise: more than any bill, less than JavaScript's exact range
  function toPaise(v) {
    var n = Math.round(Number(String(v == null ? "" : v).replace(/,/g, "")) * 100);
    return isFinite(n) ? n : NaN;
  }
  function toRupees(p) { return Math.round(p) / 100; }

  /* Splits a whole number of paise by weights, so the parts add up exactly (largest remainder first). */
  function distribute(total, weights) {
    var sum = weights.reduce(function (s, w) { return s + w; }, 0);
    if (!(sum > 0)) return weights.map(function () { return 0; });
    var parts = weights.map(function (w, i) {
      var exact = total * w / sum;
      return { i: i, base: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    var left = total - parts.reduce(function (s, p) { return s + p.base; }, 0);
    parts.slice().sort(function (a, b) { return b.frac - a.frac || a.i - b.i; }).forEach(function (p) {
      if (left > 0 && weights[p.i] > 0) { p.base++; left--; }
    });
    return parts.map(function (p) { return p.base; });
  }

  /* One bill shared equally.
     in:  amount (rupees), people (2-100), tipPct (0-100, optional), roundUp (each share up to whole rupees)
     out: { ok, error, bill, tip, total, shares: [paise...], each (the larger share), sameForAll, extra (paise
            collected above the total when rounding up) }  All amounts in paise. */
  function quick(o) {
    var bill = toPaise(o && o.amount), n = Math.floor(Number(o && o.people));
    if (!(bill > 0)) return { ok: false, error: "amount" };
    if (bill > MAX) return { ok: false, error: "big" };
    if (!(n >= 2 && n <= 100)) return { ok: false, error: "people" };
    var pct = Math.min(Math.max(Number(o.tipPct) || 0, 0), 100);
    var tip = Math.round(bill * pct / 100), total = bill + tip;
    var shares, extra = 0;
    if (o.roundUp) {
      var each = Math.ceil(total / n / 100) * 100;
      shares = []; for (var i = 0; i < n; i++) shares.push(each);
      extra = each * n - total;
    } else {
      var ones = []; for (var k = 0; k < n; k++) ones.push(1);
      shares = distribute(total, ones);
    }
    var max = Math.max.apply(null, shares), min = Math.min.apply(null, shares);
    return { ok: true, bill: bill, tip: tip, total: total, shares: shares, each: max, low: min, sameForAll: max === min, extra: extra,
             high: shares.filter(function (s) { return s === max; }).length };
  }

  /* One spend of a plan -> { ok, error, owed: { personId: paise } }.
     expense: { amount (rupees), mode: "equal" | "shares" | "exact" | "percent", among: [ids], values: { id: number } } */
  function shareOf(e, peopleIds) {
    var amount = toPaise(e && e.amount);
    if (!(amount > 0) || amount > MAX) return { ok: false, error: "amount" };
    var known = {}; (peopleIds || []).forEach(function (id) { known[id] = true; });
    var mode = e.mode || "equal", values = e.values || {};
    var seen = {};                                         // each person once, and only people in the plan
    var among = (mode === "equal" ? (e.among || []) : Object.keys(values)).filter(function (id) {
      if (!known[id] || seen[id]) return false;
      seen[id] = true; return true;
    });
    var out = {};
    if (mode === "exact") {
      var sum = 0;
      among.forEach(function (id) { var p = toPaise(values[id] || 0); if (p > 0) { out[id] = p; sum += p; } });
      if (!Object.keys(out).length) return { ok: false, error: "none" };
      if (sum !== amount) return { ok: false, error: sum < amount ? "short" : "over", diff: Math.abs(amount - sum) };
      return { ok: true, owed: out };
    }
    var weights = among.map(function (id) {
      if (mode === "equal") return 1;
      var w = Number(values[id]); return isFinite(w) && w > 0 ? w : 0;
    });
    var ids = among.filter(function (id, i) { return weights[i] > 0; });
    weights = weights.filter(function (w) { return w > 0; });
    if (!ids.length) return { ok: false, error: "none" };
    if (mode === "percent") {
      var pc = weights.reduce(function (s, w) { return s + w; }, 0);
      if (Math.abs(pc - 100) > 0.001) return { ok: false, error: pc < 100 ? "short" : "over", diff: Math.round(Math.abs(100 - pc) * 100) / 100 };
    }
    distribute(amount, weights).forEach(function (p, i) { if (p > 0) out[ids[i]] = p; });
    return { ok: true, owed: out };
  }

  /* plan: { people: [{ id, name }], expenses: [...], settlements: [{ from, to, amount (rupees) }] }
     -> [{ id, name, paid, share, sent, got, net }] in paise; net > 0: gets money back, net < 0: owes. */
  function balances(plan) {
    var people = (plan && plan.people) || [], ids = people.map(function (p) { return p.id; });
    var by = {};
    people.forEach(function (p) { by[p.id] = { id: p.id, name: p.name, paid: 0, share: 0, sent: 0, got: 0, net: 0 }; });
    ((plan && plan.expenses) || []).forEach(function (e) {
      var s = shareOf(e, ids);
      if (!s.ok || !by[e.paidBy]) return;                 // an unfinished spend counts for nothing
      by[e.paidBy].paid += toPaise(e.amount);
      Object.keys(s.owed).forEach(function (id) { by[id].share += s.owed[id]; });
    });
    ((plan && plan.settlements) || []).forEach(function (x) {
      var a = toPaise(x.amount);
      if (!(a > 0) || !by[x.from] || !by[x.to] || x.from === x.to) return;
      by[x.from].sent += a; by[x.to].got += a;
    });
    return people.map(function (p) {
      var b = by[p.id];
      b.net = b.paid - b.share + b.sent - b.got;
      return b;
    });
  }

  /* The fewest payments that even it out: exact matches first, then the biggest debt to the biggest credit.
     -> [{ from, fromName, to, toName, amount (paise) }] */
  function settle(bals) {
    var owes = [], gets = [], out = [];
    (bals || []).forEach(function (b) {
      if (b.net < 0) owes.push({ id: b.id, name: b.name, left: -b.net });
      else if (b.net > 0) gets.push({ id: b.id, name: b.name, left: b.net });
    });
    function pay(o, g, amt) { out.push({ from: o.id, fromName: o.name, to: g.id, toName: g.name, amount: amt }); o.left -= amt; g.left -= amt; }
    owes.forEach(function (o) {
      var g = gets.filter(function (x) { return x.left > 0 && x.left === o.left; })[0];
      if (g) pay(o, g, o.left);
    });
    for (;;) {
      var o2 = owes.filter(function (x) { return x.left > 0; }).sort(function (a, b) { return b.left - a.left; })[0];
      var g2 = gets.filter(function (x) { return x.left > 0; }).sort(function (a, b) { return b.left - a.left; })[0];
      if (!o2 || !g2) break;
      pay(o2, g2, Math.min(o2.left, g2.left));
    }
    return out;
  }

  return { toPaise: toPaise, toRupees: toRupees, distribute: distribute, quick: quick, shareOf: shareOf, balances: balances, settle: settle, MAX: MAX };
});
