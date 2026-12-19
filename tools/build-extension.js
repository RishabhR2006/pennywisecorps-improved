// Builds the PennyWise browser extension.
//
//   node tools/build-extension.js https://your-site.pages.dev
//
// The address is where the PennyWise website is published; the popup's links open pages there.
// Output (in extension/dist/):
//   chromium/  + pennywise-chromium-<version>.zip   for Chrome Web Store, Microsoft Edge Add-ons and Opera add-ons
//   firefox/   + pennywise-firefox-<version>.zip    for Firefox Add-ons (addons.mozilla.org)
// The Supabase address and public key are read from public/js/config.js (the website's settings), and
// supabase-js and the fonts are copied unchanged from public/vendor, so the extension and the site always match.
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'extension', 'src');
const DIST = path.join(ROOT, 'extension', 'dist');
const PUB = path.join(ROOT, 'public');

// Firefox needs a fixed add-on ID forever (it identifies the add-on on addons.mozilla.org). Never change it.
const GECKO_ID = '{6f1d1d6c-2a5e-4f43-9c1e-3b7f6f0c8a51}';

function fail(msg) { console.error('Build stopped: ' + msg); process.exit(1); }

const appUrl = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+(\:[0-9]+)?$/i.test(appUrl)) {
  fail('give the website address, for example: node tools/build-extension.js https://pennywise.pages.dev');
}

const cfg = fs.readFileSync(path.join(PUB, 'js', 'config.js'), 'utf8');
const url = (cfg.match(/SUPABASE_URL:\s*['"](https:\/\/[a-z0-9-]+\.supabase\.co)['"]/i) || [])[1];
const key = (cfg.match(/SUPABASE_ANON_KEY:\s*['"]([A-Za-z0-9._-]+)['"]/) || [])[1];
if (!url || !key) fail('could not read SUPABASE_URL and SUPABASE_ANON_KEY from public/js/config.js');
// The public "anon" key only. A service_role key must never ship in an extension.
try {
  const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString('utf8'));
  if (payload.role !== 'anon') fail('the key in config.js is not the public anon key (role: ' + payload.role + ')');
} catch (e) {
  if (!/^sb_publishable_/.test(key)) fail('could not check the Supabase key in config.js');
}

const FILES = [
  // [from, to-in-extension]
  [path.join(SRC, 'popup.html'), 'popup.html'],
  [path.join(SRC, 'popup.css'), 'popup.css'],
  [path.join(SRC, 'popup.js'), 'popup.js'],
  [path.join(SRC, 'icons', 'icon-16.png'), 'icons/icon-16.png'],
  [path.join(SRC, 'icons', 'icon-32.png'), 'icons/icon-32.png'],
  [path.join(SRC, 'icons', 'icon-48.png'), 'icons/icon-48.png'],
  [path.join(SRC, 'icons', 'icon-128.png'), 'icons/icon-128.png'],
  [path.join(PUB, 'img', 'wordmark.svg'), 'img/wordmark.svg'],
  [path.join(PUB, 'vendor', 'supabase', 'supabase.js'), 'vendor/supabase.js'],
  [path.join(PUB, 'vendor', 'supabase', 'LICENSE'), 'vendor/supabase-LICENSE.txt'],
  [path.join(PUB, 'vendor', 'fonts', 'geist', 'geist-latin-wght-normal.woff2'), 'fonts/geist-latin-wght-normal.woff2'],
  [path.join(PUB, 'vendor', 'fonts', 'geist', 'LICENSE'), 'fonts/geist-LICENSE.txt'],
  [path.join(PUB, 'vendor', 'fonts', 'bricolage-grotesque', 'bricolage-grotesque-latin-opsz-normal.woff2'), 'fonts/bricolage-grotesque-latin-opsz-normal.woff2'],
  [path.join(PUB, 'vendor', 'fonts', 'bricolage-grotesque', 'LICENSE'), 'fonts/bricolage-grotesque-LICENSE.txt'],
];

function fillIn(text) {
  return text.split('__SUPABASE_URL__').join(url)
    .split('__SUPABASE_ANON_KEY__').join(key)
    .split('__APP_URL__').join(appUrl);
}

function build(target) {
  const out = path.join(DIST, target);
  fs.rmSync(out, { recursive: true, force: true });
  const entries = [];
  const put = (rel, buf) => {
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    entries.push([rel, buf]);
  };

  const manifest = JSON.parse(fillIn(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8')));
  if (target === 'firefox') {
    manifest.browser_specific_settings = {
      gecko: {
        id: GECKO_ID,
        strict_min_version: '140.0',
        // What leaves the device, as Firefox asks it to be declared: the log-in (email + password), the name and
        // email on the account, and the person's own budget records, all sent only to the PennyWise database.
        data_collection_permissions: {
          required: ['authenticationInfo', 'personallyIdentifyingInfo', 'financialAndPaymentInfo']
        }
      }
    };
  }
  put('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
  put('config.js', Buffer.from(fillIn(fs.readFileSync(path.join(SRC, 'config.js'), 'utf8'))));
  FILES.forEach(([from, rel]) => {
    if (!fs.existsSync(from)) fail('missing ' + path.relative(ROOT, from));
    put(rel, fs.readFileSync(from));
  });

  const left = entries.filter(([rel, buf]) => /\.(js|json|html|css)$/.test(rel) && /__[A-Z_]+__/.test(buf.toString('utf8')));
  if (left.length) fail('placeholders left in ' + left.map((e) => e[0]).join(', '));

  const zipName = `pennywise-${target}-${manifest.version}.zip`;
  const zip = makeZip(entries.sort((a, b) => a[0].localeCompare(b[0])));
  fs.writeFileSync(path.join(DIST, zipName), zip);
  const sha = crypto.createHash('sha256').update(zip).digest('hex');
  console.log(`${zipName}  ${entries.length} files  ${zip.length} bytes  sha256 ${sha}`);
}

// ---- a small, standard ZIP writer (deflate), so no extra tool is needed --------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) {
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals = [], centrals = [];
  let offset = 0;
  files.forEach(([name, data]) => {
    const nameBuf = Buffer.from(name.replace(/\\/g, '/'), 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(useDeflate ? 8 : 0, 8); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(useDeflate ? 8 : 0, 10); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
  });
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}

fs.mkdirSync(DIST, { recursive: true });
build('chromium');
build('firefox');
