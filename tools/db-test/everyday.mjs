// Checks the second 20 Dec update (supabase/migrations/2026-12-20-everyday.sql) on PGlite with Supabase-like
// roles and auth.uid(): currency, moving money, leftover money at a new month, Goal Savings, repeating payments,
// bank statement import and shared budgets (including who can see and change what).
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const schema = fs.readFileSync(repo + "/supabase/schema.sql", "utf8").replace("create extension if not exists pgcrypto;", "");
const upi = fs.readFileSync(repo + "/supabase/migrations/2026-12-20-upi-payments.sql", "utf8");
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
async function rolling(fn) {           // change months behind the app's back, like time passing
  await as(null, null);
  await db.exec(`select set_config('pennywise.rolling', 'on', false);`);
  await fn();
  await db.exec(`select set_config('pennywise.rolling', 'off', false);`);
}
const num = (v) => (v === null || v === undefined ? v : Number(v));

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
await db.exec(schema);                 // ends with both 20 Dec updates
await db.exec(upi);                    // running the files again, in date order, must be harmless
await db.exec(everyday);
await db.exec(everyday);
console.log("schema + both updates (again) ran");

const A = "aaaaaaaa-0000-0000-0000-000000000001", B = "bbbbbbbb-0000-0000-0000-000000000002", C = "cccccccc-0000-0000-0000-000000000003";
await q(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"username":"asha"}'), ($2, '{"username":"ravi"}'), ($3, '{"username":"chen"}')`, [A, B, C]);
const thisMonth = (await one(`select date_trunc('month', now() at time zone 'Asia/Kolkata')::date::text as m`)).m;
const lastMonth = (await one(`select (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month')::date::text as m`)).m;
const today = (await one(`select extract(day from now() at time zone 'Asia/Kolkata')::int as d,
  extract(day from (date_trunc('month', now() at time zone 'Asia/Kolkata') + interval '1 month - 1 day'))::int as last`));
const ym = thisMonth.slice(0, 4) + thisMonth.slice(5, 7);

// ---------------------------------------------------------------- who can run what
for (const [fn, who, want] of [
  ["public.pw_add_payment(uuid,text,uuid,numeric,text,text,text,text,text,text,timestamptz,boolean)", "authenticated", false],
  ["public.pw_goal_sum(uuid,date,date)", "authenticated", false],
  ["public.pw_run_repeats(uuid)", "authenticated", false],
  ["public.pw_repeat_pay(uuid,public.repeats,date)", "authenticated", false],
  ["public.pw_hourly()", "authenticated", false],
  ["public.pw_invite_code()", "authenticated", false],
  ["public.pw_household_month(uuid)", "authenticated", false],
  ["public.pw_move_budget(uuid,uuid,numeric)", "authenticated", true], ["public.pw_move_budget(uuid,uuid,numeric)", "anon", false],
  ["public.pw_import_payments(jsonb)", "authenticated", true], ["public.pw_import_payments(jsonb)", "anon", false],
  ["public.pw_repeat_now(uuid)", "authenticated", true], ["public.pw_repeat_skip(uuid)", "anon", false],
  ["public.pw_open_app(text)", "authenticated", true], ["public.pw_open_app(text)", "anon", false],
  ["public.pw_create_household(text,text,text)", "authenticated", true], ["public.pw_join_household(text,text)", "anon", false],
  ["public.pw_shared_summary(uuid,date)", "authenticated", true], ["public.pw_shared_summary(uuid,date)", "anon", false]]) {
  const r = await one(`select has_function_privilege($1, $2, 'execute') as ok`, [who, fn]);
  check(`${who} ${want ? "can" : "cannot"} run ${fn.split("(")[0]}`, r.ok === want, r.ok);
}

