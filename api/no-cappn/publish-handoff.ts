import { supabaseAdmin } from "../_shared/supabase.js";

function json(res: any, status: number, body: unknown) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  const expected = process.env.BUFFER_PUBLISH_DISPATCH_SECRET;
  const supplied = String(req.headers["x-no-cappn-publish-secret"] ?? "");
  if (!expected || supplied !== expected) return json(res, 401, { ok: false, error: "UNAUTHORIZED" });

  const approvalRequestId = String(req.body?.approval_request_id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(approvalRequestId)) {
    return json(res, 400, { ok: false, error: "VALID_APPROVAL_REQUEST_ID_REQUIRED" });
  }

  const { data: existing, error: existingError } = await supabaseAdmin
    .from("no_cappn_publish_dispatches")
    .select("id,status,platform,block_reason,buffer_channel_id,provider_reference,receipt")
    .eq("approval_request_id", approvalRequestId).maybeSingle();
  if (existingError) return json(res, 500, { ok: false, error: "DISPATCH_LOOKUP_FAILED" });
  if (existing) return json(res, 200, { ok: true, reused: true, dispatch: existing });

  const { data: approval, error: approvalError } = await supabaseAdmin
    .from("no_cappn_telegram_approval_requests")
    .select("id,status,asset_id,agency_id,resolved_by_user_id,resolved_by_telegram_user_id,resolved_at")
    .eq("id", approvalRequestId).maybeSingle();
  if (approvalError || !approval || approval.status !== "approved" ||
      !approval.resolved_by_user_id || !approval.resolved_by_telegram_user_id || !approval.resolved_at) {
    return json(res, 409, { ok: false, error: "IDENTITY_BOUND_APPROVAL_REQUIRED" });
  }

  const { data: campaignAsset, error: assetError } = await supabaseAdmin
    .from("no_cappn_campaign_assets")
    .select("id,agency_id,campaign_id,asset_id,highlight_id,approval_status")
    .eq("id", approval.asset_id).eq("agency_id", approval.agency_id).maybeSingle();
  if (assetError || !campaignAsset || campaignAsset.approval_status !== "approved") {
    return json(res, 409, { ok: false, error: "APPROVED_CAMPAIGN_ASSET_REQUIRED" });
  }

  const { data: campaign, error: campaignError } = await supabaseAdmin
    .from("no_cappn_campaigns")
    .select("id,agency_id,primary_platform,status")
    .eq("id", campaignAsset.campaign_id).eq("agency_id", approval.agency_id).maybeSingle();
  if (campaignError || !campaign || !["tiktok", "youtube", "telegram"].includes(campaign.primary_platform)) {
    return json(res, 409, { ok: false, error: "SUPPORTED_AGENCY_CAMPAIGN_REQUIRED" });
  }

  const { data: rights, error: rightsError } = await supabaseAdmin
    .from("content_asset_registry")
    .select("rights_status,commercial_status,qa_status,origin_review_status,publish_blockers,youtube_made_for_kids,tiktok_eligible,youtube_eligible")
    .eq("id", campaignAsset.asset_id).maybeSingle();
  if (rightsError || !rights || rights.rights_status !== "verified" ||
      rights.commercial_status !== "authorized" || rights.qa_status !== "approved" ||
      rights.origin_review_status !== "approved" ||
      !Array.isArray(rights.publish_blockers) || rights.publish_blockers.length !== 0) {
    return json(res, 409, { ok: false, error: "RIGHTS_AND_QA_GATE_NOT_PASSED" });
  }
  if (campaign.primary_platform === "tiktok" && rights.tiktok_eligible !== true) {
    return json(res, 409, { ok: false, error: "TIKTOK_ASSET_ELIGIBILITY_REQUIRED" });
  }
  if (campaign.primary_platform === "youtube" && rights.youtube_eligible !== true) {
    return json(res, 409, { ok: false, error: "YOUTUBE_ASSET_ELIGIBILITY_REQUIRED" });
  }

  const { data: highlight, error: highlightError } = await supabaseAdmin
    .from("resofit_live_highlights")
    .select("id,title,caption,imagekit_url,original_url,content_asset_id")
    .eq("id", campaignAsset.highlight_id).maybeSingle();
  if (highlightError || !highlight || highlight.content_asset_id !== campaignAsset.asset_id) {
    return json(res, 409, { ok: false, error: "HIGHLIGHT_ASSET_MISMATCH" });
  }
  const archiveUrl = [highlight.imagekit_url, highlight.original_url]
    .find((value: unknown) => typeof value === "string" && value.startsWith("https://"));
  if (!archiveUrl) return json(res, 409, { ok: false, error: "HTTPS_ARCHIVE_REQUIRED" });

  let archiveResponse: Response;
  try {
    archiveResponse = await fetch(archiveUrl, { method: "HEAD", signal: AbortSignal.timeout(12000) });
  } catch {
    return json(res, 409, { ok: false, error: "ARCHIVE_NOT_REACHABLE" });
  }
  const contentType = archiveResponse.headers.get("content-type") ?? "";
  if (!archiveResponse.ok || (!contentType.startsWith("video/") && contentType !== "application/octet-stream")) {
    return json(res, 409, { ok: false, error: "ARCHIVE_VIDEO_NOT_VERIFIED" });
  }

  let status = "blocked_channel";
  let blockReason: string | null = "AGENCY_CHANNEL_NOT_CONNECTED";
  let channelId: string | null = null;
  let connectionId: string | null = null;

  if (campaign.primary_platform === "telegram") {
    blockReason = "TELEGRAM_DESTINATION_NOT_CONFIGURED";
  } else {
    const { data: connection, error: connectionError } = await supabaseAdmin
      .from("buffer_oauth_connections")
      .select("id")
      .eq("agency_id", approval.agency_id).eq("status", "connected")
      .not("token_ciphertext", "is", null).not("token_iv", "is", null).not("token_tag", "is", null)
      .order("connected_at", { ascending: false }).limit(1).maybeSingle();
    if (connectionError) return json(res, 500, { ok: false, error: "AGENCY_BUFFER_CONNECTION_LOOKUP_FAILED" });
    if (connection) {
      const { data: channel, error: channelError } = await supabaseAdmin
        .from("buffer_channels")
        .select("id")
        .eq("connection_id", connection.id).eq("platform", campaign.primary_platform)
        .eq("active", true).eq("is_verified", true).eq("publishing_enabled", true)
        .eq("provider_disconnected", false).eq("provider_locked", false)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (channelError) return json(res, 500, { ok: false, error: "AGENCY_BUFFER_CHANNEL_LOOKUP_FAILED" });
      if (channel) {
        status = "ready_for_operator_release";
        blockReason = null;
        channelId = channel.id;
        connectionId = connection.id;
      } else {
        blockReason = "VERIFIED_AGENCY_CHANNEL_NOT_FOUND";
      }
    }
  }

  const { data: dispatch, error: insertError } = await supabaseAdmin
    .from("no_cappn_publish_dispatches")
    .insert({
      approval_request_id: approval.id,
      campaign_asset_id: campaignAsset.id,
      agency_id: approval.agency_id,
      platform: campaign.primary_platform,
      status,
      block_reason: blockReason,
      buffer_channel_id: channelId,
      buffer_connection_id: connectionId,
      receipt: {
        approval_request_id: approval.id,
        reviewer_user_id: approval.resolved_by_user_id,
        reviewer_telegram_user_id: approval.resolved_by_telegram_user_id,
        asset_id: campaignAsset.asset_id,
        highlight_id: highlight.id,
        archive_head_verified: true,
        archive_content_type: contentType,
        rights_gate: "passed",
        external_publish_performed: false,
      },
    })
    .select("id,status,platform,block_reason,buffer_channel_id,created_at")
    .single();
  if (insertError || !dispatch) {
    if (String(insertError?.code) === "23505") {
      const { data: raced } = await supabaseAdmin.from("no_cappn_publish_dispatches")
        .select("id,status,platform,block_reason,buffer_channel_id")
        .eq("approval_request_id", approvalRequestId).maybeSingle();
      if (raced) return json(res, 200, { ok: true, reused: true, dispatch: raced });
    }
    return json(res, 500, { ok: false, error: "DISPATCH_LEDGER_WRITE_FAILED" });
  }

  return json(res, 200, { ok: true, reused: false, dispatch });
}
