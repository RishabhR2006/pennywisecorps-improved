// Checks the 21 Dec update (supabase/migrations/2026-12-21-ideas.sql) on PGlite with Supabase-like roles and
// auth.uid(): the own UPI ID on the profile and the cash wallet (who can see and change what).
//   node ideas.mjs
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const schema = fs.readFileSync(repo + "/supabase/schema.sql", "utf8").replace("create extension if not exists pgcrypto;", "");
const files = ["2026-12-20-upi-payments.sql", "2026-12-20-everyday.sql", "2026-12-21-ideas.sql"]
  .map((f) => fs.readFileSync(repo + "/supabase/migrations/" + f, "utf8"));

const db = new PGlite();
let failures = 0, passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log("  ok   " + name); }
  else { failures++; console.log("  FAIL " + name + (detail !== undefined ? "  ->  " + JSON.stringify(detail) : "")); }
}
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
async function expectError(name, sql, params, pattern) {
  try { await db.query(sql, params); check(name, false, "no error"); }
  catch (e) { check(name, pattern.test(e.message), e.message); }
}
async function as(uid, role) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ""}', false);`);
  if (role) await db.exec(`set role ${role};`);
}

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`);
await db.exec(schema);                         // ends with all three updates
for (const f of files) await db.exec(f);       // running them again, in date order, must be harmless
await db.exec(files[2]);
console.log("schema + updates (again) ran");

const A = "aaaaaaaa-0000-0000-0000-000000000001", B = "bbbbbbbb-0000-0000-0000-000000000002";
await q(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"username":"asha"}'), ($2, '{"username":"ravi"}')`, [A, B]);
check("profiles made at sign-up", Number((await one(`select count(*) c from public.profiles`)).c) === 2);

// ---------------------------------------------------------------- own UPI ID
await as(A, "authenticated");
await q(`update public.profiles set upi_id = 'asha.k@okaxis', upi_name = 'Asha K' where id = $1`, [A]);
const p = await one(`select upi_id, upi_name from public.profiles where id = $1`, [A]);
check("A saves her own UPI ID and name", p && p.upi_id === "asha.k@okaxis" && p.upi_name === "Asha K", p);
await expectError("A UPI ID without @ is refused", `update public.profiles set upi_id = 'asha' where id = $1`, [A], /profiles_upi_id_check/);
await expectError("A UPI ID with a space is refused", `update public.profiles set upi_id = 'asha k@okaxis' where id = $1`, [A], /profiles_upi_id_check/);
await expectError("An empty name is refused", `update public.profiles set upi_name = '' where id = $1`, [A], /profiles_upi_name_check/);
await q(`update public.profiles set upi_id = null where id = $1`, [A]);
check("A can clear it again", (await one(`select upi_id from public.profiles where id = $1`, [A])).upi_id === null);
await q(`update public.profiles set upi_id = 'asha.k@okaxis' where id = $1`, [A]);
await as(B, "authenticated");
check("B cannot read A's UPI ID", (await q(`select upi_id from public.profiles where id = $1`, [A])).length === 0);
const changed = await q(`update public.profiles set upi_id = 'thief@okaxis' where id = $1 returning id`, [A]);
await as(null, null);
check("B cannot change A's UPI ID", changed.length === 0 && (await one(`select upi_id from public.profiles where id = $1`, [A])).upi_id === "asha.k@okaxis");

// ---------------------------------------------------------------- cash wallet
// payments (made as the database owner, like the app's functions do): two paid in cash by A, one by card, one by B in cash
const pay = (u, ref, amt) => one(`insert into public.payments (user_id, client_ref, category, amount, remark, method, spent_month)
  values ($1, $2, 'Food', $3, 'test', 'manual', date_trunc('month', now())::date) returning id`, [u, ref, amt]);
const pa = (await pay(A, "cash-00000000-0000-0000-0000-00000000a001", 120)).id;
await pay(A, "cash-00000000-0000-0000-0000-00000000a002", 50);
await pay(A, "pw-00000000-0000-0000-0000-00000000a003", 999);                 // not cash
await pay(B, "cash-00000000-0000-0000-0000-00000000b001", 80);

await as(A, "authenticated");
check("Cash paid before any cash was added shows as below zero (-170)", Number((await one(`select public.pw_cash_in_hand() as c`)).c) === -170);
await q(`insert into public.cash_moves (kind, amount, note, client_ref) values ('in', 2000, 'ATM HDFC', 'sms-0000000000000001')`);
await q(`insert into public.cash_moves (kind, amount, note) values ('fix', -30, 'counted my wallet')`);
check("A's cash in hand: 2000 in, -30 counted, 170 paid in cash (the card payment and B's cash left out) = 1800", Number((await one(`select public.pw_cash_in_hand() as c`)).c) === 1800);
check("user_id fills itself in", (await one(`select count(*) c from public.cash_moves where user_id = $1`, [A])).c == 2);
await expectError("The same ATM message twice is refused", `insert into public.cash_moves (kind, amount, client_ref) values ('in', 2000, 'sms-0000000000000001')`, [], /duplicate key|unique/);
await expectError("A spend row is not a kind any more", `insert into public.cash_moves (kind, amount) values ('spend', 50)`, [], /check/);
await expectError("A negative 'in' is refused", `insert into public.cash_moves (kind, amount) values ('in', -5)`, [], /check/);
await expectError("Zero is refused", `insert into public.cash_moves (kind, amount) values ('fix', 0)`, [], /check/);
await expectError("A cannot add a row for B", `insert into public.cash_moves (user_id, kind, amount) values ($1, 'in', 10)`, [B], /row-level security/);

await as(B, "authenticated");
check("B sees none of A's cash", (await q(`select id from public.cash_moves`)).length === 0);
check("B's cash in hand counts only B's rows", Number((await one(`select public.pw_cash_in_hand() as c`)).c) === -80);
const del = await q(`delete from public.cash_moves returning id`);
check("B cannot delete A's cash rows", del.length === 0);
await as(null, null);
check("A's rows are still there", (await one(`select count(*) c from public.cash_moves where user_id = $1`, [A])).c == 2);
await as(null, "anon");
await expectError("Not logged in: the function is not open", `select public.pw_cash_in_hand()`, [], /permission denied/);
await as(null, null);

// deleting a cash payment gives the cash back
await q(`delete from public.payments where id = $1`, [pa]);
await as(A, "authenticated");
check("Deleting a cash payment gives its cash back (1800 + 120)", Number((await one(`select public.pw_cash_in_hand() as c`)).c) === 1920);
await as(null, null);
// deleting the account removes the wallet
await q(`delete from auth.users where id = $1`, [A]);
check("Deleting the account removes the wallet", (await one(`select count(*) c from public.cash_moves where user_id = $1`, [A])).c == 0);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
