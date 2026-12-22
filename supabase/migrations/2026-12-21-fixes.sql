-- 21 Dec 2026: fixes found by testing PennyWise as a new user.
-- Already part of supabase/schema.sql. Paste into the Supabase SQL Editor and Run. Safe to run more than once.
-- Needs 2026-12-20-everyday.sql first. It replaces two functions; no table or saved record is changed.
--
--   * pw_add_shared_spend   a spend filed under "Other" in a shared budget was refused ("That category is not in this
--                           shared budget"). A new shared budget has only "Other", so nothing could be added to it.
--   * pw_roll_user          the saved record of a finished month counted money put toward goals as overspending, and
--                           left out the largest expense when nothing went over budget.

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

-- the same access as before
revoke all on function public.pw_roll_user(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pw_add_shared_spend(uuid, uuid, numeric, text, text, timestamptz) from public, anon;
grant execute on function public.pw_add_shared_spend(uuid, uuid, numeric, text, text, timestamptz) to authenticated;
