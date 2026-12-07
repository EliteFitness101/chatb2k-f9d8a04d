# Paystack Edge Function source baseline

This directory mirrors the deployed production functions retrieved from Supabase project `vbqjvmnhdtdhmeeudqnn` on 2026-12-07. These are source snapshots only; this branch does not deploy them.

- `paystack-init`: deployed version 86; SHA-256 957ed6518c71e7d1693ae75198c5caedbd2e1d424486d9ebdc877db9c8d97a31; JWT verification disabled in deployed configuration (function performs its own optional bearer validation and existing public checkout behavior is preserved).
- `paystack-webhook`: deployed version 105; SHA-256 c88f35c29f069850acf596fa1e34652bea53e358e5b27b566cf6b0683adcfce3; JWT verification disabled as required for signed Paystack webhook requests (HMAC verification is implemented in source).

Do not deploy from this baseline until the affiliate lifecycle patch has been reviewed and tested. Preserve all existing checkout, signature verification, payment reconciliation, fulfillment, entitlement, event, and TikTok behavior.
