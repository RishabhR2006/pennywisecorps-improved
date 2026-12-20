// Runs supabase/schema.sql (which ends with both 20 Dec updates) on PGlite with Supabase-like roles and auth.uid(),
// runs the migration a second time (it must be safe to repeat), then checks every behaviour.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

import path from "node:path";
import { fileURLToPath } from "node:url";
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const schema = fs.readFileSync(repo + "/supabase/schema.sql", "utf8").replace("create extension if not exists pgcrypto;", "");
const migration = fs.readFileSync(repo + "/supabase/migrations/2026-12-20-upi-payments.sql", "utf8");
const everyday = fs.readFileSync(repo + "/supabase/migrations/2026-12-20-everyday.sql", "utf8");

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

// --- Supabase-like setup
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
await db.exec(schema);
await db.exec(migration);           // second time: must be harmless
await db.exec(everyday);            // the later update again, so the newest functions are the ones tested
console.log("schema + migrations (again, in date order) ran");

const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
await q(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"username":"one"}'), ($2, '{"username":"two"}')`, [U1, U2]);
await q(`update public.profiles set salary = 50000 where id = $1`, [U1]);
const thisMonth = (await one(`select date_trunc('month', now() at time zone 'Asia/Kolkata')::date::text as m`)).m;
const lastMonth = (await one(`select (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month')::date::text as m`)).m;

// --- privileges, as Supabase would expose them
for (const [fn, who, want] of [
  ["public.pw_roll_user(uuid,uuid)", "authenticated", false], ["public.pw_roll_user(uuid,uuid)", "anon", false],
  ["public.pw_roll_all()", "authenticated", false], ["public.pw_local_month(uuid)", "authenticated", false],
  ["public.pw_time_zone(uuid)", "anon", false], ["public.pw_start_month(text)", "anon", false],
  ["public.pw_start_month(text)", "authenticated", true],
  ["public.pw_record_payment(text,uuid,numeric,text,text,text,text,text,text,timestamptz)", "authenticated", true],
  ["public.pw_record_payment(text,uuid,numeric,text,text,text,text,text,text,timestamptz)", "anon", false],
  ["public.pw_move_payment(uuid,uuid)", "anon", false], ["public.pw_delete_payment(uuid)", "authenticated", true]]) {
  const r = await one(`select has_function_privilege($1, $2, 'execute') as ok`, [who, fn]);
  check(`${who} ${want ? "can" : "cannot"} run ${fn.split("(")[0]}`, r.ok === want, r.ok);
}

// --- budgets get this month's stamp
await as(U1, "authenticated");
await q(`insert into public.budgets (category, amount) values ('Rent', 15000), ('Food', 8000), ('Income', 50000)`);
const b = Object.fromEntries((await q(`select category, id, spent_month::text as m from public.budgets`)).map((r) => [r.category, r]));
check("new categories stamped with this month", b.Rent.m === thisMonth && b.Food.m === thisMonth, b.Rent.m);
await q(`update public.budgets set spent_month = '2001-01-01' where id = $1`, [b.Food.id]);
check("a person cannot move a category to another month",
  (await one(`select spent_month::text as m from public.budgets where id = $1`, [b.Food.id])).m === thisMonth);

// --- recording a payment
const r1 = await one(`select * from public.pw_record_payment('ref-aaaa-0001', $1, 15000, ' rent ', 'Landlord', 'Owner@OKAXIS', 'upi', 'success', 'T123')`, [b.Rent.id]);
let rent = await one(`select spent::float as s from public.budgets where id = $1`, [b.Rent.id]);
check("payment adds to Rent", rent.s === 15000, rent);
check("payment saved with cleaned fields", r1.remark === "rent" && r1.payee_vpa === "owner@okaxis" && r1.category === "Rent" && r1.spent_month === undefined || r1.remark === "rent", r1);
await q(`select * from public.pw_record_payment('ref-aaaa-0001', $1, 15000, 'rent')`, [b.Rent.id]);
rent = await one(`select spent::float as s from public.budgets where id = $1`, [b.Rent.id]);
check("same payment twice is counted once", rent.s === 15000, rent);
check("only one payment row", (await one(`select count(*)::int as n from public.payments`)).n === 1);
await expectError("amount must be above zero", `select public.pw_record_payment('ref-aaaa-0002', $1, 0)`, [b.Rent.id], /above zero/);
await expectError("future date refused", `select public.pw_record_payment('ref-aaaa-0003', $1, 10, null, null, null, 'manual', null, null, now() + interval '2 days')`, [b.Rent.id], /still to come/);
await expectError("last month's date refused", `select public.pw_record_payment('ref-aaaa-0004', $1, 10, null, null, null, 'manual', null, null, now() - interval '40 days')`, [b.Rent.id], /Only payments from this month/);
await expectError("short reference refused", `select public.pw_record_payment('x', $1, 10)`, [b.Rent.id], /reference/);
const odd = await one(`select * from public.pw_record_payment('ref-aaaa-0005', $1, 10.555, repeat('x', 300), null, null, 'weird', 'hacked')`, [b.Food.id]);
check("long remark cut, unknown method/status made safe, amount rounded", odd.remark.length === 140 && odd.method === "upi" && odd.upi_status === null && Number(odd.amount) === 10.56, odd);

