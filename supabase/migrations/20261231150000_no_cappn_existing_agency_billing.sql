alter table public.no_cappn_billing_checkouts
  add column if not exists agency_id uuid references public.no_cappn_agencies(id) on delete restrict;

create index if not exists no_cappn_billing_checkouts_agency_user_created_idx
  on public.no_cappn_billing_checkouts(agency_id, auth_user_id, created_at desc);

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
  if not exists (
    select 1 from public.no_cappn_launch_readiness r
    where r.id is true and r.status = 'verified' and r.trial_activation_enabled is true
  ) then
    raise exception 'No Cappn trial activation awaits manual onboarding verification';
  end if;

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

  if v_checkout.agency_id is not null then
    select id into v_agency_id
    from public.no_cappn_agencies
    where id = v_checkout.agency_id and status = 'active';

    if v_agency_id is null then
      raise exception 'The assigned No Cappn agency is no longer active';
    end if;

    if not exists (
      select 1 from public.no_cappn_agency_memberships m
      where m.agency_id = v_agency_id
        and m.user_id = v_checkout.auth_user_id
        and m.status = 'active'
        and m.role in ('owner','admin')
    ) then
      raise exception 'The checkout user is not an authorized agency owner';
    end if;
  else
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
  end if;

  if exists (
    select 1 from public.no_cappn_agency_subscriptions s
    where s.agency_id = v_agency_id and s.checkout_reference <> p_checkout_reference
  ) then
    raise exception 'This No Cappn agency already has a billing subscription';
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
