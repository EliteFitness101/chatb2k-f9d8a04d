-- Do not approve or settle a payout while any linked commission is disputed, reversed, or under recovery.
-- Lock attribution rows before payout-request rows to keep lock ordering aligned with refund/dispute handlers.

create or replace function private.review_affiliate_payout(
  p_request_id uuid,
  p_decision text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_status text;
  v_total numeric;
  v_minimum numeric;
  v_item_count integer;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'invalid_payout_decision';
  end if;

  perform 1
  from public.chatb2k_affiliate_payout_items i
  join public.chatb2k_referral_attributions a on a.id=i.attribution_id
  where i.payout_request_id=p_request_id and i.released_at is null
  for update of a;

  select status into v_status
  from public.chatb2k_affiliate_payout_requests
  where id=p_request_id
  for update;
  if v_status is null then raise exception 'payout_request_not_found'; end if;

  if p_decision='approved' then
    if v_status <> 'requested' then
      raise exception 'payout_request_on_hold_requires_release';
    end if;

    if exists (
      select 1
      from public.chatb2k_affiliate_payout_items i
      join public.chatb2k_referral_attributions a on a.id=i.attribution_id
      where i.payout_request_id=p_request_id
        and i.released_at is null
        and (
          a.status <> 'requested'
          or a.commission_ngn <= coalesce(a.reversed_commission_ngn,0)
        )
    ) then
      raise exception 'payout_commissions_not_eligible';
    end if;

    update public.chatb2k_affiliate_payout_items i
    set commission_amount_ngn=round(greatest(0,a.commission_ngn-coalesce(a.reversed_commission_ngn,0)),2)
    from public.chatb2k_referral_attributions a
    where a.id=i.attribution_id and i.payout_request_id=p_request_id
      and i.released_at is null
      and a.commission_ngn>coalesce(a.reversed_commission_ngn,0);

    update public.chatb2k_affiliate_payout_items i
    set released_at=now()
    from public.chatb2k_referral_attributions a
    where a.id=i.attribution_id and i.payout_request_id=p_request_id
      and i.released_at is null
      and a.commission_ngn<=coalesce(a.reversed_commission_ngn,0);

    select count(*) into v_item_count
    from public.chatb2k_affiliate_payout_items i
    where i.payout_request_id=p_request_id and i.released_at is null;
    if v_item_count=0 then raise exception 'payout_request_has_no_payable_items'; end if;

    select coalesce(sum(i.commission_amount_ngn),0) into v_total
    from public.chatb2k_affiliate_payout_items i
    where i.payout_request_id=p_request_id and i.released_at is null;
    select coalesce(max(payout_min_ngn),5000) into v_minimum
    from public.chatb2k_commission_rules where active=true;
    if v_total<v_minimum then raise exception 'payout_minimum_not_met_after_reversal'; end if;

    update public.chatb2k_affiliate_payout_requests
    set amount_ngn=round(v_total,2)
    where id=p_request_id;
  elsif v_status not in ('requested','on_hold') then
    raise exception 'payout_request_not_reviewable';
  end if;

  update public.chatb2k_affiliate_payout_requests
  set status=p_decision,reviewed_by=v_admin,reviewed_at=now(),
      review_note=nullif(left(coalesce(p_note,''),2000),''),
      updated_at=now()
  where id=p_request_id;

  if p_decision='rejected' then
    update public.chatb2k_referral_attributions a
    set status='approved',updated_at=now()
    where a.id in (
      select i.attribution_id from public.chatb2k_affiliate_payout_items i
      where i.payout_request_id=p_request_id and i.released_at is null
    ) and a.status='requested';

    update public.chatb2k_affiliate_payout_items
    set released_at=now()
    where payout_request_id=p_request_id and released_at is null;

    update public.chatb2k_referral_attributions a
    set status=case
        when coalesce(a.reversed_commission_ngn,0)>=a.commission_ngn then 'reversed'
        else 'partially_reversed'
      end,
      updated_at=now()
    where a.id in (
      select i.attribution_id from public.chatb2k_affiliate_payout_items i
      where i.payout_request_id=p_request_id
    )
      and a.status='recovery_required'
      and not exists (
        select 1 from public.chatb2k_affiliate_payout_items i
        where i.attribution_id=a.id and i.paid_at is not null
      );
  end if;

  return p_request_id;
end;
$$;

create or replace function private.record_affiliate_payout_paid(
  p_request_id uuid,
  p_provider_reference text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_status text;
  v_item_count integer;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if nullif(trim(coalesce(p_provider_reference,'')),'') is null then
    raise exception 'verified_provider_reference_required';
  end if;

  perform 1
  from public.chatb2k_affiliate_payout_items i
  join public.chatb2k_referral_attributions a on a.id=i.attribution_id
  where i.payout_request_id=p_request_id and i.released_at is null
  for update of a;

  select status into v_status
  from public.chatb2k_affiliate_payout_requests
  where id=p_request_id
  for update;
  if v_status is distinct from 'approved' then
    raise exception 'payout_not_approved';
  end if;

  select count(*) into v_item_count
  from public.chatb2k_affiliate_payout_items i
  where i.payout_request_id=p_request_id and i.released_at is null;
  if v_item_count=0 then raise exception 'payout_request_has_no_payable_items'; end if;

  if exists (
    select 1
    from public.chatb2k_affiliate_payout_items i
    join public.chatb2k_referral_attributions a on a.id=i.attribution_id
    where i.payout_request_id=p_request_id
      and i.released_at is null
      and (
        a.status <> 'requested'
        or a.commission_ngn <= coalesce(a.reversed_commission_ngn,0)
      )
  ) then
    raise exception 'payout_commissions_not_eligible';
  end if;

  update public.chatb2k_affiliate_payout_requests
  set status='paid',provider_reference=left(trim(p_provider_reference),160),
      paid_at=now(),reviewed_by=v_admin,reviewed_at=coalesce(reviewed_at,now()),
      review_note=coalesce(nullif(left(coalesce(p_note,''),2000),''),review_note),
      updated_at=now()
  where id=p_request_id;

  update public.chatb2k_referral_attributions a
  set status='paid',updated_at=now()
  where a.id in (
    select i.attribution_id from public.chatb2k_affiliate_payout_items i
    where i.payout_request_id=p_request_id and i.released_at is null
  ) and a.status='requested';

  update public.chatb2k_affiliate_payout_items
  set paid_at=now()
  where payout_request_id=p_request_id and released_at is null;
  return p_request_id;
end;
$$;