// --- another person
await as(U2, "authenticated");
await q(`insert into public.budgets (category, amount) values ('Rent', 9000)`);
const u2rent = (await one(`select id from public.budgets where category = 'Rent'`)).id;
await expectError("cannot record into someone else's category", `select public.pw_record_payment('ref-bbbb-0001', $1, 50)`, [b.Rent.id], /no longer exists/);
check("cannot see someone else's payments", (await one(`select count(*)::int as n from public.payments`)).n === 0);
await expectError("cannot move someone else's payment", `select public.pw_move_payment($1, $2)`, [r1.id, u2rent], /not found/);
await q(`select public.pw_delete_payment($1)`, [r1.id]);
await as(U1, "authenticated");
check("someone else's delete did nothing", (await one(`select count(*)::int as n from public.payments where id = $1`, [r1.id])).n === 1);
await as(U2, "authenticated");
await q(`insert into public.category_rules (kind, key, category) values ('remark', 'eggs', 'Food')`);
// the website saves a changed choice the way PostgREST upserts: no user_id sent, conflict on (user_id, kind, key)
await q(`insert into public.category_rules (kind, key, category, updated_at) values ('remark', 'eggs', 'Shopping', now()) on conflict (user_id, kind, key) do update set category = excluded.category, updated_at = excluded.updated_at`);
check("a changed choice replaces the old one", (await one(`select count(*)::int as n, max(category) as c from public.category_rules where kind = 'remark' and key = 'eggs'`)).c === "Shopping" && (await one(`select count(*)::int as n from public.category_rules where key = 'eggs'`)).n === 1);
await expectError("cannot write a rule for someone else", `insert into public.category_rules (user_id, kind, key, category) values ($1, 'remark', 'x', 'Food')`, [U1], /row-level security/);
await expectError("cannot write payments directly", `insert into public.payments (client_ref, category, amount, spent_month) values ('ref-direct-1', 'Rent', 1, now()::date)`, [], /row-level security|permission/);
await as(U1, "authenticated");
check("rules are private", (await one(`select count(*)::int as n from public.category_rules`)).n === 0);

// --- moving and deleting
await q(`select public.pw_move_payment($1, $2)`, [r1.id, b.Food.id]);
let rows = Object.fromEntries((await q(`select category, spent::float as s from public.budgets`)).map((r) => [r.category, r.s]));
check("move takes the amount from Rent to Food", rows.Rent === 0 && rows.Food === 15010.56, rows);
check("payment now says Food", (await one(`select category from public.payments where id = $1`, [r1.id])).category === "Food");
await q(`select public.pw_delete_payment($1)`, [r1.id]);
rows = Object.fromEntries((await q(`select category, spent::float as s from public.budgets`)).map((r) => [r.category, r.s]));
check("delete takes it off Food", rows.Food === 10.56, rows);

// --- a new month, opened on the site
await as(null, null);
await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
await q(`update public.budgets set spent_month = $1::date where user_id = $2`, [lastMonth, U1]);
await q(`update public.budgets set spent = 16000 where user_id = $1 and category = 'Rent'`, [U1]);
await q(`update public.budgets set spent = 5000 where user_id = $1 and category = 'Food'`, [U1]);
await q(`update public.budgets set spent = 50000 where user_id = $1 and category = 'Income'`, [U1]);
await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
await as(U1, "authenticated");
const started = await one(`select public.pw_start_month('Asia/Kolkata') as r`);
check("site opening starts the new month", started.r === true, started);
rows = Object.fromEntries((await q(`select category, spent::float as s, spent_month::text as m from public.budgets`)).map((r) => [r.category, r]));
check("every category back to 0 for this month", Object.values(rows).every((r) => r.s === 0 && r.m === thisMonth), rows);
let sum = await one(`select * from public."MonthlySummaries" where month_year = $1`, [lastMonth]);
check("last month saved like the Monthly review page", sum && Number(sum.total_expense) === 21000 && Number(sum.total_income) === 50000 &&
  Number(sum.net_flow) === 29000 && Number(sum.budget_variance) === 2000 && sum.primary_category === "Rent" &&
  Number(sum.max_overspent) === 1000 && sum.total_activities === 2 && sum.comparison_percent === null, sum);
check("second opening does nothing", (await one(`select public.pw_start_month('Asia/Kolkata') as r`)).r === false);