// ---------------------------------------------------------------- currency
await as(A, "authenticated");
check("currency starts as INR", (await one(`select currency from public.profiles where id = $1`, [A])).currency === "INR");
await q(`update public.profiles set currency = 'USD' where id = $1`, [A]);
check("currency can change", (await one(`select currency from public.profiles where id = $1`, [A])).currency === "USD");
await expectError("currency must be a 3-letter code", `update public.profiles set currency = 'usd' where id = $1`, [A], /currency_check/);
await expectError("leftover choice must be known", `update public.profiles set leftover_mode = 'party' where id = $1`, [A], /leftover_mode_check/);
await q(`update public.profiles set currency = 'INR' where id = $1`, [A]);

// ---------------------------------------------------------------- moving money between categories
await q(`insert into public.budgets (category, amount) values ('Rent', 15000), ('Food', 8000), ('Fun', 2000), ('Income', 50000), ('Goal Savings', 3000)`);
const ids = Object.fromEntries((await q(`select category, id from public.budgets`)).map((r) => [r.category, r.id]));
const bud = async () => Object.fromEntries((await q(`select category, amount::float as a, adjust::float as j, spent::float as s, spent_month::text as m from public.budgets where user_id = $1`, [A])).map((r) => [r.category, r]));
await q(`select public.pw_move_budget($1, $2, 500)`, [ids.Food, ids.Fun]);
let rows = await bud();
check("move: 500 out of Food", rows.Food.a === 7500 && rows.Food.j === -500, rows.Food);
check("move: 500 into Fun", rows.Fun.a === 2500 && rows.Fun.j === 500, rows.Fun);
await expectError("move: not more than is left", `select public.pw_move_budget($1, $2, 7600)`, [ids.Food, ids.Fun], /more than is left in Food/);
await expectError("move: not into Income", `select public.pw_move_budget($1, $2, 10)`, [ids.Food, ids.Income], /Income is not a spending category/);
await expectError("move: two different categories", `select public.pw_move_budget($1, $1, 10)`, [ids.Food], /two different/);
await expectError("move: above zero", `select public.pw_move_budget($1, $2, 0)`, [ids.Food, ids.Fun], /above zero/);
await as(B, "authenticated");
await expectError("move: not someone else's categories", `select public.pw_move_budget($1, $2, 10)`, [ids.Food, ids.Fun], /no longer exists/);
await as(A, "authenticated");
await q(`update public.budgets set amount = 3000 where id = $1`, [ids.Fun]);
rows = await bud();
check("a new plan amount clears this month's adjustment", rows.Fun.a === 3000 && rows.Fun.j === 0, rows.Fun);
await q(`update public.budgets set spent = spent where id = $1`, [ids.Food]);
check("other changes keep the adjustment", (await bud()).Food.j === -500);

