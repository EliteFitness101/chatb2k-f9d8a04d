import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";
import { decryptBufferTokens, encryptBufferTokens, bufferGraphQL } from "../../src/lib/buffer-oauth.server.ts";

type PublishResult = { createPost: { __typename: string; message?: string; post?: { id: string; dueAt?: string | null; status?: string } } };

function json(res: any, status: number, body: unknown) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  const expected = process.env.BUFFER_PUBLISH_DISPATCH_SECRET;
  const supplied = String(req.headers["x-no-cappn-publish-secret"] ?? "");
  if (!expected || supplied !== expected) return json(res, 401, { ok: false, error: "UNAUTHORIZED" });
  const queueId = typeof req.body?.queue_id === "string" ? req.body.queue_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(queueId)) return json(res, 400, { ok: false, error: "QUEUE_ID_INVALID" });

  const db: any = supabaseAdmin;
  const { data: item, error: itemError } = await db.from("content_queue").select("*").eq("id", queueId).maybeSingle();
  if (itemError || !item || item.status !== "approved" || item.safety_checked !== true)
    return json(res, 409, { ok: false, error: "APPROVED_SAFETY_CHECKED_QUEUE_ITEM_REQUIRED" });
  const platform = String(item.platform ?? item.platforms?.[0] ?? "").toLowerCase();
  if (platform !== "tiktok" && platform !== "youtube") return json(res, 409, { ok: false, error: "UNSUPPORTED_BIGO_PLATFORM" });
  const meta = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
  if (item.campaign_key !== "live_stream_highlights" && meta.source_type !== "bigo_live" && meta.campaign !== "live_stream_highlights")
    return json(res, 409, { ok: false, error: "BIGO_HIGHLIGHT_QUEUE_REQUIRED" });
  const assetId = String(meta.content_asset_id ?? "");
  const hostId = String(meta.host_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(assetId) || !hostId || meta.bigo_verified_host_id !== true || meta.rights_verified !== true || meta.originality_verified !== true)
    return json(res, 409, { ok: false, error: "VERIFIED_BIGO_PROVENANCE_REQUIRED" });

  const { data: asset, error: assetError } = await db.from("content_asset_registry")
    .select("id,canonical_url,mime_type,asset_type,duration_seconds,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers,platform_qa,cover_qa,youtube_made_for_kids")
    .eq("id", assetId).maybeSingle();
  if (assetError || !asset) return json(res, 409, { ok: false, error: "CONTENT_ASSET_NOT_FOUND" });
  const evidence = asset.rights_evidence && typeof asset.rights_evidence === "object" ? asset.rights_evidence : {};
  const blockers = Array.isArray(asset.publish_blockers) ? asset.publish_blockers : [];
  const platformQA = asset.platform_qa?.[platform] ?? meta.platform_qa?.[platform] ?? null;
  const eligibility = meta.publication_eligibility ?? {};
  const { data: source, error: sourceError } = await db.from("bigo_sources")
    .select("id,bigo_id,active,capture_enabled,metadata").eq("bigo_id", hostId).maybeSingle();
  const sourceMeta = source?.metadata && typeof source.metadata === "object" ? source.metadata : {};
  if (sourceError || !source || source.active !== true || source.capture_enabled !== true ||
      sourceMeta.verified_registry !== true || sourceMeta.bigo_verified_host !== true ||
      sourceMeta.rights_independently_verified !== true || sourceMeta.ownership_verified !== true ||
      sourceMeta.publish_rights !== true || eligibility.eligible !== true || eligibility.verified_host !== true ||
      eligibility.rights_allowlisted !== true || eligibility.source_registry_active !== true ||
      eligibility.source_capture_enabled !== true || eligibility.source_identity_matches !== true ||
      eligibility.technical_qa_passed !== true)
    return json(res, 409, { ok: false, error: "VERIFIED_ACTIVE_HOST_RIGHTS_GATE_FAILED" });
  if (asset.rights_status !== "verified" || asset.commercial_status !== "authorized" ||
      asset.qa_status !== "approved" || asset.origin_review_status !== "approved" || blockers.length ||
      evidence.verified_registry !== true || evidence.ownership_verified !== true ||
      evidence.independent_rights_verified !== true || asset.asset_type !== "video" ||
      platformQA?.eligible !== true || platformQA?.status !== "pass" || asset.cover_qa?.cover_verified !== true)
    return json(res, 409, { ok: false, error: "RIGHTS_OR_PLATFORM_QA_GATE_FAILED" });
  if (platform === "youtube" && asset.youtube_made_for_kids !== false)
    return json(res, 409, { ok: false, error: "YOUTUBE_AUDIENCE_CLASSIFICATION_REQUIRED" });
  const { data: highlight } = await db.from("resofit_live_highlights").select("id,host_id,content_asset_id,title,caption")
    .eq("content_asset_id", asset.id).eq("host_id", hostId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!highlight || highlight.content_asset_id !== asset.id) return json(res, 409, { ok: false, error: "HIGHLIGHT_PROVENANCE_NOT_FOUND" });
  const publicPrefix = "https://vbqjvmnhdtdhmeeudqnn.supabase.co/storage/v1/object/public/resofit-social-media/";
  if (!String(asset.canonical_url ?? "").startsWith(publicPrefix)) return json(res, 409, { ok: false, error: "SUPABASE_PUBLIC_MEDIA_REQUIRED" });
  const mediaCheck = await fetch(asset.canonical_url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(12000) }).catch(() => null);
  const mediaMime = mediaCheck?.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
  if (!mediaCheck || !mediaCheck.ok || !mediaMime.startsWith("video/")) return json(res, 409, { ok: false, error: "PUBLIC_VIDEO_URL_NOT_REACHABLE" });

  const { data: agency } = await db.from("no_cappn_agencies").select("id").eq("slug", "no-cappn").eq("status", "active").maybeSingle();
  if (!agency) return json(res, 409, { ok: false, error: "NO_CAPPN_AGENCY_NOT_FOUND" });
  const { data: route } = await db.from("chatb2k_provider_routes").select("config")
    .eq("service_type", "social_distribution").eq("provider", "Buffer").eq("status", "active").maybeSingle();
  const organizationId = String(route?.config?.organization_id ?? "");
  if (!organizationId) return json(res, 409, { ok: false, error: "BUFFER_ORGANIZATION_NOT_CONFIGURED" });
  const { data: connection, error: connectionError } = await db.from("buffer_oauth_connections")
    .select("id,owner_user_id,account_id,token_ciphertext,token_iv,token_tag,token_type,scope,expires_at,status,refresh_lock_until")
    .eq("agency_id", agency.id).eq("status", "connected").maybeSingle();
  if (connectionError || !connection) return json(res, 409, { ok: false, error: "BUFFER_ACCOUNT_NOT_CONNECTED_TO_NO_CAPPN" });
  const { data: channels, error: channelError } = await db.from("buffer_channels")
    .select("id,channel_id,organization_id,platform,name,handle,active,publishing_enabled,is_verified,connection_id")
    .eq("connection_id", connection.id).eq("organization_id", organizationId).eq("platform", platform)
    .eq("active", true).eq("publishing_enabled", true).eq("is_verified", true);
  if (channelError || !channels?.length) return json(res, 409, { ok: false, error: "NO_VERIFIED_BUFFER_CHANNEL_FOR_TARGET_ORGANIZATION" });
  const channel = channels[0];

  if (["scheduled", "published"].includes(item.status) || item.buffer_post_ids?.[platform])
    return json(res, 200, { ok: true, duplicate: true, status: item.status, buffer_post_id: item.buffer_post_ids?.[platform] ?? null });
  const idempotencyKey = "bigo:" + queueId + ":" + platform;
  const { data: prior } = await db.from("buffer_publications").select("id,status,buffer_post_id")
    .eq("idempotency_key", idempotencyKey).maybeSingle();
  if (prior && ["scheduled", "sent", "published", "processing"].includes(prior.status))
    return json(res, 200, { ok: true, duplicate: true, status: prior.status, buffer_post_id: prior.buffer_post_id ?? null });
  const { data: assetPrior } = await db.from("buffer_publications").select("id,status,buffer_post_id")
    .eq("asset_registry_id", asset.id).eq("platform", platform).in("status", ["scheduled", "sent", "published"]).limit(1).maybeSingle();
  if (assetPrior) return json(res, 409, { ok: false, error: "DUPLICATE_ASSET_ALREADY_QUEUED_OR_PUBLISHED", buffer_post_id: assetPrior.buffer_post_id ?? null });

  const now = new Date().toISOString();
  const publicationRow = {
    content_id: asset.id, channel_id: channel.channel_id, platform, idempotency_key: idempotencyKey,
    status: "processing", connection_id: connection.id, organization_id: organizationId,
    asset_registry_id: asset.id, client_key: String(agency.id), host_id: hostId, target_handle: channel.handle ?? channel.name,
    rights_snapshot: { rights_status: asset.rights_status, commercial_status: asset.commercial_status, origin_review_status: asset.origin_review_status, rights_evidence: evidence },
    qa_snapshot: { qa_status: asset.qa_status, publish_blockers: blockers, platform_qa: platformQA },
    attempts: Number(prior?.status === "error" ? 1 : 0), updated_at: now,
  };
  const { data: publication, error: publicationError } = await db.from("buffer_publications")
    .upsert(publicationRow, { onConflict: "idempotency_key" }).select("id").single();
  if (publicationError || !publication) return json(res, 500, { ok: false, error: "PUBLICATION_LEDGER_WRITE_FAILED" });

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
    if (platform === "tiktok") input.metadata = { tiktok: { title: String(highlight.title ?? "ResoFlex live highlight").slice(0, 150), isAiGenerated: false } };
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
    await db.from("resofit_live_highlights").update({ status: "scheduled", updated_at: new Date().toISOString() }).eq("id", highlight.id);
    return json(res, 200, { ok: true, status: "scheduled", queue_id: queueId, platform, buffer_post_id: action.post.id, channel: channel.name });
  } catch (error) {
    const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
    await db.from("buffer_publications").update({ status: "error", error_message: message.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", publication.id);
    return json(res, 502, { ok: false, error: message });
  }
}
