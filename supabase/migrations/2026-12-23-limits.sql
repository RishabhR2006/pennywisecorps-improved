-- 23 Dec 2026: caps, so no single account (or a script using the public key) can fill the database.
-- Already part of supabase/schema.sql. Paste into the Supabase SQL Editor and Run. Safe to run more than once.
-- Needs 2026-12-21-ideas.sql and 2026-12-21-fixes.sql first. No saved record is changed or removed.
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