// ---------------------------------------------------------------- bank statement import
await q(`select public.pw_record_payment('ref-upi-0000001', $1, 120, 'milk', null, null, 'upi', 'success', 'UPI999')`, [ids.Food]);
const lastMonthNoon = lastMonth + "T12:00:00+05:30";
const res = (await one(`select public.pw_import_payments($1::jsonb) as r`, [JSON.stringify([
  { ref: "imp-0000000001", budget: ids.Food, amount: 200, remark: "eggs", payee_name: "Shop", payee_vpa: "shop@ybl", upi_ref: "UPI111", paid_at: new Date().toISOString() },
  { ref: "imp-0000000002", budget: ids.Food, amount: 300, remark: "veg", upi_ref: "UPI222", paid_at: lastMonthNoon },
  { ref: "imp-0000000003", budget: "not-a-uuid", amount: 50, paid_at: new Date().toISOString() },
  { ref: "imp-0000000004", budget: ids.Food, amount: 120, remark: "milk", upi_ref: "UPI999", paid_at: new Date().toISOString() },
  { ref: "imp-0000000005", budget: ids.Food, amount: 10, paid_at: "2099-01-01T00:00:00Z" },
  { ref: "imp-0000000006", budget: ids.Income, amount: 0, paid_at: new Date().toISOString() }
])])).r;
const st = Object.fromEntries(res.map((x) => [x.ref, x.status]));
check("import: this month's line goes into the budget", st["imp-0000000001"] === "added", res);
check("import: last month's line is history only", st["imp-0000000002"] === "history", res);
check("import: a broken line is an error, the rest carry on", st["imp-0000000003"] === "error", res);
check("import: already paid through PennyWise (same UPI ref) is a duplicate", st["imp-0000000004"] === "duplicate", res);
check("import: a future date is refused", st["imp-0000000005"] === "error" && /still to come/.test(res.find((x) => x.ref === "imp-0000000005").message), res);
check("import: zero is refused", st["imp-0000000006"] === "error", res);
rows = await bud();
check("import: Food went up by 120 + 200 only", rows.Food.s === 320, rows.Food);
const hist = await one(`select spent_month::text as m, method, budget_id from public.payments where client_ref = 'imp-0000000002'`);
check("import: history line keeps its own month and category", hist.m === lastMonth && hist.method === "import" && hist.budget_id === ids.Food, hist);
const again = (await one(`select public.pw_import_payments($1::jsonb) as r`, [JSON.stringify([
  { ref: "imp-0000000001", budget: ids.Food, amount: 200, upi_ref: "UPI111", paid_at: new Date().toISOString() },
  { ref: "imp-0000000002", budget: ids.Food, amount: 300, upi_ref: "UPI222", paid_at: lastMonthNoon }])])).r;
check("import: the same statement twice adds nothing", again.every((x) => x.status === "duplicate") && (await bud()).Food.s === 320, again);
await expectError("import: at most 500 lines", `select public.pw_import_payments($1::jsonb)`, [JSON.stringify(Array.from({ length: 501 }, (_, i) => ({ ref: "x" + i })))], /500/);
await expectError("import: plain record still refuses earlier months",
  `select public.pw_record_payment('ref-old-000001', $1, 10, 'x', null, null, 'manual', null, null, $2::timestamptz)`, [ids.Food, lastMonthNoon], /already closed/);
await as(B, "authenticated");
const bres = (await one(`select public.pw_import_payments($1::jsonb) as r`, [JSON.stringify([{ ref: "imp-b-00000001", budget: ids.Food, amount: 5, paid_at: new Date().toISOString() }])])).r;
check("import: not into someone else's category", bres[0].status === "error", bres);
await as(A, "authenticated");
check("import: their attempt changed nothing", (await bud()).Food.s === 320);

// ---------------------------------------------------------------- repeating payments
check("due day: the 31st is the 28th in Feb 2027", (await one(`select public.pw_due_day(31, '2027-02-01') as d`)).d === 28);
check("due day: the 31st is the 29th in Feb 2028", (await one(`select public.pw_due_day(31, '2028-02-01') as d`)).d === 29);
check("due day: the 31st is the 30th in April", (await one(`select public.pw_due_day(31, '2026-04-01') as d`)).d === 30);
check("due day: the 15th stays the 15th", (await one(`select public.pw_due_day(15, '2026-04-01') as d`)).d === 15);
const rep = async (name, day, mode, budget, extra) => (await one(
  `insert into public.repeats (name, amount, budget_id, category, day_of_month, mode) values ($1, $2, $3, 'x', $4, $5) returning id`,
  [name, extra || 1000, budget, day, mode])).id;
const R1 = await rep("Rent", today.d, "auto", ids.Rent, 15000);
const R2 = await rep("Gym", today.d, "ask", ids.Fun, 1500);
const R3 = today.d < today.last ? await rep("Netflix", today.d + 1, "auto", ids.Fun, 649) : null;
const R5 = await rep("SIP", 1, "auto", ids.Fun, 2000);
await q(`select public.pw_repeat_skip($1)`, [R5]);
await as(B, "authenticated");
await expectError("repeats: not into someone else's category",
  `insert into public.repeats (name, amount, budget_id, day_of_month) values ('x', 1, $1, 1)`, [ids.Rent], /row-level security/);
