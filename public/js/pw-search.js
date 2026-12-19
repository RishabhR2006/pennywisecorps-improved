/* PennyWise: price search for the Explore pages (WExplore.html, AExplore.html).
   The sample listings live in data/explore.json and are searched right here in the browser, so the site needs no
   server of its own and nothing you type in the search box leaves your device.
   Same rules the old /api/search endpoint used:
   - "type" comes first as the category (car, mobile, ...); a second "type" value is a sub-type filter.
   - Every other field is a "contains" filter on the listing; "location" filters by city.
   - No match in a category: the first 5 listings come back marked closestMatch, so the page can say so.
   - Category "custom": the typed phrase is scored against every listing (title beats snippet beats category). */
(function () {
  "use strict";

  var dataPromise = null;
  function loadData() {
    if (!dataPromise) {
      dataPromise = fetch("data/explore.json", { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("Could not load the listings (" + r.status + ").");
        return r.json();
      }).catch(function (e) { dataPromise = null; throw e; });
    }
    return dataPromise;
  }

  function lower(v) { return String(v == null ? "" : v).toLowerCase(); }

  function formatPrice(price) {
    return typeof price === "number" ? "₹" + price.toLocaleString("en-IN") : price;
  }

  function formatItem(item, type) {
    return {
      title: item.title,
      url: "https://www." + item.source,
      snippet: item.snippet,
      price: formatPrice(item.price),
      date: item.date,
      source: item.source,
      details: item.snippet,
      location: item.location,
      type: type,
      image: item.image || ""
    };
  }

  function searchCategory(data, type, location, filters) {
    var list = data[type];
    var results = list.filter(function (item) {
      if (location && item.location && lower(item.location).indexOf(lower(location)) === -1) return false;
      for (var key in filters) {
        var value = filters[key];
        if (value && item[key] && lower(item[key]).indexOf(lower(value)) === -1) return false;
      }
      return true;
    });
    var closestMatch = false;
    if (results.length === 0) { results = list.slice(0, 5); closestMatch = true; }
    return results.map(function (item) {
      var out = formatItem(item, type);
      out.closestMatch = closestMatch;
      return out;
    });
  }

  function searchCustom(data, location, filters) {
    var phrase = lower(filters.query || filters.q || "").trim();
    if (!phrase) throw new Error("Type what you are looking for first.");
    var extra = Object.keys(filters).filter(function (k) { return k !== "query" && k !== "q"; });
    var scored = [];
    Object.keys(data).forEach(function (category) {
      data[category].forEach(function (item) {
        if (location && item.location && lower(item.location).indexOf(lower(location)) === -1) return;
        var ok = extra.every(function (k) {
          var value = filters[k];
          if (!value) return true;
          if (!item[k]) return false;
          return lower(item[k]).indexOf(lower(value)) !== -1;
        });
        if (!ok) return;
        var title = lower(item.title), snippet = lower(item.snippet);
        var score = 0;
        if (title.indexOf(phrase) !== -1) score += 10;
        if (snippet.indexOf(phrase) !== -1) score += 4;
        if (category.indexOf(phrase) !== -1) score += 3;
        if (title.indexOf(phrase) !== -1) score += phrase.length / Math.max(title.length, 1);
        if (score > 0) scored.push({ item: item, category: category, score: score });
      });
    });
    scored.sort(function (a, b) { return b.score - a.score; });   // stable sort, same order as before
    return scored.slice(0, 10).map(function (s) { return formatItem(s.item, s.category); });
  }

  // query: the same string the page used to send to /api/search, e.g. "type=car&type=suv&brand=tata&location=Pune".
  // Resolves to the list of results; rejects with a readable message when the search cannot run.
  function search(query) {
    var params = new URLSearchParams(query);
    var types = params.getAll("type");
    var type = types[0];
    var location = params.get("location") || "";
    var filters = {};
    params.forEach(function (value, key) {
      if (key === "type" || key === "location") return;
      filters[key] = value;   // a repeated key keeps its last value
    });
    if (types[1]) filters.type = types[1];

    return loadData().then(function (data) {
      if (!type) throw new Error("Pick a category first.");
      if (type === "custom") return searchCustom(data, location, filters);
      if (!Object.prototype.hasOwnProperty.call(data, type)) throw new Error("That category is not available.");
      return searchCategory(data, type, location, filters);
    });
  }

  window.PWSearch = { search: search };
})();
