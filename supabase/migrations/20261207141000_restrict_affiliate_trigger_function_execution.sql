-- Restrict affiliate trigger functions to trigger invocation only and keep application submission authenticated.
revoke all on function public.capture_profile_referral_from_auth_metadata() from public, anon, authenticated;
revoke all on function public.sync_affiliate_application_role() from public, anon, authenticated;
revoke all on function public.sync_referral_from_profile() from public, anon, authenticated;

revoke all on function public.chatb2k_apply_for_affiliate(text) from public, anon;
grant execute on function public.chatb2k_apply_for_affiliate(text) to authenticated;
