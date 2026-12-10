# ResoFit / ChatB2K Ecosystem Operating Contract

**Purpose:** Shared synchronization rules for new chats, agents, developers, and DevOps operators. This document is a coordination contract; it does not itself prove that production services are active.

## Canonical source-of-truth map

- Storefront repository: `EliteFitness101/shopb2k`
- ChatB2K application: `EliteFitness101/chatb2k-f9d8a04d` (also audit the separately existing `EliteFitness101/chatb2k`; do not assume the duplicate is safe to archive)
- CEO dashboard: `EliteFitness101/reso-dash`
- Elite NG: `EliteFitness101/elite101`
- Canonical public site: `https://www.resofit.fit`
- API direction: `https://resofit.fit/api/`
- Media delivery: `https://media.resofit.fit`
- Media upload: `https://upload.resofit.fit`
- R2 bucket expected for primary media: `resofit-cdn`, binding `MEDIA_BUCKET`
- Existing R2 write authorization variable: `R2_WRITE_TOKEN` (never expose its value)

## Shared records

Use the existing production records where available, including ecosystem source registry, event contracts, engine registry, dashboard entitlements, agent registry, publisher organization/channel records, and event attribution. Before creating a record, search for an existing key or equivalent contract. Keep IDs stable and retain a change history.

Each execution/audit record should include:
- `audit_id`, `timestamp_utc`, `owner`, `repository`, `branch`, `commit_sha`
- `deployment_id`, `environment`, `domain`, `route`, `service`
- `source_registry_id`, `event_contract_id`, `rsid`, `session_id`, `utm_source`, `utm_medium`, `utm_campaign`
- `action`, `status`, `evidence_level`, `evidence_uri`, `error_code`, `next_action`, `recovery_plan`

Use the status taxonomy in `AGENTS.md`. Do not insert simulated success telemetry as production evidence.

## Media ingest contract

- Target endpoint contract in open PR #97: `POST https://upload.resofit.fit/api/ingest-media?key=<object-key>`. It is not production-verified until the Cloudflare Worker route deploy succeeds.
- The Worker handles this hostname directly and writes through its existing `MEDIA_BUCKET → resofit-cdn` binding; it does not proxy through Vercel or depend on `process.env` for the R2 binding.
- Request body: raw binary media, not JSON containing an arbitrary remote URL.
- Authentication: `Authorization: Bearer <R2_WRITE_TOKEN>`, validated against the Cloudflare Worker secret. Never expose this token in browser code or logs.
- Object key namespace: `public/<path>` or `chatb2k/<path>`.
- The Worker enforces media type and size limits, and returns `ok`, key, size, and the canonical public media URL only after a successful R2 write.
- `GET https://upload.resofit.fit/` returns a non-secret health response with binding/secret-presence flags. It is not a substitute for upload/readback verification.
- Delivery must be verified separately with a GET to the returned public URL. A successful POST alone is not enough.
- The endpoint accepts uploaded bytes and intentionally does not fetch arbitrary `mediaUrl` values. Capture agents should stream/download the selected source and POST the bytes, avoiding an unrestricted server-side URL fetch/SSRF path.

## Publisher router contract

Model every publisher as an independent target tuple: `provider + organization_id + channel_id + capability + credential reference + health + rate-limit state`. Verify provider-reported IDs; never infer or reuse one organization's channel ID in another organization.

Required operations: list/verify, get capabilities, enqueue, schedule, publish, sync status, archive, retry, and audit. Select only eligible targets that support the media/content type and action. Use per-target idempotency keys, bounded retries with backoff, and independent circuit breakers. A rate limit or failure on one organization/channel must not cancel jobs for other targets. Record each target result independently, with a final fan-out summary.

Before publishing, verify that the asset is readable, the target channel is connected, the destination URL carries the correct UTM/RSID attribution, and platform-specific metadata is complete. Do not infer successful publication from queue acceptance.

## Visitor assistant and attribution

The visitor experience should ask for intent or a search/context query, then route to verified internal pages, product metadata, or provider endpoints. Preserve existing UTM parameters and RSID across internal links, checkout, external commerce, and follow-up events. Never claim a payment or external marketplace integration is connected unless its current record and a live transaction/test prove it.

Use accessible pill CTAs and responsive luxury cards; honor reduced-motion preferences. Background video may autoplay only muted; unmuting must be user-initiated because browsers restrict audible autoplay. Default audio to off and volume to 33% only after explicit interaction.

## Current evidence ledger — 2026-10-25

