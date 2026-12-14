-- No Cappn applicant concierge: isolated, tenant-scoped persistence.
-- Preview branch only. Do NOT apply to production until reviewed and separately approved.
-- Existing ChatB2K customer conversations/messages are intentionally untouched.
-- Public clients receive no direct table privileges; server-side handlers must validate,
-- rate-limit, and use the service role without exposing it to browsers.

create table if not exists public.no_cappn_applicants (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.no_cappn_agencies(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  email text,
  phone text,
  country_code text,
  bigo_id text,
  source text not null default 'website' check (source in ('website','telegram','whatsapp','referral','manual')),
  status text not null default 'new' check (status in ('new','engaged','invite_sent','invite_claimed_unverified','verified','onboarded','paused','closed')),
  stage text not null default 'welcome' check (stage in ('welcome','qualification','bigo_invite','invite_verification','community_handoff','completed')),
  consent_to_store boolean not null default false,
  consent_to_ai boolean not null default false,
  whatsapp_opt_in boolean not null default false,
  telegram_opt_in boolean not null default false,
  consent_recorded_at timestamptz,
  consent_version text,
  last_message_at timestamptz,
  next_followup_at timestamptz,
  followup_status text not null default 'not_scheduled' check (followup_status in ('not_scheduled','queued','paused','completed','failed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is null or (length(email) <= 254 and position('@' in email) > 1)),
  check (phone is null or length(phone) between 7 and 32),
  check (bigo_id is null or length(bigo_id) between 3 and 40),
  check (not (whatsapp_opt_in = true and (phone is null or consent_to_store = false))),
  check (not (telegram_opt_in = true and consent_to_store = false)),
  check (consent_to_ai = false or consent_to_store = true),
  check (consent_recorded_at is null or consent_to_store = true)
);

create unique index if not exists no_cappn_applicants_agency_email_uidx
  on public.no_cappn_applicants (agency_id, lower(email))
  where email is not null;
create index if not exists no_cappn_applicants_agency_stage_idx
  on public.no_cappn_applicants (agency_id, stage, updated_at desc);
create index if not exists no_cappn_applicants_followup_due_idx
  on public.no_cappn_applicants (next_followup_at)
  where followup_status = 'queued' and next_followup_at is not null;

create table if not exists public.no_cappn_applicant_messages (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.no_cappn_agencies(id) on delete cascade,
  applicant_id uuid not null references public.no_cappn_applicants(id) on delete cascade,
  role text not null check (role in ('applicant','assistant','operator','system')),
  content text not null check (length(trim(content)) between 1 and 12000),
  provider text not null default 'chatb2k' check (provider in ('chatb2k','operator','system')),
  provider_request_id text,
  delivery_channel text not null default 'web' check (delivery_channel in ('web','telegram','whatsapp','internal')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists no_cappn_applicant_messages_history_idx
  on public.no_cappn_applicant_messages (applicant_id, created_at);

create table if not exists public.no_cappn_applicant_followups (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.no_cappn_agencies(id) on delete cascade,
  applicant_id uuid not null references public.no_cappn_applicants(id) on delete cascade,
  channel text not null check (channel in ('web','telegram','whatsapp')),
  due_at timestamptz not null,
  status text not null default 'queued' check (status in ('queued','processing','sent','cancelled','failed')),
  dedupe_key text not null unique,
  message_template text not null check (length(trim(message_template)) between 1 and 4000),
  attempts integer not null default 0 check (attempts between 0 and 20),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists no_cappn_applicant_followups_due_idx
  on public.no_cappn_applicant_followups (due_at, status)
  where status = 'queued';

alter table public.no_cappn_applicants enable row level security;
alter table public.no_cappn_applicant_messages enable row level security;
alter table public.no_cappn_applicant_followups enable row level security;

-- Deny direct browser access. Server-side service-role handlers enforce agency scope.
revoke all on public.no_cappn_applicants from anon, authenticated;
revoke all on public.no_cappn_applicant_messages from anon, authenticated;
revoke all on public.no_cappn_applicant_followups from anon, authenticated;
grant all on public.no_cappn_applicants to service_role;
grant all on public.no_cappn_applicant_messages to service_role;
grant all on public.no_cappn_applicant_followups to service_role;

comment on table public.no_cappn_applicants is
  'No Cappn-only applicant intake and lifecycle. Never mix with ResoFit customer conversations.';
comment on table public.no_cappn_applicant_messages is
  'Persistent No Cappn concierge transcript. Provider is ChatB2K; messages are scoped to agency and applicant.';
comment on table public.no_cappn_applicant_followups is
  'Consent-gated follow-up queue. Dispatchers must re-check channel opt-in at send time.';


-- Atomic server-side fixed-window rate limiting for public intake and chat.
-- Keys are SHA-256 digests; raw client IPs and applicant identifiers are not stored.
create table if not exists public.no_cappn_rate_limits (
  bucket_key text not null check (length(bucket_key) = 64),
  window_start bigint not null,
  hits integer not null default 0 check (hits >= 0),
  updated_at timestamptz not null default now(),
  primary key (bucket_key, window_start)
);
alter table public.no_cappn_rate_limits enable row level security;
revoke all on public.no_cappn_rate_limits from public, anon, authenticated;
grant all on public.no_cappn_rate_limits to service_role;

create or replace function public.no_cappn_consume_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_limit integer
) returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_window_start bigint;
  v_hits integer;
begin
  if p_bucket_key is null or length(p_bucket_key) <> 64
     or p_window_seconds < 60 or p_window_seconds > 86400
     or p_limit < 1 or p_limit > 100 then
    raise exception 'invalid_rate_limit_arguments';
  end if;
  v_window_start := floor(extract(epoch from clock_timestamp()) / p_window_seconds)::bigint * p_window_seconds;
  insert into public.no_cappn_rate_limits (bucket_key, window_start, hits, updated_at)
  values (p_bucket_key, v_window_start, 1, clock_timestamp())
  on conflict (bucket_key, window_start)
  do update set hits = public.no_cappn_rate_limits.hits + 1,
                updated_at = clock_timestamp()
  returning hits into v_hits;
  -- Opportunistic bounded cleanup: run at most once per 100-second epoch.
  if mod(extract(epoch from clock_timestamp())::bigint, 100) = 0 then
    delete from public.no_cappn_rate_limits
    where updated_at < clock_timestamp() - interval '48 hours';
  end if;
  return v_hits <= p_limit;
end;
$$;
revoke all on function public.no_cappn_consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.no_cappn_consume_rate_limit(text, integer, integer) to service_role;

comment on table public.no_cappn_rate_limits is
  'Hashed fixed-window abuse-control buckets for No Cappn public concierge; raw IPs are never stored.';
