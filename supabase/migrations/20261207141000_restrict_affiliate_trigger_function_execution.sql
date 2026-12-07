-- Remove inherited public/anonymous table grants; RLS remains the row-level boundary.
revoke all on table public.chatb2k_affiliate_applications from public, anon;
revoke all on table public.chatb2k_affiliate_payout_requests from public, anon;
revoke all on table public.chatb2k_affiliate_payout_items from public, anon;

grant select, insert, update on table public.chatb2k_affiliate_applications to authenticated;
grant select on table public.chatb2k_affiliate_payout_requests to authenticated;
grant select on table public.chatb2k_affiliate_payout_items to authenticated;

-- Trigger functions are not RPC entrypoints. Existing triggers continue to invoke them.
revoke all on function public.capture_profile_referral_from_auth_metadata() from public, anon, authenticated;
revoke all on function public.sync_affiliate_application_role() from public, anon, authenticated;
revoke all on function public.sync_referral_from_profile() from public, anon, authenticated;

-- Application submission is available only to signed-in users; RLS limits the row to auth.uid().
revoke all on function public.chatb2k_apply_for_affiliate(text) from public, anon;
grant execute on function public.chatb2k_apply_for_affiliate(text) to authenticated;