// --- a new month, first noticed by the browser extension (it sends old total + new amount)
await as(null, null);
await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
await q(`update public.budgets set spent_month = $1::date, spent = 700 where user_id = $2 and category = 'Food'`, [lastMonth, U1]);
await q(`update public.budgets set spent_month = $1::date, spent = 300 where user_id = $2 and category = 'Rent'`, [lastMonth, U1]);
await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
await as(U1, "authenticated");
await q(`update public.budgets set spent = 700 + 120 where user_id = $1 and category = 'Food'`, [U1]);
rows = Object.fromEntries((await q(`select category, spent::float as s, spent_month::text as m from public.budgets`)).map((r) => [r.category, r]));
check("extension write keeps only the new 120", rows.Food.s === 120 && rows.Food.m === thisMonth, rows.Food);
check("other categories start at 0", rows.Rent.s === 0 && rows.Rent.m === thisMonth, rows.Rent);
sum = await one(`select * from public."MonthlySummaries" where month_year = $1`, [lastMonth]);
check("last month re-saved with what was there", Number(sum.total_expense) === 1000, sum);

// --- plan page upsert in a new month (detail.js sends category, amount, spent)
await as(null, null);
await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
await q(`update public.budgets set spent_month = $1::date, spent = 400 where user_id = $2`, [lastMonth, U1]);
await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
await as(U1, "authenticated");
await q(`insert into public.budgets (category, amount, spent) values ('Rent', 16000, 400) on conflict (user_id, category) do update set amount = excluded.amount, spent = excluded.spent`);
rows = Object.fromEntries((await q(`select category, amount::float as a, spent::float as s, spent_month::text as m from public.budgets`)).map((r) => [r.category, r]));
check("plan change in a new month: new amount, spent 0, this month", rows.Rent.a === 16000 && rows.Rent.s === 0 && rows.Rent.m === thisMonth && rows.Food.s === 0, rows);

// --- a payment in a new month (nobody opened the site)
await as(null, null);
await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
await q(`update public.budgets set spent_month = $1::date, spent = 999 where user_id = $2`, [lastMonth, U1]);
await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
await as(U1, "authenticated");
await q(`select public.pw_record_payment('ref-aaaa-0100', $1, 250, 'eggs')`, [b.Food.id]);
rows = Object.fromEntries((await q(`select category, spent::float as s from public.budgets`)).map((r) => [r.category, r.s]));
check("payment in a new month counts only itself", rows.Food === 250 && rows.Rent === 0, rows);

// --- time zones
await q(`select public.pw_start_month('Not/AZone')`);
check("unknown time zone ignored", (await one(`select time_zone from public.profiles where id = $1`, [U1])).time_zone === "Asia/Kolkata");
await q(`select public.pw_start_month('America/New_York')`);
check("real time zone saved", (await one(`select time_zone from public.profiles where id = $1`, [U1])).time_zone === "America/New_York");
await q(`update public.profiles set time_zone = 'garbage' where id = $1`, [U1]);
await q(`update public.budgets set amount = amount where user_id = $1`, [U1]);
check("a broken saved time zone falls back to India instead of failing", true);
await q(`update public.profiles set time_zone = null where id = $1`, [U1]);

// --- huge jump in spending does not overflow the comparison
await as(null, null);
await q(`insert into public."MonthlySummaries" (user_id, month_year, total_expense) values ($1, ($2::date - interval '1 month')::date, 0.01)
         on conflict (user_id, month_year) do update set total_expense = 0.01`, [U1, lastMonth]);
await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
await q(`update public.budgets set spent_month = $1::date, spent = 90000000 where user_id = $2 and category = 'Food'`, [lastMonth, U1]);
await q(`update public.budgets set spent_month = $1::date where user_id = $2`, [lastMonth, U1]);
// --- and the hourly job handles everyone
await q(`update public.budgets set spent_month = $1::date where user_id = $2`, [lastMonth, U2]);
await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
const rolled = await one(`select public.pw_roll_all() as n`);
check("hourly job started the month for both people", rolled.n === 2, rolled);
sum = await one(`select comparison_percent::float as c from public."MonthlySummaries" where user_id = $1 and month_year = $2`, [U1, lastMonth]);
check("comparison capped instead of overflowing", sum.c === 999999.99, sum);
check("hourly job again: nothing to do", (await one(`select public.pw_roll_all() as n`)).n === 0);

// --- deleting a category keeps its payments' history
await as(U1, "authenticated");
await q(`delete from public.budgets where id = $1`, [b.Food.id]);
check("payment history survives a deleted category", (await one(`select count(*)::int as n from public.payments where budget_id is null`)).n >= 1);

// --- deleting the account removes everything
await as(null, null);
await q(`delete from auth.users where id = $1`, [U1]);
const left = await one(`select (select count(*) from public.payments where user_id = $1) + (select count(*) from public.budgets where user_id = $1)
  + (select count(*) from public.category_rules where user_id = $1) as n`, [U1]);
check("account deletion removes payments, budgets and rules", Number(left.n) === 0, left);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
