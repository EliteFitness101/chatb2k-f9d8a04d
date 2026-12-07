-- Persist BIGO workflow execution receipts without altering capture configuration.
create table if not exists public.no_cappn_workflow_runs (
  id uuid primary key default gen_random_uuid(),
  github_run_id bigint not null,
  run_attempt integer not null default 1,
  workflow_name text not null,
  status text not null check (status in ('running','success','failure','cancelled')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  captured_count integer not null default 0 check (captured_count >= 0),
  capture_failure_count integer not null default 0 check (capture_failure_count >= 0),
  archive_verified_count integer not null default 0 check (archive_verified_count >= 0),
  publish_receipt_count integer not null default 0 check (publish_receipt_count >= 0),
  error_summary text,
  receipt jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (github_run_id, run_attempt)
);
create index if not exists no_cappn_workflow_runs_created_at_idx
  on public.no_cappn_workflow_runs(created_at desc);
alter table public.no_cappn_workflow_runs enable row level security;
revoke all on public.no_cappn_workflow_runs from public, anon, authenticated;
grant all on public.no_cappn_workflow_runs to service_role;
