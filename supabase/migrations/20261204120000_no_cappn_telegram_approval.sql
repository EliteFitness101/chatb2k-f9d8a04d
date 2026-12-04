-- Tenant-scoped Telegram identity linking and No Cappn asset approval.
-- Additive only. Apply through reviewed migration; do not deploy this file directly from the branch.

create table if not exists public.no_cappn_telegram_identities (
  user_id uuid primary key references auth.users(id) on delete cascade,
  telegram_user_id bigint not null unique check (telegram_user_id > 0),
  telegram_username text,
  linked_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now()
);

create table if not exists public.no_cappn_telegram_approval_requests (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.no_cappn_campaign_assets(id) on delete cascade,
  agency_id uuid not null references public.no_cappn_agencies(id) on delete cascade,
  telegram_user_id bigint not null references public.no_cappn_telegram_identities(telegram_user_id) on delete restrict,
  chat_id bigint not null,
  message_id bigint,
  callback_token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','expired','delivery_failed','stale')),
  expires_at timestamptz not null,
  resolved_by_telegram_user_id bigint,
  resolved_by_user_id uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status in ('approved','rejected') and resolved_by_telegram_user_id is not null and resolved_by_user_id is not null and resolved_at is not null)
      or status not in ('approved','rejected'))
);

create unique index if not exists no_cappn_one_pending_telegram_review_per_actor_asset
  on public.no_cappn_telegram_approval_requests(asset_id, telegram_user_id)
  where status = 'pending';
create index if not exists no_cappn_telegram_approval_expiry_idx
  on public.no_cappn_telegram_approval_requests(expires_at)
  where status = 'pending';

create table if not exists public.no_cappn_approval_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.no_cappn_telegram_approval_requests(id) on delete restrict,
  asset_id uuid not null references public.no_cappn_campaign_assets(id) on delete restrict,
  agency_id uuid not null references public.no_cappn_agencies(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  reviewer_user_id uuid not null references auth.users(id) on delete restrict,
  telegram_user_id bigint not null,
  telegram_update_id bigint not null unique,
  created_at timestamptz not null default now()
);

alter table public.no_cappn_telegram_identities enable row level security;
alter table public.no_cappn_telegram_approval_requests enable row level security;
alter table public.no_cappn_approval_events enable row level security;

revoke all on public.no_cappn_telegram_identities from public, anon, authenticated;
revoke all on public.no_cappn_telegram_approval_requests from public, anon, authenticated;
revoke all on public.no_cappn_approval_events from public, anon, authenticated;
grant all on public.no_cappn_telegram_identities to service_role;
grant all on public.no_cappn_telegram_approval_requests to service_role;
grant select, insert on public.no_cappn_approval_events to service_role;
revoke update, delete, truncate on public.no_cappn_approval_events from service_role;

create or replace function public.resolve_no_cappn_telegram_approval(
  p_callback_token_hash text,
  p_telegram_user_id bigint,
  p_chat_id bigint,
  p_message_id bigint,
  p_decision text,
  p_update_id bigint
)
returns text
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_request public.no_cappn_telegram_approval_requests%rowtype;
  v_user_id uuid;
  v_asset_id uuid;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Invalid approval decision' using errcode = '22023';
  end if;
  if p_callback_token_hash is null or p_callback_token_hash !~ '^[a-f0-9]{64}$'
     or p_telegram_user_id is null or p_telegram_user_id <= 0
     or p_chat_id is null or p_message_id is null or p_message_id <= 0
     or p_update_id is null or p_update_id <= 0 then
    return 'invalid_request';
  end if;

  select * into v_request
  from public.no_cappn_telegram_approval_requests
  where callback_token_hash = p_callback_token_hash
  for update;

  if not found then return 'not_found'; end if;
  if v_request.status <> 'pending' then return 'already_resolved'; end if;
  if v_request.expires_at <= now() then
    update public.no_cappn_telegram_approval_requests set status = 'expired'
    where id = v_request.id and status = 'pending';
    return 'expired';
  end if;
  if v_request.telegram_user_id <> p_telegram_user_id
     or v_request.chat_id <> p_chat_id
     or v_request.message_id is null
     or v_request.message_id <> p_message_id then
    return 'message_mismatch';
  end if;

  select i.user_id into v_user_id
  from public.no_cappn_telegram_identities i
  where i.telegram_user_id = p_telegram_user_id;
  if v_user_id is null then return 'unauthorized'; end if;

  if not exists (
    select 1
    from public.no_cappn_campaign_assets ca
    join public.no_cappn_campaigns c on c.id = ca.campaign_id and c.agency_id = ca.agency_id
    where ca.id = v_request.asset_id and ca.agency_id = v_request.agency_id
  ) then
    return 'not_found';
  end if;

  if not exists (
    select 1 from public.no_cappn_agency_memberships m
    where m.agency_id = v_request.agency_id
      and m.user_id = v_user_id
      and m.status = 'active'
      and m.role in ('owner','admin')
  ) then
    return 'unauthorized';
  end if;

  update public.no_cappn_campaign_assets
  set approval_status = p_decision,
      reviewed_by = v_user_id,
      reviewed_at = now()
  where id = v_request.asset_id
    and agency_id = v_request.agency_id
    and approval_status = 'pending_review'
  returning id into v_asset_id;

  if v_asset_id is null then
    update public.no_cappn_telegram_approval_requests
      set status = 'stale' where id = v_request.id and status = 'pending';
    return 'already_resolved';
  end if;

  update public.no_cappn_telegram_approval_requests
  set status = p_decision,
      resolved_by_telegram_user_id = p_telegram_user_id,
      resolved_by_user_id = v_user_id,
      resolved_at = now()
  where id = v_request.id and status = 'pending';

  insert into public.no_cappn_approval_events (
    request_id, asset_id, agency_id, decision, reviewer_user_id, telegram_user_id, telegram_update_id
  ) values (
    v_request.id, v_request.asset_id, v_request.agency_id, p_decision, v_user_id, p_telegram_user_id, p_update_id
  );

  return p_decision;
end;
$function$;

revoke all on function public.resolve_no_cappn_telegram_approval(text,bigint,bigint,bigint,text,bigint)
  from public, anon, authenticated;
grant execute on function public.resolve_no_cappn_telegram_approval(text,bigint,bigint,bigint,text,bigint)
  to service_role;
