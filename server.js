// PennyWise local preview server.
// The real site is plain files in public/ and is published on Cloudflare Pages (see README, "Publishing").
// This server is only for trying the site on your own computer: it serves the same files and sends exactly the
// headers written in public/_headers, the file Cloudflare Pages reads, so a local run behaves like the live site.
// Run: npm start, then open http://localhost:3000

const express = require('express');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

// ---- Read public/_headers (Cloudflare Pages format) -------------------------------------------------------
// A rule is a path pattern line ("/*", "/vendor/*", "/money.mp4") followed by indented "Name: value" lines.
// "! Name" removes a header that an earlier rule set. When two matching rules set the same header, the values
// are joined with ", " (that is what Pages does too).
function readHeaderRules() {
  const text = fs.readFileSync(path.join(PUBLIC, '_headers'), 'utf8');
  const rules = [];
  let current = null;
  text.split(/\r?\n/).forEach((line) => {
    if (!line.trim() || line.trim().startsWith('#')) return;
    if (!/^\s/.test(line)) {
      const pattern = line.trim();
      const re = new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      current = { pattern, re, ops: [] };
      rules.push(current);
      return;
    }
    if (!current) return;
    const t = line.trim();
    if (t.startsWith('! ')) { current.ops.push({ detach: t.slice(2).trim() }); return; }
    const i = t.indexOf(':');
    if (i > 0) current.ops.push({ name: t.slice(0, i).trim(), value: t.slice(i + 1).trim() });
  });
  return rules;
}
const HEADER_RULES = readHeaderRules();

function headersFor(urlPath, secure) {
  const out = new Map();   // lower-case name -> { name, value }
  HEADER_RULES.forEach((rule) => {
    if (!rule.re.test(urlPath)) return;
    rule.ops.forEach((op) => {
      if (op.detach) { out.delete(op.detach.toLowerCase()); return; }
      const key = op.name.toLowerCase();
      const prev = out.get(key);
      out.set(key, { name: op.name, value: prev ? prev.value + ', ' + op.value : op.value });
    });
  });
  if (!secure) {
    // Plain http://localhost: HSTS is ignored there and "upgrade-insecure-requests" would break the page.
    out.delete('strict-transport-security');
    const csp = out.get('content-security-policy');
    if (csp) csp.value = csp.value.replace(/;\s*upgrade-insecure-requests/, '');
  }
  return out;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

app.use((req, res, next) => {
  headersFor(req.path, req.secure).forEach(({ name, value }) => res.setHeader(name, value));
  next();
});

// Cloudflare never serves its own settings files; neither do we.
app.use(['/_headers', '/_redirects'], (req, res) => res.status(404).type('text/plain').send('Not found'));

// Same front door as public/_redirects.
app.get('/', (req, res) => res.redirect(302, '/Login.html'));

// extensions: ['html'] lets /dashboard work like /dashboard.html, as on Cloudflare Pages.
// cacheControl: false so Cache-Control comes only from _headers.
app.use(express.static(PUBLIC, { dotfiles: 'deny', index: false, extensions: ['html'], cacheControl: false }));

app.use((req, res) => res.status(404).type('text/plain').send('Not found'));

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).type('text/plain').send('Something went wrong.');
});

app.listen(PORT, () => {
  console.log(`PennyWise preview running at http://localhost:${PORT}`);
});