check("repeats: private", (await one(`select count(*)::int as n from public.repeats`)).n === 0);
await expectError("repeats: cannot add someone else's", `select public.pw_repeat_now($1)`, [R1], /no longer exists/);
await as(A, "authenticated");
let open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
check("open: no new month", open.new_month === false, open);
check("open: tells the page the currency", open.currency === "INR" || /^[A-Z]{3}$/.test(open.currency), open);
check("open: the due auto repeat was added", open.repeats.length === 1 && open.repeats[0].name === "Rent" && num(open.repeats[0].amount) === 15000, open.repeats);
rows = await bud();
check("open: Rent spent 15000", rows.Rent.s === 15000, rows.Rent);
const rp = await one(`select method, client_ref, remark, payee_name from public.payments where client_ref like 'rep-%'`);
check("repeat payment marked as a repeat with this month's ref", rp.method === "repeat" && rp.client_ref === `rep-${R1}-${ym}` && rp.payee_name === "Rent", rp);
check("repeat remembers this month", (await one(`select last_month::text as m from public.repeats where id = $1`, [R1])).m === thisMonth);
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
check("open again: nothing added twice", open.repeats.length === 0 && (await bud()).Rent.s === 15000, open);
check("ask repeat waits for a tap", (await bud()).Fun.s === 0);
await q(`select public.pw_repeat_now($1)`, [R2]);
await q(`select public.pw_repeat_now($1)`, [R2]);
check("tap: added once even when tapped twice", (await bud()).Fun.s === 1500, (await bud()).Fun);
check("a skipped one is not added", (await one(`select count(*)::int as n from public.payments where client_ref like $1`, [`rep-${R5}-%`])).n === 0);
if (R3) check("a repeat due tomorrow waits", (await one(`select count(*)::int as n from public.payments where client_ref like $1`, [`rep-${R3}-%`])).n === 0);
const RX = await rep("Old gym", 1, "auto", ids.Fun, 500);
await q(`update public.repeats set budget_id = null where id = $1`, [RX]);
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
check("a repeat without a category does not break opening", open.repeats.length === 0, open);
await expectError("a repeat without a category asks for one", `select public.pw_repeat_now($1)`, [RX], /Pick a category/);
await q(`delete from public.repeats where id = $1`, [RX]);
// the hourly job adds due repeats for people who did not open the app
await as(C, "authenticated");
await q(`insert into public.budgets (category, amount) values ('Rent', 9000)`);
const cRent = (await one(`select id from public.budgets where user_id = $1`, [C])).id;
await rep("Rent", 1, "auto", cRent, 9000);
await as(null, null);
await q(`select public.pw_hourly()`);
check("hourly job added someone's due repeat", num((await one(`select spent from public.budgets where id = $1`, [cRent])).spent) === 9000);
await q(`select public.pw_hourly()`);
check("hourly job again: not twice", num((await one(`select spent from public.budgets where id = $1`, [cRent])).spent) === 9000);

// ---------------------------------------------------------------- goals for the Goal Savings checks
await as(A, "authenticated");
const W1 = (await one(`insert into public.wishes (name, total_cost, timeline_months, monthly_savings) values ('Phone', 3000, 3, 1000) returning id`)).id;
await as(null, null);
await q(`insert into public.wishes (user_id, name, total_cost, timeline_months, monthly_savings, created_at) values ($1, 'Old trip', 600, 3, 200, now() - interval '2 years')`, [A]);
await q(`insert into public.aspirations (user_id, name, total_cost, timeline_years, monthly_savings, created_at) values ($1, 'Car', 240000, 10, 2000, now() - interval '1 month')`, [A]);
check("goal sum: running goals only (1000 + 2000)", num((await one(`select public.pw_goal_sum($1, $2::date) as s`, [A, thisMonth])).s) === 3000);
check("goal sum: leaving out goals made this month", num((await one(`select public.pw_goal_sum($1, $2::date, $2::date) as s`, [A, thisMonth])).s) === 2000);

