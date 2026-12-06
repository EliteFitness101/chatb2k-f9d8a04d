import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { bufferGraphQL, decryptBufferTokens, encryptBufferTokens } from "@/lib/buffer-oauth.server";

const db = supabaseAdmin as any;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});
function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

type PublishResult = { createPost: { __typename: string; post?: { id: string; dueAt?: string | null; status?: string }; message?: string } };

export const Route = createFileRoute("/api/buffer/publish")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.BUFFER_PUBLISH_DISPATCH_SECRET ?? "";
        const supplied = request.headers.get("x-no-cappn-publish-secret") ?? "";
        if (!expected || !safeEqual(supplied, expected)) return json({ ok: false, error: "UNAUTHORIZED" }, 401);
        const body = await request.json().catch(() => null);

        const queueId = typeof body?.queue_id === "string" ? body.queue_id : "";
        if (queueId) {
          if (!/^[0-9a-f-]{36}$/i.test(queueId)) return json({ ok: false, error: "QUEUE_ID_INVALID" }, 400);
          const { data: item, error: itemError } = await db.from("content_queue").select("*").eq("id", queueId).maybeSingle();
          if (itemError || !item || item.status !== "approved" || item.safety_checked !== true) return json({ ok: false, error: "APPROVED_SAFETY_CHECKED_QUEUE_ITEM_REQUIRED" }, 409);
          const platform = String(item.platform ?? item.platforms?.[0] ?? "").toLowerCase();
          if (platform !== "tiktok" && platform !== "youtube") return json({ ok: false, error: "UNSUPPORTED_BIGO_PLATFORM" }, 409);
          const meta = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
          if (item.campaign_key !== "live_stream_highlights" && meta.source_type !== "bigo_live" && meta.campaign !== "live_stream_highlights") return json({ ok: false, error: "BIGO_HIGHLIGHT_QUEUE_REQUIRED" }, 409);
          const assetId = String(meta.content_asset_id ?? "");
          const hostId = String(meta.host_id ?? "");
          if (!/^[0-9a-f-]{36}$/i.test(assetId) || !hostId || meta.bigo_verified_host_id !== true || meta.rights_verified !== true || meta.originality_verified !== true) return json({ ok: false, error: "VERIFIED_BIGO_PROVENANCE_REQUIRED" }, 409);
          const { data: asset, error: assetError } = await db.from("content_asset_registry")
            .select("id,canonical_url,mime_type,asset_type,duration_seconds,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers,platform_qa,cover_qa,youtube_made_for_kids")
            .eq("id", assetId).maybeSingle();
          if (assetError || !asset) return json({ ok: false, error: "CONTENT_ASSET_NOT_FOUND" }, 409);
          const evidence = asset.rights_evidence && typeof asset.rights_evidence === "object" ? asset.rights_evidence : {};
          const blockers = Array.isArray(asset.publish_blockers) ? asset.publish_blockers : [];
          const platformQA = asset.platform_qa?.[platform] ?? meta.platform_qa?.[platform] ?? null;
          const eligibility = meta.publication_eligibility ?? {};
          const sourceId = String(meta.host_id);
          const { data: source, error: sourceError } = await db.from("bigo_sources")
            .select("id,bigo_id,active,capture_enabled,metadata").eq("bigo_id", sourceId).maybeSingle();
          const sourceMeta = source?.metadata && typeof source.metadata === "object" ? source.metadata : {};
          if (sourceError || !source || source.active !== true || source.capture_enabled !== true ||
              sourceMeta.verified_registry !== true || sourceMeta.bigo_verified_host !== true ||
              sourceMeta.rights_independently_verified !== true || sourceMeta.ownership_verified !== true ||
              sourceMeta.publish_rights !== true || !eligibility.eligible || eligibility.verified_host !== true ||
              eligibility.rights_allowlisted !== true || eligibility.source_registry_active !== true ||
              eligibility.source_capture_enabled !== true || eligibility.source_identity_matches !== true ||
              eligibility.technical_qa_passed !== true) return json({ ok: false, error: "VERIFIED_ACTIVE_HOST_RIGHTS_GATE_FAILED" }, 409);
          if (asset.rights_status !== "verified" || asset.commercial_status !== "authorized" ||
              asset.qa_status !== "approved" || asset.origin_review_status !== "approved" || blockers.length ||
              evidence.verified_registry !== true || evidence.ownership_verified !== true ||
              evidence.independent_rights_verified !== true || asset.asset_type !== "video" ||
              platformQA?.eligible !== true || platformQA?.status !== "pass" ||
              asset.cover_qa?.cover_verified !== true) return json({ ok: false, error: "RIGHTS_OR_PLATFORM_QA_GATE_FAILED" }, 409);
          if (platform === "youtube" && asset.youtube_made_for_kids !== false) return json({ ok: false, error: "YOUTUBE_AUDIENCE_CLASSIFICATION_REQUIRED" }, 409);
          const { data: highlight } = await db.from("resofit_live_highlights")
            .select("id,host_id,content_asset_id,title,caption")
            .eq("content_asset_id", asset.id).eq("host_id", sourceId)
            .order("created_at", { ascending: false }).limit(1).maybeSingle();
          if (!highlight || highlight.content_asset_id !== asset.id) return json({ ok: false, error: "HIGHLIGHT_PROVENANCE_NOT_FOUND" }, 409);
          if (!String(asset.canonical_url ?? "").startsWith("https://vbqjvmnhdtdhmeeudqnn.supabase.co/storage/v1/object/public/resofit-social-media/")) return json({ ok: false, error: "SUPABASE_PUBLIC_MEDIA_REQUIRED" }, 409);
          const mediaCheck = await fetch(asset.canonical_url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(12000) }).catch(() => null);
          const mediaMime = mediaCheck?.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
          if (!mediaCheck || !mediaCheck.ok || !mediaMime.startsWith("video/")) return json({ ok: false, error: "PUBLIC_VIDEO_URL_NOT_REACHABLE" }, 409);

          const { data: agency } = await db.from("no_cappn_agencies").select("id").eq("slug", "no-cappn").eq("status", "active").maybeSingle();
          if (!agency) return json({ ok: false, error: "NO_CAPPN_AGENCY_NOT_FOUND" }, 409);
          const { data: route } = await db.from("chatb2k_provider_routes").select("config")
            .eq("service_type", "social_distribution").eq("provider", "Buffer").eq("status", "active").maybeSingle();
          const organizationId = String(route?.config?.organization_id ?? "");
          if (!organizationId) return json({ ok: false, error: "BUFFER_ORGANIZATION_NOT_CONFIGURED" }, 409);
          const { data: connection, error: connectionError } = await db.from("buffer_oauth_connections")
            .select("id,owner_user_id,account_id,token_ciphertext,token_iv,token_tag,token_type,scope,expires_at,status,refresh_lock_until")
            .eq("agency_id", agency.id).eq("status", "connected").maybeSingle();
          if (connectionError || !connection) return json({ ok: false, error: "BUFFER_ACCOUNT_NOT_CONNECTED_TO_NO_CAPPN" }, 409);
          const { data: channels, error: channelError } = await db.from("buffer_channels")
            .select("id,channel_id,organization_id,platform,name,handle,active,publishing_enabled,is_verified,connection_id")
            .eq("connection_id", connection.id).eq("organization_id", organizationId).eq("platform", platform)
            .eq("active", true).eq("publishing_enabled", true).eq("is_verified", true);
          if (channelError || !channels?.length) return json({ ok: false, error: "NO_VERIFIED_BUFFER_CHANNEL_FOR_TARGET_ORGANIZATION" }, 409);
          const channel = channels[0];
          const idempotencyKey = "bigo:" + queueId + ":" + platform;
          const { data: prior } = await db.from("buffer_publications").select("id,status,buffer_post_id")
            .eq("idempotency_key", idempotencyKey).maybeSingle();
          if (prior && ["scheduled", "sent", "published", "processing"].includes(prior.status))
            return json({ ok: true, duplicate: true, status: prior.status, buffer_post_id: prior.buffer_post_id ?? null });
          const { data: assetPrior } = await db.from("buffer_publications").select("id,status,buffer_post_id")
            .eq("asset_registry_id", asset.id).eq("platform", platform).in("status", ["scheduled", "sent", "published"]).limit(1).maybeSingle();
          if (assetPrior) return json({ ok: false, error: "DUPLICATE_ASSET_ALREADY_QUEUED_OR_PUBLISHED", buffer_post_id: assetPrior.buffer_post_id ?? null }, 409);
          const now = new Date().toISOString();
          const publicationRow = {
            content_id: null, channel_id: channel.channel_id, platform, idempotency_key: idempotencyKey,
            status: "processing", connection_id: connection.id, organization_id: organizationId,
            asset_registry_id: asset.id, client_key: String(agency.id), host_id: sourceId,
            target_handle: channel.handle ?? channel.name,
            rights_snapshot: { rights_status: asset.rights_status, commercial_status: asset.commercial_status, origin_review_status: asset.origin_review_status, rights_evidence: evidence },
            qa_snapshot: { qa_status: asset.qa_status, publish_blockers: blockers, platform_qa: platformQA },
            attempts: Number(prior?.status === "error" ? 1 : 0), updated_at: now,
          };
          const { data: publication, error: publicationError } = await db.from("buffer_publications")
            .upsert(publicationRow, { onConflict: "idempotency_key" }).select("id").single();
          if (publicationError || !publication) return json({ ok: false, error: "PUBLICATION_LEDGER_WRITE_FAILED" }, 500);
          try {
            let tokens = await decryptBufferTokens(connection);
            if (!tokens.access_token) throw new Error("BUFFER_ACCESS_TOKEN_MISSING");
            if (new Date(connection.expires_at ?? 0).getTime() <= Date.now() + 60_000) {
              if (!tokens.refresh_token) {
                await db.from("buffer_oauth_connections").update({ status: "needs_reauth", updated_at: new Date().toISOString() }).eq("id", connection.id);
                throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
              }
              const lockNow = new Date().toISOString();
              const lockUntil = new Date(Date.now() + 90_000).toISOString();
              const { data: refreshLock, error: lockError } = await db.from("buffer_oauth_connections")
                .update({ refresh_lock_until: lockUntil, updated_at: lockNow }).eq("id", connection.id)
                .or("refresh_lock_until.is.null,refresh_lock_until.lt." + lockNow).select("id").maybeSingle();
              if (lockError || !refreshLock) throw new Error("BUFFER_TOKEN_REFRESH_IN_PROGRESS");
              try {
                const refreshedResponse = await fetch("https://auth.buffer.com/token", {
                  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
                  body: new URLSearchParams({ client_id: process.env.BUFFER_CLIENT_ID ?? "", grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
                });
                const refreshed = await refreshedResponse.json().catch(() => ({}));
                if (!refreshedResponse.ok || !refreshed.access_token) {
                  await db.from("buffer_oauth_connections").update({ status: "needs_reauth", refresh_lock_until: null, last_error: "Buffer refresh token was rejected.", updated_at: new Date().toISOString() }).eq("id", connection.id);
                  throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
                }
                tokens = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token ?? tokens.refresh_token };
                const encrypted = await encryptBufferTokens(tokens);
                const { error: tokenUpdateError } = await db.from("buffer_oauth_connections").update({
                  ...encrypted, expires_at: new Date(Date.now() + Number(refreshed.expires_in ?? 3600) * 1000).toISOString(),
                  token_type: refreshed.token_type ?? "Bearer", scope: refreshed.scope ?? connection.scope,
                  status: "connected", refresh_lock_until: null, last_error: null,
                  last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
                }).eq("id", connection.id);
                if (tokenUpdateError) throw new Error("BUFFER_REFRESH_TOKEN_ROTATION_SAVE_FAILED");
              } finally {
                await db.from("buffer_oauth_connections").update({ refresh_lock_until: null, updated_at: new Date().toISOString() }).eq("id", connection.id);
              }
            }
            const copy = String(item.caption ?? "").trim() || [String(highlight.title ?? "BIGO live highlight"), String(highlight.caption ?? "").trim(), "#BIGO #LiveHost #CreatorCommunity"].filter(Boolean).join("\n");
            const input: Record<string, unknown> = { text: copy.slice(0, 2200), channelId: channel.channel_id, schedulingType: "automatic", mode: "addToQueue", assets: [{ video: { url: asset.canonical_url } }] };
            if (platform === "tiktok") input.metadata = { tiktok: { title: String(highlight.title ?? "ResoFlex live highlight").slice(0, 150) } };
            if (platform === "youtube") input.metadata = { youtube: { title: String(highlight.title ?? "ResoFlex live highlight").slice(0, 100), categoryId: "17", type: Number(asset.duration_seconds ?? 0) <= 60 ? "short" : "regularVideo", privacy: "public", madeForKids: false, notifySubscribers: true } };
            const result = await bufferGraphQL<PublishResult>(tokens.access_token,
              "mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { __typename post { id dueAt status } } ... on MutationError { __typename message } } }", { input });
            const action = result.createPost;
            if (action.__typename !== "PostActionSuccess" || !action.post?.id) throw new Error(action.message ?? "BUFFER_POST_CREATION_FAILED");
            const dueAt = action.post.dueAt ?? null;
            const { error: savePostError } = await db.from("buffer_publications").update({
              status: "scheduled", buffer_post_id: action.post.id, scheduled_at: dueAt,
              response: { typename: action.__typename, status: action.post.status ?? "scheduled" }, error_message: null, updated_at: new Date().toISOString(),
            }).eq("id", publication.id);
            if (savePostError) throw new Error("BUFFER_POST_LEDGER_UPDATE_FAILED");
            const nextIds = { ...(item.buffer_post_ids ?? {}), [platform]: action.post.id };
            await db.from("content_queue").update({ status: "scheduled", scheduled_at: dueAt ?? new Date().toISOString(), buffer_post_ids: nextIds, updated_at: new Date().toISOString() }).eq("id", queueId);
            await db.from("content_publish_log").insert({ queue_id: queueId, platform, provider: "buffer", provider_post_id: action.post.id, status: "scheduled", channel_id: channel.channel_id, credential_source: "NoCappn Buffer OAuth" });
            return json({ ok: true, status: "scheduled", queue_id: queueId, platform, buffer_post_id: action.post.id, channel: channel.name });
          } catch (error) {
            const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
            await db.from("buffer_publications").update({ status: "error", error_message: message.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", publication.id);
            return json({ ok: false, error: message }, 502);
          }
        }

        const approvalRequestId = typeof body?.approval_request_id === "string" ? body.approval_request_id : "";
        if (!/^[0-9a-f-]{36}$/i.test(approvalRequestId)) return json({ ok: false, error: "APPROVAL_REQUEST_ID_REQUIRED" }, 400);

        const { data: approval, error: approvalError } = await db.from("no_cappn_telegram_approval_requests")
          .select("id,asset_id,agency_id,status,resolved_at").eq("id", approvalRequestId).maybeSingle();
        if (approvalError || !approval || approval.status !== "approved" || !approval.resolved_at) return json({ ok: false, error: "APPROVED_TELEGRAM_DECISION_REQUIRED" }, 409);

        const { data: campaignAsset, error: caError } = await db.from("no_cappn_campaign_assets")
          .select("id,agency_id,campaign_id,highlight_id,asset_id,approval_status")
          .eq("id", approval.asset_id).eq("agency_id", approval.agency_id).maybeSingle();
        if (caError || !campaignAsset || campaignAsset.approval_status !== "approved") return json({ ok: false, error: "APPROVED_CAMPAIGN_ASSET_REQUIRED" }, 409);

        const { data: campaign } = await db.from("no_cappn_campaigns")
          .select("id,agency_id,host_mapping_id,name,primary_platform,creative_copy,hashtags,status")
          .eq("id", campaignAsset.campaign_id).eq("agency_id", approval.agency_id).maybeSingle();
        if (!campaign) return json({ ok: false, error: "CAMPAIGN_NOT_FOUND" }, 409);
        if (campaign.status !== "approved") return json({ ok: false, error: "CAMPAIGN_OPERATOR_APPROVAL_REQUIRED" }, 409);
        const [{ data: highlight }, { data: asset }, { data: host }] = await Promise.all([
          db.from("resofit_live_highlights").select("id,host_id,content_asset_id,title,caption")
            .eq("id", campaignAsset.highlight_id).maybeSingle(),
          db.from("content_asset_registry").select("id,canonical_url,mime_type,asset_type,duration_seconds,rights_status,commercial_status,qa_status,origin_review_status,publish_blockers,tiktok_eligible,youtube_eligible")
            .eq("id", campaignAsset.asset_id).maybeSingle(),
          db.from("no_cappn_agency_hosts").select("id,source_id,status")
            .eq("id", campaign.host_mapping_id).eq("agency_id", approval.agency_id).eq("status", "verified").maybeSingle(),
        ]);
        if (!highlight || !asset || !host || highlight.content_asset_id !== asset.id)
          return json({ ok: false, error: "CAMPAIGN_HOST_ASSET_PROVENANCE_FAILED" }, 409);
        const { data: source } = await db.from("bigo_sources").select("bigo_id,active,capture_enabled")
          .eq("id", host.source_id).maybeSingle();
        if (!source?.active || !source?.capture_enabled || highlight.host_id !== source.bigo_id) return json({ ok: false, error: "VERIFIED_ACTIVE_HOST_REQUIRED" }, 409);

        const platform = String(campaign.primary_platform ?? "").toLowerCase();
        if (platform !== "tiktok" && platform !== "youtube") return json({ ok: false, error: "UNSUPPORTED_PUBLISHING_PLATFORM" }, 409);
        const eligible = platform === "tiktok" ? asset.tiktok_eligible === true : asset.youtube_eligible === true;
        const blockers = Array.isArray(asset.publish_blockers) ? asset.publish_blockers : [];
        if (!eligible || asset.rights_status !== "verified" || asset.commercial_status !== "authorized" ||
            asset.qa_status !== "approved" || asset.origin_review_status !== "approved" || blockers.length ||
            !String(asset.canonical_url ?? "").startsWith("https://") || asset.asset_type !== "video") {
          return json({ ok: false, error: "RIGHTS_PLATFORM_OR_MEDIA_QA_GATE_FAILED" }, 409);
        }
        const mediaCheck = await fetch(asset.canonical_url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(12000) }).catch(() => null);
        const mime = mediaCheck?.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
        if (!mediaCheck || !mediaCheck.ok || !mime.startsWith("video/")) return json({ ok: false, error: "PUBLIC_VIDEO_URL_NOT_REACHABLE" }, 409);

        const { data: connection, error: connectionError } = await db.from("buffer_oauth_connections")
          .select("id,owner_user_id,account_id,token_ciphertext,token_iv,token_tag,token_type,scope,expires_at,status,refresh_lock_until")
          .eq("agency_id", approval.agency_id).eq("status", "connected").maybeSingle();
        if (connectionError || !connection) return json({ ok: false, error: "BUFFER_ACCOUNT_NOT_CONNECTED" }, 409);
        const { data: channels, error: channelError } = await db.from("buffer_channels")
          .select("id,channel_id,organization_id,platform,name,handle,active,publishing_enabled,connection_id")
          .eq("connection_id", connection.id).eq("platform", platform).eq("active", true).eq("publishing_enabled", true);
        if (channelError || !channels?.length) return json({ ok: false, error: "NO_VERIFIED_BUFFER_CHANNEL_FOR_CAMPAIGN_PLATFORM" }, 409);

        const key = `no-cappn:${approval.id}:${platform}`;
        const { data: priorDuplicate } = await db.from("buffer_publications").select("id,status,buffer_post_id")
          .eq("asset_registry_id", asset.id).eq("platform", platform)
          .in("status", ["scheduled", "sent", "published"]).limit(1).maybeSingle();
        if (priorDuplicate) return json({ ok: false, error: "DUPLICATE_ASSET_ALREADY_QUEUED_OR_PUBLISHED" }, 409);
        const { data: prior } = await db.from("buffer_publications").select("id,status,buffer_post_id")
          .eq("idempotency_key", key).maybeSingle();
        if (prior && ["scheduled","sent","published","processing"].includes(prior.status)) {
          return json({ ok: true, duplicate: true, status: prior.status, buffer_post_id: prior.buffer_post_id ?? null });
        }
        const channel = channels[0];
        const now = new Date().toISOString();
        const publicationRow = {
          content_id: null, channel_id: channel.channel_id, platform,
          idempotency_key: key, status: "processing", connection_id: connection.id,
          organization_id: channel.organization_id, asset_registry_id: asset.id,
          client_key: String(approval.agency_id), host_id: String(source.bigo_id),
          target_handle: channel.handle ?? channel.name,
          rights_snapshot: { rights_status: asset.rights_status, commercial_status: asset.commercial_status, origin_review_status: asset.origin_review_status },
          qa_snapshot: { qa_status: asset.qa_status, publish_blockers: blockers, platform_eligible: eligible },
          attempts: Number(prior?.status === "error" ? 1 : 0), updated_at: now,
        };
        const { data: publication, error: publicationError } = await db.from("buffer_publications")
          .upsert(publicationRow, { onConflict: "idempotency_key" }).select("id").single();
        if (publicationError || !publication) return json({ ok: false, error: "PUBLICATION_LEDGER_WRITE_FAILED" }, 500);

        try {
          let tokens = await decryptBufferTokens(connection);
          if (!tokens.access_token) throw new Error("BUFFER_ACCESS_TOKEN_MISSING");
          if (new Date(connection.expires_at).getTime() <= Date.now() + 60_000) {
            if (!tokens.refresh_token) {
              await db.from("buffer_oauth_connections").update({ status: "needs_reauth", updated_at: new Date().toISOString() }).eq("id", connection.id);
              throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
            }
            const lockNow = new Date().toISOString();
            const lockUntil = new Date(Date.now() + 90_000).toISOString();
            const { data: refreshLock, error: lockError } = await db.from("buffer_oauth_connections")
              .update({ refresh_lock_until: lockUntil, updated_at: lockNow })
              .eq("id", connection.id)
              .or(`refresh_lock_until.is.null,refresh_lock_until.lt.${lockNow}`)
              .select("id").maybeSingle();
            if (lockError || !refreshLock) throw new Error("BUFFER_TOKEN_REFRESH_IN_PROGRESS");
            try {
              const refreshedResponse = await fetch("https://auth.buffer.com/token", {
                method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({ client_id: process.env.BUFFER_CLIENT_ID ?? "", grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
              });
              const refreshed = await refreshedResponse.json().catch(() => ({}));
              if (!refreshedResponse.ok || !refreshed.access_token) {
                await db.from("buffer_oauth_connections").update({
                  status: "needs_reauth", refresh_lock_until: null, last_error: "Buffer refresh token was rejected.",
                  updated_at: new Date().toISOString(),
                }).eq("id", connection.id);
                throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
              }
              tokens = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token ?? null };
              const encrypted = await encryptBufferTokens(tokens);
              const { error: tokenUpdateError } = await db.from("buffer_oauth_connections").update({
                ...encrypted, expires_at: new Date(Date.now() + Number(refreshed.expires_in ?? 3600) * 1000).toISOString(),
                token_type: refreshed.token_type ?? "Bearer", scope: refreshed.scope ?? connection.scope,
                status: "connected", refresh_lock_until: null, last_error: null,
                last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
              }).eq("id", connection.id);
              if (tokenUpdateError) {
                await db.from("buffer_oauth_connections").update({
                  status: "needs_reauth", refresh_lock_until: null,
                  last_error: "Refresh token rotation could not be persisted.", updated_at: new Date().toISOString(),
                }).eq("id", connection.id);
                throw new Error("BUFFER_REFRESH_TOKEN_ROTATION_SAVE_FAILED");
              }
            } catch (refreshError) {
              await db.from("buffer_oauth_connections").update({ refresh_lock_until: null, updated_at: new Date().toISOString() }).eq("id", connection.id);
              throw refreshError;
            }
          }

          const copy = String(campaign.creative_copy ?? "").trim() ||
            [String(highlight.title ?? "BIGO live highlight"), String(highlight.caption ?? "").trim(), "#BIGO #LiveHost #CreatorCommunity"].filter(Boolean).join("\n");
          const input: Record<string, unknown> = {
            text: copy.slice(0, 2200), channelId: channel.channel_id,
            schedulingType: "automatic", mode: "addToQueue",
            assets: [{ video: { url: asset.canonical_url } }],
          };
          if (platform === "tiktok") input.metadata = { tiktok: { title: String(highlight.title ?? campaign.name).slice(0, 150) } };
          if (platform === "youtube") input.metadata = { youtube: {
            title: String(highlight.title ?? campaign.name).slice(0, 100),
            categoryId: "22",
            type: Number(asset.duration_seconds ?? 0) <= 60 ? "short" : "regularVideo",
            privacy: "public", madeForKids: false, notifySubscribers: true,
          }};
          const result = await bufferGraphQL<PublishResult>(tokens.access_token,
            "mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { __typename post { id dueAt status } } ... on MutationError { __typename message } } }",
            { input });
          const action = result.createPost;
          if (action.__typename !== "PostActionSuccess" || !action.post?.id) throw new Error(action.message ?? "BUFFER_POST_CREATION_FAILED");
          const { error: savePostError } = await db.from("buffer_publications").update({
            status: "scheduled", buffer_post_id: action.post.id, scheduled_at: action.post.dueAt ?? null,
            response: { typename: action.__typename, status: action.post.status ?? "scheduled" },
            error_message: null, updated_at: new Date().toISOString(),
          }).eq("id", publication.id);
          if (savePostError) throw new Error("BUFFER_POST_LEDGER_UPDATE_FAILED");
          return json({ ok: true, status: "scheduled", platform, buffer_post_id: action.post.id, channel: channel.name });
        } catch (error) {
          const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
          await db.from("buffer_publications").update({ status: "error", error_message: message.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", publication.id);
          return json({ ok: false, error: message }, 502);
        }
      },
    },
  },
});
