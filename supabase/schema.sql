-- Run once in the Supabase SQL editor.
create table if not exists public.records (
  workspace  uuid        not null,
  kind       text        not null check (kind in ('lot', 'run', 'settings')),
  id         text        not null,
  data       jsonb       not null,
  deleted    boolean     not null default false,
  updated_at timestamptz not null,
  primary key (workspace, kind, id)
);
create index if not exists records_recent on public.records (workspace, updated_at desc);
-- Row security is on with no policies, so browser keys can read nothing.
-- Only the server, which holds the service role key, can use this table.
alter table public.records enable row level security;
revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to service_role;
