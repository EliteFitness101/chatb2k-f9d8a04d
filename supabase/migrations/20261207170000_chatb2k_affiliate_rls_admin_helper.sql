-- RLS policy helper: evaluates only the caller's admin role without exposing arbitrary role lookups.
create or replace function public.chatb2k_is_affiliate_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false);
$function$;

revoke all on function public.chatb2k_is_affiliate_admin() from public,anon;
grant execute on function public.chatb2k_is_affiliate_admin() to authenticated;

drop policy if exists chatb2k_affiliate_applications_admin_read on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_admin_read
  on public.chatb2k_affiliate_applications for select to authenticated
  using (public.chatb2k_is_affiliate_admin());

drop policy if exists chatb2k_affiliate_applications_admin_update on public.chatb2k_affiliate_applications;
create policy chatb2k_affiliate_applications_admin_update
  on public.chatb2k_affiliate_applications for update to authenticated
  using (public.chatb2k_is_affiliate_admin())
  with check (public.chatb2k_is_affiliate_admin());

drop policy if exists chatb2k_affiliate_attributions_admin_read on public.chatb2k_referral_attributions;
create policy chatb2k_affiliate_attributions_admin_read
  on public.chatb2k_referral_attributions for select to authenticated
  using (public.chatb2k_is_affiliate_admin());

drop policy if exists chatb2k_affiliate_payout_requests_admin_read on public.chatb2k_affiliate_payout_requests;
create policy chatb2k_affiliate_payout_requests_admin_read
  on public.chatb2k_affiliate_payout_requests for select to authenticated
  using (public.chatb2k_is_affiliate_admin());

drop policy if exists chatb2k_affiliate_payout_items_admin_read on public.chatb2k_affiliate_payout_items;
create policy chatb2k_affiliate_payout_items_admin_read
  on public.chatb2k_affiliate_payout_items for select to authenticated
  using (public.chatb2k_is_affiliate_admin());
