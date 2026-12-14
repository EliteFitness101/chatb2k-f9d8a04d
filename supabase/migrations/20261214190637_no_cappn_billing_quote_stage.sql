alter table public.no_cappn_billing_checkouts drop constraint if exists no_cappn_billing_checkouts_status_check;
alter table public.no_cappn_billing_checkouts add constraint no_cappn_billing_checkouts_status_check
check (status in ('quote_pending','authorization_pending','authorization_verified','refund_pending','refund_processed','trialing','active','past_due','non_renewing','cancelled','authorization_failed','refund_failed','expired'));
