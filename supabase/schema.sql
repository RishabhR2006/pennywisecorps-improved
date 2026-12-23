-- PennyWise database setup.
-- Paste all of this into the Supabase SQL Editor (New query) and click Run. Safe to run more than once.
-- Tables and columns match what the pages read and write. Every table is private to its owner (Row Level Security),
-- except media_services, which everyone can read.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles (one row per user)
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text unique,
  first_name    text,
  last_name     text,
  gender        text,
  dob           date,
  occupation    text,
  organization  text,
  salary        numeric(14,2),
  avatar_base64 text,
  created_at    timestamptz not null default now()
);

-- Create the profile row automatically when someone signs up (works even if email confirmation is on).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, first_name, last_name)
  values (new.id,
          new.raw_user_meta_data ->> 'username',
          new.raw_user_meta_data ->> 'first_name',
          new.raw_user_meta_data ->> 'last_name')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- budgets (one row per category per user)
create table if not exists public.budgets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category   text not null,
  amount     numeric(14,2) not null default 0,
  spent      numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, category)
);

-- ---------------------------------------------------------------- monthly recap (written by monthly_review.html)
create table if not exists public."MonthlySummaries" (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month_year         date not null,                 -- first day of the month, e.g. 2026-11-01
  total_expense      numeric(14,2) default 0,
  total_income       numeric(14,2) default 0,
  net_flow           numeric(14,2) default 0,
  budget_variance    numeric(14,2) default 0,
  primary_category   text,
  max_overspent      numeric(14,2) default 0,
  comparison_percent numeric(8,2) default 0,
  total_activities   integer default 0,
  created_at         timestamptz not null default now(),
  unique (user_id, month_year)
);

