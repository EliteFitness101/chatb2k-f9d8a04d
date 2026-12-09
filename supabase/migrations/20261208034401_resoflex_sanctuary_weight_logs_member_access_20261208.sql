-- Restores the member-facing weight history contract used by the Sanctuary dashboard.
-- RLS limits authenticated members to their own records; no anonymous access is granted.
create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  weight_kg numeric(5,2) not null check (weight_kg > 0 and weight_kg < 500),
  note text,
  logged_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists weight_logs_user_logged_idx
  on public.weight_logs (user_id, logged_at desc);

alter table public.weight_logs enable row level security;

revoke all on table public.weight_logs from public, anon, authenticated;
grant select, insert on table public.weight_logs to authenticated;

drop policy if exists weight_logs_select_own on public.weight_logs;
create policy weight_logs_select_own
  on public.weight_logs for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists weight_logs_insert_own on public.weight_logs;
create policy weight_logs_insert_own
  on public.weight_logs for insert to authenticated
  with check (auth.uid() = user_id);

notify pgrst, 'reload schema';
