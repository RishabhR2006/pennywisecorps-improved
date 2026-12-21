-- 21 Dec 2026: "Get paid" QR codes and the cash wallet.
-- Also at the end of supabase/schema.sql. Paste into the Supabase SQL Editor and Run. Safe to run more than once.
-- Needs both 20 Dec updates (2026-12-20-upi-payments.sql, then 2026-12-20-everyday.sql) first.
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
