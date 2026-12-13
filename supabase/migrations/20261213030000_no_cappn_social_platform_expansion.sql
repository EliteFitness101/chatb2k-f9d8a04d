-- Add Instagram and Facebook to No Cappn's tenant-scoped campaign publishing workflow.
alter table public.no_cappn_campaigns
  drop constraint if exists no_cappn_campaigns_primary_platform_check;

alter table public.no_cappn_campaigns
  add constraint no_cappn_campaigns_primary_platform_check
  check (primary_platform in ('tiktok','youtube','instagram','facebook','telegram'));

alter table public.no_cappn_publish_dispatches
  drop constraint if exists no_cappn_publish_dispatches_platform_check;

alter table public.no_cappn_publish_dispatches
  add constraint no_cappn_publish_dispatches_platform_check
  check (platform in ('tiktok','youtube','instagram','facebook','telegram'));
