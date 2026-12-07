-- Affiliate lifecycle: approval, verified-payment commissions, refund reversals and payout requests.
-- Target project: resonance-fitness (vbqjvmnhdtdhmeeudqnn).
-- Payouts are request/review/manual-record only. This migration does not initiate transfers.

create schema if not exists private;

create table if not exists public.chatb2k_affiliate_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  application_note text,
  review_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chatb2k_affiliate_applications_user_key unique(user_id)
);

create table if not exists public.chatb2k_affiliate_payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_ngn numeric(14,2) not null check (amount_ngn > 0),
  status text not null default 'requested' check (status in ('requested','approved','rejected','on_hold','paid')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  paid_at timestamptz,
  provider_reference text,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chatb2k_affiliate_payout_requests_user_created_idx
  on public.chatb2k_affiliate_payout_requests(user_id, created_at desc);
create index if not exists chatb2k_affiliate_payout_requests_status_created_idx
  on public.chatb2k_affiliate_payout_requests(status, created_at desc);

create table if not exists public.chatb2k_affiliate_payout_items (
  id uuid primary key default gen_random_uuid(),
  payout_request_id uuid not null references public.chatb2k_affiliate_payout_requests(id) on delete restrict,
  attribution_id uuid not null references public.chatb2k_referral_attributions(id) on delete restrict,
  commission_amount_ngn numeric(14,2) not null check (commission_amount_ngn > 0),
  released_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists chatb2k_affiliate_payout_items_active_attribution_uidx
  on public.chatb2k_affiliate_payout_items(attribution_id) where released_at is null;
create index if not exists chatb2k_affiliate_payout_items_request_idx
  on public.chatb2k_affiliate_payout_items(payout_request_id);

alter table public.chatb2k_referral_attributions
  add column if not exists reversed_amount_ngn numeric(14,2) not null default 0,
  add column if not exists reversed_commission_ngn numeric(14,2) not null default 0,
  add column if not exists refund_reference text,
  add column if not exists refund_status text,
  add column if not exists status_before_dispute text,
  add column if not exists recovery_resolution text,
  add column if not exists recovery_resolved_by uuid references public.profiles(id),
  add column if not exists recovery_resolved_at timestamptz,
  add column if not exists recovery_note text;

create table if not exists public.chatb2k_affiliate_refund_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  provider_event_id text not null,
  event_type text not null,
  refund_reference text,
  refund_status text not null,
  amount_ngn numeric(14,2) not null default 0,
  original_amount_ngn numeric(14,2),
  fully_deducted boolean not null default false,
  created_at timestamptz not null default now(),
  constraint chatb2k_affiliate_refund_events_provider_event_key unique(provider_event_id,event_type)
);
create index if not exists chatb2k_affiliate_refund_events_payment_idx
  on public.chatb2k_affiliate_refund_events(payment_id, created_at desc);

alter table public.chatb2k_affiliate_applications enable row level security;
alter table public.chatb2k_affiliate_payout_requests enable row level security;
alter table public.chatb2k_affiliate_payout_items enable row level security;
alter table public.chatb2k_affiliate_refund_events enable row level security;

create table if not exists public.chatb2k_affiliate_dispute_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  provider_event_id text not null,
  event_type text not null,
  dispute_status text,
  resolution text,
  created_at timestamptz not null default now(),
  constraint chatb2k_affiliate_dispute_events_provider_event_key unique(provider_event_id,event_type)
);
create index if not exists chatb2k_affiliate_dispute_events_payment_idx
  on public.chatb2k_affiliate_dispute_events(payment_id,created_at desc);
alter table public.chatb2k_affiliate_dispute_events enable row level security;

revoke all on public.chatb2k_affiliate_refund_events from anon, authenticated;
grant all on public.chatb2k_affiliate_refund_events, public.chatb2k_affiliate_dispute_events to service_role;
grant select, insert, update on public.chatb2k_affiliate_applications to authenticated;
grant select on public.chatb2k_affiliate_payout_requests, public.chatb2k_affiliate_payout_items to authenticated;

drop policy if exists chatb2k_affiliate_applications_read_own on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_read_own
  on public.chatb2k_affiliate_applications for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists chatb2k_affiliate_applications_admin_read on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_admin_read
  on public.chatb2k_affiliate_applications for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));
drop policy if exists chatb2k_affiliate_applications_self_insert on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_self_insert
  on public.chatb2k_affiliate_applications for insert to authenticated
  with check (
    user_id = (select auth.uid()) and status = 'pending'
    and reviewed_by is null and reviewed_at is null and review_note is null
  );
drop policy if exists chatb2k_affiliate_applications_admin_update on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_admin_update
  on public.chatb2k_affiliate_applications for update to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role))
  with check (public.has_role((select auth.uid()), 'admin'::public.app_role));

drop policy if exists chatb2k_affiliate_attributions_admin_read on public.chatb2k_referral_attributions;
create policy chatb2k_affiliate_attributions_admin_read
  on public.chatb2k_referral_attributions for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));

drop policy if exists chatb2k_affiliate_payout_requests_read_own on public.chatb2k_affiliate_payout_requests;
create policy chatb2k_affiliate_payout_requests_read_own
  on public.chatb2k_affiliate_payout_requests for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists chatb2k_affiliate_payout_requests_admin_read on public.chatb2k_affiliate_payout_requests;
