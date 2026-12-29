-- Additive No Cappn rights enforcement for Telegram owner approval.
-- This replaces the approval RPC without changing existing approval or archive records.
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
    join public.no_cappn_agency_hosts h
      on h.id = c.host_mapping_id and h.agency_id = c.agency_id and h.status = 'verified'
    join public.bigo_sources bs
      on bs.id = h.source_id and bs.active is true and bs.capture_enabled is true
    join public.resofit_live_highlights hl
      on hl.id = ca.highlight_id and hl.host_id = bs.bigo_id and hl.content_asset_id = ca.asset_id
    where ca.id = v_request.asset_id and ca.agency_id = v_request.agency_id
  ) then
    return 'not_found';
  end if;

  if p_decision = 'approved' and not exists (
    select 1
    from public.no_cappn_campaign_assets ca
    join public.no_cappn_campaigns c on c.id = ca.campaign_id and c.agency_id = ca.agency_id
    join public.no_cappn_agency_hosts h
      on h.id = c.host_mapping_id and h.agency_id = c.agency_id and h.status = 'verified'
    join public.no_cappn_agency_asset_archive_links ar
      on ar.agency_id = ca.agency_id
      and ar.host_mapping_id = h.id
      and ar.source_id = h.source_id
      and ar.content_asset_id = ca.asset_id
      and ar.rights_review_status = 'approved'
      and ar.publishing_blocked is false
    join public.bigo_sources bs
      on bs.id = h.source_id and bs.active is true and bs.capture_enabled is true
    join public.resofit_live_highlights hl
      on hl.id = ca.highlight_id and hl.host_id = bs.bigo_id and hl.content_asset_id = ca.asset_id
    where ca.id = v_request.asset_id and ca.agency_id = v_request.agency_id
  ) then
    return 'agency_rights_not_cleared';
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
