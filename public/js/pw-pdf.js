/* ==========================================================================
   PennyWise: a small PDF maker that runs on the device (no upload, no outside library).

   Pages are drawn on a canvas, like a picture, so every language, the rupee sign and the site's fonts come out
   exactly as on screen. Each page goes into the PDF as a JPEG on an A4 sheet.

   var doc = PWPdf.doc({ title, margin });           a document with a "cursor" that moves down the page
   doc.text(str, { size, weight, color, x, w, align, gap, font })   wraps to the width; new page when full
   doc.space(px), doc.ensure(px), doc.rule(), doc.page.ctx           a direct canvas when something custom is needed
   doc.toBlob() -> Promise<Blob application/pdf>
   ========================================================================== */
(function (root) {
  "use strict";
  var W = 1190, H = 1684;                  // A4 at 144 dots an inch (595.28 x 841.89 points, times two)
  var PT_W = 595.28, PT_H = 841.89;

  function doc(opts) {
    opts = opts || {};
    var m = opts.margin || 84;
    var pages = [];
    var d = { W: W, H: H, margin: m, y: m, inner: W - m * 2, pages: pages, title: opts.title || "PennyWise", footer: opts.footer || "" };

    d.newPage = function () {
      var c = document.createElement("canvas"); c.width = W; c.height = H;
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
      ctx.textBaseline = "alphabetic";
      d.page = { canvas: c, ctx: ctx };
      pages.push(d.page);
      d.y = m;
      return d.page;
    };
    d.ensure = function (h) { if (!d.page || d.y + h > H - m - 30) d.newPage(); };
    d.space = function (h) { d.y += h; };
    d.font = function (o) {
      return (o.italic ? "italic " : "") + (o.weight || 400) + " " + (o.size || 22) + "px " + (o.font || "Geist, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif");
    };
    // the lines a text breaks into, for a width
    d.wrap = function (str, o) {
      var ctx = (d.page || d.newPage()).ctx;
      ctx.font = d.font(o);
      var width = o.w || d.inner, out = [];
      String(str == null ? "" : str).split("\n").forEach(function (para) {
        var words = para.split(/(\s+)/), line = "";
        words.forEach(function (w) {
          var tryLine = line + w;
          if (ctx.measureText(tryLine).width <= width || !line.trim()) { line = tryLine; return; }
          out.push(line.trim()); line = w.trim();
          while (ctx.measureText(line).width > width && line.length > 1) {          // one very long word
            var cut = line.length - 1;
            while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut--;
            out.push(line.slice(0, cut)); line = line.slice(cut);
          }
        });
        out.push(line.trim());
      });
      return out;
    };
    d.text = function (str, o) {
      o = o || {};
      var size = o.size || 22, lh = Math.round(size * (o.lineHeight || 1.35));
      var lines = d.wrap(str, o);
      lines.forEach(function (line) {
        d.ensure(lh);
        var ctx = d.page.ctx;
        ctx.font = d.font(o);
        ctx.fillStyle = o.color || "#1a1a1a";
        ctx.textAlign = o.align || "left";
        var x = (o.x == null ? m : o.x) + (o.align === "right" ? (o.w || d.inner) : o.align === "center" ? (o.w || d.inner) / 2 : 0);
        ctx.fillText(line, x, d.y + size);
        d.y += lh;
      });
      ctx0();
      d.y += o.gap || 0;
      return lines.length;
    };
    function ctx0() { if (d.page) d.page.ctx.textAlign = "left"; }
    d.rule = function (color, gapAbove, gapBelow) {
      d.space(gapAbove == null ? 10 : gapAbove);
      d.ensure(2);
      d.page.ctx.fillStyle = color || "#e6e3e8";
      d.page.ctx.fillRect(m, d.y, d.inner, 2);
      d.space(gapBelow == null ? 14 : gapBelow);
    };

    d.toBlob = function () {
      if (!pages.length) d.newPage();
      // footer: page numbers and a note, on every page
      pages.forEach(function (p, i) {
        var ctx = p.ctx;
        ctx.font = d.font({ size: 17 });
        ctx.fillStyle = "#8a8590";
        ctx.textAlign = "left";
        if (d.footer) ctx.fillText(d.footer, m, H - m / 2);
        ctx.textAlign = "right";
        ctx.fillText("Page " + (i + 1) + " of " + pages.length, W - m, H - m / 2);
        ctx.textAlign = "left";
      });
      return Promise.all(pages.map(function (p) {
        return new Promise(function (ok, bad) {
          p.canvas.toBlob(function (b) {
            if (!b) { bad(new Error("Could not draw the page")); return; }
            b.arrayBuffer().then(function (buf) { ok(new Uint8Array(buf)); }, bad);
          }, "image/jpeg", 0.9);
        });
      })).then(function (jpegs) { return build(jpegs, d.title); });
    };
    return d;
  }

  /* JPEG pages -> a PDF file. */
  function build(jpegs, title) {
    var enc = new TextEncoder(), chunks = [], offsets = [], size = 0;
    function add(x) { var b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); size += b.length; }
    function obj(n, body) { offsets[n] = size; add(n + " 0 obj\n"); body(); add("\nendobj\n"); }
    function pdfString(s) {                               // UTF-16 with a byte order mark, as hex: any language
      var hex = "FEFF";
      String(s).split("").forEach(function (ch) { hex += ("000" + ch.charCodeAt(0).toString(16).toUpperCase()).slice(-4); });
      return "<" + hex + ">";
    }
    var n = jpegs.length, kids = [];
    for (var i = 0; i < n; i++) kids.push((4 + i * 3) + " 0 R");
    add("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
    obj(1, function () { add("<< /Type /Catalog /Pages 2 0 R >>"); });
    obj(2, function () { add("<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>"); });
    obj(3, function () {
      var d = new Date(), p = function (v) { return ("0" + v).slice(-2); };
      add("<< /Title " + pdfString(title) + " /Producer (PennyWise) /CreationDate (D:" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + ") >>");
    });
    jpegs.forEach(function (jpg, i) {
      var page = 4 + i * 3, img = page + 1, content = page + 2;
      var draw = "q " + PT_W + " 0 0 " + PT_H + " 0 0 cm /Im0 Do Q";
      obj(page, function () {
        add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PT_W + " " + PT_H + "] /Resources << /XObject << /Im0 " + img + " 0 R >> >> /Contents " + content + " 0 R >>");
      });
      obj(img, function () {
        add("<< /Type /XObject /Subtype /Image /Width " + W + " /Height " + H + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n");
        add(jpg); add("\nendstream");
      });
      obj(content, function () { add("<< /Length " + draw.length + " >>\nstream\n" + draw + "\nendstream"); });
    });
    var xref = size, count = 4 + n * 3;
    var x = "xref\n0 " + count + "\n0000000000 65535 f \n";
    for (var k = 1; k < count; k++) x += ("000000000" + offsets[k]).slice(-10) + " 00000 n \n";
    add(x + "trailer\n<< /Size " + count + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(chunks, { type: "application/pdf" });
  }

  root.PWPdf = { doc: doc, build: build, W: W, H: H };
})(typeof self !== "undefined" ? self : this);
