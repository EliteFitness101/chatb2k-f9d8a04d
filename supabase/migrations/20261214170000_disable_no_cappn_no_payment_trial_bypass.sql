-- Disable legacy No Cappn onboarding paths that granted a seven-day trial without card authorization.
-- New No Cappn membership/trial activation must be performed only by the verified Paystack webhook.
create or replace function public.create_no_cappn_agency_with_trial(p_name text, p_slug text, p_accept_trial_terms boolean)
returns uuid
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Card authorization required: No Cappn agency enrollment must complete verified Paystack authorization and recurring consent before membership or trial creation.'
    using errcode = '42501';
end;
$function$;

create or replace function public.start_no_cappn_agency_trial(p_agency_id uuid, p_accept_terms boolean)
returns timestamptz
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Card authorization required: No Cappn trials can only be activated by the verified billing webhook after reusable card authorization and recurring consent.'
    using errcode = '42501';
end;
$function$;

revoke all on function public.create_no_cappn_agency_with_trial(text, text, boolean) from public, anon, authenticated;
revoke all on function public.start_no_cappn_agency_trial(uuid, boolean) from public, anon, authenticated;

comment on function public.create_no_cappn_agency_with_trial(text, text, boolean) is
'Disabled legacy no-payment onboarding. Replace only with verified No Cappn Paystack authorization flow.';
comment on function public.start_no_cappn_agency_trial(uuid, boolean) is
'Disabled legacy manual trial start. Trials require verified No Cappn Paystack authorization and recurring consent.';
