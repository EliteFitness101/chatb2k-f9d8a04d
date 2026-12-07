-- Permit authenticated clients to read only rows allowed by the existing referrer/admin RLS policies.
grant select on public.chatb2k_referral_attributions to authenticated;