-- ---------------------------------------------------------------- long-term goals (aspiration.html)
create table if not exists public.aspirations (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null,
  total_cost      numeric(14,2) not null,
  timeline_years  integer not null check (timeline_years > 0),
  monthly_savings numeric(14,2) not null,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- short-term wishes (wish.html)
create table if not exists public.wishes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null,
  total_cost      numeric(14,2) not null,
  timeline_months integer not null check (timeline_months > 0),
  monthly_savings numeric(14,2) not null,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- bills (recharge.html)
create table if not exists public.bills (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bill_type    text not null,
  bill_name    text not null,
  amount       numeric(14,2) not null,
  due_date     date,
  payment_link text,
  notes        text,
  icon_emoji   text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- streaming services (ott.html, shared, read-only)
create table if not exists public.media_services (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  logo_url   text,
  link_url   text,
  plans      jsonb not null default '[]'::jsonb,   -- [{ "name": "Mobile", "price": 149, "resolution": "480p" }, ...]
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Row Level Security
alter table public.profiles           enable row level security;
alter table public.budgets            enable row level security;
alter table public."MonthlySummaries" enable row level security;
alter table public.aspirations        enable row level security;
alter table public.wishes             enable row level security;
alter table public.bills              enable row level security;
alter table public.media_services     enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['budgets', 'MonthlySummaries', 'aspirations', 'wishes', 'bills'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated '
                   'using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop policy if exists "anyone can read" on public.media_services;
create policy "anyone can read" on public.media_services for select to anon, authenticated using (true);

-- ---------------------------------------------------------------- starter streaming services
-- Monthly prices in India as published in 2024; check the providers' sites and edit them in the Table Editor.
insert into public.media_services (name, link_url, plans) values
  ('Netflix', 'https://www.netflix.com/in/',
   '[{"name":"Mobile","price":149,"resolution":"480p"},{"name":"Basic","price":199,"resolution":"720p"},
     {"name":"Standard","price":499,"resolution":"1080p"},{"name":"Premium","price":649,"resolution":"4K"}]'),
  ('Amazon Prime Video', 'https://www.primevideo.com/',
   '[{"name":"Prime monthly","price":299,"resolution":"4K"}]'),
  ('YouTube Premium', 'https://www.youtube.com/premium',
   '[{"name":"Individual","price":149,"resolution":"4K"}]')
on conflict (name) do nothing;

-- ---------------------------------------------------------------- delete my account (Profile page, "Delete my account")
-- Lets a logged-in person delete their own account, and only their own. Every table above points at auth.users
-- with "on delete cascade", so the profile, budgets, monthly reviews, wishes, goals and bills go with it.
-- Runs with the rights of its owner (security definer) because people cannot delete from auth.users themselves.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- UPI payments, remembered categories, fresh start each month
-- (added 20 Dec 2026; the same as supabase/migrations/2026-12-20-upi-payments.sql)
--
-- What it adds:
--   * profiles.time_zone      where the person lives, so "this month" is their month, in any country
--   * budgets.spent_month     which month a category's "spent" belongs to
--   * a new month starts at nothing spent: the month that ended is saved to MonthlySummaries first (worked out
--     exactly as the Monthly review page does), then every category goes back to 0. This happens when the site is
--     opened (pw_start_month), on the first spending change of the month from anywhere (including the browser
--     extension), and from an hourly job.
--   * payments                every payment recorded through PennyWise (UPI or typed in), private to its owner
--   * category_rules          which category a person chose for a remark or a UPI ID, so it is reused next time
--   * pw_record_payment / pw_move_payment / pw_delete_payment: change a payment and its category's "spent"
--     together, so the two can never disagree, and a payment is never counted twice.

-- ---------------------------------------------------------------- time zone and "this month"
alter table public.profiles add column if not exists time_zone text;

-- The person's time zone if it is a real one, else India.
create or replace function public.pw_time_zone(uid uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  select p.time_zone into tz from public.profiles p where p.id = uid;
  if tz is null then
    return 'Asia/Kolkata';
  end if;
  begin
    perform now() at time zone tz;
    return tz;
  exception when others then
    return 'Asia/Kolkata';
  end;
end;
$$;

-- First day of the month the person is in right now.
create or replace function public.pw_local_month(uid uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('month', now() at time zone public.pw_time_zone(uid))::date
$$;

revoke all on function public.pw_time_zone(uuid) from public, anon, authenticated;
revoke all on function public.pw_local_month(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- which month "spent" belongs to
alter table public.budgets add column if not exists spent_month date;
update public.budgets b set spent_month = public.pw_local_month(b.user_id) where b.spent_month is null;
alter table public.budgets alter column spent_month set not null;

-- Close the month that ended for one person: save it to MonthlySummaries, then set every category back to 0.
-- skip: a category being changed right now by the budgets trigger (it handles that row itself).
create or replace function public.pw_roll_user(uid uuid, skip uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur        date := public.pw_local_month(uid);
  last_month date;
  n          integer;
  total      numeric;
  variance   numeric;
  worst      text;
  worst_over numeric;
  income     numeric;
  prev       numeric;
  pct        numeric;
begin
  -- One at a time per person: two tabs, a payment and the hourly job can all arrive together.
  perform pg_advisory_xact_lock(hashtext('pennywise-new-month'), hashtext(uid::text));

  select max(spent_month) into last_month from public.budgets where user_id = uid and spent_month < cur;
  if last_month is null then
    return false;
  end if;

  -- How that month ended, worked out the same way as the Monthly review page (income category left out).
  select count(*), coalesce(sum(spent), 0), coalesce(sum(amount - spent), 0)
    into n, total, variance
    from public.budgets
   where user_id = uid and spent_month < cur and lower(category) <> 'income';

  if n > 0 then
    select category, spent - amount into worst, worst_over
      from public.budgets
     where user_id = uid and spent_month < cur and lower(category) <> 'income' and spent > amount
     order by spent - amount desc, created_at asc
     limit 1;
    select salary into income from public.profiles where id = uid;
    select total_expense into prev
      from public."MonthlySummaries"
     where user_id = uid and month_year = (last_month - interval '1 month')::date;
    if coalesce(prev, 0) > 0 then
      pct := greatest(least(round((total - prev) / prev * 100, 2), 999999.99), -999999.99);
    end if;

    insert into public."MonthlySummaries"
      (user_id, month_year, total_expense, total_income, net_flow, budget_variance,
       primary_category, max_overspent, comparison_percent, total_activities)
    values
      (uid, last_month, total, coalesce(income, 0), coalesce(income, 0) - total, variance,
       coalesce(worst, 'N/A'), coalesce(worst_over, 0), pct, n)
    on conflict (user_id, month_year) do update set
      total_expense      = excluded.total_expense,
      total_income       = excluded.total_income,
      net_flow           = excluded.net_flow,
      budget_variance    = excluded.budget_variance,
      primary_category   = excluded.primary_category,
      max_overspent      = excluded.max_overspent,
      comparison_percent = excluded.comparison_percent,
      total_activities   = excluded.total_activities;
  end if;

  -- The flag tells the budgets trigger below that this change is the fresh start itself.
  perform set_config('pennywise.rolling', 'on', true);
  update public.budgets
     set spent = 0, spent_month = cur
   where user_id = uid and spent_month < cur and id is distinct from skip;
  perform set_config('pennywise.rolling', 'off', true);
  return true;
end;
$$;

revoke all on function public.pw_roll_user(uuid, uuid) from public, anon, authenticated;

-- Every new or changed category: stamp the month. The first change in a new month closes the old month first and
-- keeps only what this change added (a page left open since last month sends last month's total plus the new amount).
create or replace function public.pw_budget_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur date;
begin
  if current_setting('pennywise.rolling', true) = 'on' then
    return new;
  end if;
  cur := public.pw_local_month(new.user_id);
  if tg_op = 'INSERT' then
    new.spent_month := cur;
    return new;
  end if;
  if old.spent_month < cur then
    perform public.pw_roll_user(old.user_id, old.id);
    new.spent := greatest(new.spent - old.spent, 0);
    new.spent_month := cur;
  else
    new.spent_month := old.spent_month;
  end if;
  return new;
end;
$$;

drop trigger if exists budgets_month on public.budgets;
create trigger budgets_month before insert or update on public.budgets
  for each row execute function public.pw_budget_month();

-- Called by the website when a page opens: remembers the person's time zone and starts a new month if one began.
-- Returns true when it just started a new month (the page then reloads to show it).
create or replace function public.pw_start_month(p_time_zone text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if p_time_zone is not null and char_length(p_time_zone) <= 64
     and exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    update public.profiles set time_zone = p_time_zone
     where id = uid and time_zone is distinct from p_time_zone;
  end if;
  return public.pw_roll_user(uid, null);
end;
$$;

revoke all on function public.pw_start_month(text) from public, anon;
grant execute on function public.pw_start_month(text) to authenticated;

-- For the hourly job: start the new month for everyone whose month has changed.
create or replace function public.pw_roll_all()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select distinct b.user_id from public.budgets b where b.spent_month < public.pw_local_month(b.user_id)
  loop
    if public.pw_roll_user(r.user_id, null) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

revoke all on function public.pw_roll_all() from public, anon, authenticated;

-- ---------------------------------------------------------------- payments
create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_ref  text not null check (char_length(client_ref) between 8 and 64),  -- made by the app before paying
  budget_id   uuid references public.budgets (id) on delete set null,
  category    text not null check (char_length(category) between 1 and 80),
  amount      numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  remark      text check (char_length(remark) <= 140),
  payee_name  text check (char_length(payee_name) <= 100),
  payee_vpa   text check (char_length(payee_vpa) <= 100),
  method      text not null default 'upi' check (method in ('upi', 'manual', 'message')),
  upi_status  text check (upi_status in ('success', 'submitted', 'confirmed')),
  upi_ref     text check (char_length(upi_ref) <= 64),
  spent_month date not null,
  paid_at     timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (user_id, client_ref)
);

create index if not exists payments_user_paid on public.payments (user_id, paid_at desc);

alter table public.payments enable row level security;
-- People can read their own payments. Changes go through the functions below, which keep "spent" in step.
drop policy if exists "own rows" on public.payments;
drop policy if exists "read own" on public.payments;
create policy "read own" on public.payments for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- remembered categories
create table if not exists public.category_rules (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('remark', 'payee')),
  key        text not null check (char_length(key) between 1 and 120),
  category   text not null check (char_length(category) between 1 and 80),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, key)
);

alter table public.category_rules enable row level security;
drop policy if exists "own rows" on public.category_rules;
create policy "own rows" on public.category_rules for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- recording, moving and deleting payments
-- Adds the payment to its category's "spent" and saves it, in one step. The same client_ref twice (a second tap,
-- a retry after a lost connection) returns the first record and adds nothing.
create or replace function public.pw_record_payment(
  p_client_ref text,
  p_budget     uuid,
  p_amount     numeric,
  p_remark     text default null,
  p_payee_name text default null,
  p_payee_vpa  text default null,
  p_method     text default 'upi',
  p_upi_status text default null,
  p_upi_ref    text default null,
  p_paid_at    timestamptz default null
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  amt  numeric;
  paid timestamptz := coalesce(p_paid_at, now());
  b    public.budgets;
  p    public.payments;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if p_client_ref is null or char_length(p_client_ref) not between 8 and 64 then
    raise exception 'Missing payment reference' using errcode = '22023';
  end if;

  select * into p from public.payments where user_id = uid and client_ref = p_client_ref;
  if found then
    return p;
  end if;

  amt := round(p_amount, 2);
  if amt is null or amt <= 0 or amt > 100000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;
  if paid > now() + interval '10 minutes' then
    raise exception 'That date is still to come' using errcode = '22023';
  end if;

  perform public.pw_roll_user(uid, null);
  if date_trunc('month', paid at time zone public.pw_time_zone(uid))::date < public.pw_local_month(uid) then
    raise exception 'Only payments from this month can be added. Earlier months are already closed.'
      using errcode = '22023';
  end if;

  begin
    update public.budgets set spent = round(spent + amt, 2)
     where id = p_budget and user_id = uid
    returning * into b;
    if not found then
      raise exception 'That budget category no longer exists' using errcode = 'P0002';
    end if;

    insert into public.payments
      (user_id, client_ref, budget_id, category, amount, remark, payee_name, payee_vpa, method,
       upi_status, upi_ref, spent_month, paid_at)
    values
      (uid, p_client_ref, b.id, b.category, amt,
       nullif(left(btrim(coalesce(p_remark, '')), 140), ''),
       nullif(left(btrim(coalesce(p_payee_name, '')), 100), ''),
       nullif(left(lower(btrim(coalesce(p_payee_vpa, ''))), 100), ''),
       case when p_method in ('upi', 'manual', 'message') then p_method else 'upi' end,
       case when p_upi_status in ('success', 'submitted', 'confirmed') then p_upi_status end,
       nullif(left(btrim(coalesce(p_upi_ref, '')), 64), ''),
       b.spent_month, paid)
    returning * into p;
  exception when unique_violation then
    -- The same payment arrived twice at the same moment: the other one was saved; this one adds nothing.
    select * into p from public.payments where user_id = uid and client_ref = p_client_ref;
  end;
  return p;
end;
$$;

-- Files a payment under another category. A payment from this month moves its amount too.
create or replace function public.pw_move_payment(p_payment uuid, p_budget uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p   public.payments;
  nb  public.budgets;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  perform public.pw_roll_user(uid, null);
  select * into p from public.payments where id = p_payment and user_id = uid for update;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  select * into nb from public.budgets where id = p_budget and user_id = uid for update;
  if not found then
    raise exception 'That budget category no longer exists' using errcode = 'P0002';
  end if;
  if p.budget_id is not distinct from nb.id then
    return p;
  end if;
  if p.spent_month = nb.spent_month then
    update public.budgets set spent = greatest(round(spent - p.amount, 2), 0)
     where id = p.budget_id and user_id = uid and spent_month = p.spent_month;
    update public.budgets set spent = round(spent + p.amount, 2) where id = nb.id;
  end if;
  update public.payments set budget_id = nb.id, category = nb.category where id = p.id returning * into p;
  return p;
end;
$$;

-- Deletes a payment. One from this month also comes off its category's "spent".
create or replace function public.pw_delete_payment(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p   public.payments;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  perform public.pw_roll_user(uid, null);
  select * into p from public.payments where id = p_payment and user_id = uid for update;
  if not found then
    return;
  end if;
  if p.budget_id is not null then
    update public.budgets set spent = greatest(round(spent - p.amount, 2), 0)
     where id = p.budget_id and user_id = uid and spent_month = p.spent_month;
  end if;
  delete from public.payments where id = p.id;
end;
$$;

revoke all on function public.pw_record_payment(text, uuid, numeric, text, text, text, text, text, text, timestamptz)
  from public, anon;
revoke all on function public.pw_move_payment(uuid, uuid) from public, anon;
revoke all on function public.pw_delete_payment(uuid) from public, anon;
grant execute on function public.pw_record_payment(text, uuid, numeric, text, text, text, text, text, text, timestamptz)
  to authenticated;
grant execute on function public.pw_move_payment(uuid, uuid) to authenticated;
grant execute on function public.pw_delete_payment(uuid) to authenticated;

-- ---------------------------------------------------------------- hourly job (so a month also starts fresh for
-- people who only use the browser extension). If pg_cron cannot be turned on, everything above still works.
do $$
begin
  execute 'create extension if not exists pg_cron with schema pg_catalog';
  perform cron.schedule('pennywise-new-month', '7 * * * *', 'select public.pw_roll_all()');
exception when others then
  raise notice 'Hourly job not set up (%). Months still start fresh when the site is opened or spending changes.', sqlerrm;
end $$;

-- ---------------------------------------------------------------- Everyday features
-- (added 20 Dec 2026; the same as supabase/migrations/2026-12-20-everyday.sql)
--
-- What it adds:
--   * profiles.currency                     the money symbol the person sees (amounts are never converted)
--   * leftover money at the end of a month  nothing / carry into next month / move into a savings goal
--     (profiles.leftover_mode, leftover_goal_kind, leftover_goal_id, leftover_last; wishes.saved, aspirations.saved)
--   * budgets.adjust                        this month's difference from the plan (carried in, moved in or out);
--                                           it goes away at the next month, so the plan itself never drifts
--   * pw_move_budget                        move money between two categories for this month
--   * Goal Savings at a new month           starts with the monthly saving of every goal still running
--                                           (it used to start at 0)
--   * repeats                               payments that come back every month (rent, SIPs, subscriptions):
--                                           added by themselves ("auto") or waiting for one tap ("ask")
--   * pw_import_payments                    lines from a bank statement: this month's go into the budget, earlier
--                                           ones are kept as history only (closed months never change)
--   * shared budgets                        households, members, invite codes, shared categories and spends
--   * pw_open_app                           what a page calls when it opens: new month, repeats added, leftover
--   * the hourly job now also adds repeats that are due

-- ---------------------------------------------------------------- settings on the profile
alter table public.profiles add column if not exists currency text not null default 'INR';
alter table public.profiles add column if not exists leftover_mode text not null default 'none';
alter table public.profiles add column if not exists leftover_goal_kind text;
alter table public.profiles add column if not exists leftover_goal_id uuid;
alter table public.profiles add column if not exists leftover_last jsonb;

alter table public.profiles drop constraint if exists profiles_currency_check;
alter table public.profiles add constraint profiles_currency_check check (currency ~ '^[A-Z]{3}$');
alter table public.profiles drop constraint if exists profiles_leftover_mode_check;
alter table public.profiles add constraint profiles_leftover_mode_check check (leftover_mode in ('none', 'carry', 'goal'));
alter table public.profiles drop constraint if exists profiles_leftover_goal_kind_check;
alter table public.profiles add constraint profiles_leftover_goal_kind_check
  check (leftover_goal_kind is null or leftover_goal_kind in ('wish', 'aspiration'));

-- ---------------------------------------------------------------- money moved in from leftovers, per goal
alter table public.wishes      add column if not exists saved numeric(14,2) not null default 0;
alter table public.aspirations add column if not exists saved numeric(14,2) not null default 0;

-- ---------------------------------------------------------------- this month's difference from the plan
alter table public.budgets add column if not exists adjust numeric(14,2) not null default 0;

-- ---------------------------------------------------------------- more ways a payment can arrive
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('upi', 'manual', 'message', 'import', 'repeat', 'shared'));
create index if not exists payments_user_upi_ref on public.payments (user_id, upi_ref) where upi_ref is not null;

-- ---------------------------------------------------------------- goals still running in a month
-- Sum of the monthly saving of every wish and long-term goal that is still within its timeline in p_month.
-- p_before: leave out goals made in that month or later (they add themselves when they are made).
create or replace function public.pw_goal_sum(uid uuid, p_month date, p_before date default null)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  with tz as (select public.pw_time_zone(uid) as z),
  goals as (
    select w.monthly_savings as m, date_trunc('month', w.created_at at time zone (select z from tz))::date as made,
           w.timeline_months as months
      from public.wishes w where w.user_id = uid
    union all
    select a.monthly_savings, date_trunc('month', a.created_at at time zone (select z from tz))::date,
           a.timeline_years * 12
      from public.aspirations a where a.user_id = uid
  )
  select coalesce(round(sum(m), 2), 0)
    from goals
   where (extract(year from p_month) * 12 + extract(month from p_month))
         - (extract(year from made) * 12 + extract(month from made)) between 0 and months - 1
     and (p_before is null or made < p_before)
$$;

revoke all on function public.pw_goal_sum(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------- closing a month (replaces the earlier version)
-- Same as before (MonthlySummaries, everything back to 0), plus: leftover money, the plan coming back after a
-- month of adjustments, and Goal Savings starting with the goals still running.
create or replace function public.pw_roll_user(uid uuid, skip uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur        date := public.pw_local_month(uid);
  last_month date;
  n          integer;
  total      numeric;
  variance   numeric;
  worst      text;
  worst_over numeric;
  income     numeric;
  prev       numeric;
  pct        numeric;
  pr         public.profiles;
  left_total numeric;
  goal_name  text;
  goal_sum   numeric;
begin
  -- One at a time per person: two tabs, a payment and the hourly job can all arrive together.
  perform pg_advisory_xact_lock(hashtext('pennywise-new-month'), hashtext(uid::text));

  select max(spent_month) into last_month from public.budgets where user_id = uid and spent_month < cur;
  if last_month is null then
    return false;
  end if;

  -- How that month ended, worked out the same way as the Monthly review page: the income category is left out, and
  -- money put toward goals is never "over budget".
  select count(*), coalesce(sum(spent), 0), coalesce(sum(amount - spent) filter (where lower(category) <> 'goal savings'), 0)
    into n, total, variance
    from public.budgets
   where user_id = uid and spent_month < cur and lower(category) <> 'income';

  if n > 0 then
    select category, spent - amount into worst, worst_over
      from public.budgets
     where user_id = uid and spent_month < cur and lower(category) not in ('income', 'goal savings') and amount > 0 and spent > amount
     order by spent - amount desc, created_at asc
     limit 1;
    if worst is null then                       -- nothing over budget: the biggest one instead
      select category into worst
        from public.budgets
       where user_id = uid and spent_month < cur and lower(category) not in ('income', 'goal savings') and spent > 0
       order by spent desc, created_at asc
       limit 1;
    end if;
    select salary into income from public.profiles where id = uid;
    select total_expense into prev
      from public."MonthlySummaries"
     where user_id = uid and month_year = (last_month - interval '1 month')::date;
    if coalesce(prev, 0) > 0 then
      pct := greatest(least(round((total - prev) / prev * 100, 2), 999999.99), -999999.99);
    end if;

    insert into public."MonthlySummaries"
      (user_id, month_year, total_expense, total_income, net_flow, budget_variance,
       primary_category, max_overspent, comparison_percent, total_activities)
    values
      (uid, last_month, total, coalesce(income, 0), coalesce(income, 0) - total, variance,
       coalesce(worst, 'N/A'), coalesce(worst_over, 0), pct, n)
    on conflict (user_id, month_year) do update set
      total_expense      = excluded.total_expense,
      total_income       = excluded.total_income,
      net_flow           = excluded.net_flow,
      budget_variance    = excluded.budget_variance,
      primary_category   = excluded.primary_category,
      max_overspent      = excluded.max_overspent,
      comparison_percent = excluded.comparison_percent,
      total_activities   = excluded.total_activities;
  end if;

  -- Leftover money: what was planned for spending and not spent (one category's overspend uses up another's leftover).
  select * into pr from public.profiles where id = uid;
  select coalesce(sum(amount - spent), 0) into left_total
    from public.budgets
   where user_id = uid and spent_month < cur and lower(category) not in ('income', 'goal savings');

  if coalesce(pr.leftover_mode, 'none') = 'goal' and left_total > 0 and pr.leftover_goal_id is not null then
    if pr.leftover_goal_kind = 'wish' then
      update public.wishes set saved = least(round(saved + left_total, 2), 999999999999.99)
       where id = pr.leftover_goal_id and user_id = uid returning name into goal_name;
    elsif pr.leftover_goal_kind = 'aspiration' then
      update public.aspirations set saved = least(round(saved + left_total, 2), 999999999999.99)
       where id = pr.leftover_goal_id and user_id = uid returning name into goal_name;
    end if;
  end if;
  update public.profiles set leftover_last = jsonb_build_object(
      'month', last_month,
      'amount', round(left_total, 2),
      'mode', coalesce(pr.leftover_mode, 'none'),
      'goal', goal_name)
   where id = uid;

  goal_sum := public.pw_goal_sum(uid, cur, null);

  -- The flag tells the budgets trigger below that this change is the fresh start itself.
  perform set_config('pennywise.rolling', 'on', true);
  update public.budgets
     set amount = case
                    when lower(category) in ('income', 'goal savings') then amount
                    when pr.leftover_mode = 'carry'
                      then least(round(greatest(amount - adjust, 0) + greatest(amount - spent, 0), 2), 999999999999.99)
                    else round(greatest(amount - adjust, 0), 2)
                  end,
         adjust = case
                    when lower(category) in ('income', 'goal savings') then 0
                    when pr.leftover_mode = 'carry' then least(round(greatest(amount - spent, 0), 2), 999999999999.99)
                    else 0
                  end,
         spent = case when category = 'Goal Savings' then goal_sum else 0 end,
         spent_month = cur
   where user_id = uid and spent_month < cur and id is distinct from skip;
  perform set_config('pennywise.rolling', 'off', true);
  return true;
end;
$$;

revoke all on function public.pw_roll_user(uuid, uuid) from public, anon, authenticated;

-- Every new or changed category (replaces the earlier version): stamp the month; the first change in a new month
-- closes the old month first and gives this category the same fresh start as the others. A changed amount in the
-- same month is a new plan, so this month's adjustment goes.
create or replace function public.pw_budget_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur  date;
  mode text;
begin
  if current_setting('pennywise.rolling', true) = 'on' then
    return new;
  end if;
  cur := public.pw_local_month(new.user_id);
  if tg_op = 'INSERT' then
    new.spent_month := cur;
    new.adjust := 0;
    return new;
  end if;
  if old.spent_month < cur then
    perform public.pw_roll_user(old.user_id, old.id);
    select leftover_mode into mode from public.profiles where id = old.user_id;
    if lower(old.category) in ('income', 'goal savings') then
      new.adjust := 0;
    elsif new.amount is distinct from old.amount then
      new.adjust := 0;                                   -- a new plan for the new month
    elsif mode = 'carry' then
      new.amount := least(round(greatest(old.amount - old.adjust, 0) + greatest(old.amount - old.spent, 0), 2), 999999999999.99);
      new.adjust := least(round(greatest(old.amount - old.spent, 0), 2), 999999999999.99);
    else
      new.amount := round(greatest(old.amount - old.adjust, 0), 2);
      new.adjust := 0;
    end if;
    -- A page left open since last month sends last month's total plus the new amount: keep only the new amount.
    new.spent := greatest(new.spent - old.spent, 0)
                 + case when old.category = 'Goal Savings' then public.pw_goal_sum(old.user_id, cur, cur) else 0 end;
    new.spent_month := cur;
  else
    new.spent_month := old.spent_month;
    if new.amount is distinct from old.amount and new.adjust is not distinct from old.adjust then
      new.adjust := 0;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- moving money between categories (this month)
create or replace function public.pw_move_budget(p_from uuid, p_to uuid, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  amt numeric := round(p_amount, 2);
  f   public.budgets;
  t   public.budgets;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Pick two different categories' using errcode = '22023';
  end if;
  if amt is null or amt <= 0 or amt > 100000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;
  perform public.pw_roll_user(uid, null);
  -- Lock both rows in a fixed order, so two moves at once cannot wait on each other.
  perform 1 from public.budgets where id in (p_from, p_to) and user_id = uid order by id for update;
  select * into f from public.budgets where id = p_from and user_id = uid;
  select * into t from public.budgets where id = p_to and user_id = uid;
  if f.id is null or t.id is null then
    raise exception 'That budget category no longer exists' using errcode = 'P0002';
  end if;
  if lower(f.category) = 'income' or lower(t.category) = 'income' then
    raise exception 'Income is not a spending category' using errcode = '22023';
  end if;
  if amt > f.amount - f.spent then
    raise exception 'That is more than is left in %', f.category using errcode = '22023';
  end if;
  update public.budgets set amount = round(amount - amt, 2), adjust = round(adjust - amt, 2) where id = f.id;
  update public.budgets set amount = least(round(amount + amt, 2), 999999999999.99), adjust = round(adjust + amt, 2)
   where id = t.id;
end;
$$;

revoke all on function public.pw_move_budget(uuid, uuid, numeric) from public, anon;
grant execute on function public.pw_move_budget(uuid, uuid, numeric) to authenticated;

-- ---------------------------------------------------------------- recording payments (one place for every way in)
-- p_history_ok: a payment from an earlier month (a bank statement) is kept as history only; closed months and this
-- month's budget do not change. Otherwise only this month's payments are accepted.
create or replace function public.pw_add_payment(
  uid          uuid,
  p_client_ref text,
  p_budget     uuid,
  p_amount     numeric,
  p_remark     text,
  p_payee_name text,
  p_payee_vpa  text,
  p_method     text,
  p_upi_status text,
  p_upi_ref    text,
  p_paid_at    timestamptz,
  p_history_ok boolean
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  amt  numeric;
  paid timestamptz := coalesce(p_paid_at, now());
  pm   date;
  cur  date;
  b    public.budgets;
  p    public.payments;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if p_client_ref is null or char_length(p_client_ref) not between 8 and 64 then
    raise exception 'Missing payment reference' using errcode = '22023';
  end if;

  select * into p from public.payments where user_id = uid and client_ref = p_client_ref;
  if found then
    return p;
  end if;

  amt := round(p_amount, 2);
  if amt is null or amt <= 0 or amt > 100000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;
  if paid > now() + interval '10 minutes' then
    raise exception 'That date is still to come' using errcode = '22023';
  end if;
  if paid < timestamptz '2000-01-01' then
    raise exception 'That date is too long ago' using errcode = '22023';
  end if;

  perform public.pw_roll_user(uid, null);
  cur := public.pw_local_month(uid);
  pm := date_trunc('month', paid at time zone public.pw_time_zone(uid))::date;
  if pm < cur and not coalesce(p_history_ok, false) then
    raise exception 'Only payments from this month can be added. Earlier months are already closed.'
      using errcode = '22023';
  end if;

  begin
    if pm < cur then
      select * into b from public.budgets where id = p_budget and user_id = uid;
      if not found then
        raise exception 'That budget category no longer exists' using errcode = 'P0002';
      end if;
    else
      update public.budgets set spent = round(spent + amt, 2)
       where id = p_budget and user_id = uid
      returning * into b;
      if not found then
        raise exception 'That budget category no longer exists' using errcode = 'P0002';
      end if;
      pm := b.spent_month;
    end if;

    insert into public.payments
      (user_id, client_ref, budget_id, category, amount, remark, payee_name, payee_vpa, method,
       upi_status, upi_ref, spent_month, paid_at)
    values
      (uid, p_client_ref, b.id, b.category, amt,
       nullif(left(btrim(coalesce(p_remark, '')), 140), ''),
       nullif(left(btrim(coalesce(p_payee_name, '')), 100), ''),
       nullif(left(lower(btrim(coalesce(p_payee_vpa, ''))), 100), ''),
       case when p_method in ('upi', 'manual', 'message', 'import', 'repeat', 'shared') then p_method else 'upi' end,
       case when p_upi_status in ('success', 'submitted', 'confirmed') then p_upi_status end,
       nullif(left(btrim(coalesce(p_upi_ref, '')), 64), ''),
       pm, paid)
    returning * into p;
  exception when unique_violation then
    -- The same payment arrived twice at the same moment: the other one was saved; this one adds nothing.
    select * into p from public.payments where user_id = uid and client_ref = p_client_ref;
  end;
  return p;
end;
$$;

revoke all on function public.pw_add_payment(uuid, text, uuid, numeric, text, text, text, text, text, text, timestamptz, boolean)
  from public, anon, authenticated;

-- The website's way in (same name and inputs as before, so older pages keep working).
create or replace function public.pw_record_payment(
  p_client_ref text,
  p_budget     uuid,
  p_amount     numeric,
  p_remark     text default null,
  p_payee_name text default null,
  p_payee_vpa  text default null,
  p_method     text default 'upi',
  p_upi_status text default null,
  p_upi_ref    text default null,
  p_paid_at    timestamptz default null
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.pw_add_payment(auth.uid(), p_client_ref, p_budget, p_amount, p_remark, p_payee_name, p_payee_vpa,
                               p_method, p_upi_status, p_upi_ref, p_paid_at, false);
end;
$$;

-- ---------------------------------------------------------------- bank statement import
-- p_rows: [{ "ref", "budget", "amount", "remark", "payee_name", "payee_vpa", "upi_ref", "paid_at" }, ...], at most 500.
-- Returns one result per line: { "ref", "status": "added" | "history" | "duplicate" | "error", "message" }.
-- A line that fails does not stop the others. A line already imported (same ref) or already paid through PennyWise
-- (same UPI reference) adds nothing.
create or replace function public.pw_import_payments(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  r    jsonb;
  ref  text;
  uref text;
  cur  date;
  p    public.payments;
  out  jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Nothing to import' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'At most 500 lines at a time' using errcode = '22023';
  end if;
  perform public.pw_roll_user(uid, null);
  cur := public.pw_local_month(uid);

  for r in select value from jsonb_array_elements(p_rows) loop
    ref := left(coalesce(r ->> 'ref', ''), 64);
    uref := nullif(left(btrim(coalesce(r ->> 'upi_ref', '')), 64), '');
    begin
      if exists (select 1 from public.payments where user_id = uid and client_ref = ref)
         or (uref is not null and exists (select 1 from public.payments where user_id = uid and upi_ref = uref)) then
        out := out || jsonb_build_object('ref', ref, 'status', 'duplicate');
        continue;
      end if;
      p := public.pw_add_payment(uid, ref, (r ->> 'budget')::uuid, (r ->> 'amount')::numeric,
                                 r ->> 'remark', r ->> 'payee_name', r ->> 'payee_vpa',
                                 case when r ->> 'method' = 'manual' then 'manual' else 'import' end, null, uref,
                                 (r ->> 'paid_at')::timestamptz, true);
      out := out || jsonb_build_object('ref', ref, 'status', case when p.spent_month < cur then 'history' else 'added' end);
    exception when others then
      out := out || jsonb_build_object('ref', ref, 'status', 'error', 'message', left(sqlerrm, 200));
    end;
  end loop;
  return out;
end;
$$;

revoke all on function public.pw_import_payments(jsonb) from public, anon;
grant execute on function public.pw_import_payments(jsonb) to authenticated;

-- ---------------------------------------------------------------- payments that come back every month
create table if not exists public.repeats (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  amount       numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  budget_id    uuid references public.budgets (id) on delete set null,
  category     text check (char_length(category) <= 80),
  day_of_month smallint not null check (day_of_month between 1 and 31),
  mode         text not null default 'ask' check (mode in ('auto', 'ask')),
  payee_vpa    text check (char_length(payee_vpa) <= 100),
  remark       text check (char_length(remark) <= 140),
  source       text check (source in ('bill', 'ott', 'manual')),
  active       boolean not null default true,
  last_month   date,                        -- the month it was last added or skipped
  created_at   timestamptz not null default now()
);

create index if not exists repeats_user on public.repeats (user_id);

alter table public.repeats enable row level security;
drop policy if exists "own rows" on public.repeats;
create policy "own rows" on public.repeats for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and (budget_id is null or exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())));

-- The day a repeat falls on in a month: the 31st is the last day in shorter months.
create or replace function public.pw_due_day(p_day integer, p_month date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select least(p_day, extract(day from (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day'))::integer)
$$;

-- Adds this month's payment for one repeat (internal). Returns the payment.
create or replace function public.pw_repeat_pay(uid uuid, r public.repeats, cur date)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz   text := public.pw_time_zone(uid);
  paid timestamptz;
  p    public.payments;
begin
  if r.budget_id is null then
    raise exception 'Pick a category for "%" first', r.name using errcode = '22023';
  end if;
  -- On its own day (9 am where the person lives), or now if that is still to come.
  paid := ((cur + (public.pw_due_day(r.day_of_month, cur) - 1)) + time '09:00') at time zone tz;
  if paid > now() then
    paid := now();
  end if;
  p := public.pw_add_payment(uid, 'rep-' || r.id::text || '-' || to_char(cur, 'YYYYMM'), r.budget_id, r.amount,
                             coalesce(r.remark, r.name), r.name, r.payee_vpa, 'repeat', null, null, paid, false);
  update public.repeats set last_month = cur where id = r.id;
  return p;
end;
$$;

revoke all on function public.pw_repeat_pay(uuid, public.repeats, date) from public, anon, authenticated;

-- Adds every "auto" repeat that is due this month and not added yet. Returns what it added.
create or replace function public.pw_run_repeats(uid uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur   date := public.pw_local_month(uid);
  today date := (now() at time zone public.pw_time_zone(uid))::date;
  r     public.repeats;
  p     public.payments;
  added jsonb := '[]'::jsonb;
begin
  for r in
    select * from public.repeats
     where user_id = uid and active and mode = 'auto' and budget_id is not null
       and (last_month is null or last_month < cur)
       and extract(day from today) >= public.pw_due_day(day_of_month, cur)
     order by day_of_month, created_at
     for update skip locked
  loop
    begin
      p := public.pw_repeat_pay(uid, r, cur);
      added := added || jsonb_build_object('id', r.id, 'name', r.name, 'amount', p.amount, 'category', p.category);
    exception when others then
      null;                                 -- e.g. the category was deleted: it waits on the page with a note
    end;
  end loop;
  return added;
end;
$$;

revoke all on function public.pw_run_repeats(uuid) from public, anon, authenticated;

-- "Add it now" for one repeat (an "ask" one on its day, or this month's right after making it).
create or replace function public.pw_repeat_now(p_repeat uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r   public.repeats;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  perform public.pw_roll_user(uid, null);
  select * into r from public.repeats where id = p_repeat and user_id = uid for update;
  if not found then
    raise exception 'That repeating payment no longer exists' using errcode = 'P0002';
  end if;
  return public.pw_repeat_pay(uid, r, public.pw_local_month(uid));
end;
$$;

-- "Skip this month" for one repeat.
create or replace function public.pw_repeat_skip(p_repeat uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  update public.repeats set last_month = public.pw_local_month(uid) where id = p_repeat and user_id = uid;
  if not found then
    raise exception 'That repeating payment no longer exists' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.pw_repeat_now(uuid) from public, anon;
revoke all on function public.pw_repeat_skip(uuid) from public, anon;
grant execute on function public.pw_repeat_now(uuid) to authenticated;
grant execute on function public.pw_repeat_skip(uuid) to authenticated;

-- ---------------------------------------------------------------- what a page calls when it opens
-- Remembers the time zone, starts a new month if one began, adds "auto" repeats that are due.
-- Returns { "new_month": bool, "repeats": [...added], "leftover": {...} when a month just closed }.
create or replace function public.pw_open_app(p_time_zone text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  rolled  boolean;
  added   jsonb;
  last    jsonb;
  cur     text;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  rolled := public.pw_start_month(p_time_zone);
  added := public.pw_run_repeats(uid);
  select case when rolled then leftover_last end, currency into last, cur from public.profiles where id = uid;
  return jsonb_build_object('new_month', rolled, 'repeats', added, 'leftover', last, 'currency', coalesce(cur, 'INR'));
end;
$$;

revoke all on function public.pw_open_app(text) from public, anon;
grant execute on function public.pw_open_app(text) to authenticated;

-- ---------------------------------------------------------------- shared budgets
create table if not exists public.households (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 60),
  currency       text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  time_zone      text,
  invite_code    text unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  invite_expires timestamptz,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  role         text not null default 'member' check (role in ('owner', 'member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index if not exists household_members_user on public.household_members (user_id);

create table if not exists public.shared_categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  amount       numeric(14,2) not null default 0 check (amount >= 0 and amount <= 1000000000),
  created_at   timestamptz not null default now(),
  unique (household_id, name)
);

create table if not exists public.shared_spends (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  category_id  uuid references public.shared_categories (id) on delete set null,
  category     text not null check (char_length(category) between 1 and 40),
  user_id      uuid references auth.users (id) on delete set null,
  member_name  text not null check (char_length(member_name) between 1 and 40),
  amount       numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  remark       text check (char_length(remark) <= 140),
  client_ref   text not null check (char_length(client_ref) between 8 and 64),
  spent_at     timestamptz not null default now(),
  spent_month  date not null,
  created_at   timestamptz not null default now(),
  unique (household_id, client_ref)
);

create index if not exists shared_spends_month on public.shared_spends (household_id, spent_month, spent_at desc);

-- Is the person logged in a member (or the owner) of this household? Used by the rules below.
create or replace function public.pw_is_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = auth.uid())
$$;

create or replace function public.pw_is_owner(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.household_members m
                  where m.household_id = hid and m.user_id = auth.uid() and m.role = 'owner')
$$;

revoke all on function public.pw_is_member(uuid) from public, anon;
revoke all on function public.pw_is_owner(uuid) from public, anon;
grant execute on function public.pw_is_member(uuid) to authenticated;
grant execute on function public.pw_is_owner(uuid) to authenticated;

alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.shared_categories enable row level security;
alter table public.shared_spends     enable row level security;

-- Households are read and changed only through the functions below (so the invite code stays with the owner).
drop policy if exists "members read" on public.households;
drop policy if exists "owner renames" on public.households;

drop policy if exists "members read" on public.household_members;
create policy "members read" on public.household_members for select to authenticated
  using (public.pw_is_member(household_id));

drop policy if exists "members read" on public.shared_categories;
drop policy if exists "owner adds" on public.shared_categories;
drop policy if exists "owner changes" on public.shared_categories;
drop policy if exists "owner removes" on public.shared_categories;
create policy "members read" on public.shared_categories for select to authenticated
  using (public.pw_is_member(household_id));
create policy "owner adds" on public.shared_categories for insert to authenticated
  with check (public.pw_is_owner(household_id));
create policy "owner changes" on public.shared_categories for update to authenticated
  using (public.pw_is_owner(household_id)) with check (public.pw_is_owner(household_id));
create policy "owner removes" on public.shared_categories for delete to authenticated
  using (public.pw_is_owner(household_id));

-- Everyone in the household sees its spends; you remove your own (the owner can remove any).
drop policy if exists "members read" on public.shared_spends;
drop policy if exists "own or owner removes" on public.shared_spends;
create policy "members read" on public.shared_spends for select to authenticated
  using (public.pw_is_member(household_id));
create policy "own or owner removes" on public.shared_spends for delete to authenticated
  using (public.pw_is_member(household_id) and (user_id = auth.uid() or public.pw_is_owner(household_id)));

-- When someone leaves (or deletes their account): the next member in line becomes the owner if the owner left;
-- a household with nobody left is deleted.
create or replace function public.pw_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.households h where h.id = old.household_id) then
    return null;                                     -- the whole household is being deleted
  end if;
  if not exists (select 1 from public.household_members m where m.household_id = old.household_id) then
    delete from public.households where id = old.household_id;
  elsif not exists (select 1 from public.household_members m
                     where m.household_id = old.household_id and m.role = 'owner') then
    update public.household_members set role = 'owner'
     where household_id = old.household_id
       and user_id = (select m.user_id from public.household_members m
                       where m.household_id = old.household_id order by m.joined_at, m.user_id limit 1);
  end if;
  return null;
end;
$$;

drop trigger if exists household_member_left on public.household_members;
create trigger household_member_left after delete on public.household_members
  for each row execute function public.pw_member_left();

-- A deleted account's name is taken off the spends it added (the amounts stay, the household's totals stay right).
create or replace function public.pw_spend_owner_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.member_name := 'Former member';
  end if;
  return new;
end;
$$;

drop trigger if exists shared_spend_owner_gone on public.shared_spends;
create trigger shared_spend_owner_gone before update on public.shared_spends
  for each row execute function public.pw_spend_owner_gone();

-- A random invite code: 8 letters and digits that cannot be mixed up (no I, O, 0, 1).
create or replace function public.pw_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b    bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  code text := '';
  i    integer;
begin
  -- bytes 0-5 of each random UUID are fully random (the version and variant bits are later)
  foreach i in array array[0, 1, 2, 3, 16, 17, 18, 19] loop
    code := code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return code;
end;
$$;

revoke all on function public.pw_invite_code() from public, anon, authenticated;

create or replace function public.pw_clean_name(p text, fallback text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), 40), ''), fallback)
$$;

-- Make a household; you are its owner. At most 10 households per person.
create or replace function public.pw_create_household(p_name text, p_display_name text, p_time_zone text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  nm  text := left(btrim(coalesce(p_name, '')), 60);
  cur text;
  tz  text;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if nm = '' then
    raise exception 'Give the shared budget a name' using errcode = '22023';
  end if;
  if (select count(*) from public.household_members where user_id = uid) >= 10 then
    raise exception 'You can be in at most 10 shared budgets' using errcode = '22023';
  end if;
  select currency into cur from public.profiles where id = uid;
  if p_time_zone is not null and char_length(p_time_zone) <= 64
     and exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    tz := p_time_zone;
  else
    tz := public.pw_time_zone(uid);
  end if;
  insert into public.households (name, currency, time_zone, created_by)
  values (nm, coalesce(cur, 'INR'), tz, uid) returning id into hid;
  insert into public.household_members (household_id, user_id, display_name, role)
  values (hid, uid, public.pw_clean_name(p_display_name, 'Me'), 'owner');
  return hid;
end;
$$;

-- A new invite code (the old one stops working), valid for 7 days. Owner only.
create or replace function public.pw_household_invite(p_household uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  code text;
  exp  timestamptz := now() + interval '7 days';
  n    integer := 0;
begin
  if uid is null or not public.pw_is_owner(p_household) then
    raise exception 'Only the owner can invite people' using errcode = '42501';
  end if;
  loop
    code := public.pw_invite_code();
    begin
      update public.households set invite_code = code, invite_expires = exp where id = p_household;
      exit;
    exception when unique_violation then
      n := n + 1;
      if n > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('code', code, 'expires', exp);
end;
$$;

-- Stop the current invite code working. Owner only.
create or replace function public.pw_household_uninvite(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.pw_is_owner(p_household) then
    raise exception 'Only the owner can do that' using errcode = '42501';
  end if;
  update public.households set invite_code = null, invite_expires = null where id = p_household;
end;
$$;

-- Join with a code. At most 12 people per household.
create or replace function public.pw_join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  h    public.households;
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  select * into h from public.households where invite_code = code and invite_expires > now() for update;
  if not found then
    raise exception 'That code did not work. Check it, or ask for a new one (codes last 7 days).' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.household_members where household_id = h.id and user_id = uid) then
    return h.id;
  end if;
  if (select count(*) from public.household_members where household_id = h.id) >= 12 then
    raise exception 'This shared budget already has 12 people' using errcode = '22023';
  end if;
  if (select count(*) from public.household_members where user_id = uid) >= 10 then
    raise exception 'You can be in at most 10 shared budgets' using errcode = '22023';
  end if;
  insert into public.household_members (household_id, user_id, display_name, role)
  values (h.id, uid, public.pw_clean_name(p_display_name, 'Member'), 'member');
  return h.id;
end;
$$;

create or replace function public.pw_rename_household(p_household uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60);
begin
  if auth.uid() is null or not public.pw_is_owner(p_household) then
    raise exception 'Only the owner can rename it' using errcode = '42501';
  end if;
  if nm = '' then
    raise exception 'Give the shared budget a name' using errcode = '22023';
  end if;
  update public.households set name = nm where id = p_household;
end;
$$;

create or replace function public.pw_rename_member(p_household uuid, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text := public.pw_clean_name(p_display_name, null);
begin
  if auth.uid() is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  if nm is null then
    raise exception 'Enter a name' using errcode = '22023';
  end if;
  update public.household_members set display_name = nm where household_id = p_household and user_id = auth.uid();
  if not found then
    raise exception 'You are not in that shared budget' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.pw_leave_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  delete from public.household_members where household_id = p_household and user_id = auth.uid();
end;
$$;

create or replace function public.pw_remove_member(p_household uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.pw_is_owner(p_household) then
    raise exception 'Only the owner can remove people' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'To go yourself, leave the shared budget' using errcode = '22023';
  end if;
  delete from public.household_members where household_id = p_household and user_id = p_user;
end;
$$;

create or replace function public.pw_delete_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.pw_is_owner(p_household) then
    raise exception 'Only the owner can delete it' using errcode = '42501';
  end if;
  delete from public.households where id = p_household;
end;
$$;

-- The household's month (its own time zone).
create or replace function public.pw_household_month(hid uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  select time_zone into tz from public.households where id = hid;
  begin
    return date_trunc('month', now() at time zone coalesce(tz, 'Asia/Kolkata'))::date;
  exception when others then
    return date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  end;
end;
$$;

revoke all on function public.pw_household_month(uuid) from public, anon, authenticated;

-- Add a spend to a shared budget (as yourself). The same client_ref twice adds it once.
create or replace function public.pw_add_shared_spend(
  p_household  uuid,
  p_category   uuid,
  p_amount     numeric,
  p_remark     text,
  p_client_ref text,
  p_spent_at   timestamptz default null
)
returns public.shared_spends
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  me   public.household_members;
  c    public.shared_categories;
  amt  numeric := round(p_amount, 2);
  at   timestamptz := coalesce(p_spent_at, now());
  s    public.shared_spends;
  tz   text;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  select * into me from public.household_members where household_id = p_household and user_id = uid;
  if not found then
    raise exception 'You are not in that shared budget' using errcode = '42501';
  end if;
  if p_client_ref is null or char_length(p_client_ref) not between 8 and 64 then
    raise exception 'Missing reference' using errcode = '22023';
  end if;
  select * into s from public.shared_spends where household_id = p_household and client_ref = p_client_ref;
  if found then
    return s;
  end if;
  if p_category is null then
    c.name := 'Other';                          -- "Other": filed under no category (the only choice until the owner adds some)
  else
    select * into c from public.shared_categories where id = p_category and household_id = p_household;
    if not found then
      raise exception 'That category is not in this shared budget' using errcode = 'P0002';
    end if;
  end if;
  if amt is null or amt <= 0 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;
  if amt > 100000000 then
    raise exception 'That amount is too large' using errcode = '22023';
  end if;
  if at > now() + interval '10 minutes' then
    raise exception 'That date is still to come' using errcode = '22023';
  end if;
  if at < now() - interval '400 days' then
    raise exception 'That date is too long ago' using errcode = '22023';
  end if;
  select time_zone into tz from public.households where id = p_household;
  begin
    perform now() at time zone tz;
  exception when others then
    tz := 'Asia/Kolkata';
  end;
  begin
    insert into public.shared_spends
      (household_id, category_id, category, user_id, member_name, amount, remark, client_ref, spent_at, spent_month)
    values
      (p_household, c.id, c.name, uid, me.display_name, amt,
       nullif(left(btrim(coalesce(p_remark, '')), 140), ''), p_client_ref, at,
       date_trunc('month', at at time zone coalesce(tz, 'Asia/Kolkata'))::date)
    returning * into s;
  exception when unique_violation then
    select * into s from public.shared_spends where household_id = p_household and client_ref = p_client_ref;
  end;
  return s;
end;
$$;

-- Everything the Shared page shows for one household and month (this month if p_month is null).
create or replace function public.pw_shared_summary(p_household uuid, p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  h     public.households;
  me    public.household_members;
  m     date;
  res   jsonb;
begin
  if uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  select * into me from public.household_members where household_id = p_household and user_id = uid;
  if not found then
    raise exception 'You are not in that shared budget' using errcode = '42501';
  end if;
  select * into h from public.households where id = p_household;
  m := coalesce(date_trunc('month', p_month::timestamp)::date, public.pw_household_month(p_household));
  select jsonb_build_object(
    'household', jsonb_build_object(
        'id', h.id, 'name', h.name, 'currency', h.currency, 'created_at', h.created_at,
        'invite_code', case when me.role = 'owner' and h.invite_expires > now() then h.invite_code end,
        'invite_expires', case when me.role = 'owner' and h.invite_expires > now() then h.invite_expires end),
    'me', jsonb_build_object('user_id', uid, 'role', me.role, 'name', me.display_name),
    'month', m,
    'this_month', public.pw_household_month(p_household),
    'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', hm.user_id, 'name', hm.display_name, 'role', hm.role, 'joined_at', hm.joined_at,
                 'paid', coalesce((select sum(s.amount) from public.shared_spends s
                                    where s.household_id = h.id and s.spent_month = m and s.user_id = hm.user_id), 0))
                 order by hm.joined_at, hm.user_id)
          from public.household_members hm where hm.household_id = h.id), '[]'::jsonb),
    'former_paid', coalesce((select sum(s.amount) from public.shared_spends s
                              where s.household_id = h.id and s.spent_month = m
                                and (s.user_id is null or not exists (
                                      select 1 from public.household_members hm
                                       where hm.household_id = h.id and hm.user_id = s.user_id))), 0),
    'categories', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.id, 'name', c.name, 'amount', c.amount,
                 'spent', coalesce((select sum(s.amount) from public.shared_spends s
                                     where s.household_id = h.id and s.spent_month = m and s.category_id = c.id), 0))
                 order by c.name)
          from public.shared_categories c where c.household_id = h.id), '[]'::jsonb),
    'total', coalesce((select sum(s.amount) from public.shared_spends s where s.household_id = h.id and s.spent_month = m), 0),
    'count', (select count(*) from public.shared_spends s where s.household_id = h.id and s.spent_month = m),
    'spends', coalesce((
        select jsonb_agg(t.x order by t.at desc, t.sid desc)
          from (select s.spent_at as at, s.id as sid, jsonb_build_object(
                         'id', s.id, 'category', s.category, 'category_id', s.category_id, 'amount', s.amount,
                         'remark', s.remark, 'member_name', s.member_name, 'user_id', s.user_id,
                         'spent_at', s.spent_at, 'mine', s.user_id = uid) as x
                  from public.shared_spends s
                 where s.household_id = h.id and s.spent_month = m
                 order by s.spent_at desc
                 limit 300) t), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;

-- The households I am in (for the page's switcher).
create or replace function public.pw_my_households()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'role', m.role,
                                               'members', (select count(*) from public.household_members x
                                                            where x.household_id = h.id))
                            order by m.joined_at), '[]'::jsonb)
    from public.household_members m join public.households h on h.id = m.household_id
   where m.user_id = auth.uid()
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.pw_create_household(text, text, text)', 'public.pw_household_invite(uuid)',
    'public.pw_household_uninvite(uuid)', 'public.pw_join_household(text, text)', 'public.pw_rename_household(uuid, text)',
    'public.pw_rename_member(uuid, text)', 'public.pw_leave_household(uuid)', 'public.pw_remove_member(uuid, uuid)',
    'public.pw_delete_household(uuid)',
    'public.pw_add_shared_spend(uuid, uuid, numeric, text, text, timestamptz)',
    'public.pw_shared_summary(uuid, date)', 'public.pw_my_households()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.pw_clean_name(text, text) from public, anon, authenticated;
revoke all on function public.pw_due_day(integer, date) from public, anon;
grant execute on function public.pw_due_day(integer, date) to authenticated;

-- ---------------------------------------------------------------- the hourly job: new months, then due repeats
create or replace function public.pw_hourly()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer;
begin
  n := public.pw_roll_all();
  for r in
    select distinct x.user_id from public.repeats x
     where x.active and x.mode = 'auto' and x.budget_id is not null
       and (x.last_month is null or x.last_month < public.pw_local_month(x.user_id))
  loop
    perform public.pw_run_repeats(r.user_id);
  end loop;
  return n;
end;
$$;

revoke all on function public.pw_hourly() from public, anon, authenticated;

do $$
begin
  execute 'create extension if not exists pg_cron with schema pg_catalog';
  perform cron.schedule('pennywise-new-month', '7 * * * *', 'select public.pw_hourly()');
exception when others then
  raise notice 'Hourly job not set up (%). Months and repeats still update when the site is opened.', sqlerrm;
end $$;

-- ---------------------------------------------------------------- Get paid QR codes and the cash wallet
-- (added 21 Dec 2026; the same as supabase/migrations/2026-12-21-ideas.sql)
-- It only adds: nothing existing is changed or removed.
--
-- What it adds:
--   * profiles.upi_id, profiles.upi_name   the person's own UPI ID and the name on it, for the "Get paid" QR code
--                                          (only they can read it, like the rest of their profile)
--   * cash_moves                           the cash wallet: money taken out at an ATM (or other cash coming in)
--                                          and corrections after counting the cash
--   * pw_cash_in_hand()                    cash in hand = cash in + corrections - spending paid in cash (payments
--                                          whose client_ref starts with "cash-", so one save records both)

-- ---------------------------------------------------------------- own UPI ID for "Get paid"
alter table public.profiles add column if not exists upi_id text;
alter table public.profiles add column if not exists upi_name text;

alter table public.profiles drop constraint if exists profiles_upi_id_check;
alter table public.profiles add constraint profiles_upi_id_check
  check (upi_id is null or (char_length(upi_id) <= 100 and upi_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,98}@[A-Za-z][A-Za-z0-9.-]{1,63}$'));
alter table public.profiles drop constraint if exists profiles_upi_name_check;
alter table public.profiles add constraint profiles_upi_name_check
  check (upi_name is null or char_length(upi_name) between 1 and 60);

-- ---------------------------------------------------------------- the cash wallet
-- Cash in hand = money in ("in") + corrections ("fix", either sign) - spending paid in cash. A cash spend is an
-- ordinary payment whose client_ref starts with "cash-": deleting it gives the cash back, and it is saved in one step.
create table if not exists public.cash_moves (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('in', 'fix')),
  amount      numeric(14,2) not null check (amount <> 0 and abs(amount) <= 100000000),
  note        text check (char_length(note) <= 140),
  client_ref  text check (char_length(client_ref) between 8 and 64),   -- the bank message or statement line, so it is added once
  moved_at    timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (user_id, client_ref),
  check ((kind = 'fix') or amount > 0)
);

create index if not exists cash_moves_user on public.cash_moves (user_id, moved_at desc);

alter table public.cash_moves enable row level security;
drop policy if exists "own rows" on public.cash_moves;
create policy "own rows" on public.cash_moves for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- the person's own cash in hand (their rows only: it runs with their rights)
create or replace function public.pw_cash_in_hand()
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select round(
           coalesce((select sum(m.amount) from public.cash_moves m where m.user_id = auth.uid()), 0)
         - coalesce((select sum(p.amount) from public.payments p where p.user_id = auth.uid() and p.client_ref like 'cash-%'), 0), 2);
$$;

revoke all on function public.pw_cash_in_hand() from public, anon;
grant execute on function public.pw_cash_in_hand() to authenticated;

-- ---------------------------------------------------------------- Caps and rate limits
-- (added 23 Dec 2026; the same as supabase/migrations/2026-12-23-limits.sql)
--
-- What it adds:
--   * pw_usage + pw_limit_rows()   how many rows a person may add to each list, in total and per 10 minutes.
--                                  Far above normal use. Only what people send is counted, never the hourly job.
--   * length checks                long text is refused (names, notes, links, the profile photo)
--   * pw_roll_all, pw_hourly       a problem in one person's records no longer stops the hourly job for the others

-- ---------------------------------------------------------------- counters (nobody can read or change them)
create table if not exists public.pw_usage (
  user_id      uuid not null references auth.users (id) on delete cascade,
  kind         text not null,
  window_start timestamptz not null default now(),
  n            integer not null default 0,
  primary key (user_id, kind)
);
alter table public.pw_usage enable row level security;      -- no policy on purpose: only pw_limit_rows() uses it
revoke all on table public.pw_usage from public, anon, authenticated;

-- Arguments: most rows in total, most new rows per 10 minutes, the column the total is counted by.
create or replace function public.pw_limit_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  most    integer := tg_argv[0]::integer;
  per_10  integer := tg_argv[1]::integer;
  owner   text := tg_argv[2];
  used    integer;
  total   integer;
begin
  if uid is null then
    return new;                                  -- the hourly job or the project owner, not a visitor
  end if;

  insert into public.pw_usage as u (user_id, kind, window_start, n) values (uid, tg_table_name, now(), 1)
  on conflict (user_id, kind) do update set
    n            = case when u.window_start < now() - interval '10 minutes' then 1 else u.n + 1 end,
    window_start = case when u.window_start < now() - interval '10 minutes' then now() else u.window_start end
  returning n into used;
  if used > per_10 then
    raise exception 'That is a lot at once. Wait 10 minutes, then try again.' using errcode = 'PT429';
  end if;

  -- Short lists are counted every time; long ones every 50th row, so importing a statement stays quick.
  if most <= 1000 or used % 50 = 1 then
    execute format('select count(*) from (select 1 from public.%I where %I = $1 limit %s) x', tg_table_name, owner, most)
      into total using (to_jsonb(new) ->> owner)::uuid;
    if total >= most then
      raise exception 'This list is full (% at most). Delete some you no longer need, then try again.', most using errcode = 'PT409';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.pw_limit_rows() from public, anon, authenticated;

do $$
declare
  x record;
begin
  for x in
    select * from (values
      ('budgets',             200,   300, 'user_id'),
      ('aspirations',         200,   100, 'user_id'),
      ('wishes',              200,   100, 'user_id'),
      ('bills',               500,   500, 'user_id'),
      ('repeats',             200,   100, 'user_id'),
      ('MonthlySummaries',   1000,   300, 'user_id'),
      ('category_rules',     5000,  2000, 'user_id'),
      ('payments',          50000,  5000, 'user_id'),
      ('cash_moves',        20000,  2000, 'user_id'),
      ('shared_categories',   100,   200, 'household_id'),
      ('shared_spends',     50000,  1000, 'household_id')
    ) v(tbl, most, per_10, owner)
  loop
    execute format('drop trigger if exists zz_limit_rows on public.%I', x.tbl);
    execute format('create trigger zz_limit_rows before insert on public.%I for each row execute function public.pw_limit_rows(%L, %L, %L)',
                   x.tbl, x.most, x.per_10, x.owner);
  end loop;
end $$;

-- ---------------------------------------------------------------- how long text may be
-- "not valid": checked for everything saved from now on, without refusing the update because of an old row.
do $$
declare
  x record;
begin
  for x in
    select * from (values
      ('profiles', 'username', 100), ('profiles', 'first_name', 100), ('profiles', 'last_name', 100),
      ('profiles', 'gender', 40), ('profiles', 'occupation', 200), ('profiles', 'organization', 200),
      ('profiles', 'time_zone', 64), ('profiles', 'avatar_base64', 1500000), ('profiles', 'leftover_last', 2000),
      ('budgets', 'category', 80), ('MonthlySummaries', 'primary_category', 80),
      ('aspirations', 'name', 200), ('wishes', 'name', 200),
      ('bills', 'bill_type', 80), ('bills', 'bill_name', 200), ('bills', 'payment_link', 2000),
      ('bills', 'notes', 2000), ('bills', 'icon_emoji', 64)
    ) v(tbl, col, most)
  loop
    execute format('alter table public.%I drop constraint if exists %I', x.tbl, 'pw_len_' || x.col);
    execute format('alter table public.%I add constraint %I check (char_length(%I::text) <= %s) not valid',
                   x.tbl, 'pw_len_' || x.col, x.col, x.most);
  end loop;
end $$;

-- ---------------------------------------------------------------- the hourly job: one person's problem stays theirs
create or replace function public.pw_roll_all()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select distinct b.user_id from public.budgets b where b.spent_month < public.pw_local_month(b.user_id)
  loop
    begin
      if public.pw_roll_user(r.user_id, null) then
        n := n + 1;
      end if;
    exception when others then
      raise warning 'New month not started for one account: %', sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

create or replace function public.pw_hourly()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer;
begin
  n := public.pw_roll_all();
  for r in
    select distinct x.user_id from public.repeats x
     where x.active and x.mode = 'auto' and x.budget_id is not null
       and (x.last_month is null or x.last_month < public.pw_local_month(x.user_id))
  loop
    begin
      perform public.pw_run_repeats(r.user_id);
    exception when others then
      raise warning 'Repeating payments not added for one account: %', sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

revoke all on function public.pw_roll_all() from public, anon, authenticated;
revoke all on function public.pw_hourly() from public, anon, authenticated;