// ---------------------------------------------------------------- a new month: leftover "none"
const setLast = async (spent) => rolling(async () => {
  for (const [cat, s] of Object.entries(spent)) await q(`update public.budgets set spent = $1 where user_id = $2 and category = $3`, [s, A, cat]);
  await q(`update public.budgets set spent_month = $1::date where user_id = $2`, [lastMonth, A]);
});
await setLast({ Rent: 15000, Food: 6000, Fun: 3500, "Goal Savings": 3000, Income: 0 });
await as(A, "authenticated");
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
rows = await bud();
check("new month: opening says so", open.new_month === true, open);
check("none: Food back to its plan (8000), adjustment gone", rows.Food.a === 8000 && rows.Food.j === 0 && rows.Food.s === 0, rows.Food);
check("none: Fun stays at its plan", rows.Fun.a === 3000 && rows.Fun.j === 0, rows.Fun);
check("Goal Savings starts with the goals still running", rows["Goal Savings"].s === 3000 && rows["Goal Savings"].a === 3000, rows["Goal Savings"]);
check("Income untouched", rows.Income.a === 50000 && rows.Income.s === 0, rows.Income);
// leftover = (15000-15000) + (7500-6000) + (3000-3500) = 1000
check("none: leftover reported", open.leftover && num(open.leftover.amount) === 1000 && open.leftover.mode === "none" && open.leftover.month === lastMonth, open.leftover);

// ---------------------------------------------------------------- leftover "carry"
await q(`update public.profiles set leftover_mode = 'carry' where id = $1`, [A]);
await setLast({ Rent: 15000, Food: 5000, Fun: 3500, "Goal Savings": 3000 });
await as(A, "authenticated");
await q(`select public.pw_start_month('Asia/Kolkata')`);
rows = await bud();
check("carry: Food 8000 + 3000 left = 11000", rows.Food.a === 11000 && rows.Food.j === 3000, rows.Food);
check("carry: overspent Fun carries nothing", rows.Fun.a === 3000 && rows.Fun.j === 0, rows.Fun);
check("carry: fully spent Rent stays", rows.Rent.a === 15000 && rows.Rent.j === 0, rows.Rent);
await setLast({ Rent: 15000, Food: 0, Fun: 0, "Goal Savings": 3000 });
await as(A, "authenticated");
await q(`select public.pw_start_month('Asia/Kolkata')`);
rows = await bud();
check("carry: unspent money keeps adding up (8000 + 11000)", rows.Food.a === 19000 && rows.Food.j === 11000, rows.Food);
await q(`update public.budgets set amount = 9000 where id = $1`, [ids.Food]);
check("carry: a new plan resets it", (await bud()).Food.a === 9000 && (await bud()).Food.j === 0);
// the first change of the month comes from a page left open (trigger path)
await setLast({ Rent: 15000, Food: 2000, Fun: 3000, "Goal Savings": 4000 });
await as(A, "authenticated");
await q(`update public.budgets set spent = 2000 + 50 where id = $1`, [ids.Food]);
rows = await bud();
check("carry via an old page: Food 9000 + 7000 left, spent only the new 50", rows.Food.a === 16000 && rows.Food.j === 7000 && rows.Food.s === 50, rows.Food);
check("carry via an old page: the rest also started fresh", rows.Rent.s === 0 && rows.Rent.m === thisMonth && rows["Goal Savings"].s === 3000, rows);
await setLast({ "Goal Savings": 3000, Food: 16000 });
await as(A, "authenticated");
await q(`update public.budgets set spent = 3000 + 500 where id = $1`, [ids["Goal Savings"]]);   // a wish made today adds 500
check("Goal Savings via an old page: running goals made before + the new 500",
  (await bud())["Goal Savings"].s === 2000 + 500, (await bud())["Goal Savings"]);

