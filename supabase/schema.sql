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
