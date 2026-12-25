-- Optional Supabase / Postgres schema for multi-device durability on Vercel.
-- Run this in your Supabase SQL Editor when you are ready to enable cloud sync.

create table if not exists public.app_snapshots (
  workspace_id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_snapshots enable row level security;

-- Lock down policies to authenticated users in production.
-- Replace with an explicit workspace/owner predicate (e.g. (select auth.uid()) = owner_id)
-- before opening access to multiple users.
drop policy if exists "workspace read own snapshot" on public.app_snapshots;
create policy "workspace read own snapshot"
  on public.app_snapshots
  for select
  to authenticated
  using (true);

drop policy if exists "workspace insert own snapshot" on public.app_snapshots;
create policy "workspace insert own snapshot"
  on public.app_snapshots
  for insert
  to authenticated
  with check (true);

drop policy if exists "workspace update own snapshot" on public.app_snapshots;
create policy "workspace update own snapshot"
  on public.app_snapshots
  for update
  to authenticated
  using (true)
  with check (true);

-- Create a storage bucket named "company-assets" for letterhead and logo images.
-- In Supabase Dashboard -> Storage -> New bucket -> "company-assets" (private recommended).
