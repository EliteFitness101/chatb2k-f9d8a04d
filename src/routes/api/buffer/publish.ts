import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import { decryptBufferTokens, encryptBufferTokens, bufferGraphQL } from "@/lib/buffer-oauth.server";

type PublishResult = { createPost: { __typename: string; message?: string; post?: { id: string; dueAt?: string | null; status?: string } } };
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function isTrustedMediaUrl(value: string) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.hash) return false;
    return /^([a-z0-9-]+)\.public\.blob\.vercel-storage\.com$/i.test(u.hostname) ||
      u.hostname === "dl.dropboxusercontent.com" ||
      (u.hostname === "www.dropbox.com" && u.searchParams.get("raw") === "1") ||
      (u.hostname === "vbqjvmnhdtdhmeeudqnn.supabase.co" && u.pathname.startsWith("/storage/v1/object/public/resofit-social-media/")) ||
      (u.hostname === "media.resofit.fit" && /^\/chatb2k\/bigo-highlights\/[a-f0-9-]+\.mp4$/i.test(u.pathname));
  } catch { return false; }
}

async function publishApprovedRequest(approvalRequestId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(approvalRequestId)) return json({ ok: false, error: "INVALID_APPROVAL_REQUEST" }, 400);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: approval, error: approvalError } = await db.from("no_cappn_telegram_approval_requests")
    .select("id,asset_id,agency_id,status,expires_at").eq("id", approvalRequestId).maybeSingle();
  if (approvalError || !approval || approval.status !== "approved" || new Date(approval.expires_at).getTime() <= Date.now())
    return json({ ok: false, error: "APPROVED_UNEXPIRED_TELEGRAM_APPROVAL_REQUIRED" }, 409);

  const idempotencyKey = "no-cappn:" + approval.id;
  const { data: priorPublication, error: priorPublicationError } = await db.from("buffer_publications")
    .select("buffer_post_id,status,scheduled_at,platform").eq("idempotency_key", idempotencyKey).maybeSingle();
  if (priorPublicationError) return json({ ok: false, error: "PUBLICATION_RECEIPT_LOOKUP_FAILED" }, 500);
  if (priorPublication?.buffer_post_id) {
    await db.from("no_cappn_publish_dispatches").update({
      status: "scheduled", provider_reference: priorPublication.buffer_post_id,
      scheduled_at: priorPublication.scheduled_at, block_reason: null, updated_at: new Date().toISOString(),
    }).eq("approval_request_id", approval.id);
    return json({ ok: true, status: priorPublication.status || "scheduled", platform: priorPublication.platform,
      buffer_post_id: priorPublication.buffer_post_id, duplicate: true });
  }
  const { data: existing, error: existingError } = await db.from("no_cappn_publish_dispatches")
    .select("id,status,platform,provider_reference,block_reason,receipt").eq("approval_request_id", approval.id).maybeSingle();
  if (existingError) return json({ ok: false, error: "PUBLISH_DISPATCH_LOOKUP_FAILED" }, 500);
  if (existing && ["scheduled", "delivered"].includes(existing.status))
    return json({ ok: true, status: existing.status, platform: existing.platform, buffer_post_id: existing.provider_reference, duplicate: true });
  if (existing?.status === "ready_for_operator_release")
    return json({ ok: false, error: "PUBLISH_DISPATCH_ALREADY_RUNNING" }, 409);

  const { data: campaignAsset, error: campaignAssetError } = await db.from("no_cappn_campaign_assets")
    .select("id,agency_id,campaign_id,highlight_id,asset_id,approval_status")
    .eq("id", approval.asset_id).eq("agency_id", approval.agency_id).maybeSingle();
  if (campaignAssetError || !campaignAsset || campaignAsset.approval_status !== "approved")
    return json({ ok: false, error: "APPROVED_CAMPAIGN_ASSET_REQUIRED" }, 409);

  const [{ data: campaign, error: campaignError }, { data: asset, error: assetError }] = await Promise.all([
    db.from("no_cappn_campaigns").select("id,agency_id,host_mapping_id,name,primary_platform,creative_copy,hashtags,status")
      .eq("id", campaignAsset.campaign_id).eq("agency_id", approval.agency_id).maybeSingle(),
    db.from("content_asset_registry").select("id,source_provider,source_asset_id,canonical_url,mime_type,duration_seconds,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers,platform_qa,youtube_made_for_kids,cover_qa,alt_text,visual_summary")
      .eq("id", campaignAsset.asset_id).maybeSingle(),
  ]);
  if (campaignError || assetError || !campaign || !asset) return json({ ok: false, error: "CAMPAIGN_OR_ASSET_LOOKUP_FAILED" }, 500);
  if (campaign.status !== "approved") return json({ ok: false, error: "CAMPAIGN_APPROVAL_REQUIRED" }, 409);
  const [{ data: hostMapping, error: hostMappingError }, { data: agencyRights, error: agencyRightsError }] = await Promise.all([
    db.from("no_cappn_agency_hosts").select("id,source_id,status")
      .eq("id", campaign.host_mapping_id).eq("agency_id", approval.agency_id).eq("status", "verified").maybeSingle(),
    db.from("no_cappn_agency_asset_archive_links").select("id")
      .eq("agency_id", approval.agency_id).eq("host_mapping_id", campaign.host_mapping_id)
      .eq("source_id", hostMapping.source_id).eq("content_asset_id", campaignAsset.asset_id).eq("rights_review_status", "approved")
      .eq("publishing_blocked", false).maybeSingle(),
  ]);
  if (hostMappingError || agencyRightsError || !hostMapping || !agencyRights)
    return json({ ok: false, error: "NO_CAPPN_AGENCY_ASSET_RIGHTS_CLEARANCE_REQUIRED" }, 409);
  const { data: source, error: sourceError } = await db.from("bigo_sources")
    .select("bigo_id,active,capture_enabled").eq("id", hostMapping.source_id).maybeSingle();
  if (sourceError || !source?.active || !source?.capture_enabled)
    return json({ ok: false, error: "VERIFIED_ACTIVE_AGENCY_HOST_REQUIRED" }, 409);
  const platform = String(campaign.primary_platform || "").toLowerCase();
  if (!["tiktok", "youtube", "instagram", "facebook"].includes(platform)) return json({ ok: false, error: "SUPPORTED_CHANNEL_REQUIRED" }, 409);

  const mediaUrl = String(asset.canonical_url || "");
  const trustedMedia = isTrustedMediaUrl(mediaUrl);
  const blockers = Array.isArray(asset.publish_blockers) ? asset.publish_blockers : [];
  const platformQA = asset.platform_qa?.[platform];
  if (!trustedMedia || asset.mime_type !== "video/mp4" || asset.rights_status !== "verified" ||
      asset.commercial_status !== "authorized" || asset.qa_status !== "approved" ||
      asset.origin_review_status !== "approved" || blockers.length > 0 ||
      (platformQA && platformQA.status !== "pass")) {
    return json({ ok: false, error: "ASSET_ARCHIVE_RIGHTS_OR_PLATFORM_QA_GATE_FAILED" }, 409);
  }
  if (platform === "youtube" && asset.youtube_made_for_kids !== false)
    return json({ ok: false, error: "YOUTUBE_AUDIENCE_CLASSIFICATION_REQUIRED" }, 409);

  const { data: highlight } = campaignAsset.highlight_id
    ? await db.from("resofit_live_highlights").select("id,host_id,host_name,title,caption,content_queue_id,metadata")
        .eq("id", campaignAsset.highlight_id).maybeSingle()
    : { data: null };
  if (asset.source_provider === "bigo_live") {
    const eligibility = highlight?.metadata?.publication_eligibility ?? {};
    if (highlight?.host_id !== source.bigo_id || eligibility.eligible !== true || eligibility.technical_qa_passed !== true ||
        eligibility.rights_allowlisted !== true || eligibility.commercial_republication_authorized !== true)
      return json({ ok: false, error: "BIGO_HOST_AND_REPUBLICATION_ELIGIBILITY_REQUIRED" }, 409);
  }

  const { data: connection, error: connectionError } = await db.from("buffer_oauth_connections")
    .select("id,agency_id,account_id,status,expires_at,token_ciphertext,token_iv,token_tag,token_type,scope")
    .eq("agency_id", approval.agency_id).eq("status", "connected").not("account_id", "is", null)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (connectionError || !connection) return json({ ok: false, error: "CLIENT_BUFFER_ACCOUNT_MUST_BE_CONNECTED" }, 409);

  const { data: channels, error: channelError } = await db.from("buffer_channels")
    .select("id,channel_id,organization_id,platform,name,handle,channel_type,active,is_verified,publishing_enabled,provider_disconnected,provider_locked")
    .eq("connection_id", connection.id).eq("platform", platform).eq("active", true)
    .eq("is_verified", true).eq("publishing_enabled", true)
    .eq("provider_disconnected", false).eq("provider_locked", false);
  if (channelError || !channels || channels.length !== 1)
    return json({ ok: false, error: channels?.length ? "SELECT_ONE_BUFFER_CHANNEL_FOR_THIS_PLATFORM" : "NO_ELIGIBLE_BUFFER_CHANNEL_FOR_THIS_PLATFORM" }, 409);
  const channel = channels[0];

  const dispatchPayload = {
    approval_request_id: approval.id, campaign_asset_id: campaignAsset.id, agency_id: approval.agency_id,
    platform, status: "ready_for_operator_release", block_reason: null, buffer_channel_id: channel.id,
    buffer_connection_id: connection.id, receipt: { source: "telegram_approval", media_url: mediaUrl },
    updated_at: new Date().toISOString(),
  };
  let dispatchId = existing?.id;
  if (existing) {
    const { error } = await db.from("no_cappn_publish_dispatches").update(dispatchPayload)
      .eq("id", existing.id).in("status", ["blocked_archive", "blocked_channel", "failed"]);
    if (error) return json({ ok: false, error: "PUBLISH_DISPATCH_REARM_FAILED" }, 500);
  } else {
    const { data: created, error } = await db.from("no_cappn_publish_dispatches").insert(dispatchPayload).select("id").single();
    if (error || !created?.id) return json({ ok: false, error: "PUBLISH_DISPATCH_CREATE_FAILED" }, 500);
    dispatchId = created.id;
  }

  let tokens: { access_token: string; refresh_token: string | null };
  let refreshClaimed = false;
  try {
    tokens = await decryptBufferTokens(connection);
    if (!tokens.access_token) throw new Error("BUFFER_ACCESS_TOKEN_MISSING");
    if (new Date(connection.expires_at ?? 0).getTime() <= Date.now() + 60_000) {
      if (!tokens.refresh_token || !process.env.BUFFER_CLIENT_ID)
        throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
      const { data: claimed, error: claimError } = await db.rpc("claim_buffer_oauth_refresh", { p_connection_id: connection.id });
      if (claimError || claimed !== true) throw new Error("BUFFER_TOKEN_REFRESH_LOCKED");
      refreshClaimed = true;
      const refreshResponse = await fetch("https://auth.buffer.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
        body: new URLSearchParams({ client_id: process.env.BUFFER_CLIENT_ID,
          ...(process.env.BUFFER_CLIENT_SECRET ? { client_secret: process.env.BUFFER_CLIENT_SECRET } : {}),
          grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
      });
      const refreshed = await refreshResponse.json().catch(() => ({}));
      if (!refreshResponse.ok || !refreshed.access_token || !refreshed.refresh_token)
        throw new Error("BUFFER_REAUTHORIZATION_REQUIRED");
      tokens = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token };
      const encrypted = await encryptBufferTokens(tokens);
      const { error: tokenWriteError } = await db.from("buffer_oauth_connections").update({
        ...encrypted, expires_at: new Date(Date.now() + Number(refreshed.expires_in ?? 3600) * 1000).toISOString(),
        token_type: refreshed.token_type ?? "Bearer", scope: refreshed.scope ?? connection.scope,
        last_verified_at: new Date().toISOString(), last_error: null, status: "connected", updated_at: new Date().toISOString(),
      }).eq("id", connection.id);
      if (tokenWriteError) throw new Error("BUFFER_TOKEN_ROTATION_PERSIST_FAILED");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "BUFFER_AUTHENTICATION_FAILED";
    await db.from("no_cappn_publish_dispatches").update({ status: "failed", block_reason: message, updated_at: new Date().toISOString() }).eq("id", dispatchId);
    return json({ ok: false, error: message }, 409);
  } finally {
    if (refreshClaimed) await db.rpc("release_buffer_oauth_refresh", { p_connection_id: connection.id });
  }

  const title = String(highlight?.title || asset.alt_text || campaign.name || "BIGO highlight").slice(0, platform === "tiktok" ? 150 : 100);
  const hashtags = Array.isArray(campaign.hashtags) ? campaign.hashtags.filter((x: unknown) => typeof x === "string") : [];
  const caption = String(campaign.creative_copy || highlight?.caption || asset.visual_summary || title).trim();
  const text = [caption, ...hashtags.map((x: string) => x.startsWith("#") ? x : "#" + x)].join(" ").slice(0, 2200);
  const duration = Number(asset.duration_seconds || 0);
  const input: Record<string, unknown> = {
    text, channelId: String(channel.channel_id), schedulingType: "automatic", mode: "addToQueue",
    assets: [{ video: { url: mediaUrl } }],
  };
  if (platform === "tiktok") input.metadata = { tiktok: { title, isAiGenerated: false } };
  if (platform === "youtube") input.metadata = {
    youtube: { title, categoryId: "17", type: duration <= 60 ? "short" : "regularVideo", privacy: "public", madeForKids: false, notifySubscribers: true },
  };
  try {
    const result = await bufferGraphQL<PublishResult>(tokens.access_token,
      "mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { __typename post { id dueAt status } } ... on MutationError { __typename message } } }", { input });
    const action = result.createPost;
    if (action.__typename !== "PostActionSuccess" || !action.post?.id) throw new Error(action.message ?? "BUFFER_POST_CREATION_FAILED");
    const now = new Date().toISOString();
    const receipt = { provider: "buffer", buffer_post_id: action.post.id, provider_status: action.post.status ?? "scheduled",
      due_at: action.post.dueAt ?? null, channel_id: channel.channel_id, organization_id: channel.organization_id };
    const { error: publicationError } = await db.from("buffer_publications").upsert({
      content_id: null, channel_id: channel.channel_id, platform, idempotency_key: idempotencyKey,
      scheduled_at: action.post.dueAt ?? null, buffer_post_id: action.post.id, status: "scheduled", response: receipt,
      connection_id: connection.id, organization_id: channel.organization_id, asset_registry_id: asset.id,
      host_id: highlight?.host_id ?? null, target_handle: channel.handle ?? channel.name,
      rights_snapshot: asset.rights_evidence ?? {}, qa_snapshot: asset.platform_qa ?? {}, updated_at: now,
    }, { onConflict: "idempotency_key" });
    if (publicationError) throw new Error("BUFFER_PUBLICATION_RECEIPT_PERSIST_FAILED");
    const { error: dispatchUpdateError } = await db.from("no_cappn_publish_dispatches").update({
      status: "scheduled", block_reason: null, provider_reference: action.post.id, receipt, 
      scheduled_at: action.post.dueAt ?? null, updated_at: now,
    }).eq("id", dispatchId);
    if (dispatchUpdateError) throw new Error("PUBLISH_DISPATCH_RECEIPT_PERSIST_FAILED");
    if (highlight?.content_queue_id) {
      const { data: queue } = await db.from("content_queue").select("buffer_post_ids").eq("id", highlight.content_queue_id).maybeSingle();
      await db.from("content_queue").update({
        status: "scheduled", scheduled_at: action.post.dueAt ?? null,
        buffer_post_ids: { ...(queue?.buffer_post_ids ?? {}), [platform]: action.post.id }, updated_at: now,
      }).eq("id", highlight.content_queue_id);
    }
    return json({ ok: true, status: "scheduled", platform, buffer_post_id: action.post.id, due_at: action.post.dueAt ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
    await db.from("no_cappn_publish_dispatches").update({ status: "failed", block_reason: message.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", dispatchId);
    return json({ ok: false, error: message.slice(0, 500) }, 502);
  }
}

export const Route = createFileRoute("/api/buffer/publish")({
  server: {
    handlers: {
      POST: async () => {
        const request = getRequest();
        const expected = process.env.BUFFER_PUBLISH_DISPATCH_SECRET;
        const supplied = request.headers.get("x-no-cappn-publish-secret") ?? "";
        if (!expected || supplied !== expected) return json({ ok: false, error: "UNAUTHORIZED" }, 401);
        const body = await request.json().catch(() => ({}));
        if (body?.approval_request_id) return publishApprovedRequest(String(body.approval_request_id));
        const queueId = String(body.queue_id ?? "");
        const platform = String(body.platform ?? "").toLowerCase();
        const channel = body.channel ?? {};
        const connection = body.connection ?? {};
        const assetUrl = String(body.asset_url ?? "");
        const title = String(body.title ?? "ResoFlex live highlight");
        const caption = String(body.caption ?? "");
        const duration = Number(body.duration_seconds ?? 0);
        if (!/^[0-9a-f-]{36}$/i.test(queueId) || !["tiktok", "youtube", "instagram", "facebook"].includes(platform) ||
            !channel.channel_id || !channel.organization_id || !connection.token_ciphertext ||
            !connection.token_iv || !connection.token_tag ||
            !isTrustedMediaUrl(assetUrl))
          return json({ ok: false, error: "VERIFIED_QUEUE_CHANNEL_CONNECTION_AND_MEDIA_REQUIRED" }, 400);
        if (platform === "youtube" && body.youtube_made_for_kids !== false)
          return json({ ok: false, error: "YOUTUBE_AUDIENCE_CLASSIFICATION_REQUIRED" }, 409);
        try {
          let tokens = await decryptBufferTokens(connection);
          if (!tokens.access_token) throw new Error("BUFFER_ACCESS_TOKEN_MISSING");
          let tokenUpdate: Record<string, unknown> | null = null;
          if (new Date(connection.expires_at ?? 0).getTime() <= Date.now() + 60_000) {
            if (!tokens.refresh_token) return json({ ok: false, error: "BUFFER_REAUTHORIZATION_REQUIRED" }, 401);
            const refreshResponse = await fetch("https://auth.buffer.com/token", {
              method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
              body: new URLSearchParams({ client_id: process.env.BUFFER_CLIENT_ID ?? "", client_secret: process.env.BUFFER_CLIENT_SECRET ?? "", grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
            });
            const refreshed = await refreshResponse.json().catch(() => ({}));
            if (!refreshResponse.ok || !refreshed.access_token) return json({ ok: false, error: "BUFFER_REAUTHORIZATION_REQUIRED" }, 401);
            tokens = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token ?? tokens.refresh_token };
            tokenUpdate = {
              ...await encryptBufferTokens(tokens),
              expires_at: new Date(Date.now() + Number(refreshed.expires_in ?? 3600) * 1000).toISOString(),
              token_type: refreshed.token_type ?? connection.token_type ?? "Bearer",
              scope: refreshed.scope ?? connection.scope ?? "posts:read posts:write account:read offline_access",
            };
          }
          const input: Record<string, unknown> = {
            text: caption.slice(0, 2200), channelId: String(channel.channel_id),
            schedulingType: "automatic", mode: "addToQueue",
            assets: [{ video: { url: assetUrl } }],
          };
          if (platform === "tiktok") input.metadata = { tiktok: { title: title.slice(0, 150), isAiGenerated: false } };
          if (platform === "youtube") input.metadata = {
            youtube: { title: title.slice(0, 100), categoryId: "17", type: duration <= 60 ? "short" : "regularVideo", privacy: "public", madeForKids: false, notifySubscribers: true },
          };
          const result = await bufferGraphQL<PublishResult>(tokens.access_token,
            "mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { __typename post { id dueAt status } } ... on MutationError { __typename message } } }", { input });
          const action = result.createPost;
          if (action.__typename !== "PostActionSuccess" || !action.post?.id) throw new Error(action.message ?? "BUFFER_POST_CREATION_FAILED");
          return json({
            ok: true, status: "scheduled", queue_id: queueId, platform,
            buffer_post_id: action.post.id, due_at: action.post.dueAt ?? null,
            provider_status: action.post.status ?? "scheduled", channel: channel.name ?? channel.channel_id,
            token_update: tokenUpdate,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
          return json({ ok: false, error: message.slice(0, 500) }, 502);
        }
      },
    },
  },
});