- GitHub confirms `EliteFitness101/shopb2k` exists, default branch `main`.
- The repository contains a Cloudflare R2 binding `MEDIA_BUCKET` mapped to `resofit-cdn` and route patterns for `media.resofit.fit` and `content.resofit.fit` in its current `wrangler.jsonc`.
- The source `src/server.ts` handles media reads/writes only when hostname is `media.resofit.fit` or `content.resofit.fit`; upload hostname dispatch must remain routed to the application/API handler.
- GitHub Actions run `40155343154` failed during Cloudflare deploy with `No access to the specified service` for Worker service `shopb2k`. This remains an active blocker; upload hostname routing is not in main and is not production-verified.
- Product manifest and smoke-workflow fixes merged in PR #89. Fresh runs `40165825404` and `40166118814` returned HTTP 200 for 64/65 pages; `https://www.resofit.fit/product/resoflex-hips-booty-oil` returns `403` with `server=cloudflare` and `cf-mitigated=challenge`. The previous `butt-and-curves-guide` route also returned 403. Vercel runtime logs showed no matching route logs in the recent window, consistent with an edge challenge before the application. Do not hide this by swapping test handles or disabling security globally; investigate the Cloudflare challenge rule and restore intended public access safely.
- Production build gate run `40165825405` passed after aligning CI install with Vercel's configured `npm install --production=false` path. This resolves the current gate failure, but it does not prove a lockfile regeneration or a Cloudflare Worker deploy.
- Buffer connector returned a rate-limit response; connected organization/channel state was not verified in this run.
- Supabase production records show `content_automation_settings.paused=false`, `scheduler_enabled=true`, and `chatb2k_control_plane.kill_switch_enabled=false` at audit time.
- The ten most recently updated `resofit_live_highlights` rows inspected were `pending`; their stored `imagekit_url` values point to Dropbox and their metadata `r2_url` values are null.
- `bigo-media-rehost` is active at v15 but currently writes rehosted files to Supabase Storage bucket `resofit-social-media`, not R2. Its current allowlist accepts Dropbox and Vercel Blob sources.
- `bigo_highlights` and `bigo_clips` contain zero rows. Nine inspected `bigo_capture_jobs` remain queued with September 28 discovery timestamps and no start/finish timestamps. The `bigo_sources` table has 93 active/capture-enabled sources, but `elite_bigo_host_sources` has 23 `asset_observed` and 62 `workflow_configured` sources with no last-observed timestamp.
- `elite_host_training_episodes` has 16 published episodes last updated September 30; `story_episodes` has zero rows; `elite_media_requests` has zero rows; `chatb2k_media_pipeline_events` has no rows in the queried summary. Seasonal/episode and Elite media production cannot be claimed active from these records.
- `social-publisher` logs show repeated HTTP 500 responses; the latest inspected `social_publish_attempts` row includes `asset_fetch_http_403` against a Vercel Blob asset URL. This is consistent with a media-access failure, but the exact provider-side cause needs a live readback test.
- `chatb2k-publishing-router` is active at version 14 but requires exactly one eligible provider route; current active social-distribution routes are Buffer and ResoFit Ecosystem. The Buffer route config does not specify an organization ID.
- `content_publish_log` contains recent successful Telegram publishes and Buffer rate-limit failures. A `social-publisher` request returned HTTP 500 at 2026-10-25T05:14:02Z; recent `social_publish_attempts` include `asset_fetch_http_403` for a Vercel Blob asset.
- Current queue counts include 862 published Telegram items; 65 failed TikTok items; 69 failed YouTube items; 244 failed Google Business items; 426 failed TikTok recruitment items. Ten currently approved BIGO queue items each for TikTok and TikTok recruitment point to `dl.dropboxusercontent.com`, not R2. There are 24 scheduled BIGO TikTok recruitment rows, several with null `scheduled_at` and missing rights/eligibility metadata. Do not dispatch these as though the media and schedule were verified.
- `buffer_channels` currently has 11 active registry channels under one organization (`6a7cfd9705e59fe6e2a3bf71`) and two inactive channels under a second organization (`6ab8562cbe1175318febe0f6`). The Buffer connector itself returned a rate-limit response, so the provider-side live state of these channels was not freshly verified.
- The asset registry has 62 BIGO video assets with verified rights, approved QA, authorized commercial use, and approved origin review; other BIGO video rows remain in `unknown`, `unverified`, or `hold` states and must not bypass rights/QA gates.
- Commerce registry audit: 58 Jumia offers have `availability=unknown`; 10 ResoFit digital offers are marked `in_stock`; 38 canonical Paystack purchase routes are active. No canonical routes for Selar, Konga, Jiji, or crypto were found in the queried route registry. Do not present those endpoints as integrated until real URLs, provider IDs, and a live transaction/test verify them.
- The current UI/upload PR is `EliteFitness101/shopb2k#97`, branch `ops/upload-host-and-ecosystem-contract`. A Vercel preview for an earlier branch commit reached READY; later commits were queued at the latest check. The preview is not production. Main build-gate run `40165825412` passed, and ecosystem audit workflow run `40165825409` passed; neither verifies the pending Cloudflare route or R2/BIGO readback.
- These are active blockers, not fixed items. Re-run each check after patch/deploy and update this ledger with new evidence.

## BIGO capture recovery record — 2026-11-20

