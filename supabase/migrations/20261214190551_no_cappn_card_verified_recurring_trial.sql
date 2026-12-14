create table if not exists public.no_cappn_billing_plans (
  id uuid primary key default gen_random_uuid(),
  amount_ngn bigint not null unique check (amount_ngn >= 100),
  usd_monthly numeric(10,2) not null default 99.00 check (usd_monthly = 99.00),
  fx_rate numeric(18,6) not null check (fx_rate > 0),
  fx_source text not null,
  paystack_plan_code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.no_cappn_billing_checkouts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  auth_user_id uuid not null references auth.users(id) on delete restrict,
  email text not null,
  agency_name text not null check (length(trim(agency_name)) between 2 and 120),
  agency_slug text not null unique check (agency_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  usd_monthly numeric(10,2) not null default 99.00 check (usd_monthly = 99.00),
  fx_rate numeric(18,6) not null check (fx_rate > 0),
  fx_source text not null,
  amount_ngn bigint not null check (amount_ngn >= 100),
  currency text not null default 'NGN' check (currency = 'NGN'),
  paystack_plan_code text not null,
  authorization_amount_kobo bigint not null default 5000 check (authorization_amount_kobo >= 5000),
  status text not null default 'authorization_pending'
    check (status in ('authorization_pending','authorization_verified','refund_pending','refund_processed','trialing','active','past_due','non_renewing','cancelled','authorization_failed','refund_failed','expired')),
  recurring_consent boolean not null default false,
  recurring_consent_at timestamptz,
  recurring_consent_version text,
  verification_transaction_reference text unique,
  paystack_subscription_code text unique,
  metadata jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null default (now() + interval '45 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_cappn_billing_consent_check check (
    (recurring_consent = false and recurring_consent_at is null and recurring_consent_version is null)
    or
    (recurring_consent = true and recurring_consent_at is not null and recurring_consent_version = 'no-cappn-recurring-v1')
  )
);

create table if not exists public.no_cappn_billing_authorizations (
  id uuid primary key default gen_random_uuid(),
  checkout_reference text not null unique references public.no_cappn_billing_checkouts(reference) on delete restrict,
  customer_email text not null,
  authorization_ciphertext text not null,
  authorization_iv text not null,
  reusable boolean not null default false,
  card_type text,
  last4 text,
  exp_month text,
  exp_year text,
  bank text,
  country_code text,
  signature_hash text,
  verification_transaction_reference text not null unique,
  refund_reference text,
  refund_status text not null default 'pending'
    check (refund_status in ('pending','processing','processed','failed','needs-attention')),
  subscription_code text unique,
  subscription_status text not null default 'pending'
    check (subscription_status in ('pending','creating','active','failed','cancelled','non_renewing','past_due')),
  recurring_consent_at timestamptz not null,
  recurring_consent_version text not null check (recurring_consent_version = 'no-cappn-recurring-v1'),
  verified_at timestamptz not null default now(),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  first_charge_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.no_cappn_agency_subscriptions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null unique references public.no_cappn_agencies(id) on delete cascade,
  checkout_reference text not null unique references public.no_cappn_billing_checkouts(reference) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  customer_email text not null,
  status text not null default 'trialing'
    check (status in ('trialing','active','past_due','non_renewing','cancelled','failed')),
  usd_monthly numeric(10,2) not null default 99.00 check (usd_monthly = 99.00),
  fx_rate numeric(18,6) not null check (fx_rate > 0),
  amount_ngn bigint not null check (amount_ngn >= 100),
  currency text not null default 'NGN' check (currency = 'NGN'),
  paystack_plan_code text not null,
  paystack_subscription_code text not null unique,
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  first_charge_at timestamptz not null,
  cancelled_at timestamptz,
  last_payment_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_cappn_subscription_trial_seven_days check (trial_ends_at = trial_started_at + interval '7 days' and first_charge_at = trial_ends_at)
);

alter table public.no_cappn_billing_plans enable row level security;
alter table public.no_cappn_billing_checkouts enable row level security;
alter table public.no_cappn_billing_authorizations enable row level security;
alter table public.no_cappn_agency_subscriptions enable row level security;

revoke all on public.no_cappn_billing_plans, public.no_cappn_billing_checkouts,
  public.no_cappn_billing_authorizations, public.no_cappn_agency_subscriptions
from public, anon, authenticated;

create or replace function public.no_cappn_activate_paid_trial(
  p_checkout_reference text,
  p_subscription_code text,
  p_trial_started_at timestamptz,
  p_first_charge_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checkout public.no_cappn_billing_checkouts%rowtype;
  v_auth public.no_cappn_billing_authorizations%rowtype;
  v_agency_id uuid;
begin
  select * into v_checkout
  from public.no_cappn_billing_checkouts
  where reference = p_checkout_reference
  for update;

  if not found then raise exception 'No Cappn checkout not found'; end if;
  if v_checkout.recurring_consent is not true
     or v_checkout.recurring_consent_at is null
     or v_checkout.recurring_consent_version <> 'no-cappn-recurring-v1'
     or v_checkout.status not in ('refund_processed','trialing') then
    raise exception 'Verified recurring consent and processed authorization refund are required';
  end if;

  select * into v_auth
  from public.no_cappn_billing_authorizations
  where checkout_reference = p_checkout_reference
  for update;

  if not found or v_auth.reusable is not true or v_auth.refund_status <> 'processed'
     or v_auth.subscription_status not in ('creating','active')
     or v_auth.subscription_code is distinct from p_subscription_code then
    raise exception 'Reusable authorization, processed refund and subscription are required';
  end if;

  if p_first_charge_at <> p_trial_started_at + interval '7 days' then
    raise exception 'First recurring charge must be scheduled exactly seven days after trial activation';
  end if;

  select id into v_agency_id
  from public.no_cappn_agencies
  where created_by = v_checkout.auth_user_id and slug = v_checkout.agency_slug
  limit 1;

  if v_agency_id is null then
    insert into public.no_cappn_agencies(name, slug, status, created_by)
    values (v_checkout.agency_name, v_checkout.agency_slug, 'active', v_checkout.auth_user_id)
    returning id into v_agency_id;
    insert into public.no_cappn_agency_memberships(agency_id,user_id,role,status)
    values (v_agency_id,v_checkout.auth_user_id,'owner','active')
    on conflict (agency_id,user_id) do nothing;
  end if;

  insert into public.no_cappn_agency_trials(agency_id,started_at,ends_at,terms_accepted_at,created_by)
  values (v_agency_id,p_trial_started_at,p_first_charge_at,v_checkout.recurring_consent_at,v_checkout.auth_user_id)
  on conflict (agency_id) do nothing;

  insert into public.no_cappn_agency_subscriptions(
    agency_id,checkout_reference,user_id,customer_email,status,usd_monthly,fx_rate,amount_ngn,
    paystack_plan_code,paystack_subscription_code,trial_started_at,trial_ends_at,first_charge_at,metadata
  ) values (
    v_agency_id,p_checkout_reference,v_checkout.auth_user_id,v_checkout.email,'trialing',
    v_checkout.usd_monthly,v_checkout.fx_rate,v_checkout.amount_ngn,
    v_checkout.paystack_plan_code,p_subscription_code,p_trial_started_at,p_first_charge_at,p_first_charge_at,
    jsonb_build_object('fx_source',v_checkout.fx_source,'consent_version',v_checkout.recurring_consent_version)
  ) on conflict (checkout_reference) do nothing;

  update public.no_cappn_billing_checkouts
  set status = 'trialing', paystack_subscription_code = p_subscription_code, updated_at = now()
  where reference = p_checkout_reference;

  update public.no_cappn_billing_authorizations
  set subscription_status = 'active', trial_started_at = p_trial_started_at,
      trial_ends_at = p_first_charge_at, first_charge_at = p_first_charge_at, updated_at = now()
  where checkout_reference = p_checkout_reference;

  return v_agency_id;
end;
$function$;

revoke all on function public.no_cappn_activate_paid_trial(text,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.no_cappn_activate_paid_trial(text,text,timestamptz,timestamptz) to service_role;