// ---------------------------------------------------------------- leftover "goal"
await q(`update public.profiles set leftover_mode = 'goal', leftover_goal_kind = 'wish', leftover_goal_id = $2 where id = $1`, [A, W1]);
await rolling(async () => {             // back to the plain plan, so the sums below are easy to follow
  for (const [cat, amt] of [["Rent", 15000], ["Food", 8000], ["Fun", 3000]]) await q(`update public.budgets set amount = $1, adjust = 0 where user_id = $2 and category = $3`, [amt, A, cat]);
});
await as(A, "authenticated");
await setLast({ Rent: 15000, Food: 6500, Fun: 2500, "Goal Savings": 3000 });
await as(A, "authenticated");
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
rows = await bud();
// leftover = 0 + (8000-6500) + (3000-2500) = 2000
check("goal: leftover moved into the wish", num((await one(`select saved from public.wishes where id = $1`, [W1])).saved) === 2000);
check("goal: page is told where it went", open.leftover && num(open.leftover.amount) === 2000 && open.leftover.goal === "Phone", open.leftover);
check("goal: categories back to plan", rows.Food.a === 8000 && rows.Food.j === 0, rows.Food);
await setLast({ Rent: 16000, Food: 8000, Fun: 3000, "Goal Savings": 3000 });
await as(A, "authenticated");
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
check("goal: overspent month moves nothing", num((await one(`select saved from public.wishes where id = $1`, [W1])).saved) === 2000 && num(open.leftover.amount) === -1000, open.leftover);
await q(`update public.profiles set leftover_goal_id = gen_random_uuid() where id = $1`, [A]);
await setLast({ Rent: 0, Food: 0, Fun: 0 });
await as(A, "authenticated");
open = (await one(`select public.pw_open_app('Asia/Kolkata') as r`)).r;
check("goal: a deleted goal does not break the new month", open.new_month === true && open.leftover.goal === null, open.leftover);
await as(B, "authenticated");
await q(`update public.profiles set leftover_mode = 'goal', leftover_goal_kind = 'wish', leftover_goal_id = $2 where id = $1`, [B, W1]);
await q(`insert into public.budgets (category, amount) values ('Food', 5000)`);
await rolling(async () => { await q(`update public.budgets set spent_month = $1::date where user_id = $2`, [lastMonth, B]); });
await as(B, "authenticated");
await q(`select public.pw_start_month('Asia/Kolkata')`);
await as(null, null);
check("goal: cannot pour money into someone else's goal", num((await one(`select saved from public.wishes where id = $1`, [W1])).saved) === 2000);

// ---------------------------------------------------------------- shared budgets
await as(A, "authenticated");
const H = (await one(`select public.pw_create_household('  Flat 4B ', 'Asha', 'Asia/Kolkata') as h`)).h;
check("household made", !!H);
check("my households lists it", (await one(`select public.pw_my_households() as r`)).r[0].name === "Flat 4B");
check("households are not readable straight from the table", (await one(`select count(*)::int as n from public.households`)).n === 0);
const inv = (await one(`select public.pw_household_invite($1) as r`, [H])).r;
check("invite code: 8 easy letters/digits", /^[A-HJ-NP-Z2-9]{8}$/.test(inv.code), inv);
let sumA = (await one(`select public.pw_shared_summary($1) as r`, [H])).r;
check("owner sees the code", sumA.household.invite_code === inv.code && sumA.me.role === "owner", sumA.household);
await as(B, "authenticated");
await expectError("not a member: no summary", `select public.pw_shared_summary($1)`, [H], /not in that shared budget/);
check("not a member: no members visible", (await one(`select count(*)::int as n from public.household_members`)).n === 0);
await expectError("wrong code", `select public.pw_join_household('ABCDEFGH', 'Ravi')`, [], /did not work/);
const typed = inv.code.toLowerCase().slice(0, 4) + "-" + inv.code.toLowerCase().slice(4);
check("join with the code (any case, with a dash)", (await one(`select public.pw_join_household($1, 'Ravi') as h`, [typed])).h === H);
check("joining twice is fine", (await one(`select public.pw_join_household($1, 'Ravi') as h`, [inv.code])).h === H);
let sumB = (await one(`select public.pw_shared_summary($1) as r`, [H])).r;
check("a member does not see the invite code", sumB.household.invite_code === null && sumB.me.role === "member", sumB.household);
await expectError("a member cannot add categories",
  `insert into public.shared_categories (household_id, name, amount) values ($1, 'Party', 100)`, [H], /row-level security/);
