-- 20 Dec 2026: UPI payments, remembered categories, and a fresh start every month.
-- Also at the end of supabase/schema.sql. Paste into the Supabase SQL Editor and Run. Safe to run more than once.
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
