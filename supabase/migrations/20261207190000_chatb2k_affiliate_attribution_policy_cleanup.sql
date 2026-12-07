-- Remove the legacy admin policy that invoked has_role() directly.
-- The replacement policy uses chatb2k_is_affiliate_admin(), which is scoped to auth.uid().
drop policy if exists chatb2k_affiliate_commissions_admin_read
  on public.chatb2k_referral_attributions;