await expectError("a member cannot invite", `select public.pw_household_invite($1)`, [H], /Only the owner/);
await expectError("a member cannot rename the household", `select public.pw_rename_household($1, 'Mine')`, [H], /Only the owner/);
await as(A, "authenticated");
await q(`insert into public.shared_categories (household_id, name, amount) values ($1, 'Groceries', 6000), ($1, 'Rent', 30000)`, [H]);
const sc = Object.fromEntries((await q(`select name, id from public.shared_categories`)).map((r) => [r.name, r.id]));
await q(`select public.pw_add_shared_spend($1, $2, 30000, 'December rent', 'sh-a-00000001')`, [H, sc.Rent]);
await as(B, "authenticated");
await q(`select public.pw_add_shared_spend($1, $2, 500, 'veg', 'sh-b-00000001')`, [H, sc.Groceries]);
await q(`select public.pw_add_shared_spend($1, $2, 500, 'veg', 'sh-b-00000001')`, [H, sc.Groceries]);
await expectError("shared spend: category must be this household's", `select public.pw_add_shared_spend($1, gen_random_uuid(), 5, 'x', 'sh-b-00000002')`, [H], /not in this shared budget/);
sumB = (await one(`select public.pw_shared_summary($1) as r`, [H])).r;
const paid = Object.fromEntries(sumB.members.map((m) => [m.name, num(m.paid)]));
check("summary: totals, once each", num(sumB.total) === 30500 && sumB.count === 2 && paid.Asha === 30000 && paid.Ravi === 500, { total: sumB.total, paid });
check("summary: category spent", sumB.categories.find((c) => c.name === "Groceries").spent == 500, sumB.categories);
check("summary: newest first, mine marked", sumB.spends[0].remark === "veg" && sumB.spends[0].mine === true && sumB.spends[1].mine === false, sumB.spends);
const aSpend = sumB.spends.find((s) => !s.mine).id, bSpend = sumB.spends.find((s) => s.mine).id;
await q(`delete from public.shared_spends where id = $1`, [aSpend]);
check("a member cannot remove someone else's spend", (await one(`select count(*)::int as n from public.shared_spends where id = $1`, [aSpend])).n === 1);
await q(`select public.pw_rename_member($1, '  Ravi  K ')`, [H]);
check("rename yourself", (await one(`select display_name from public.household_members where user_id = $1`, [B])).display_name === "Ravi K");
await as(C, "authenticated");
await expectError("outsider cannot add spends", `select public.pw_add_shared_spend($1, $2, 5, 'x', 'sh-c-00000001')`, [H, sc.Groceries], /not in that shared budget/);
check("outsider sees no spends", (await one(`select count(*)::int as n from public.shared_spends`)).n === 0);
await expectError("outsider cannot remove people", `select public.pw_remove_member($1, $2)`, [H, B], /Only the owner/);
await as(A, "authenticated");
await q(`delete from public.shared_spends where id = $1`, [bSpend]);
check("the owner can remove any spend", (await one(`select count(*)::int as n from public.shared_spends where id = $1`, [bSpend])).n === 0);
await expectError("owner cannot remove themselves (leave instead)", `select public.pw_remove_member($1, $2)`, [H, A], /leave/);
await q(`select public.pw_remove_member($1, $2)`, [H, B]);
check("owner removed a member", (await one(`select count(*)::int as n from public.household_members where household_id = $1`, [H])).n === 1);
await as(null, null);
await q(`update public.households set invite_expires = now() - interval '1 minute' where id = $1`, [H]);
await as(B, "authenticated");
await expectError("an old code stops working", `select public.pw_join_household($1, 'Ravi')`, [inv.code], /did not work/);
await as(A, "authenticated");
const inv2 = (await one(`select public.pw_household_invite($1) as r`, [H])).r;
await as(B, "authenticated");
await q(`select public.pw_join_household($1, 'Ravi')`, [inv2.code]);
await as(A, "authenticated");
await q(`select public.pw_household_uninvite($1)`, [H]);
await as(C, "authenticated");
await expectError("a stopped code does not work", `select public.pw_join_household($1, 'Chen')`, [inv2.code], /did not work/);
await as(A, "authenticated");
await q(`select public.pw_leave_household($1)`, [H]);
await as(B, "authenticated");
check("when the owner leaves, the next member becomes owner", (await one(`select public.pw_shared_summary($1) as r`, [H])).r.me.role === "owner");
await q(`select public.pw_leave_household($1)`, [H]);
await as(null, null);
check("when the last person leaves, the household is gone", (await one(`select count(*)::int as n from public.households where id = $1`, [H])).n === 0);
// account deletion
await as(B, "authenticated");
const H2 = (await one(`select public.pw_create_household('Trip', 'Ravi') as h`)).h;
const inv3 = (await one(`select public.pw_household_invite($1) as r`, [H2])).r;
await q(`insert into public.shared_categories (household_id, name) values ($1, 'Food')`, [H2]);
const food2 = (await one(`select id from public.shared_categories where household_id = $1`, [H2])).id;
await as(C, "authenticated");
await q(`select public.pw_join_household($1, 'Chen')`, [inv3.code]);
await q(`select public.pw_add_shared_spend($1, $2, 750, 'dinner', 'sh-c-00000009')`, [H2, food2]);
await as(null, null);
await q(`delete from auth.users where id = $1`, [C]);
const gone = await one(`select user_id, member_name, amount from public.shared_spends where client_ref = 'sh-c-00000009'`);
check("deleted account: the spend stays, the name goes", gone && gone.user_id === null && gone.member_name === "Former member" && num(gone.amount) === 750, gone);
check("deleted account: repeats, budgets and memberships gone", Number((await one(`select (select count(*) from public.repeats where user_id = $1) + (select count(*) from public.budgets where user_id = $1) + (select count(*) from public.household_members where user_id = $1) as n`, [C])).n) === 0);
await as(B, "authenticated");
sumB = (await one(`select public.pw_shared_summary($1) as r`, [H2])).r;
check("a former member's spend counts in the total, shown apart", num(sumB.total) === 750 && num(sumB.former_paid) === 750, sumB);
await as(null, null);
await q(`delete from auth.users where id = $1`, [B]);
check("the last member's account deleted: household gone", (await one(`select count(*)::int as n from public.households where id = $1`, [H2])).n === 0);
// 12 people at most
await as(A, "authenticated");
const H3 = (await one(`select public.pw_create_household('Big house', 'Asha') as h`)).h;
const inv4 = (await one(`select public.pw_household_invite($1) as r`, [H3])).r;
let full = null;
for (let i = 0; i < 12; i++) {
  const u = `dddddddd-0000-0000-0000-${String(i).padStart(12, "0")}`;
  await as(null, null);
  await q(`insert into auth.users (id) values ($1)`, [u]);
  await as(u, "authenticated");
  try { await q(`select public.pw_join_household($1, 'P${i}')`, [inv4.code]); } catch (e) { full = { i, msg: e.message }; break; }
}
check("at most 12 people per shared budget", full && full.i === 11 && /12 people/.test(full.msg), full);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
