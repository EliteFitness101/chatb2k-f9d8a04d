# Paystack Edge Function source baseline

This directory mirrors the deployed production functions retrieved from Supabase project `vbqjvmnhdtdhmeeudqnn`.

- `paystack-init`: deployed version 86; SHA-256 `957ed6518c71e7d1693ae75198c5caedbd2e1d424486d9ebdc877db9c8d97a31`; JWT verification disabled in deployed configuration (function performs its own optional bearer validation and existing public checkout behavior is preserved).
- `paystack-webhook`: deployed version 116; SHA-256 `1e41692bf27100f0141651bb279ec43588405241d1dd7d584b8e4c92f87c740d`; JWT verification disabled as required for signed Paystack webhook requests (HMAC verification is implemented in source).

The webhook includes the additive TikTok Purchase retry route:
- It is isolated behind the dedicated Vault-backed `tiktok_purchase_cron_secret` header.
- The scheduled worker claims up to 10 pending jobs each minute using `claim_tiktok_purchase_jobs`, with a maximum of five attempts per payment reference.
- The TikTok `event_id` remains `paystack:<reference>` across retries for deduplication.
- If the initial TikTok delivery fails and queue persistence also fails, the webhook returns an error so Paystack can redeliver the signed event rather than silently completing it.

The GitHub workflow for this repository runs Deno type-checking only; it does not deploy Edge Functions. Production version 116 was deployed directly to the configured Supabase production project and then mirrored here. Preserve all existing checkout, signature verification, payment reconciliation, fulfillment, entitlement, event, and TikTok consent behavior.
