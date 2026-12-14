alter table public.no_cappn_agency_subscriptions
  add column if not exists paystack_email_token_ciphertext text,
  add column if not exists paystack_email_token_iv text;
