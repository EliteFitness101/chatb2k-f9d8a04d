# Telegram fan-out and Story pipeline — isolated audit

Date: 2026-12-05
Base: `main`
Scope: additive-only; no production integration, secrets, destination changes, or publishing actions.

## Verified source findings

### Buffer publisher
Source: `supabase/functions/buffer-publisher/index.ts`

- The source Buffer queue item is selected only while its status is `approved`.
- Telegram fan-out is inside the Buffer-success path: the code first calls Buffer `createPost`, updates the source queue row to `scheduled`, and writes a Buffer `scheduled` log before it reaches the Telegram fan-out block.
- Fan-out is additionally gated by the exact boolean `item.metadata.fanout_to_telegram === true`.
- For each active Telegram destination, the code derives `fanout:<source_queue_id>:<destination_id>`, checks `social_publish_attempts.idempotency_key`, creates a Telegram child `content_queue` row if missing, then inserts a `social_publish_attempts` row.
- The child is dispatched immediately to `/functions/v1/social-publisher`. The HTTP response is parsed, but the caller does not first verify `sr.ok`; a non-JSON/error response can be represented as an empty object and recorded as `queued`.
- If child queue insertion succeeds but attempt insertion fails, a child can remain without its idempotency/attempt record. This requires recovery/reconciliation logic.
- Fan-out errors are returned in the Buffer publisher response, but the source item has already been accepted by Buffer. There is no separate outbox/reconciler in this source file.

### Story automation
Source: `.github/workflows/coach-buchi-story-automation.yml`

- The workflow runs daily at 05:00 UTC and can be manually dispatched.
- It calls `resofit-story-generator`, renders an MP4 using FFmpeg, uploads media to Vercel Blob, calls `resofit-story-render-complete`, then hands returned queue IDs to `buffer-publisher`.
- This is a Buffer-oriented social story/video workflow. It does not establish Telegram Story API delivery.
- The referenced Story Edge Function source files were not present at the expected paths in this repository branch during this audit; implementation and deployed parity are not established by this repository inspection.

### Repository-level gaps
- The repository search located the Buffer publisher and story workflow but did not locate a `social-publisher` implementation source at the expected path.
- No `postStory` / `can_manage_stories` implementation was found in code search.
- Do not infer that Telegram Bot API channel posting is equivalent to Telegram Business Story publishing.

## Required additive design (not yet connected)

1. Introduce a durable fan-out outbox with a unique key on (source queue item, destination), independent of Buffer acceptance.
2. Create one outbox record per eligible, active, already-verified Telegram destination. Preserve current destination registry and bot credentials; do not add or activate destinations.
3. Dispatch each outbox record through the existing Telegram publisher only after verifying the actual deployed publisher contract. Store attempt count, next retry time, last provider error, provider message ID, and terminal state.
4. Reconcile orphaned child queue rows and outbox rows idempotently. A failed Buffer createPost must not suppress Telegram fan-out.
5. For Stories, add a separate capability gate and publisher path requiring a verified Telegram Business connection and `can_manage_stories`. Keep it disabled until independently verified. Never route Telegram Stories through ordinary bot `sendMessage`.
6. Test with an isolated database/project and test destination only. No real client or public-channel message should be sent during tests.

## Acceptance tests

- Buffer 429 / 5xx: Telegram outbox records are still durably created and retryable.
- Repeated scheduler invocation: exactly one outbox record per source/destination pair.
- Partial failure after child creation: reconciliation repairs the missing attempt without duplicating the Telegram message.
- Telegram success: provider message ID and destination are persisted and read back.
- Telegram transient failure: retry state persists and backoff is respected.
- Telegram permanent failure: record is terminal with provider response retained.
- Story capability absent: no Story request is sent; state is explicitly `blocked_capability_missing`.
- Story capability present in an isolated test account: Story response identifier and status are persisted and read back.

## Change boundary

This branch is an audit artifact only. It does not modify `main`, deploy an Edge Function, apply a database migration, change Supabase configuration, or dispatch content. Production integration requires a separate explicit approval.