create policy chatb2k_affiliate_payout_requests_admin_read
  on public.chatb2k_affiliate_payout_requests for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));

drop policy if exists chatb2k_affiliate_payout_items_read_own on public.chatb2k_affiliate_payout_items;
create policy chatb2k_affiliate_payout_items_read_own
  on public.chatb2k_affiliate_payout_items for select to authenticated
  using (exists (
    select 1 from public.chatb2k_affiliate_payout_requests r
    where r.id = payout_request_id and r.user_id = (select auth.uid())
  ));
drop policy if exists chatb2k_affiliate_payout_items_admin_read on public.chatb2k_affiliate_payout_items;
create policy chatb2k_affiliate_payout_items_admin_read
  on public.chatb2k_affiliate_payout_items for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));

create or replace function public.guard_profile_referral_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.referred_by is not null and new.referred_by = new.ref_id then
    raise exception 'self_referral_not_allowed';
  end if;
  if tg_op = 'UPDATE' and old.referred_by is not null
     and new.referred_by is distinct from old.referred_by then
    raise exception 'referral_source_is_immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_referral_code on public.profiles;
create trigger trg_guard_profile_referral_code
before insert or update of referred_by on public.profiles
for each row execute function public.guard_profile_referral_code();

create or replace function public.sync_referral_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referrer_id uuid;
begin
  if new.referred_by is null then return new; end if;
  select p.id into v_referrer_id
  from public.profiles p
  where p.ref_id = new.referred_by and p.id <> new.id
  limit 1;
  if v_referrer_id is not null then
    insert into public.referrals(referrer_id,referred_id)
    values(v_referrer_id,new.id)
    on conflict (referred_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_referral_from_profile on public.profiles;
create trigger trg_sync_referral_from_profile
after insert or update of referred_by on public.profiles
for each row when (new.referred_by is not null)
execute function public.sync_referral_from_profile();

insert into public.referrals(referrer_id,referred_id)
select referrer.id, referred.id
from public.profiles referred
join public.profiles referrer on referrer.ref_id = referred.referred_by
where referred.referred_by is not null and referred.id <> referrer.id
on conflict (referred_id) do nothing;

create or replace function public.capture_profile_referral_from_auth_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $capture$
declare
  v_ref_code text;
begin
  if new.referred_by is not null then return new; end if;
  select nullif(u.raw_user_meta_data->>'ref_code','')
    into v_ref_code
  from auth.users u
  where u.id=new.id;
  if v_ref_code is null or v_ref_code=new.ref_id then return new; end if;
  if exists (
    select 1 from public.profiles p
    where p.ref_id=v_ref_code and p.id<>new.id
  ) then
    update public.profiles
    set referred_by=v_ref_code
    where id=new.id and referred_by is null;
  end if;
  return new;
end;
$capture$;

drop trigger if exists trg_capture_profile_referral_from_auth_metadata on public.profiles;
create trigger trg_capture_profile_referral_from_auth_metadata
after insert on public.profiles
for each row execute function public.capture_profile_referral_from_auth_metadata();

create or replace function public.sync_affiliate_application_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' then
    if not exists (
      select 1 from public.user_roles ur
      where ur.user_id = new.user_id and ur.role = 'referrer'::public.app_role
    ) then
      insert into public.user_roles(user_id,role)
      values(new.user_id,'referrer'::public.app_role);
    end if;
  end if;
  update public.chatb2k_affiliate_applications set updated_at=now() where id=new.id;
  return new;
end;
$$;

drop trigger if exists trg_sync_affiliate_application_role on public.chatb2k_affiliate_applications;
create trigger trg_sync_affiliate_application_role
after insert or update of status on public.chatb2k_affiliate_applications
for each row execute function public.sync_affiliate_application_role();

create or replace function public.create_referral_attribution_from_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_ref text;
  v_profile_created_at timestamptz;
  v_ref_code text;
  v_referrer_id uuid;
  v_referred_id uuid;
  v_ref_capture_at timestamptz;
  v_payment_at timestamptz;
  v_window integer;
  v_category text;
  v_product public.products%rowtype;
  v_category_rate integer;
  v_category_cap integer;
  v_tier_rate integer;
  v_tier_cap integer;
  v_sales numeric;
  v_rate integer;
  v_eligible numeric;
  v_commission numeric;
  v_offer public.commercial_offers%rowtype;
  v_margin numeric;
begin
  if new.status <> 'success' or coalesce(new.currency,'NGN') <> 'NGN'
     or new.paystack_ref is null or new.user_id is null then
    return new;
  end if;
  v_referred_id := new.user_id;

  -- Preserve the existing approved commercial-offer commission path, now only
  -- after verified payment success and with the mandatory referred profile.
  if new.commercial_offer_id is not null then
    select * into v_offer
    from public.commercial_offers
    where id = new.commercial_offer_id and product_sku = new.product_sku
      and status = 'approved' and (expires_at is null or expires_at > now())
    limit 1;
    if found and v_offer.referrer_id is not null
       and v_offer.referrer_id <> v_referred_id
       and (
         (public.has_role(v_offer.referrer_id,'referrer'::public.app_role)
          or public.has_role(v_offer.referrer_id,'ambassador'::public.app_role))
         and not exists (
           select 1 from public.chatb2k_affiliate_applications a
           where a.user_id=v_offer.referrer_id and a.status in ('rejected','suspended')
         )
       ) then
      v_margin := coalesce(new.gross_margin_ngn,
        coalesce(new.final_selling_price_ngn,new.amount) - v_offer.eligible_cost_base_ngn);
      if v_margin > 0 and v_offer.commission_rate_bps > 0 then
        insert into public.chatb2k_referral_attributions(
          payment_id,referrer_id,referred_id,eligible_amount_ngn,rate_bps,commission_ngn,
          status,attribution_reason,attribution_window_days,offer_id,product_sku,
          canonical_price_ngn,eligible_cost_base_ngn,final_selling_price_ngn,
          gross_margin_ngn,commission_basis,rule_version
        ) values (
          new.id,v_offer.referrer_id,v_referred_id,v_margin,v_offer.commission_rate_bps,
          round(v_margin * v_offer.commission_rate_bps / 10000,2),
          'pending','commercial_offer',30,v_offer.id,new.product_sku,
          v_offer.canonical_price_ngn,v_offer.eligible_cost_base_ngn,
          coalesce(new.final_selling_price_ngn,new.amount),v_margin,
          'gross_margin','commercial_offer_v2'
        ) on conflict (payment_id) do nothing;
        return new;
      end if;
    end if;
  end if;

  select p.referred_by,p.created_at
    into v_profile_ref,v_profile_created_at
  from public.profiles p
  where p.id = v_referred_id;

  v_ref_code := coalesce(nullif(v_profile_ref,''),nullif(new.metadata->>'ref',''));
  if v_ref_code is null then return new; end if;

  select p.id into v_referrer_id
  from public.profiles p
  where p.ref_id = v_ref_code and p.id <> v_referred_id
  limit 1;
  if v_referrer_id is null then return new; end if;

  -- Persist first-touch referral source on the profile. The profile trigger
  -- creates the referral row idempotently.
  if v_profile_ref is null then
    update public.profiles
    set referred_by = v_ref_code
    where id = v_referred_id and referred_by is null;
  end if;

  if not (
    (public.has_role(v_referrer_id,'referrer'::public.app_role)
      or public.has_role(v_referrer_id,'ambassador'::public.app_role))
    and not exists (
      select 1 from public.chatb2k_affiliate_applications a
      where a.user_id=v_referrer_id and a.status in ('rejected','suspended')
    )
  ) then
    return new;
  end if;

  select * into v_product
  from public.products
  where sku = new.product_sku
  limit 1;
  if not found then return new; end if;

  if exists (select 1 from unnest(coalesce(v_product.tags,'{}'::text[])) t where lower(t) = 'premium_high_margin') then
    v_category := 'premium_high_margin';
  elsif lower(coalesce(v_product.product_type,'')) like '%commercial%'
     or exists (select 1 from unnest(coalesce(v_product.tags,'{}'::text[])) t where lower(t) in ('b2b','business-to-business')) then
    v_category := 'b2b';
  elsif lower(coalesce(v_product.product_type,'')) like '%coach%' then
    v_category := 'coaching';
  elsif lower(coalesce(v_product.fulfillment_mode,'')) = 'digital' then
    v_category := 'digital';
  elsif lower(coalesce(v_product.fulfillment_mode,'')) = 'service' then
    v_category := 'wellness_services';
  elsif lower(coalesce(v_product.fulfillment_mode,'')) = 'physical' then
    -- Conservative category while no verified product-level margin is present.
    v_category := 'low_margin_physical';
  else
    v_category := 'resoflex_standard';
  end if;

  select r.rate_bps,r.max_rate_bps,r.attribution_window_days
    into v_category_rate,v_category_cap,v_window
  from public.chatb2k_commission_rules r
  where r.rule_code = 'category_' || v_category and r.active = true
  limit 1;
  if v_category_rate is null then return new; end if;

  v_payment_at := coalesce(new.paid_at,new.created_at,now());
  if v_profile_ref is not null and v_profile_ref = v_ref_code then
    v_ref_capture_at := coalesce(v_profile_created_at,new.created_at);
  else
    begin
      v_ref_capture_at := nullif(new.metadata->>'referral_captured_at','')::timestamptz;
    exception when others then
      v_ref_capture_at := null;
    end;
    v_ref_capture_at := coalesce(v_ref_capture_at,new.created_at);
  end if;
  if v_ref_capture_at > v_payment_at
     or v_payment_at > v_ref_capture_at + make_interval(days => v_window) then
    return new;
  end if;

  v_eligible := greatest(0,coalesce(new.net_amount::numeric / 100,new.amount,0));
  if v_eligible <= 0 then return new; end if;

  select coalesce(sum(greatest(0,a.eligible_amount_ngn - coalesce(a.reversed_amount_ngn,0))),0)
    into v_sales
  from public.chatb2k_referral_attributions a
  where a.referrer_id = v_referrer_id
    and a.created_at >= now() - interval '30 days'
    and a.status in ('pending','approved','requested','paid','partially_reversed');

  select r.rate_bps,r.max_rate_bps
    into v_tier_rate,v_tier_cap
  from public.chatb2k_commission_rules r
  where r.scope_type = 'tier' and r.active = true
    and r.scope_value <> 'STRATEGIC_MAX'
    and r.min_qualified_sales_ngn <= v_sales
  order by r.min_qualified_sales_ngn desc
  limit 1;

  v_rate := least(
    greatest(v_category_rate,coalesce(v_tier_rate,0)),
    coalesce(v_category_cap,1000),
    coalesce(v_tier_cap,1000),
    1000
  );
  v_commission := round(v_eligible * v_rate / 10000,2);
  if v_commission <= 0 then return new; end if;

  insert into public.chatb2k_referral_attributions(
    payment_id,referrer_id,referred_id,eligible_amount_ngn,rate_bps,commission_ngn,
    status,attribution_reason,attribution_window_days,product_sku,
    canonical_price_ngn,final_selling_price_ngn,commission_basis,rule_version
  ) values (
    new.id,v_referrer_id,v_referred_id,v_eligible,v_rate,v_commission,
    'pending','referral_code',v_window,new.product_sku,
    coalesce(new.canonical_price_ngn,v_product.variant_price),
    coalesce(new.final_selling_price_ngn,new.amount),
    'eligible_net_collected_revenue','chatb2k_commission_rules_v1'
  ) on conflict (payment_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_create_referral_attribution_from_payment on public.payments;
create trigger trg_create_referral_attribution_from_payment
after insert or update of status,user_id on public.payments
for each row when (new.status = 'success')
execute function public.create_referral_attribution_from_payment();

create or replace function private.review_affiliate_application(
  p_user_id uuid,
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
  v_id uuid;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_decision not in ('approved','rejected','suspended') then
    raise exception 'invalid_affiliate_application_decision';
  end if;
  update public.chatb2k_affiliate_applications
  set status=p_decision,reviewed_by=v_admin,reviewed_at=now(),
      review_note=nullif(left(coalesce(p_note,''),2000),'')
  where user_id=p_user_id
  returning id into v_id;
  if v_id is null then raise exception 'affiliate_application_not_found'; end if;
  return v_id;
end;
$$;

create or replace function private.review_affiliate_commission(
  p_attribution_id uuid,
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
  v_id uuid;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_commission_decision'; end if;
  update public.chatb2k_referral_attributions
  set status=p_decision,updated_at=now(),
      attribution_reason=coalesce(attribution_reason,'referral_code')
  where id=p_attribution_id
    and status in ('pending','partially_reversed')
    and commission_ngn > coalesce(reversed_commission_ngn,0)
  returning id into v_id;
  if v_id is null then raise exception 'commission_not_reviewable'; end if;
  return v_id;
end;
$$;

create or replace function private.request_affiliate_payout()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_minimum numeric;
  v_total numeric;
  v_request_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not (
    (public.has_role(v_user_id,'referrer'::public.app_role)
      or public.has_role(v_user_id,'ambassador'::public.app_role))
    and not exists (
      select 1 from public.chatb2k_affiliate_applications a
      where a.user_id=v_user_id and a.status in ('rejected','suspended')
    )
  ) then raise exception 'active_affiliate_required'; end if;
  if exists (select 1 from public.chatb2k_referral_attributions a
    where a.referrer_id=v_user_id and a.status='recovery_required') then
    raise exception 'affiliate_recovery_hold';
  end if;

  select coalesce(max(payout_min_ngn),5000)
    into v_minimum
  from public.chatb2k_commission_rules
  where active = true;

  perform 1
  from public.chatb2k_referral_attributions a
  where a.referrer_id=v_user_id and a.status='approved'
    and a.commission_ngn > coalesce(a.reversed_commission_ngn,0)
    and not exists (
      select 1 from public.chatb2k_affiliate_payout_items i
      where i.attribution_id=a.id and i.released_at is null
    )
  for update;

  select coalesce(sum(a.commission_ngn - coalesce(a.reversed_commission_ngn,0)),0)
    into v_total
  from public.chatb2k_referral_attributions a
  where a.referrer_id=v_user_id and a.status='approved'
    and a.commission_ngn > coalesce(a.reversed_commission_ngn,0)
    and not exists (
      select 1 from public.chatb2k_affiliate_payout_items i
      where i.attribution_id=a.id and i.released_at is null
    );

  if v_total < v_minimum then
    raise exception 'payout_minimum_not_met: minimum %, available %',v_minimum,v_total;
  end if;

  insert into public.chatb2k_affiliate_payout_requests(user_id,amount_ngn,status)
  values(v_user_id,round(v_total,2),'requested')
  returning id into v_request_id;

  insert into public.chatb2k_affiliate_payout_items(payout_request_id,attribution_id,commission_amount_ngn)
  select v_request_id,a.id,round(a.commission_ngn - coalesce(a.reversed_commission_ngn,0),2)
  from public.chatb2k_referral_attributions a
  where a.referrer_id=v_user_id and a.status='approved'
    and a.commission_ngn > coalesce(a.reversed_commission_ngn,0)
    and not exists (
      select 1 from public.chatb2k_affiliate_payout_items i
      where i.attribution_id=a.id and i.released_at is null
    );

  update public.chatb2k_referral_attributions a
  set status='requested',updated_at=now()
  where a.id in (
    select i.attribution_id from public.chatb2k_affiliate_payout_items i
    where i.payout_request_id=v_request_id
  );

  return v_request_id;
end;
$$;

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
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_payout_decision'; end if;
  select status into v_status
  from public.chatb2k_affiliate_payout_requests
  where id=p_request_id for update;
  if v_status not in ('requested','on_hold') then raise exception 'payout_request_not_reviewable'; end if;

  if p_decision='approved' then
    if exists (
      select 1 from public.chatb2k_affiliate_payout_items i
      join public.chatb2k_referral_attributions a on a.id=i.attribution_id
      where i.payout_request_id=p_request_id and i.released_at is null
        and a.status in ('recovery_required','disputed','reversed')
    ) then raise exception 'affiliate_recovery_or_dispute_hold'; end if;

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

    select coalesce(sum(i.commission_amount_ngn),0) into v_total
    from public.chatb2k_affiliate_payout_items i
    where i.payout_request_id=p_request_id and i.released_at is null;
    select coalesce(max(payout_min_ngn),5000) into v_minimum
    from public.chatb2k_commission_rules where active=true;
    if v_total<v_minimum then raise exception 'payout_minimum_not_met_after_reversal'; end if;

    update public.chatb2k_affiliate_payout_requests
    set amount_ngn=round(v_total,2)
    where id=p_request_id;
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
    set status=case when coalesce(a.reversed_commission_ngn,0)>=a.commission_ngn then 'reversed' else 'partially_reversed' end,
        updated_at=now()
    where a.id in (select i.attribution_id from public.chatb2k_affiliate_payout_items i where i.payout_request_id=p_request_id)
      and a.status='recovery_required'
      and not exists (select 1 from public.chatb2k_affiliate_payout_items i where i.attribution_id=a.id and i.paid_at is not null);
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
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if nullif(trim(coalesce(p_provider_reference,'')),'') is null then
    raise exception 'verified_provider_reference_required';
  end if;
  select status into v_status
  from public.chatb2k_affiliate_payout_requests
  where id=p_request_id for update;
  if v_status is distinct from 'approved' then raise exception 'payout_not_approved'; end if;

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
  );
  update public.chatb2k_affiliate_payout_items
  set paid_at=now()
  where payout_request_id=p_request_id and released_at is null;
  return p_request_id;
end;
$$;

create or replace function private.resolve_affiliate_recovery(
  p_attribution_id uuid,
  p_resolution text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_admin uuid := auth.uid();
  v_id uuid;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_resolution not in ('recovered','waived') or nullif(trim(coalesce(p_note,'')),'') is null then
    raise exception 'recovery_resolution_and_audit_note_required';
  end if;
  update public.chatb2k_referral_attributions
  set status=case when coalesce(reversed_commission_ngn,0)>=commission_ngn then 'reversed' else 'partially_reversed' end,
      recovery_resolution=p_resolution,recovery_resolved_by=v_admin,
      recovery_resolved_at=now(),attribution_reason=coalesce(attribution_reason,'referral_code')||':recovery_'||p_resolution,
      updated_at=now()
  where id=p_attribution_id and status='recovery_required'
  returning id into v_id;
  if v_id is null then raise exception 'affiliate_recovery_not_found'; end if;
  return v_id;
end;
$body$;

create or replace function public.chatb2k_record_affiliate_refund(
  p_transaction_reference text,
  p_provider_event_id text,
  p_event_type text,
  p_refund_reference text,
  p_refund_status text,
  p_amount_kobo numeric,
  p_original_amount_kobo numeric,
  p_fully_deducted boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_event_id uuid;
  v_attribution public.chatb2k_referral_attributions%rowtype;
  v_refund_ngn numeric;
  v_original_ngn numeric;
  v_reversed_commission numeric;
  v_full boolean;
  v_paid boolean;
  v_reserved boolean;
begin
  if nullif(trim(coalesce(p_transaction_reference,'')),'') is null
     or nullif(trim(coalesce(p_provider_event_id,'')),'') is null then
    raise exception 'refund_event_identity_required';
  end if;

  select * into v_payment
  from public.payments
  where paystack_ref=p_transaction_reference
  for update;
  if not found then return jsonb_build_object('received',true,'ignored',true,'reason','payment_not_found'); end if;

  insert into public.chatb2k_affiliate_refund_events(
    payment_id,provider_event_id,event_type,refund_reference,refund_status,
    amount_ngn,original_amount_ngn,fully_deducted
  ) values (
    v_payment.id,p_provider_event_id,p_event_type,p_refund_reference,
    p_refund_status,greatest(0,coalesce(p_amount_kobo,0))/100,
    nullif(p_original_amount_kobo,0)/100,coalesce(p_fully_deducted,false)
  )
  on conflict(provider_event_id,event_type) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object('received',true,'duplicate',true);
  end if;

  if p_refund_status <> 'processed' then
    update public.chatb2k_referral_attributions
    set refund_status=p_refund_status,refund_reference=p_refund_reference,updated_at=now()
    where payment_id=v_payment.id;
    return jsonb_build_object('received',true,'refund_status',p_refund_status,'commission_reversed',false);
  end if;

  select * into v_attribution
  from public.chatb2k_referral_attributions
  where payment_id=v_payment.id
  for update;
  if not found then
    return jsonb_build_object('received',true,'refund_status','processed','commission_attribution',false);
  end if;

  v_refund_ngn := greatest(0,coalesce(p_amount_kobo,0))/100;
  v_original_ngn := coalesce(nullif(p_original_amount_kobo,0)/100,
    nullif(v_payment.gross_amount,0)/100,v_payment.amount,0);
  if v_original_ngn <= 0 or v_refund_ngn <= 0 then
    return jsonb_build_object('received',true,'refund_status','processed','commission_reversed',false,'reason','refund_amount_unavailable');
  end if;

  v_reversed_commission := round(
    v_attribution.commission_ngn * least(1,v_refund_ngn/v_original_ngn),2
  );
  v_full := coalesce(p_fully_deducted,false)
    or coalesce(v_attribution.reversed_amount_ngn,0)+v_refund_ngn >= v_original_ngn;
  select exists(
    select 1 from public.chatb2k_affiliate_payout_items i
    where i.attribution_id=v_attribution.id and i.released_at is null
  ) into v_reserved;
  select exists(
    select 1 from public.chatb2k_affiliate_payout_items i
    where i.attribution_id=v_attribution.id and i.paid_at is not null
  ) into v_paid;

  update public.chatb2k_referral_attributions
  set reversed_amount_ngn=least(v_original_ngn,coalesce(reversed_amount_ngn,0)+v_refund_ngn),
      reversed_commission_ngn=least(commission_ngn,coalesce(reversed_commission_ngn,0)+v_reversed_commission),
      refund_reference=p_refund_reference,refund_status='processed',status_before_dispute=null,
      status=case
        when v_paid or v_reserved then 'recovery_required'
        when v_full then 'reversed'
        else 'partially_reversed'
      end,
      updated_at=now()
  where id=v_attribution.id;

  if v_reserved then
    update public.chatb2k_affiliate_payout_requests
    set status='on_hold',review_note='Refund processed; commission requires manual reconciliation.',updated_at=now()
    where id in (
      select i.payout_request_id from public.chatb2k_affiliate_payout_items i
      where i.attribution_id=v_attribution.id and i.released_at is null
    ) and status in ('requested','approved');
  end if;

  return jsonb_build_object(
    'received',true,'refund_status','processed',
    'commission_reversed_ngn',v_reversed_commission,
    'full_refund',v_full,'recovery_required',(v_paid or v_reserved)
  );
end;
$$;

create or replace function public.chatb2k_record_affiliate_dispute(
  p_transaction_reference text,
  p_provider_event_id text,
  p_event_type text,
  p_dispute_status text,
  p_resolution text,
  p_refund_amount_kobo numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_payment public.payments%rowtype;
  v_attribution public.chatb2k_referral_attributions%rowtype;
  v_event_id uuid;
  v_refund_result jsonb;
  v_original_kobo numeric;
begin
  if nullif(trim(coalesce(p_transaction_reference,'')),'') is null
     or nullif(trim(coalesce(p_provider_event_id,'')),'') is null then
    raise exception 'dispute_event_identity_required';
  end if;
  select * into v_payment from public.payments
  where paystack_ref=p_transaction_reference for update;
  if not found then return jsonb_build_object('received',true,'ignored',true,'reason','payment_not_found'); end if;

  insert into public.chatb2k_affiliate_dispute_events(
    payment_id,provider_event_id,event_type,dispute_status,resolution
  ) values (
    v_payment.id,p_provider_event_id,p_event_type,p_dispute_status,p_resolution
  )
  on conflict(provider_event_id,event_type) do nothing
  returning id into v_event_id;
  if v_event_id is null then return jsonb_build_object('received',true,'duplicate',true); end if;

  select * into v_attribution from public.chatb2k_referral_attributions
  where payment_id=v_payment.id for update;
  if not found then return jsonb_build_object('received',true,'commission_attribution',false); end if;

  if p_event_type in ('charge.dispute.create','charge.dispute.remind') then
    update public.chatb2k_referral_attributions
    set status_before_dispute=case when status='disputed' then status_before_dispute else status end,
        status='disputed',updated_at=now()
    where id=v_attribution.id;
    update public.chatb2k_affiliate_payout_requests r
    set status='on_hold',review_note='Paystack dispute open; manual review required.',updated_at=now()
    where r.id in (
      select i.payout_request_id from public.chatb2k_affiliate_payout_items i
      where i.attribution_id=v_attribution.id and i.released_at is null
    ) and r.status in ('requested','approved');
    return jsonb_build_object('received',true,'commission_status','disputed');
  end if;

  if p_event_type='charge.dispute.resolve' and lower(coalesce(p_resolution,''))='declined' then
    update public.chatb2k_referral_attributions a
    set status=case
        when a.status_before_dispute='requested' and not exists (
          select 1 from public.chatb2k_affiliate_payout_items i
          where i.attribution_id=a.id and i.released_at is null
        ) then 'approved'
        else coalesce(a.status_before_dispute,'pending')
      end,
      status_before_dispute=null,updated_at=now()
    where a.id=v_attribution.id and a.status='disputed';
    return jsonb_build_object('received',true,'commission_status','restored_after_dispute');
  end if;

  if p_event_type='charge.dispute.resolve'
     and lower(coalesce(p_resolution,'')) in ('merchant-accepted','accepted') then
    v_original_kobo := coalesce(nullif(v_payment.gross_amount,0),round(v_payment.amount*100));
    if coalesce(p_refund_amount_kobo,0)>0 then
      v_refund_result := public.chatb2k_record_affiliate_refund(
        p_transaction_reference,p_provider_event_id,'charge.dispute.resolve',
        p_provider_event_id,'processed',p_refund_amount_kobo,v_original_kobo,
        p_refund_amount_kobo>=v_original_kobo
      );
      return v_refund_result || jsonb_build_object('dispute_resolution','merchant-accepted');
    end if;
    update public.chatb2k_referral_attributions
    set status='recovery_required',status_before_dispute=null,updated_at=now()
    where id=v_attribution.id;
    return jsonb_build_object('received',true,'commission_status','recovery_required');
  end if;

  return jsonb_build_object('received',true,'commission_status','disputed','resolution',p_resolution);
end;
$body$;

revoke all on function public.chatb2k_record_affiliate_refund(text,text,text,text,text,numeric,numeric,boolean) from public,anon,authenticated;
grant execute on function public.chatb2k_record_affiliate_refund(text,text,text,text,text,numeric,numeric,boolean) to service_role;
revoke all on function public.chatb2k_record_affiliate_dispute(text,text,text,text,text,numeric) from public,anon,authenticated;
grant execute on function public.chatb2k_record_affiliate_dispute(text,text,text,text,text,numeric) to service_role;

grant usage on schema private to authenticated;
revoke all on function private.review_affiliate_application(uuid,text,text) from public,anon;
revoke all on function private.review_affiliate_commission(uuid,text,text) from public,anon;
revoke all on function private.request_affiliate_payout() from public,anon;
revoke all on function private.review_affiliate_payout(uuid,text,text) from public,anon;
revoke all on function private.record_affiliate_payout_paid(uuid,text,text) from public,anon;
grant execute on function private.review_affiliate_application(uuid,text,text) to authenticated;
grant execute on function private.review_affiliate_commission(uuid,text,text) to authenticated;
grant execute on function private.request_affiliate_payout() to authenticated;
grant execute on function private.review_affiliate_payout(uuid,text,text) to authenticated;
grant execute on function private.record_affiliate_payout_paid(uuid,text,text) to authenticated;

-- Public PostgREST RPC wrappers. The private implementations retain their auth.uid()/role checks.
create or replace function public.chatb2k_get_affiliate_payout_minimum()
returns numeric
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(max(payout_min_ngn),5000)
  from public.chatb2k_commission_rules
  where active=true;
$function$;
revoke all on function public.chatb2k_get_affiliate_payout_minimum() from public,anon;
grant execute on function public.chatb2k_get_affiliate_payout_minimum() to authenticated;

create or replace function public.chatb2k_review_affiliate_application(p_user_id uuid,p_decision text,p_note text default null)
returns uuid language sql security invoker set search_path = ''
as $function$ select private.review_affiliate_application(p_user_id,p_decision,p_note); $function$;
create or replace function public.chatb2k_review_affiliate_commission(p_attribution_id uuid,p_decision text,p_note text default null)
returns uuid language sql security invoker set search_path = ''
as $function$ select private.review_affiliate_commission(p_attribution_id,p_decision,p_note); $function$;
create or replace function public.chatb2k_request_affiliate_payout()
returns uuid language sql security invoker set search_path = ''
as $function$ select private.request_affiliate_payout(); $function$;
create or replace function public.chatb2k_review_affiliate_payout(p_request_id uuid,p_decision text,p_note text default null)
returns uuid language sql security invoker set search_path = ''
as $function$ select private.review_affiliate_payout(p_request_id,p_decision,p_note); $function$;
create or replace function public.chatb2k_record_affiliate_payout_paid(p_request_id uuid,p_provider_reference text,p_note text default null)
returns uuid language sql security invoker set search_path = ''
as $function$ select private.record_affiliate_payout_paid(p_request_id,p_provider_reference,p_note); $function$;
create or replace function public.chatb2k_resolve_affiliate_recovery(p_attribution_id uuid,p_resolution text,p_note text)
returns uuid language sql security invoker set search_path = ''
as $function$ select private.resolve_affiliate_recovery(p_attribution_id,p_resolution,p_note); $function$;

revoke all on function public.chatb2k_review_affiliate_application(uuid,text,text) from public,anon;
revoke all on function public.chatb2k_review_affiliate_commission(uuid,text,text) from public,anon;
revoke all on function public.chatb2k_request_affiliate_payout() from public,anon;
revoke all on function public.chatb2k_review_affiliate_payout(uuid,text,text) from public,anon;
revoke all on function public.chatb2k_record_affiliate_payout_paid(uuid,text,text) from public,anon;
revoke all on function public.chatb2k_resolve_affiliate_recovery(uuid,text,text) from public,anon;
grant execute on function public.chatb2k_review_affiliate_application(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_review_affiliate_commission(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_request_affiliate_payout() to authenticated;
grant execute on function public.chatb2k_review_affiliate_payout(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_record_affiliate_payout_paid(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_resolve_affiliate_recovery(uuid,text,text) to authenticated;

-- Public RPC entrypoints for authenticated UI; private implementation retains authorization checks.
create or replace function public.chatb2k_apply_for_affiliate(p_application_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  insert into public.chatb2k_affiliate_applications(user_id,application_note,status)
  values(v_user,nullif(left(coalesce(p_application_note,''),2000),''),'pending')
  on conflict(user_id) do update
    set application_note=excluded.application_note,status='pending',
        review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
    where public.chatb2k_affiliate_applications.status='rejected'
  returning id into v_id;
  if v_id is null then select id into v_id from public.chatb2k_affiliate_applications where user_id=v_user; end if;
  return v_id;
end; $$;

create or replace function public.chatb2k_request_affiliate_payout()
returns uuid language sql security definer set search_path = '' as $$ select private.request_affiliate_payout(); $$;
create or replace function public.chatb2k_review_affiliate_application(p_user_id uuid,p_decision text,p_note text default null)
returns uuid language sql security definer set search_path = '' as $$ select private.review_affiliate_application(p_user_id,p_decision,p_note); $$;
create or replace function public.chatb2k_review_affiliate_commission(p_attribution_id uuid,p_decision text,p_note text default null)
returns uuid language sql security definer set search_path = '' as $$ select private.review_affiliate_commission(p_attribution_id,p_decision,p_note); $$;
create or replace function public.chatb2k_review_affiliate_payout(p_request_id uuid,p_decision text,p_note text default null)
returns uuid language sql security definer set search_path = '' as $$ select private.review_affiliate_payout(p_request_id,p_decision,p_note); $$;
create or replace function public.chatb2k_record_affiliate_payout_paid(p_request_id uuid,p_provider_reference text,p_note text default null)
returns uuid language sql security definer set search_path = '' as $$ select private.record_affiliate_payout_paid(p_request_id,p_provider_reference,p_note); $$;

drop policy if exists chatb2k_affiliate_commissions_admin_read on public.chatb2k_referral_attributions;
create policy chatb2k_affiliate_commissions_admin_read
  on public.chatb2k_referral_attributions for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));

grant execute on function public.chatb2k_apply_for_affiliate(text) to authenticated;
grant execute on function public.chatb2k_request_affiliate_payout() to authenticated;
grant execute on function public.chatb2k_review_affiliate_application(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_review_affiliate_commission(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_review_affiliate_payout(uuid,text,text) to authenticated;
grant execute on function public.chatb2k_record_affiliate_payout_paid(uuid,text,text) to authenticated;
revoke all on function public.chatb2k_record_affiliate_payout_paid(uuid,text,text) from public,anon;
grant execute on function public.chatb2k_record_affiliate_payout_paid(uuid,text,text) to authenticated;

create or replace function public.chatb2k_get_affiliate_payout_minimum()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(payout_min_ngn),5000)
  from public.chatb2k_commission_rules
  where active = true;
$$;

create or replace function public.chatb2k_resolve_affiliate_recovery(
  p_attribution_id uuid,
  p_resolution text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_id uuid;
begin
  if v_admin is null or not public.has_role(v_admin,'admin'::public.app_role) then
    raise exception 'admin_required';
  end if;
  if p_resolution not in ('recovered','waived') then
    raise exception 'invalid_recovery_resolution';
  end if;
  if length(trim(coalesce(p_note,''))) < 8 then
    raise exception 'recovery_audit_note_required';
  end if;
  update public.chatb2k_referral_attributions
  set recovery_resolution=p_resolution,
      recovery_note=left(trim(p_note),2000),
      recovery_resolved_by=v_admin,
      status=case when p_resolution='recovered' then 'recovered' else 'recovery_waived' end,
      updated_at=now()
  where id=p_attribution_id and status='recovery_required'
  returning id into v_id;
  if v_id is null then raise exception 'affiliate_recovery_not_found_or_resolved'; end if;
  return v_id;
end;
$$;

grant execute on function public.chatb2k_get_affiliate_payout_minimum() to authenticated;
grant execute on function public.chatb2k_resolve_affiliate_recovery(uuid,text,text) to authenticated;

-- Signup metadata is linked only after the existing profile-creation trigger has run.
create or replace function public.capture_signup_referral_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref_code text := nullif(btrim(coalesce(
    new.raw_user_meta_data->>'ref_code',
    new.raw_user_meta_data->>'ref',
    new.raw_user_meta_data->>'referral_code'
  )), '');
begin
  if v_ref_code is null or length(v_ref_code) > 64 then return new; end if;
  update public.profiles
  set referred_by=v_ref_code
  where id=new.id and referred_by is null and ref_id <> v_ref_code;
  return new;
end;
$$;

drop trigger if exists zz_capture_signup_referral_code on auth.users;
create trigger zz_capture_signup_referral_code
after insert on auth.users
for each row execute function public.capture_signup_referral_code();
