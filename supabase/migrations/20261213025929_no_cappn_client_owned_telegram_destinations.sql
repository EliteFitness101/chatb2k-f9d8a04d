alter table public.client_bot_provisioning_jobs
  add column if not exists agency_id uuid references public.no_cappn_agencies(id) on delete restrict;

alter table public.client_bot_registry
  add column if not exists agency_id uuid references public.no_cappn_agencies(id) on delete restrict;

create table if not exists public.no_cappn_telegram_destinations (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.no_cappn_agencies(id) on delete restrict,
  social_destination_id uuid not null references public.social_destinations(id) on delete restrict,
  managed_bot_registry_id uuid references public.client_bot_registry(id) on delete set null,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  telegram_chat_id bigint not null,
  status text not null default 'pending'
    check (status in ('pending','verified','active','revoked')),
  verified_at timestamptz,
  verified_by_user_id uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agency_id, social_destination_id, telegram_chat_id)
);

create index if not exists no_cappn_telegram_destinations_active_idx
  on public.no_cappn_telegram_destinations (agency_id, status)
  where status = 'active';

alter table public.no_cappn_telegram_destinations enable row level security;
revoke all on public.no_cappn_telegram_destinations from anon, authenticated;
grant all on public.no_cappn_telegram_destinations to service_role;
