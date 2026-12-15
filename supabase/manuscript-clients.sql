-- Manuscript studio: client logins and an admin who sees everything (Dec 15, 2026).
-- Run once in the Supabase SQL Editor of the project the live site uses (clearmark-website),
-- after manuscript.sql and manuscript-sessions.sql. Safe to run again.
--
-- Who sees what:
--   • Admin (crm_members.admin = true; Andrew): every book and every saved chat session,
--     his own, the team's and every client's. Manages the client list.
--   • Team members: only their own books (as before).
--   • Clients (manuscript_clients, active): only their own books, and only the Manuscript app.
--     A client is not a team member, so the CRM, Drive, Studio and the other apps stay closed to them.
-- Row Level Security is on for every table here.

-- 1. Admin flag on the team list. Andrew is the admin.
alter table public.crm_members add column if not exists admin boolean not null default false;
update public.crm_members set admin = true where username = 'andrew';

create or replace function public.is_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.crm_members m where m.user_id = (select auth.uid()) and m.admin);
$$;

-- 2. Client list. A row here (active) lets that login into Manuscript only.
--    Logins are made from /apps/manuscript/clients (needs SUPABASE_SERVICE_ROLE_KEY in Vercel).
create table if not exists public.manuscript_clients (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  email text not null default '' check (char_length(email) <= 320),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.manuscript_clients enable row level security;

drop policy if exists "Admin manages clients" on public.manuscript_clients;
drop policy if exists "Clients see their own row" on public.manuscript_clients;
create policy "Admin manages clients" on public.manuscript_clients for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Clients see their own row" on public.manuscript_clients for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_manuscript_client()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.manuscript_clients c where c.user_id = (select auth.uid()) and c.active);
$$;

-- 3. Books: your own (team member or active client), or any book if you're the admin.
drop policy if exists "Members read their books" on public.manuscript_books;
drop policy if exists "Members add their books" on public.manuscript_books;
drop policy if exists "Members change their books" on public.manuscript_books;
drop policy if exists "Members delete their books" on public.manuscript_books;
drop policy if exists "Read books" on public.manuscript_books;
drop policy if exists "Add books" on public.manuscript_books;
drop policy if exists "Change books" on public.manuscript_books;
drop policy if exists "Delete books" on public.manuscript_books;
create policy "Read books" on public.manuscript_books for select to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Add books" on public.manuscript_books for insert to authenticated
  with check ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Change books" on public.manuscript_books for update to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()))
  with check ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Delete books" on public.manuscript_books for delete to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));

-- 4. Saved chat sessions: the same rule.
drop policy if exists "Members read their sessions" on public.manuscript_sessions;
drop policy if exists "Members add their sessions" on public.manuscript_sessions;
drop policy if exists "Members change their sessions" on public.manuscript_sessions;
drop policy if exists "Members delete their sessions" on public.manuscript_sessions;
drop policy if exists "Read sessions" on public.manuscript_sessions;
drop policy if exists "Add sessions" on public.manuscript_sessions;
drop policy if exists "Change sessions" on public.manuscript_sessions;
drop policy if exists "Delete sessions" on public.manuscript_sessions;
create policy "Read sessions" on public.manuscript_sessions for select to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Add sessions" on public.manuscript_sessions for insert to authenticated
  with check ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Change sessions" on public.manuscript_sessions for update to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()))
  with check ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
create policy "Delete sessions" on public.manuscript_sessions for delete to authenticated
  using ((user_id = (select auth.uid()) and ((select public.is_crm_member()) or (select public.is_manuscript_client()))) or (select public.is_admin()));