- Timestamp: `2026-11-20T04:36:59Z`; owner: GitHub Actions workflow execution (operator identity not established).
- Repository: `EliteFitness101/chatb2k-f9d8a04d`; branch/commit: `main` / `34a4d250dd62289ef873b0ad06ae5d72668b3235`.
- Deployment: no application deployment; production push-triggered workflow run `44675157469` (`storage_only=true`).
- Domain/route: `https://vbqjvmnhdtdhmeeudqnn.supabase.co/functions/v1/bigo-live-pipeline` (source registry and batch ingest).
- Dependencies: live `public.bigo_sources` registry, BIGO token/HLS endpoints and Streamlink, GitHub Actions media credentials, and downstream Supabase ingestion.
- Evidence level/status: **E — CURRENT FAILURE**. Run `44675157469` failed in capture before ingestion: 0 highlights and 84 per-host capture failures; Streamlink and the metadata resolver received BIGO responses without a playback-token field. The `BIGO_SESSION_COOKIE` and `BIGO_EGRESS_PROXY` environment values were empty in this run. The recovery commit restored the previously used token-aware shim, but did not restore live capture.
- Prior evidence: Run `44603993023` at commit `1f3f120e6ae7181162b8844d23844905a432d839` captured one host, verified Dropbox archive read-backs, and stored one highlight with `storage_only=true`; it also recorded 79 host failures. R2-labelled run `44159109204` at commit `19634e749e5437d7ae262ac81a2111067dfeb3c6` completed with 0 highlights and did not exercise R2 upload/read-back. Neither proves healthy full-inventory capture or R2 delivery.
- Result: The live inventory was 84 hosts and remained uncapped. No media upload, R2 read-back, or ingestion occurred in run `44675157469`; R2 remains unverified in production.
- Recovery action: The patch is now in `main` at `34a4d250dd62289ef873b0ad06ae5d72668b3235`, with R2 primary, Blob fallback, rights gates, and storage-only push behavior preserved. The read-only token diagnostic dispatch and Actions secret inventory were blocked by GitHub API `403`; do not infer the proxy secret is configured.
- Firecrawl read-only audit:
  - Timestamp: `2026-11-20T04:49:10.557Z`; owner: GitHub Actions workflow execution (operator identity not established).
  - Repository: `EliteFitness101/chatb2k-f9d8a04d`; branch/commit: `main` / `e9ad49b6620473be9da4f2a8fa417c6d374efc81`.
  - Deployment: none; scheduled diagnostic run `44648818737`.
  - Domain/route: `https://api.firecrawl.dev/v2/scrape`.
  - Dependencies: Firecrawl account/API key and configured `BIGO_LIVE_PROBE_HOST_IDS`; this is not the production capture inventory.
  - Evidence level/status: **E — CURRENT FAILURE**. Run `44648818737` returned HTTP 402 `payment_required` with 0 results. Older run `44587980708` tested 50 configured probe IDs and discovered 0.
  - Result: The uploaded report was sanitized. The runner does not write to the registry, capture queue, media store, or publishers.
  - Next action: resolve the Firecrawl 402 with its provider before relying on this path for discovery; separately resolve BIGO token/egress before another capture attempt.
  - Recovery plan: keep the Firecrawl runner observation-only and do not route production capture through it until it returns usable discovery results; preserve the uncapped Supabase source registry and current production workflow.
- Next action: resolve the BIGO token/egress failure through the existing authorized provider path, then verify a safe storage-only run through actual capture, R2 S3/CDN read-back, and ingestion independently. Do not add a mandatory new secret without checking existing configuration.
- Recovery plan: if provider token issuance remains invalid, keep scheduled capture behavior and the full inventory intact while resolving the upstream dependency; do not switch to Dropbox-canonical storage, bypass rights checks, disable the pipeline, or claim production restored. If the code change itself regresses after token recovery, revert only the shim invocation/optional wiring while preserving R2 configuration and publishing controls.

## Required verification after merge

1. Confirm Cloudflare API token scope and access to Worker service `shopb2k`; do not rotate or replace credentials without checking the existing secret and account context.
2. Deploy and confirm `upload.resofit.fit` route resolves to the production Worker and API handler.
3. Verify authenticated upload rejects anonymous/invalid users, writes a controlled media object, and returns a readable CDN URL.
4. Reconcile the 20 failed product handles against the canonical product source, then rerun the complete 65-page smoke test.
5. Fix the npm lock/install issue only after comparing `package.json`, `package-lock.json`, and the lockfile used by the active deployment.
6. Audit every BIGO capture workflow without restricting host inventory; verify recent source capture, upload response, R2 object existence, CDN GET, and archive fallback independently.
7. Verify each publisher organization/channel and failure isolation; verify Buffer connection after its rate limit resets.
8. Update the ecosystem registry/event contracts and audit record with real IDs and results; do not mark production active based only on this document.


## Service description and evidence scope

ResoFit, ResoFlex, ChatB2K, and No Cappn are established products/services. Historical ledger entries and execution labels describe only the specific component, provider, route, or transaction observed at the stated timestamp. They must not be reused as blanket descriptions of a service or as customer-facing disclaimers. Preserve dated technical evidence and security, rights, payment, and publishing gates; communicate component-specific findings only where operationally relevant.
