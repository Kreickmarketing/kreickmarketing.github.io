-- Manuscript studio (/apps/manuscript): books, their chapters, guides and recorded answers,
-- plus the Claude chat that works on each book.
-- Run once in the Supabase SQL Editor of the project the live site uses (clearmark-website,
-- formerly clearmark-test). Needs public.is_crm_member() (studio.sql) and set_updated_at() (crm-tables.sql).
--
-- One row per book. Each team member sees only their own books: the row's user_id must be
-- the person logged in, and they must be on the CRM member list. Row Level Security is on.
--   data  the whole book as the page keeps it (title, chapters, guides, recorded answers…)
--   chat  the conversation with Claude about this book, exactly as the Claude API returned it

create table if not exists public.manuscript_books (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  id text not null check (char_length(id) between 1 and 64),
  title text not null default '',
  data jsonb not null default '{}'::jsonb,
  chat jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create or replace trigger manuscript_books_updated_at before update on public.manuscript_books
  for each row execute function public.set_updated_at();

alter table public.manuscript_books enable row level security;

create policy "Members read their books" on public.manuscript_books for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members add their books" on public.manuscript_books for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members change their books" on public.manuscript_books for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()))
  with check (user_id = (select auth.uid()) and (select public.is_crm_member()));
create policy "Members delete their books" on public.manuscript_books for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_crm_member()));
