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
