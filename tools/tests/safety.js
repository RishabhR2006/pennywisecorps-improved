// The launch checklist, kept as a test: caps on every table, picture text and keyboard, row security, no texting
// people, nothing that starts itself again.   node tools/tests/safety.js
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..", ".."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let pass = 0, fail = 0;
const check = (n, bad) => { if (bad.length) { fail++; console.log("FAIL  " + n + "\n      " + bad.join("\n      ")); } else { pass++; console.log("PASS  " + n); } };
const files = (dir, re) => !fs.existsSync(path.join(root, dir)) ? [] : fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (/^(node_modules|vendor|build|assets)$/.test(e.name) ? [] : files(dir + "/" + e.name, re)) : re.test(e.name) ? [dir + "/" + e.name] : []);

const sql = read("supabase/schema.sql");
const tables = [...sql.matchAll(/create table if not exists public\.("?\w+"?)/g)].map((m) => m[1].replace(/"/g, ""));
check("row security on every table", tables.filter((t) => !new RegExp(`alter table public\\."?${t}"?\\s+enable row level security`).test(sql)));
const free = ["profiles", "media_services", "households", "household_members", "pw_usage"];   // see tools/db-test/limits.mjs
check("a cap on every table people add to", tables.filter((t) => !free.includes(t) && !new RegExp(`\\('${t}',\\s+\\d+,\\s+\\d+, '\\w+'\\)`).test(sql)));
const js = files("public/js", /\.js$/).concat(files("extension/src", /\.js$/));
check("no secret key in the website or extension", js.concat(files("public", /\.html$/)).filter((f) => {
  const t = read(f);   // a real key, not a comment that mentions one: "sb_secret_..." or a token whose role is not "anon"
  return /sb_secret_\w{8}/.test(t) || [...t.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\./g)].some((m) => /"role":"(?!anon")/.test(Buffer.from(m[1], "base64url").toString()));
}));

const pages = files("public", /\.html$/), bad = [];
for (const f of pages) {
  const h = read(f);
  for (const m of h.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt=/.test(m[0])) bad.push(f + ": no alt text: " + m[0].slice(0, 90));
    else if (/alt=""/.test(m[0]) && !/src="PFP\.png"/.test(m[0])) bad.push(f + ": empty alt text: " + m[0].slice(0, 90));   // the photo sits beside "Your profile"
  }
  if (!/<html[^>]*\blang=/.test(h)) bad.push(f + ": no language");
  if (/tabindex="[1-9]/.test(h)) bad.push(f + ": a tabindex above 0 changes the Tab order");
  if (/<(div|span|li|tr|td|p)\b[^>]*\bonclick=/.test(h)) bad.push(f + ": a click on something the keyboard cannot reach");
}
check("picture text, language and Tab order", bad);

const app = files("mobile/android/app/src", /\.(java|xml)$/);
check("the app never sends a text message", app.filter((f) => /SEND_SMS|SmsManager|sendTextMessage/.test(read(f))));
check("nothing on the site sends messages by itself", js.filter((f) => /twilio|api\.whatsapp|messagebird|sendgrid/i.test(read(f))));

const trig = [...sql.matchAll(/create trigger (\w+) (?:before|after) [^;]*?on public\.("?\w+"?)[^;]*?execute function public\.(\w+)/g)];
const loops = trig.filter(([, , t, fn]) => {
  const at = sql.lastIndexOf("function public." + fn + "("), body = sql.slice(at, sql.indexOf("$$;", at));
  return new RegExp(`(insert into|update) public\\.${t}\\b`).test(body) && !["pw_member_left"].includes(fn);   // that one only fires on delete, and it updates
}).map((m) => m[1] + " writes to its own table");
check("no trigger that sets itself off", loops);
check("starting a month does not start itself again (the flag in pw_budget_month)", /current_setting\('pennywise\.rolling', true\) = 'on'/.test(sql) ? [] : ["the flag is gone"]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
