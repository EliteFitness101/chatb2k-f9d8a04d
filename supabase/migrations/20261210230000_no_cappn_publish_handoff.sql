-- Durable, tenant-scoped handoff after a verified Telegram approval.
create table if not exists public.no_cappn_publish_dispatches (
  id uuid primary key default gen_random_uuid(),
  approval_request_id uuid not null unique references public.no_cappn_telegram_approval_requests(id) on delete restrict,
  campaign_asset_id uuid not null references public.no_cappn_campaign_assets(id) on delete restrict,
  agency_id uuid not null references public.no_cappn_agencies(id) on delete restrict,
  platform text not null check (platform in ('tiktok','youtube','telegram')),
  status text not null check (status in ('blocked_archive','blocked_channel','ready_for_operator_release','scheduled','delivered','failed','cancelled')),
  block_reason text,
  buffer_channel_id uuid references public.buffer_channels(id) on delete set null,
  buffer_connection_id uuid references public.buffer_oauth_connections(id) on delete set null,
  provider_reference text,
  receipt jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  scheduled_at timestamptz,
  check (
    (status in ('blocked_archive','blocked_channel','failed','cancelled') and block_reason is not null)
    or status not in ('blocked_archive','blocked_channel','failed','cancelled')
  )
);
create index if not exists no_cappn_publish_dispatches_agency_status_idx
  on public.no_cappn_publish_dispatches(agency_id,status,created_at desc);
alter table public.no_cappn_publish_dispatches enable row level security;
revoke all on public.no_cappn_publish_dispatches from public,anon,authenticated;
grant select,insert,update on public.no_cappn_publish_dispatches to service_role;
