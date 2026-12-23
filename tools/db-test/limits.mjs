// Checks the 23 Dec update (supabase/migrations/2026-12-23-limits.sql) on PGlite: row caps, speed caps, text lengths,
// who may touch the counters, and that normal use, imports and the hourly job still work.
//   node limits.mjs
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const schema = fs.readFileSync(repo + "/supabase/schema.sql", "utf8").replace("create extension if not exists pgcrypto;", "");
const update = fs.readFileSync(repo + "/supabase/migrations/2026-12-23-limits.sql", "utf8");
const db = new PGlite();
let failures = 0, passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log("  ok   " + name); }
  else { failures++; console.log("  FAIL " + name + (detail !== undefined ? "  ->  " + JSON.stringify(detail) : "")); }
}
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
async function refused(name, sql, params, pattern) {
  try { await db.query(sql, params); check(name, false, "no error"); }
  catch (e) { check(name, pattern.test(e.message + " " + e.code), e.message + " " + e.code); }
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
await db.exec(schema); await db.exec(update); await db.exec(update);
check("the update runs again without harm", true);

const A = "aaaaaaaa-0000-0000-0000-000000000001", B = "bbbbbbbb-0000-0000-0000-000000000002";
await q(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"username":"asha"}'), ($2, '{"username":"ravi"}')`, [A, B]);

// every table: row security on, and every table people can add to has a cap
const tables = await q(`select c.relname t, c.relrowsecurity rls, exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'zz_limit_rows') cap
                          from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`);
check("row security is on for all " + tables.length + " tables", tables.every((t) => t.rls), tables.filter((t) => !t.rls));
const noCap = ["profiles", "media_services", "households", "household_members", "pw_usage"];   // one row each / read only / capped in their functions / closed
check("every other table has a cap", tables.every((t) => t.cap || noCap.includes(t.t)), tables.filter((t) => !t.cap).map((t) => t.t));

await as(null, "anon");
await refused("a visitor who is not logged in cannot add a wish", `insert into public.wishes (user_id, name, total_cost, timeline_months, monthly_savings) values ($1, 'x', 1, 1, 1)`, [A], /denied|security/i);
check("and sees no wishes, budgets or payments", (await q(`select 1 from public.wishes union all select 1 from public.budgets union all select 1 from public.payments`)).length === 0);
await refused("the counters are closed to visitors", `select * from public.pw_usage`, [], /denied/);

await as(A, "authenticated");
await refused("the counters are closed to people logged in", `select * from public.pw_usage`, [], /denied/);
await refused("and cannot be reset by them", `delete from public.pw_usage`, [], /denied/);
await q(`insert into public.budgets (category, amount) values ('Food', 5000)`);
const food = (await one(`select id from public.budgets where category = 'Food'`)).id;
for (let i = 0; i < 30; i++) await q(`insert into public.budgets (category, amount) values ('Food', $1) on conflict (user_id, category) do update set amount = excluded.amount`, [5000 + i]);
check("changing the plan 30 times is fine", Number((await one(`select amount from public.budgets where id = $1`, [food])).amount) === 5029);
const pay = await one(`select * from public.pw_record_payment('cash-ref-0001', $1, 120, 'eggs')`, [food]);
check("a payment is recorded as before", Number(pay.amount) === 120);
const today = new Date().toISOString();
const imp = await one(`select public.pw_import_payments($1::jsonb) r`, [JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ ref: "imp-ref-" + i, budget: food, amount: 1, remark: "tea", paid_at: today })))]);
check("a 500-line statement still imports", imp.r.filter((x) => x.status === "added" || x.status === "history").length === 500, imp.r[0]);

// total cap: 200 wishes, over several 10-minute spells
const wish = `insert into public.wishes (name, total_cost, timeline_months, monthly_savings) values ('w', 10, 1, 10)`;
for (let i = 0; i < 100; i++) await q(wish);
await refused("wish 101 within 10 minutes is refused with a 429", wish, [], /a lot at once.*PT429/);
await as(B, "authenticated");
await q(wish);
check("someone else is not affected", Number((await one(`select count(*) c from public.wishes`)).c) === 1);
await as(null, null);
await q(`update public.pw_usage set window_start = now() - interval '11 minutes'`);
await as(A, "authenticated");
for (let i = 0; i < 100; i++) await q(wish);
check("after 10 minutes adding works again", Number((await one(`select count(*) c from public.wishes`)).c) === 200);
await as(null, null); await q(`update public.pw_usage set window_start = now() - interval '11 minutes'`); await as(A, "authenticated");
await refused("wish 201 is refused: the list is full", wish, [], /list is full \(200 at most\).*PT409/);
await q(`delete from public.wishes where id in (select id from public.wishes limit 1)`);
await q(wish);
check("after deleting one there is room again", true);

// text lengths
await refused("a huge bill note is refused", `insert into public.bills (bill_type, bill_name, amount, notes) values ('Rent', 'Home', 1, repeat('x', 2001))`, [], /pw_len_notes/);
await q(`insert into public.bills (bill_type, bill_name, amount, notes, icon_emoji) values ('Rent', 'Home', 1, repeat('x', 2000), '👨‍👩‍👧‍👦')`);
check("a long but fair note is fine", true);
await refused("a 2 MB photo is refused", `update public.profiles set avatar_base64 = repeat('x', 2000000) where id = $1`, [A], /pw_len_avatar/);
await q(`update public.profiles set avatar_base64 = repeat('x', 200000) where id = $1`, [A]);
check("a normal photo is fine", true);

// deleting the account removes the counters too; the hourly job is never limited and survives one bad account
await as(null, null);
await q(`insert into public.budgets (user_id, category, amount) values ($1, 'Rent', 100)`, [B]);
await db.exec(`set session_replication_role = replica`);
await q(`update public.budgets set spent_month = date '2026-01-01'`);
await q(`update public.budgets set amount = 0, spent = 999999999999 where user_id = $1`, [A]);
await q(`insert into public.budgets (user_id, category, amount, spent, spent_month) values ($1, 'Big', 0, 999999999999, '2026-01-01')`, [A]);
await db.exec(`set session_replication_role = origin`);
await q(`select public.pw_hourly()`);
check("one account that cannot be closed does not stop the job for the others",
  (await one(`select spent_month > date '2026-01-01' ok from public.budgets where user_id = $1 and category = 'Rent'`, [B])).ok === true);
check("(that account really could not be closed)", (await one(`select count(*) c from public.budgets where user_id = $1 and spent_month > date '2026-01-01'`, [A])).c == 0);
await as(B, "authenticated");
await q(`select public.delete_my_account()`);
await as(null, null);
check("deleting the account clears its counters", (await q(`select 1 from public.pw_usage where user_id = $1`, [B])).length === 0);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
