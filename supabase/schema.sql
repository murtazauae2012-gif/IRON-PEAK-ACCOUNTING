-- Optional Supabase / Postgres schema for multi-device durability on Vercel.
-- Run this in your Supabase SQL Editor when you are ready to enable cloud sync.

create table if not exists public.app_snapshots (
  workspace_id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_snapshots enable row level security;

-- Lock down policies to authenticated users in production.
-- Replace with your own auth/workspace ownership check before enabling public access.
create policy "workspace read own snapshot"
  on public.app_snapshots
  for select
  using (auth.role() = 'authenticated');

create policy "workspace write own snapshot"
  on public.app_snapshots
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Create a storage bucket named "company-assets" for letterhead and logo images.
-- In Supabase Dashboard -> Storage -> New bucket -> "company-assets" (private recommended).
