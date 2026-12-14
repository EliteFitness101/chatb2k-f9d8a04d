alter table public.no_cappn_billing_authorizations
  add column if not exists paystack_email_token_ciphertext text,
  add column if not exists paystack_email_token_iv text;
