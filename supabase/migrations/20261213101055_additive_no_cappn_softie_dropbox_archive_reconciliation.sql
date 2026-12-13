-- Additive, read-only association between No Cappn's verified host mapping and
-- existing Dropbox archive records. Original asset ownership and rights are preserved.
create table if not exists public.no_cappn_agency_asset_archive_links (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.no_cappn_agencies(id) on delete restrict,
  host_mapping_id uuid not null references public.no_cappn_agency_hosts(id) on delete restrict,
  source_id uuid not null references public.bigo_sources(id) on delete restrict,
  content_asset_id uuid not null references public.content_asset_registry(id) on delete restrict,
  asset_owner_brand text not null,
  source_fingerprint text not null,
  capture_timestamp timestamptz not null,
  dropbox_folder_ns_path text not null,
  dropbox_metadata_ns_path text not null,
  dropbox_archive_status_ns_path text not null,
  dropbox_readback_status text not null
    check (dropbox_readback_status in ('archive_verified','media_verified','metadata_only','not_verified')),
  readback_evidence_basis text not null,
  rights_review_status text not null default 'pending_per_asset_evidence'
    check (rights_review_status in ('pending_per_asset_evidence','cleared','rejected')),
  publishing_blocked boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_cappn_agency_asset_archive_links_unique unique (agency_id, content_asset_id),
  constraint no_cappn_agency_asset_archive_links_ns_paths check (
    dropbox_folder_ns_path like 'ns:%//%' and
    dropbox_metadata_ns_path like 'ns:%//%' and
    dropbox_archive_status_ns_path like 'ns:%//%'
  ),
  constraint no_cappn_agency_asset_archive_links_owner_preserved
    check (asset_owner_brand = 'Resonance Fitness')
);

create index if not exists no_cappn_archive_links_agency_capture_idx
  on public.no_cappn_agency_asset_archive_links (agency_id, capture_timestamp desc);

alter table public.no_cappn_agency_asset_archive_links enable row level security;

drop policy if exists no_cappn_archive_links_member_read
  on public.no_cappn_agency_asset_archive_links;
create policy no_cappn_archive_links_member_read
  on public.no_cappn_agency_asset_archive_links
  for select to authenticated
  using (exists (
    select 1 from public.no_cappn_agency_memberships m
    where m.agency_id = no_cappn_agency_asset_archive_links.agency_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  ));

grant select on public.no_cappn_agency_asset_archive_links to authenticated;
grant all on public.no_cappn_agency_asset_archive_links to service_role;

insert into public.no_cappn_agency_asset_archive_links (
  agency_id, host_mapping_id, source_id, content_asset_id, asset_owner_brand,
  source_fingerprint, capture_timestamp, dropbox_folder_ns_path,
  dropbox_metadata_ns_path, dropbox_archive_status_ns_path,
  dropbox_readback_status, readback_evidence_basis,
  rights_review_status, publishing_blocked
)
select
  h.agency_id,
  h.id,
  s.id,
  a.id,
  a.brand,
  a.fingerprint,
  to_timestamp(a.content_origin->>'captured_at', 'YYYYMMDD"T"HH24MISS"Z"') at time zone 'UTC',
  'ns:13715806289//hosts/1125713592',
  'ns:13715806289//hosts/1125713592/metadata/1125713592-' || (a.content_origin->>'captured_at') || '.json',
  'ns:13715806289//hosts/1125713592/logs/1125713592-' || (a.content_origin->>'captured_at') || '-archive-status.json',
  case when a.content_origin->>'captured_at' = '20261124T162215Z'
    then 'media_verified' else 'archive_verified' end,
  case when a.content_origin->>'captured_at' = '20261124T162215Z'
    then 'Dropbox API metadata and content-hash read-back recorded; not a fresh independent playback test.'
    else 'Dropbox archive-status JSON records archive_verified with Dropbox size and content_hash read-back; not a fresh independent playback test.'
  end,
  'pending_per_asset_evidence',
  true
from public.content_asset_registry a
join public.bigo_sources s on s.bigo_id = '1125713592'
join public.no_cappn_agency_hosts h on h.source_id = s.id
where h.id = '5494e0ba-12f2-40a6-a057-5bddc45cb17f'
  and h.agency_id = '74fcfce2-40e4-4639-9bb9-d298c7388f94'
  and a.source_provider = 'bigo_live'
  and a.source_url = 'https://www.bigo.tv/1125713592'
  and a.brand = 'Resonance Fitness'
  and a.content_origin->>'host_id' = '1125713592'
  and a.content_origin->>'captured_at' is not null
on conflict (agency_id, content_asset_id) do nothing;
