-- Manuscript studio: each book's library of saved chat sessions (Dec 13, 2026).
-- Run once in the Supabase SQL Editor of the project the live site uses (clearmark-website),
-- after manuscript.sql. Safe to run again.
--
-- One row per saved session. "Save session" in the Ask Claude panel writes it:
--   title, summary, topics  Claude's short write-up (the library index the chat reads first)
--   transcript              the whole conversation as plain text (for deep searches)
-- manuscript_books.session_id points at the session the open chat was saved to, so saving
-- again updates that row instead of making a copy. Clear sets it back to empty.
-- Each team member sees only their own sessions. Row Level Security is on.

create table if not exists public.manuscript_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  book_id text not null,
  title text not null default '',
  summary text not null default '',
  topics text not null default '',
  transcript text not null default '',
  messages integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, book_id) references public.manuscript_books (user_id, id) on delete cascade
);

create index if not exists manuscript_sessions_book on public.manuscript_sessions (user_id, book_id, created_at desc);

create or replace trigger manuscript_sessions_updated_at before update on public.manuscript_sessions
  for each row execute function public.set_updated_at();

alter table public.manuscript_books add column if not exists session_id uuid;
-- auto: saved only by the every-minute auto-save (no summary from Claude yet). "Clear → No, clear chat"
-- removes such an entry; Save session (or Clear → Yes) writes Claude's summary and sets it to false.
alter table public.manuscript_sessions add column if not exists auto boolean not null default false;

alter table public.manuscript_sessions enable row level security;

drop policy if exists "Members read their sessions" on public.manuscript_sessions;
drop policy if exists "Members add their sessions" on public.manuscript_sessions;
drop policy if exists "Members change their sessions" on public.manuscript_sessions;
drop policy if exists "Members delete their sessions" on public.manuscript_sessions;
create policy "Members read their sessions" on public.manuscript_sessions for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members add their sessions" on public.manuscript_sessions for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members change their sessions" on public.manuscript_sessions for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()))
  with check (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members delete their sessions" on public.manuscript_sessions for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()));
