-- Host application review audit fields and supported No Cappn distribution channels.
alter table public.elite_host_applications
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

create index if not exists elite_host_applications_pending_review_idx
  on public.elite_host_applications (created_at asc)
  where status = 'pending';

alter table public.no_cappn_campaigns
  drop constraint if exists no_cappn_campaigns_primary_platform_check;

alter table public.no_cappn_campaigns
  add constraint no_cappn_campaigns_primary_platform_check
  check (primary_platform in ('tiktok','youtube','telegram'));
