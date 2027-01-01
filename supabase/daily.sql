-- Daily (/apps/daily): steps, meals and weight for one household (Jan 1, 2027).
-- Run once in the Supabase SQL Editor of the project the live site uses (clearmark-website).
-- Safe to run again. Row Level Security is on for every table.
--
-- Who sees what: only people listed in daily_people. Everyone with the same household name sees and
-- changes each other's days and goals; nobody else can, the rest of the team included.
-- Someone here who is not in crm_members has only Daily: the CRM, Drive and other apps stay closed.

create table if not exists public.daily_people (
  user_id uuid primary key references auth.users (id) on delete cascade,
  household text not null check (char_length(household) between 1 and 60),
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

-- One row per person per day. items: { "<entry id>": { kind: walk | meal | weight, … } }, null once deleted.
create table if not exists public.daily_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  items jsonb not null default '{}'::jsonb check (pg_column_size(items) < 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- key: goal (steps, calories, days, age, height…), calibration (step sensor), ai (photo estimates used today).
create table if not exists public.daily_settings (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key in ('goal', 'calibration', 'ai')),
  value jsonb not null check (pg_column_size(value) < 10000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- True when the logged-in person and the given person share a household. It reads the list with the
-- owner's rights, because a rule on daily_people can't look things up in daily_people itself.
create or replace function public.daily_mate(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_people me
    join public.daily_people them on them.household = me.household
    where me.user_id = (select auth.uid()) and them.user_id = target
  );
$$;
revoke all on function public.daily_mate(uuid) from public, anon;
grant execute on function public.daily_mate(uuid) to authenticated;

alter table public.daily_people enable row level security;
alter table public.daily_days enable row level security;
alter table public.daily_settings enable row level security;

-- The list itself can only be read from the website; people are added here in the SQL Editor.
drop policy if exists "Household reads its people" on public.daily_people;
create policy "Household reads its people" on public.daily_people for select to authenticated
  using (public.daily_mate(user_id));
drop policy if exists "Household uses its days" on public.daily_days;
create policy "Household uses its days" on public.daily_days for all to authenticated
  using (public.daily_mate(user_id)) with check (public.daily_mate(user_id));
drop policy if exists "Household uses its settings" on public.daily_settings;
create policy "Household uses its settings" on public.daily_settings for all to authenticated
  using (public.daily_mate(user_id)) with check (public.daily_mate(user_id));

-- Adds, changes or deletes (null) one entry without touching the day's others, so two phones can't
-- overwrite each other. Runs with the caller's own rights: the rules above still apply.
create or replace function public.daily_put(p_user uuid, p_date date, p_id text, p_item jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.daily_days as d (user_id, date, items)
  values (p_user, p_date, jsonb_build_object(p_id, p_item))
  on conflict (user_id, date) do update set items = d.items || excluded.items, updated_at = now();
$$;
revoke all on function public.daily_put(uuid, date, text, jsonb) from public, anon;
grant execute on function public.daily_put(uuid, date, text, jsonb) to authenticated;

-- To add someone, first create them in Authentication > Users, then run this with their email:
--
-- insert into public.daily_people (user_id, household, name)
-- select id, 'home', 'Their name' from auth.users where email = 'them@example.com';
