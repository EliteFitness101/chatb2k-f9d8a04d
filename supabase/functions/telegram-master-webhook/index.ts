import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
let MASTER_TOKEN = Deno.env.get("CHATB2K_MASTER_TOKEN") ?? "";
let WEBHOOK_SECRET = Deno.env.get("TELEGRAM_MASTER_WEBHOOK_SECRET") ?? "";
let PUBLISH_DISPATCH_SECRET = Deno.env.get("BUFFER_PUBLISH_DISPATCH_SECRET") ?? "";
const SERVICE_KEY = (() => {
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof parsed.default === "string") return parsed.default;
  } catch {}
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
})();
const db = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

async function resolveMasterSecretsFromVault() {
  if (!db) return;
  if (!MASTER_TOKEN) {
    const { data, error } = await db.rpc("chatb2k_get_runtime_secret", { p_name: "CHATB2K_MASTER_TOKEN" });
    if (!error && typeof data === "string" && data.length >= 20) MASTER_TOKEN = data;
  }
  if (!WEBHOOK_SECRET) {
    const { data, error } = await db.rpc("chatb2k_get_runtime_secret", { p_name: "TELEGRAM_MASTER_WEBHOOK_SECRET" });
    if (!error && typeof data === "string" && data.length >= 16) WEBHOOK_SECRET = data;
  }
  if (!PUBLISH_DISPATCH_SECRET) {
    const { data, error } = await db.rpc("chatb2k_get_runtime_secret", { p_name: "BUFFER_PUBLISH_DISPATCH_SECRET" });
    if (!error && typeof data === "string" && data.length >= 32) PUBLISH_DISPATCH_SECRET = data;
  }
}
const CORS_HEADERS = {
  "access-control-allow-origin": "https://chatb2k.resofit.fit",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "content-type": "application/json", "cache-control": "no-store" } });

function constantTimeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
async function telegram(method: string, payload: Record<string, unknown>, token = MASTER_TOKEN) {
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN_NOT_CONFIGURED");
  const r = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data?.ok !== true) throw new Error("TELEGRAM_" + method.toUpperCase() + "_FAILED");
  return data.result;
}


const RESOFIT_SALES_OFFERS = [
  { sku: "res-dig-reset", title: "7-Day Meal & Workout Reset", price: "₦1,000" },
  { sku: "RF-SKU-013", title: "90-Day Metabolic Transformation", price: "₦9,999" },
  { sku: "RF-COACH-NUTRI-01M", title: "Nutrition Coaching — 1 Month", price: "₦4,000" },
] as const;
function salesOfferKeyboard(offers: readonly (typeof RESOFIT_SALES_OFFERS)[number][] = RESOFIT_SALES_OFFERS) {
  return { inline_keyboard: offers.map((offer) => [{
    text: offer.title + " · " + offer.price,
    url: "https://chatb2k.resofit.fit/paystack?sku=" + encodeURIComponent(offer.sku),
  }]) };
}
function requestedSalesOffer(messageText: string) {
  const requested = messageText.trim().split(/\s+/)[1]?.trim().toLowerCase();
  if (!requested) return null;
  return RESOFIT_SALES_OFFERS.find((offer) => offer.sku.toLowerCase() === requested) ?? null;
}
function salesMenuText(offer?: typeof RESOFIT_SALES_OFFERS[number] | null) {
  if (offer) return "Continue securely with " + offer.title + " (" + offer.price + "). The checkout loads the current published catalog price. Payment is confirmed only after Paystack verifies it.";
  return "Choose a ResoFit offer to continue to secure Paystack checkout. Prices are read from the published catalog at checkout; payment is not complete until Paystack confirms it.";
}

async function callAssistant(message: string, conversationId: string, history: Array<{role:string;content:string}> = []): Promise<string> {
  const token = Deno.env.get("CHATB2K_INTERNAL_TOKEN") ?? "";
  if (!token) throw new Error("CHATB2K_INTERNAL_TOKEN_NOT_CONFIGURED");
  const response = await fetch(SUPABASE_URL + "/functions/v1/chatb2k-live-assistant", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-chatb2k-internal-token": token,
    },
    body: JSON.stringify({
      message: message.slice(0, 2000),
      channel: "telegram",
      conversation_id: conversationId,
      history,
      persona: "coach-b2k",
    }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok || typeof data?.reply !== "string" || !data.reply.trim()) {
    throw new Error("CHATB2K_ASSISTANT_REQUEST_FAILED");
  }
  return data.reply.trim().slice(0, 3800);
}


async function verifyTelegramInitData(initData: string, botToken: string): Promise<{ user: { id: number; username?: string }; authDate: number }> {
  if (!initData || initData.length > 8192) throw new Error("Open this page inside the ChatB2K Telegram bot.");
  const params = new URLSearchParams(initData);
  const suppliedHash = params.get("hash") ?? "";
  const authDate = Number(params.get("auth_date") ?? 0);
  const userRaw = params.get("user");
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash) || !Number.isSafeInteger(authDate) || !userRaw) {
    throw new Error("Telegram identity data is incomplete. Reopen the dashboard from Telegram.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 60 || now - authDate > 900) throw new Error("Telegram session expired. Reopen the dashboard from ChatB2K.");
  // Telegram WebApp HMAC: secret_key = HMAC_SHA256(key=bot_token, data="WebAppData").
  const botTokenKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const secret = new Uint8Array(await crypto.subtle.sign("HMAC", botTokenKey, new TextEncoder().encode("WebAppData")));
  const hmacKey = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const check = [...params.entries()].filter(([k]) => k !== "hash").sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k + "=" + v).join("\n");
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(check)));
  const calculated = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  if (!constantTimeEqual(calculated, suppliedHash.toLowerCase())) throw new Error("Telegram identity could not be verified.");
  let user: { id: number; username?: string };
  try { user = JSON.parse(userRaw); } catch { throw new Error("Telegram identity payload is invalid."); }
  if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("Telegram user identity is invalid.");
  return { user, authDate };
}


async function authenticatedUser(req: Request): Promise<{ id: string; email?: string } | null> {
  if (!db) return null;
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token || token.length > 8192) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return { id: data.user.id, email: data.user.email ?? undefined };
}

async function handleNoCappnTelegramLink(req: Request) {
  if (!db || !MASTER_TOKEN) return json({ ok: false, error: "APPROVAL_SERVICE_NOT_CONFIGURED" }, 503);
  const actor = await authenticatedUser(req);
  if (!actor) return json({ ok: false, error: "AUTHENTICATION_REQUIRED" }, 401);
  const body = await req.json().catch(() => null);
  const initData = typeof body?.initData === "string" ? body.initData : "";
  try {
    const { user: tgUser } = await verifyTelegramInitData(initData, MASTER_TOKEN);
    const { data: memberships, error: membershipError } = await db.from("no_cappn_agency_memberships")
      .select("agency_id").eq("user_id", actor.id).eq("status", "active").in("role", ["owner", "admin"]).limit(50);
    if (membershipError) throw new Error("AGENCY_MEMBERSHIP_LOOKUP_FAILED");
    if (!memberships?.length) return json({ ok: false, error: "ACTIVE_AGENCY_OWNER_OR_ADMIN_REQUIRED" }, 403);
    const { data: existing, error: existingError } = await db.from("no_cappn_telegram_identities")
      .select("user_id").eq("telegram_user_id", tgUser.id).maybeSingle();
    if (existingError) throw new Error("TELEGRAM_IDENTITY_LOOKUP_FAILED");
    if (existing && existing.user_id !== actor.id) return json({ ok: false, error: "TELEGRAM_ACCOUNT_ALREADY_LINKED" }, 409);
    const { error: linkError } = await db.from("no_cappn_telegram_identities").upsert({
      user_id: actor.id,
      telegram_user_id: tgUser.id,
      telegram_username: tgUser.username ?? null,
      linked_at: new Date().toISOString(),
      last_verified_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (linkError) throw new Error("TELEGRAM_IDENTITY_LINK_FAILED");
    return json({ ok: true, linked: true, telegram_user_id: tgUser.id, agencies: memberships.length });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "TELEGRAM_IDENTITY_LINK_FAILED" }, 400);
  }
}

async function handleNoCappnApprovalRequest(req: Request) {
  if (!db || !MASTER_TOKEN) return json({ ok: false, error: "APPROVAL_SERVICE_NOT_CONFIGURED" }, 503);
  const actor = await authenticatedUser(req);
  if (!actor) return json({ ok: false, error: "AUTHENTICATION_REQUIRED" }, 401);
  const body = await req.json().catch(() => null);
  const assetId = typeof body?.assetId === "string" ? body.assetId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
    return json({ ok: false, error: "VALID_ASSET_ID_REQUIRED" }, 400);
  }
  const { data: link, error: linkError } = await db.from("no_cappn_telegram_identities")
    .select("telegram_user_id").eq("user_id", actor.id).maybeSingle();
  if (linkError) return json({ ok: false, error: "TELEGRAM_IDENTITY_LOOKUP_FAILED" }, 500);
  if (!link) return json({ ok: false, error: "LINK_TELEGRAM_IDENTITY_FIRST" }, 409);
  const { data: campaignAsset, error: campaignAssetError } = await db.from("no_cappn_campaign_assets")
    .select("id, agency_id, campaign_id, asset_id, highlight_id, approval_status").eq("id", assetId).maybeSingle();
  if (campaignAssetError || !campaignAsset) return json({ ok: false, error: "CAMPAIGN_ASSET_NOT_FOUND" }, 404);
  const { data: membership, error: membershipError } = await db.from("no_cappn_agency_memberships")
    .select("role").eq("agency_id", campaignAsset.agency_id).eq("user_id", actor.id)
    .eq("status", "active").in("role", ["owner", "admin"]).maybeSingle();
  if (membershipError) return json({ ok: false, error: "AGENCY_AUTHORIZATION_LOOKUP_FAILED" }, 500);
  if (!membership) return json({ ok: false, error: "AGENCY_OWNER_OR_ADMIN_REQUIRED" }, 403);
  const { data: campaign, error: campaignError } = await db.from("no_cappn_campaigns")
    .select("id,host_mapping_id").eq("id", campaignAsset.campaign_id).eq("agency_id", campaignAsset.agency_id).maybeSingle();
  if (campaignError || !campaign) return json({ ok: false, error: "CAMPAIGN_AGENCY_MISMATCH" }, 409);
  if (campaignAsset.approval_status !== "pending_review") return json({ ok: false, error: "ASSET_NOT_PENDING_REVIEW" }, 409);
  const [{ data: hostMapping, error: hostMappingError }, { data: agencyRights, error: agencyRightsError }] = await Promise.all([
    db.from("no_cappn_agency_hosts").select("id,source_id,status")
      .eq("id", campaign.host_mapping_id).eq("agency_id", campaignAsset.agency_id).eq("status", "verified").maybeSingle(),
    db.from("no_cappn_agency_asset_archive_links").select("id")
      .eq("agency_id", campaignAsset.agency_id).eq("host_mapping_id", campaign.host_mapping_id)
      .eq("content_asset_id", campaignAsset.asset_id).eq("rights_review_status", "approved")
      .eq("publishing_blocked", false).maybeSingle(),
  ]);
  if (hostMappingError || agencyRightsError) return json({ ok: false, error: "AGENCY_RIGHTS_LOOKUP_FAILED" }, 500);
  if (!hostMapping || !agencyRights) return json({ ok: false, error: "NO_CAPPN_AGENCY_ASSET_RIGHTS_CLEARANCE_REQUIRED" }, 409);
  const { data: source, error: sourceError } = await db.from("bigo_sources")
    .select("bigo_id,active,capture_enabled").eq("id", hostMapping.source_id).maybeSingle();
  if (sourceError || !source?.active || !source?.capture_enabled)
    return json({ ok: false, error: "VERIFIED_ACTIVE_AGENCY_HOST_REQUIRED" }, 409);
  const { data: rights, error: rightsError } = await db.from("content_asset_registry")
    .select("rights_status, commercial_status, qa_status, origin_review_status, publish_blockers")
    .eq("id", campaignAsset.asset_id).maybeSingle();
  if (rightsError || !rights) return json({ ok: false, error: "ASSET_RIGHTS_RECORD_NOT_FOUND" }, 409);
  const noBlockers = Array.isArray(rights.publish_blockers) && rights.publish_blockers.length === 0;
  if (rights.rights_status !== "verified" || rights.commercial_status !== "authorized" ||
      rights.qa_status !== "approved" || rights.origin_review_status !== "approved" || !noBlockers) {
    return json({ ok: false, error: "ASSET_RIGHTS_OR_QA_GATE_NOT_PASSED" }, 409);
  }
  const { data: highlight, error: highlightError } = await db.from("resofit_live_highlights")
    .select("title, caption, imagekit_url, original_url, content_asset_id, host_id").eq("id", campaignAsset.highlight_id).maybeSingle();
  if (highlightError || !highlight || highlight.content_asset_id !== campaignAsset.asset_id || highlight.host_id !== source.bigo_id)
    return json({ ok: false, error: "HIGHLIGHT_ASSET_OR_HOST_MISMATCH" }, 409);
  const preview = typeof highlight.imagekit_url === "string" && highlight.imagekit_url.startsWith("https://")
    ? highlight.imagekit_url
    : typeof highlight.original_url === "string" && highlight.original_url.startsWith("https://")
      ? highlight.original_url : "";
  if (!preview) return json({ ok: false, error: "HTTPS_PREVIEW_REQUIRED" }, 409);

  const tokenBytes = crypto.getRandomValues(new Uint8Array(24));
  const token = btoa(String.fromCharCode(...tokenBytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  const chatId = Number(link.telegram_user_id);
  const nowIso = new Date().toISOString();
  const { error: expiryCleanupError } = await db.from("no_cappn_telegram_approval_requests")
    .update({ status: "expired" })
    .eq("asset_id", campaignAsset.id)
    .eq("telegram_user_id", chatId)
    .eq("status", "pending")
    .lte("expires_at", nowIso);
  if (expiryCleanupError) return json({ ok: false, error: "EXPIRED_APPROVAL_CLEANUP_FAILED" }, 500);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const { data: requestRow, error: requestError } = await db.from("no_cappn_telegram_approval_requests").insert({
    asset_id: campaignAsset.id,
    agency_id: campaignAsset.agency_id,
    telegram_user_id: chatId,
    chat_id: chatId,
    callback_token_hash: tokenHash,
    status: "pending",
    expires_at: expiresAt
  }).select("id").single();
  if (requestError || !requestRow) {
    if (String(requestError?.code) === "23505") return json({ ok: false, error: "APPROVAL_ALREADY_PENDING" }, 409);
    return json({ ok: false, error: "APPROVAL_REQUEST_CREATE_FAILED" }, 500);
  }
  const title = typeof highlight.title === "string" && highlight.title.trim() ? highlight.title.trim().slice(0, 180) : "BIGO highlight";
  const caption = typeof highlight.caption === "string" ? highlight.caption.trim().slice(0, 600) : "";
  try {
    const message = await telegram("sendMessage", {
      chat_id: chatId,
      text: "No Cappn review request\n" + title + (caption ? "\n" + caption : "") + "\nPreview: " + preview +
        "\n\nApprove only if this asset is suitable for your agency campaign. Approval does not publish it.",
      reply_markup: { inline_keyboard: [[
        { text: "Approve", callback_data: "nca:" + token + ":approve" },
        { text: "Reject", callback_data: "nca:" + token + ":reject" }
      ]] },
      disable_web_page_preview: false
    });
    const messageId = Number(message?.message_id);
    if (!Number.isSafeInteger(messageId) || messageId <= 0) throw new Error("TELEGRAM_MESSAGE_ID_MISSING");
    const { error: messageWriteError } = await db.from("no_cappn_telegram_approval_requests")
      .update({ message_id: messageId }).eq("id", requestRow.id).eq("status", "pending");
    if (messageWriteError) {
      await telegram("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => null);
      throw new Error("APPROVAL_MESSAGE_BINDING_FAILED");
    }
    return json({ ok: true, requestId: requestRow.id, status: "pending", expiresAt });
  } catch {
    await db.from("no_cappn_telegram_approval_requests").update({ status: "delivery_failed" }).eq("id", requestRow.id);
    return json({ ok: false, error: "TELEGRAM_APPROVAL_DELIVERY_FAILED" }, 502);
  }
}

async function handleNoCappnApprovalCallback(callback: { id: string; data?: string; from?: { id?: number }; message?: { chat?: { id?: number }; message_id?: number } }, updateId: number) {
  const raw = typeof callback.data === "string" ? callback.data : "";
  const match = /^nca:([A-Za-z0-9_-]{32}):(approve|reject)$/.exec(raw);
  if (!match) return { ignored: "unknown_callback" };
  const token = match[1];
  const decision = match[2];
  const chatId = Number(callback.message?.chat?.id);
  const messageId = Number(callback.message?.message_id);
  const telegramUserId = Number(callback.from?.id);
  if (![chatId, messageId, telegramUserId, updateId].every(Number.isSafeInteger) ||
      chatId === 0 || messageId <= 0 || telegramUserId <= 0) {
    await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Invalid approval request.", show_alert: true });
    return { status: "invalid_callback" };
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  const { data, error } = await db!.rpc("resolve_no_cappn_telegram_approval", {
    p_callback_token_hash: tokenHash,
    p_telegram_user_id: telegramUserId,
    p_chat_id: chatId,
    p_message_id: messageId,
    p_decision: decision === "approve" ? "approved" : "rejected",
    p_update_id: updateId
  });
  if (error) throw new Error("APPROVAL_DECISION_WRITE_FAILED");
  const result = String(data ?? "unknown");
  if (result === "approved") {
    const { data: approvalRequest, error: approvalLookupError } = await db!.from("no_cappn_telegram_approval_requests")
      .select("id,status").eq("callback_token_hash", tokenHash).eq("status", "approved").maybeSingle();
    if (approvalLookupError || !approvalRequest?.id || !PUBLISH_DISPATCH_SECRET) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Approval recorded. Publishing could not be queued; contact support.", show_alert: true });
      return { status: "approved_publish_dispatch_unavailable" };
    }
    const dispatchResponse = await fetch("https://chatb2k.resofit.fit/api/buffer/publish", {
      method: "POST",
      headers: { "content-type": "application/json", "x-no-cappn-publish-secret": PUBLISH_DISPATCH_SECRET },
      body: JSON.stringify({ approval_request_id: approvalRequest.id }),
      signal: AbortSignal.timeout(60000),
    });
    const dispatch = await dispatchResponse.json().catch(() => null);
    if (!dispatchResponse.ok || !dispatch?.ok) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Approval recorded, but Buffer publishing could not be scheduled. Contact support.", show_alert: true });
      return { status: "approved_publish_failed" };
    }
    await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Approved and added to your Buffer publishing queue." });
    return { status: "approved_and_scheduled", platform: dispatch.platform, buffer_post_id: dispatch.buffer_post_id ?? null };
  }
  const answer = result === "rejected" ? "Rejection recorded."
    : result === "unauthorized" ? "This Telegram account is not authorized for this agency."
    : result === "expired" ? "This approval request has expired."
    : result === "already_resolved" ? "This item has already been reviewed."
    : result === "message_mismatch" ? "This approval button is not valid for this message."
    : result === "agency_rights_not_cleared" ? "This asset has not been cleared for No Cappn use."
    : "Approval request could not be validated.";
  await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: answer, show_alert: result !== "rejected" });
  return { status: result };
}

async function handleClientOnboardingRegister(req: Request) {
  if (!db || !MASTER_TOKEN) return json({ ok: false, error: "ONBOARDING_SERVICE_NOT_CONFIGURED" }, 503);
  const body = await req.json().catch(() => null);
  const clientName = typeof body?.clientName === "string" ? body.clientName.trim() : "";
  const niche = typeof body?.niche === "string" ? body.niche.trim() : "";
  const proposedBotUsername = typeof body?.proposedBotUsername === "string" ? body.proposedBotUsername.trim().replace(/^@/, "").toLowerCase() : "";
  const agencyId = typeof body?.agencyId === "string" ? body.agencyId.trim() : "";
  const initData = typeof body?.initData === "string" ? body.initData : "";
  if (clientName.length < 2 || clientName.length > 120 || niche.length < 2 || niche.length > 120 || !/^[a-z0-9_]{5,32}bot$/i.test(proposedBotUsername) || (agencyId && !/^[0-9a-f-]{36}$/i.test(agencyId))) {
    return json({ ok: false, error: "Enter a valid client name, business niche, and bot username ending in bot." }, 400);
  }
  try {
    const { user, authDate } = await verifyTelegramInitData(initData, MASTER_TOKEN);
    if (agencyId) {
      const actor = await authenticatedUser(req);
      if (!actor) return json({ ok: false, error: "Sign in to your No Cappn agency account before registering its recruitment bot." }, 401);
      const { data: membership, error: membershipError } = await db.from("no_cappn_agency_memberships")
        .select("role").eq("agency_id", agencyId).eq("user_id", actor.id)
        .eq("status", "active").in("role", ["owner", "admin"]).maybeSingle();
      if (membershipError || !membership) return json({ ok: false, error: "Active No Cappn agency owner or administrator permission is required." }, 403);
      const { data: agency, error: agencyError } = await db.from("no_cappn_agencies")
        .select("id").eq("id", agencyId).eq("status", "active").maybeSingle();
      if (agencyError || !agency) return json({ ok: false, error: "Active No Cappn agency not found." }, 404);
      const [{ data: existingIdentity, error: existingIdentityError }, { data: userIdentity, error: userIdentityError }] = await Promise.all([
        db.from("no_cappn_telegram_identities").select("user_id").eq("telegram_user_id", user.id).maybeSingle(),
        db.from("no_cappn_telegram_identities").select("telegram_user_id").eq("user_id", actor.id).maybeSingle()
      ]);
      if (existingIdentityError || userIdentityError) throw new Error("TELEGRAM_IDENTITY_LOOKUP_FAILED");
      if (existingIdentity && existingIdentity.user_id !== actor.id) return json({ ok: false, error: "This Telegram identity is already linked to another account." }, 409);
      if (userIdentity && Number(userIdentity.telegram_user_id) !== user.id) return json({ ok: false, error: "This agency account already has a different Telegram identity linked. Contact support before changing it." }, 409);
      const { error: identityWriteError } = await db.from("no_cappn_telegram_identities").upsert({
        user_id: actor.id, telegram_user_id: user.id, telegram_username: user.username ?? null,
        linked_at: new Date().toISOString(), last_verified_at: new Date().toISOString()
      }, { onConflict: "user_id" });
      if (identityWriteError) throw new Error("TELEGRAM_IDENTITY_LINK_FAILED");
    } else {
      const { data: admin, error: adminError } = await db.from("chatb2k_telegram_admins")
        .select("telegram_user_id, role_code, status").eq("telegram_user_id", user.id)
        .eq("status", "active").maybeSingle();
      if (adminError || !admin || admin.role_code !== "super_admin") {
        return json({ ok: false, error: "This Telegram account is not authorized to register managed client bots." }, 403);
      }
    }
    const manager = await telegram("getMe", {});
    const managerPermissionEnabled = manager?.can_manage_bots === true;
    let existingQuery = db.from("client_bot_provisioning_jobs")
      .select("id, status").eq("requested_by_telegram_id", user.id)
      .ilike("proposed_bot_username", proposedBotUsername).eq("status", "requested");
    existingQuery = agencyId ? existingQuery.eq("agency_id", agencyId) : existingQuery.is("agency_id", null);
    const { data: existing, error: existingError } = await existingQuery
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existingError) throw new Error("Could not check existing onboarding requests.");
    let requestId = existing?.id ?? null;
    if (!existing) {
      const { data: inserted, error: insertError } = await db.from("client_bot_provisioning_jobs").insert({
        idempotency_key: "telegram-client-request:" + crypto.randomUUID(),
        requested_by_telegram_id: user.id,
        agency_id: agencyId || null,
        client_name: clientName,
        niche,
        proposed_bot_username: proposedBotUsername,
        status: "requested",
        metadata: { source: "chatb2k_telegram_mini_app", agency_id: agencyId || null, requested_by_admin_telegram_id: user.id, requester_username: user.username ?? null, telegram_auth_date: authDate, manager_bot: "ChatB2K_bot", manager_permission_enabled_at_request: managerPermissionEnabled, manager_permission_checked_at: new Date().toISOString() },
      }).select("id").single();
      if (insertError || !inserted) {
        if (String(insertError?.code) === "23505") return json({ ok: false, error: "That bot username already has a pending onboarding request." }, 409);
        throw new Error("Client onboarding request could not be saved. Please retry.");
      }
      requestId = inserted.id;
    }
    const createUrl = new URL("https://t.me/newbot/ChatB2K_bot/" + proposedBotUsername);
    createUrl.searchParams.set("name", clientName);
    return json({ ok: true, requestId, status: existing?.status ?? "requested", telegramCreateUrl: createUrl.toString(), reused: Boolean(existing), managerPermissionEnabled });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Client onboarding failed." }, 400);
  }
}

async function handleManagedBot(update: Record<string, unknown>) {
  const managed = update.managed_bot as Record<string, unknown> | undefined;
  const bot = managed?.bot as Record<string, unknown> | undefined;
  const owner = managed?.user as Record<string, unknown> | undefined;
  if (!bot || !Number.isSafeInteger(Number(bot.id))) throw new Error("MANAGED_BOT_PAYLOAD_INVALID");
  const botId = Number(bot.id);
  const ownerId = Number(owner?.id ?? 0) || null;
  const username = typeof bot.username === "string" ? bot.username.replace(/^@/, "").toLowerCase() : null;
  let pendingRequest: { idempotency_key: string; client_name: string; niche: string | null; agency_id: string | null; requested_by_telegram_id: number } | null = null;
  if (ownerId && username) {
    const { data, error } = await db!.from("client_bot_provisioning_jobs")
      .select("idempotency_key, client_name, niche, agency_id, requested_by_telegram_id")
      .eq("proposed_bot_username", username)
      .eq("requested_by_telegram_id", ownerId)
      .eq("status", "requested")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error("PENDING_CLIENT_REQUEST_LOOKUP_FAILED");
    pendingRequest = data;
  }
  const jobIdempotencyKey = pendingRequest?.idempotency_key ?? "telegram-managed-bot:" + botId;
  const registeredClientName = pendingRequest?.client_name ?? String(bot.first_name ?? username ?? ("Telegram client " + botId)).slice(0, 120);
  const token = await telegram("getManagedBotToken", { user_id: botId });
  if (typeof token !== "string" || token.length < 20) throw new Error("MANAGED_BOT_TOKEN_NOT_RETURNED");
  const me = await telegram("getMe", {}, token);
  if (Number(me?.id) !== botId || (username && String(me?.username ?? "").toLowerCase() !== username.toLowerCase())) {
    throw new Error("MANAGED_BOT_IDENTITY_MISMATCH");
  }
  const secretName = "telegram_managed_bot_" + botId + "_token";
  const webhookSecretName = "telegram_managed_bot_" + botId + "_webhook_secret";
  const { data: existingToken, error: existingTokenError } = await db!.rpc("chatb2k_get_runtime_secret", { p_name: secretName });
  if (existingTokenError) throw new Error("EXISTING_CHILD_TOKEN_LOOKUP_FAILED");
  if (typeof existingToken === "string" && existingToken !== token) throw new Error("CHILD_TOKEN_ROTATION_REQUIRES_RECONCILIATION");
  let vaultSecretId: string | null = null;
  if (typeof existingToken !== "string") {
    const { data: secretId, error: vaultError } = await db!.rpc("chatb2k_store_runtime_secret", {
      p_name: secretName,
      p_secret: token,
      p_description: "Managed Telegram bot credential; bot_id=" + botId,
    });
    if (vaultError || !secretId) throw new Error("VAULT_SECRET_WRITE_FAILED");
    vaultSecretId = String(secretId);
  }
  const { data: existingWebhookSecret, error: existingWebhookSecretError } = await db!.rpc("chatb2k_get_runtime_secret", { p_name: webhookSecretName });
  if (existingWebhookSecretError) throw new Error("EXISTING_CHILD_WEBHOOK_SECRET_LOOKUP_FAILED");
  const childWebhookSecret = typeof existingWebhookSecret === "string"
    ? existingWebhookSecret
    : crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  if (typeof existingWebhookSecret !== "string") {
    const { data: webhookSecretId, error: webhookVaultError } = await db!.rpc("chatb2k_store_runtime_secret", {
      p_name: webhookSecretName,
      p_secret: childWebhookSecret,
      p_description: "Managed Telegram child webhook secret; bot_id=" + botId,
    });
    if (webhookVaultError || !webhookSecretId) throw new Error("CHILD_WEBHOOK_SECRET_WRITE_FAILED");
  }
  const { data: registryRow, error: registryError } = await db!.from("client_bot_registry").upsert({
    bot_id: botId,
    bot_username: username,
    agency_id: pendingRequest?.agency_id ?? null,
    client_name: registeredClientName,
    owner_telegram_id: ownerId,
    bot_token_secret_ref: secretName,
    webhook_secret_ref: webhookSecretName,
    lifecycle_status: "vault_stored",
    managed_by_master: true,
    metadata: { telegram_managed_bot: true, telegram_bot_id: botId, vault_secret_id: vaultSecretId, niche: pendingRequest?.niche ?? null, requested_by_admin_telegram_id: pendingRequest?.requested_by_telegram_id ?? null, owner_telegram_id: ownerId },
    updated_at: new Date().toISOString(),
    last_verified_at: new Date().toISOString(),
  }, { onConflict: "bot_id" }).select("id").single();
  if (registryError || !registryRow) throw new Error("CLIENT_REGISTRY_WRITE_FAILED");
  const jobTimestamp = new Date().toISOString();
  const jobWrite = pendingRequest
    ? await db!.from("client_bot_provisioning_jobs").update({
        managed_bot_id: botId,
        agency_id: pendingRequest.agency_id,
        status: "vault_stored",
        bot_registry_id: registryRow.id,
        requested_by_telegram_id: ownerId,
        metadata: { source: "telegram_managed_bot_update", agency_id: pendingRequest.agency_id, requested_by_admin_telegram_id: pendingRequest.requested_by_telegram_id, owner_telegram_id: ownerId, vault_secret_ref: secretName, niche: pendingRequest.niche },
        updated_at: jobTimestamp,
      }).eq("idempotency_key", jobIdempotencyKey)
    : await db!.from("client_bot_provisioning_jobs").upsert({
        idempotency_key: jobIdempotencyKey,
        requested_by_telegram_id: ownerId,
        client_name: registeredClientName,
        proposed_bot_username: username,
        managed_bot_id: botId,
        status: "vault_stored",
        bot_registry_id: registryRow.id,
        metadata: { source: "telegram_managed_bot_update", owner_telegram_id: ownerId, vault_secret_ref: secretName },
        updated_at: jobTimestamp,
      }, { onConflict: "idempotency_key" });
  if (jobWrite.error) throw new Error("PROVISIONING_JOB_WRITE_FAILED");
  try {
    const childWebhookUrl = SUPABASE_URL + "/functions/v1/telegram-master-webhook?managed_bot_id=" + botId;
    await telegram("setWebhook", {
      url: childWebhookUrl,
      secret_token: childWebhookSecret,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
      max_connections: 20
    }, token);
    const webhookRegisteredAt = new Date().toISOString();
    const { error: registryWebhookError } = await db!.from("client_bot_registry").update({
      lifecycle_status: "webhook_registered", updated_at: webhookRegisteredAt
    }).eq("bot_id", botId);
    const { error: jobWebhookError } = await db!.from("client_bot_provisioning_jobs").update({
      status: "webhook_registered", updated_at: webhookRegisteredAt
    }).eq("idempotency_key", jobIdempotencyKey);
    if (registryWebhookError || jobWebhookError) throw new Error("CHILD_WEBHOOK_STATE_WRITE_FAILED");
    const childWebhookInfo = await telegram("getWebhookInfo", {}, token);
    if (String(childWebhookInfo?.url ?? "") !== childWebhookUrl) {
      throw new Error("CHILD_WEBHOOK_VERIFICATION_FAILED");
    }
    const configuredAt = new Date().toISOString();
    const { error: registryConfiguredError } = await db!.from("client_bot_registry").update({
      lifecycle_status: "configured", updated_at: configuredAt
    }).eq("bot_id", botId);
    const { error: jobConfiguredError } = await db!.from("client_bot_provisioning_jobs").update({
      status: "configured", updated_at: configuredAt
    }).eq("idempotency_key", jobIdempotencyKey);
    if (registryConfiguredError || jobConfiguredError) throw new Error("CHILD_CONFIGURED_STATE_WRITE_FAILED");
    const now = new Date().toISOString();
    const { error: registryActivationError } = await db!.from("client_bot_registry").update({
      lifecycle_status: "active",
      webhook_secret_ref: webhookSecretName,
      last_verified_at: now,
      updated_at: now
    }).eq("bot_id", botId);
    if (registryActivationError) throw new Error("CHILD_REGISTRY_ACTIVATION_FAILED");
    const { error: jobActivationError } = await db!.from("client_bot_provisioning_jobs").update({
      status: "active",
      completed_at: now,
      updated_at: now,
      error_code: null
    }).eq("idempotency_key", jobIdempotencyKey);
    if (jobActivationError) throw new Error("CHILD_JOB_ACTIVATION_FAILED");
  } catch (provisionError) {
    const safeCode = String(provisionError).replace(/[^A-Z0-9_]/gi, "_").slice(0, 120);
    const now = new Date().toISOString();
    await db!.from("client_bot_registry").update({ lifecycle_status: "error", updated_at: now }).eq("bot_id", botId);
    await db!.from("client_bot_provisioning_jobs").update({ status: "failed", error_code: safeCode, updated_at: now }).eq("idempotency_key", jobIdempotencyKey);
    throw new Error(safeCode);
  }
  if (ownerId) {
    await telegram("sendMessage", {
      chat_id: ownerId,
      text: "Your managed bot has been securely registered, its webhook verified, and it is now active.",
    }).catch(() => null);
  }
  return { bot_id: botId, username, registry_id: registryRow.id, status: "active" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS_HEADERS });
  await resolveMasterSecretsFromVault();
  const url = new URL(req.url);
  if (url.pathname.endsWith("/client-onboarding/enable-manager")) {
    if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
    const supplied = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (!WEBHOOK_SECRET || !constantTimeEqual(supplied, WEBHOOK_SECRET)) {
      return json({ ok: false, error: "UNAUTHORIZED_ADMIN_ACTION" }, 401);
    }
    try {
      const changed = await telegram("setMySettings", { can_manage_bots: true, can_communicate_with_bots: true, callback_query_mode: "default" });
      if (changed !== true) return json({ ok: false, error: "TELEGRAM_SETTINGS_UPDATE_FAILED" }, 502);
      const me = await telegram("getMe", {});
      const enabled = me?.can_manage_bots === true;
      return json({
        ok: enabled,
        service: "managed-client-onboarding",
        master_bot_username: me?.username ?? "ChatB2K_bot",
        managed_bot_creation_enabled: enabled,
        updated_via: "telegram_bot_api_setMySettings",
        settings_applied: { can_manage_bots: true, can_communicate_with_bots: true, callback_query_mode: "default" },
        checked_at: new Date().toISOString(),
      }, enabled ? 200 : 502);
    } catch {
      return json({ ok: false, error: "TELEGRAM_SETTINGS_UPDATE_FAILED" }, 502);
    }
  }
  if (url.pathname.endsWith("/client-onboarding/health") && req.method === "GET") {
    if (!db || !MASTER_TOKEN || !WEBHOOK_SECRET) return json({ ok: false, service: "managed-client-onboarding", state: "configuration_incomplete" }, 503);
    try {
      const [me, info] = await Promise.all([telegram("getMe", {}), telegram("getWebhookInfo", {})]);
      return json({
        ok: true,
        service: "managed-client-onboarding",
        master_bot_username: typeof me?.username === "string" ? me.username : null,
        managed_bot_creation_enabled: typeof me?.can_manage_bots === "boolean" ? me.can_manage_bots : null,
        managed_bot_permission_field_present: Object.prototype.hasOwnProperty.call(me ?? {}, "can_manage_bots"),
        managed_bot_permission_state: me?.can_manage_bots === true ? "enabled" : me?.can_manage_bots === false ? "disabled" : "not_reported",
        webhook_registered: String(info?.url ?? "") === SUPABASE_URL + "/functions/v1/telegram-master-webhook",
        message_updates_enabled: Array.isArray(info?.allowed_updates) && info.allowed_updates.includes("message"),
        callback_query_updates_enabled: Array.isArray(info?.allowed_updates) && info.allowed_updates.includes("callback_query"),
        managed_bot_updates_enabled: Array.isArray(info?.allowed_updates) && info.allowed_updates.includes("managed_bot"),
        pending_update_count: Number(info?.pending_update_count ?? 0),
        checked_at: new Date().toISOString()
      });
    } catch {
      return json({ ok: false, service: "managed-client-onboarding", state: "telegram_api_check_failed" }, 502);
    }
  }
  if (url.pathname.endsWith("/client-approval/link")) {
    if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
    return await handleNoCappnTelegramLink(req);
  }
  if (url.pathname.endsWith("/client-approval/request")) {
    if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
    return await handleNoCappnApprovalRequest(req);
  }
  if (url.pathname.endsWith("/client-onboarding/register")) {
    if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
    return await handleClientOnboardingRegister(req);
  }

  if (url.pathname.endsWith("/internal/status") && req.method === "POST") {
    const supplied = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (!WEBHOOK_SECRET || !constantTimeEqual(supplied, WEBHOOK_SECRET)) {
      return json({ ok: false, error: "UNAUTHORIZED" }, 401);
    }
    if (!MASTER_TOKEN) return json({ ok: false, error: "MASTER_BOT_TOKEN_NOT_CONFIGURED" }, 503);
    try {
      const [me, info] = await Promise.all([
        telegram("getMe", {}),
        telegram("getWebhookInfo", {}),
      ]);
      return json({
        ok: true,
        master_bot: { id: me.id, username: me.username, can_manage_bots: me.can_manage_bots === true },
        webhook: {
          url: info.url ?? "",
          pending_update_count: info.pending_update_count ?? 0,
          has_custom_certificate: info.has_custom_certificate ?? false,
          last_error_date: info.last_error_date ?? null,
          last_error_message: info.last_error_message ?? null,
          max_connections: info.max_connections ?? null,
          allowed_updates: info.allowed_updates ?? [],
        },
      });
    } catch {
      return json({ ok: false, error: "MASTER_BOT_API_CHECK_FAILED" }, 502);
    }
  }
  if (url.pathname.endsWith("/admin/register") && req.method === "POST") {
    const auth = req.headers.get("authorization") ?? "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!MASTER_TOKEN || !constantTimeEqual(supplied, MASTER_TOKEN)) return json({ ok: false, error: "UNAUTHORIZED" }, 401);
    if (!WEBHOOK_SECRET || !db) return json({ ok: false, error: "MASTER_WEBHOOK_NOT_CONFIGURED" }, 503);
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(WEBHOOK_SECRET)) return json({ ok: false, error: "WEBHOOK_SECRET_FORMAT_INVALID" }, 500);
    const webhookUrl = SUPABASE_URL + "/functions/v1/telegram-master-webhook";
    try {
      const result = await telegram("setWebhook", {
        url: webhookUrl,
        secret_token: WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query", "managed_bot"],
        drop_pending_updates: false,
        max_connections: 40
      });
      const info = await telegram("getWebhookInfo", {});
      return json({ ok: true, registered: result === true, webhook_url: webhookUrl, allowed_updates: info?.allowed_updates ?? [], pending_update_count: info?.pending_update_count ?? null, has_custom_certificate: info?.has_custom_certificate ?? false, last_error_date: info?.last_error_date ?? null, last_error_message: info?.last_error_message ?? null });
    } catch (_error) {
      return json({ ok: false, error: "TELEGRAM_WEBHOOK_REGISTRATION_FAILED" }, 502);
    }
  }
  if (url.pathname.endsWith("/admin/status") && req.method === "GET") {
    const auth = req.headers.get("authorization") ?? "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!MASTER_TOKEN || !constantTimeEqual(supplied, MASTER_TOKEN)) return json({ ok: false, error: "UNAUTHORIZED" }, 401);
    try {
      const info = await telegram("getWebhookInfo", {});
      return json({ ok: true, webhook_url: info?.url ?? "", has_custom_certificate: info?.has_custom_certificate ?? false, pending_update_count: info?.pending_update_count ?? null, allowed_updates: info?.allowed_updates ?? [], last_error_date: info?.last_error_date ?? null, last_error_message: info?.last_error_message ?? null });
    } catch (_error) {
      return json({ ok: false, error: "TELEGRAM_WEBHOOK_STATUS_FAILED" }, 502);
    }
  }
  if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
  if (!db) return json({ ok: false, error: "DATABASE_NOT_CONFIGURED" }, 503);
  const childBotIdParam = url.searchParams.get("managed_bot_id");
  if (childBotIdParam !== null) {
    if (!/^[0-9]{1,20}$/.test(childBotIdParam)) return json({ ok: false, error: "INVALID_MANAGED_BOT_ID" }, 400);
    const childBotId = Number(childBotIdParam);
    const { data: child, error: childLookupError } = await db.from("client_bot_registry")
      .select("id, bot_id, agency_id, owner_telegram_id, bot_username, managed_by_master, bot_token_secret_ref, webhook_secret_ref, lifecycle_status")
      .eq("bot_id", childBotId).eq("managed_by_master", true).maybeSingle();
    if (childLookupError || !child || !["active","suspended"].includes(String(child.lifecycle_status)) || !child.bot_token_secret_ref || !child.webhook_secret_ref) {
      return json({ ok: false, error: "MANAGED_BOT_NOT_ACTIVE" }, 404);
    }
    const [{ data: childToken, error: childTokenError }, { data: childSecret, error: childSecretError }] = await Promise.all([
      db.rpc("chatb2k_get_runtime_secret", { p_name: child.bot_token_secret_ref }),
      db.rpc("chatb2k_get_runtime_secret", { p_name: child.webhook_secret_ref })
    ]);
    if (childTokenError || childSecretError || typeof childToken !== "string" || typeof childSecret !== "string") {
      return json({ ok: false, error: "MANAGED_BOT_CREDENTIAL_LOOKUP_FAILED" }, 503);
    }
    const childReceived = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (!constantTimeEqual(childReceived, childSecret)) return json({ ok: false, error: "INVALID_CHILD_WEBHOOK_SECRET" }, 401);
    const childUpdate = await req.json().catch(() => null);
    if (!childUpdate || !Number.isSafeInteger(Number(childUpdate.update_id))) return json({ ok: false, error: "INVALID_TELEGRAM_UPDATE" }, 400);
    const childUpdateId = Number(childUpdate.update_id);
    const childUpdateType = childUpdate.callback_query ? "callback_query" : childUpdate.message ? "message" : "other";
    const { error: childInsertError } = await db.from("telegram_child_webhook_updates").insert({
      bot_id: childBotId, update_id: childUpdateId, update_type: childUpdateType,
      payload: childUpdate, processing_status: "received"
    });
    if (childInsertError) {
      if (String(childInsertError.code) === "23505") return json({ ok: true, duplicate: true });
      return json({ ok: false, error: "CHILD_UPDATE_LEDGER_WRITE_FAILED" }, 500);
    }
    try {
      let childResult: unknown = null;
      if (childUpdate.message?.from?.is_bot === true) {
        childResult = { ignored: "bot_sender" };
      } else if (childUpdate.message?.chat?.id && typeof childUpdate.message?.text === "string") {
        const chatId = Number(childUpdate.message.chat.id);
        const messageText = String(childUpdate.message.text).trim();
        const command = messageText.split(/\\s+/)[0].split("@")[0];
        const conversationKey = "child:" + childBotId + ":" + chatId;
        const { data: conversation, error: conversationError } = await db.from("telegram_managed_bot_conversations")
          .upsert({ bot_id: childBotId, chat_id: chatId, conversation_key: conversationKey, last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "bot_id,chat_id" })
          .select("id").single();
        if (conversationError || !conversation?.id) throw new Error("TELEGRAM_CONVERSATION_PERSISTENCE_FAILED");
        const inboundWrite = await db.from("telegram_managed_bot_messages").insert({
          conversation_id: conversation.id, bot_id: childBotId, chat_id: chatId,
          telegram_update_id: childUpdateId, telegram_message_id: Number(childUpdate.message.message_id) || null,
          direction: "inbound", delivery_status: "received", body: messageText
        });
        if (inboundWrite.error) throw new Error("TELEGRAM_INBOUND_MESSAGE_PERSISTENCE_FAILED");
        const senderId = Number(childUpdate.message.from?.id);
        const { data: admin } = await db.from("chatb2k_telegram_admins").select("role_code")
          .eq("telegram_user_id", senderId).eq("status", "active").maybeSingle();
        const isAdmin = !!admin && ["super_admin","admin"].includes(String(admin.role_code));
        const isPaused = child.lifecycle_status === "suspended";
        let replyText = "";
        let replyMarkup: Record<string, unknown> | undefined;
        if (isPaused && !["/resume","/status","/help","/start"].includes(command)) {
          replyText = "This managed bot is paused. An authorized administrator can restore service with /resume.";
        } else if (command === "/connect") {
          if (!child.agency_id || !child.managed_by_master || !["group","supergroup"].includes(String(childUpdate.message.chat?.type))) {
            replyText = "This bot is not configured for a No Cappn recruitment group. Add it to the client’s group and retry there.";
          } else {
            const { data: identity, error: identityError } = await db.from("no_cappn_telegram_identities")
              .select("user_id").eq("telegram_user_id", senderId).maybeSingle();
            const { data: membership, error: membershipError } = identity?.user_id
              ? await db.from("no_cappn_agency_memberships").select("role").eq("agency_id", child.agency_id)
                  .eq("user_id", identity.user_id).eq("status", "active").in("role", ["owner","admin"]).maybeSingle()
              : { data: null, error: null };
            const [botMember, senderMember] = await Promise.all([
              telegram("getChatMember", { chat_id: chatId, user_id: childBotId }, childToken),
              telegram("getChatMember", { chat_id: chatId, user_id: senderId }, childToken)
            ]);
            const botIsAdmin = ["administrator","creator"].includes(String(botMember?.status));
            const senderIsAdmin = ["administrator","creator"].includes(String(senderMember?.status));
            if (identityError || membershipError || !identity?.user_id || !membership || !senderIsAdmin || !botIsAdmin) {
              replyText = "Connection not approved. The command must be sent by a linked No Cappn agency owner/admin, and this bot must be an administrator in the group.";
            } else {
              const { data: existingDestination, error: destinationLookupError } = await db.from("social_destinations")
                .select("id,auth_secret_ref,metadata").eq("provider", "telegram").eq("platform", "telegram")
                .eq("external_channel_id", String(chatId)).maybeSingle();
              if (destinationLookupError) throw new Error("TELEGRAM_DESTINATION_LOOKUP_FAILED");
              if (existingDestination && (
                existingDestination.auth_secret_ref !== child.bot_token_secret_ref ||
                existingDestination.metadata?.managed_bot_registry_id !== child.id
              )) {
                replyText = "This Telegram group is already registered to another bot or integration. No changes were made.";
              } else {
                const now = new Date().toISOString();
                const { data: destination, error: destinationWriteError } = await db.from("social_destinations").upsert({
                  provider: "telegram", platform: "telegram", external_channel_id: String(chatId),
                  display_name: String(childUpdate.message.chat?.title || "No Cappn recruitment group"),
                  active: true, auth_secret_ref: child.bot_token_secret_ref,
                  capabilities: { image: true, video: true, text: true },
                  metadata: { verification_state: "verified", agency_id: child.agency_id, managed_bot_registry_id: child.id,
                    bot_username: child.bot_username, chat_type: childUpdate.message.chat?.type, verification_method: "telegram_getChatMember" },
                  last_verified_at: now, updated_at: now
                }, { onConflict: "provider,platform,external_channel_id" }).select("id").single();
                if (destinationWriteError || !destination) throw new Error("TELEGRAM_DESTINATION_REGISTER_FAILED");
                const { error: mappingWriteError } = await db.from("no_cappn_telegram_destinations").upsert({
                  agency_id: child.agency_id, social_destination_id: destination.id, managed_bot_registry_id: child.id,
                  owner_user_id: identity.user_id, telegram_chat_id: chatId, status: "active",
                  verified_at: now, verified_by_user_id: identity.user_id,
                  metadata: { verified_by_telegram_id: senderId, group_title: childUpdate.message.chat?.title ?? null }
                }, { onConflict: "agency_id,social_destination_id,telegram_chat_id" });
                if (mappingWriteError) throw new Error("NO_CAPPN_TELEGRAM_MAPPING_WRITE_FAILED");
                replyText = "No Cappn recruitment group connected. This group is now an agency-scoped Telegram destination for approved campaign content.";
              }
            }
          }
        } else if (command === "/start" || command === "/help") {
          await telegram("setMyCommands", { commands: [
            { command: "start", description: "Start Coach B2K" },
            { command: "help", description: "Show available commands" },
            { command: "connect", description: "Connect this group to the No Cappn agency" },
            { command: "buy", description: "Buy ResoFit digital plans and coaching" },
            { command: "status", description: "Bot production status" },
            { command: "revenue", description: "Verified payment summary" },
            { command: "funnels", description: "Live funnel-stage summary" },
            { command: "hero", description: "Top published catalog products" },
            { command: "reset", description: "Reset this chat's context (admin)" },
            { command: "sync", description: "Read-only ecosystem sync audit" },
            { command: "pause", description: "Pause this bot (admin)" },
            { command: "resume", description: "Resume this bot (admin)" }
          ] }, childToken);
          replyText = "Welcome to ResoFlex Command, powered by ChatB2K and Coach B2K.\n\nSend a message to speak with Coach B2K.\n\nAdmin commands: /status, /revenue, /funnels, /hero, /reset, /sync, /pause, /resume.";
        } else if (command === "/status") {
          if (!isAdmin) {
            replyText = "This command is restricted to authorized administrators.";
          } else {
            const { data: registry, error: registryError } = await db.from("client_bot_registry")
              .select("client_name,bot_username,lifecycle_status,last_verified_at,destination_id")
              .eq("bot_id", childBotId).maybeSingle();
            if (registryError || !registry) throw new Error("BOT_STATUS_LOOKUP_FAILED");
            const [{ count: conversationCount, error: conversationCountError }, { count: messageCount, error: messageCountError }, { data: provisioning, error: provisioningError }] = await Promise.all([
              db.from("telegram_managed_bot_conversations").select("id", {count:"exact",head:true}).eq("bot_id", childBotId),
              db.from("telegram_managed_bot_messages").select("id", {count:"exact",head:true}).eq("bot_id", childBotId),
              db.from("client_bot_provisioning_jobs").select("id,status,metadata").eq("managed_bot_id", childBotId).order("created_at", {ascending:false}).limit(1).maybeSingle()
            ]);
            if (conversationCountError || messageCountError || provisioningError) throw new Error("BOT_STATUS_COUNTS_FAILED");
            replyText = "ResoFlex Command production status\nBot: @" + String(registry.bot_username) +
              "\nLifecycle: " + String(registry.lifecycle_status) +
              "\nConversations: " + String(conversationCount ?? 0) +
              "\nStored messages: " + String(messageCount ?? 0) +
              "\nProvisioning record: " + String(provisioning?.status ?? "not recorded") +
              "\nDirect-chat replies: delivered to the originating Telegram chat" +
              "\nPublishing destination: " + (registry.destination_id ? "linked in social_destinations" : "not linked (separate from direct chat and operational alerts)") +
              "\nLast registry verification: " + String(registry.last_verified_at ?? "not recorded");
          }
        } else if (command === "/pause" || command === "/resume") {
          if (!isAdmin) {
            replyText = "This command is restricted to authorized administrators.";
          } else {
            const targetStatus = command === "/pause" ? "suspended" : "active";
            const expectedStatus = command === "/pause" ? "active" : "suspended";
            const action = command === "/pause" ? "pause" : "resume";
            const { data: changed, error: changeError } = await db.from("client_bot_registry")
              .update({ lifecycle_status: targetStatus, updated_at: new Date().toISOString() })
              .eq("bot_id", childBotId).eq("lifecycle_status", expectedStatus)
              .select("lifecycle_status").maybeSingle();
            if (changeError) throw new Error("BOT_CONTROL_UPDATE_FAILED");
            if (!changed) {
              replyText = "No change made. Current lifecycle is not " + expectedStatus + ". Use /status to inspect it.";
            } else {
              const { error: auditError } = await db.from("telegram_managed_bot_control_events").insert({
                bot_id: childBotId, actor_telegram_id: senderId, action,
                previous_lifecycle_status: expectedStatus, new_lifecycle_status: targetStatus,
                source_update_id: childUpdateId
              });
              if (auditError) throw new Error("BOT_CONTROL_AUDIT_WRITE_FAILED");
              replyText = command === "/pause"
                ? "ResoFlex Command is now paused. Only administrator status and resume commands remain available."
                : "ResoFlex Command has resumed. Assistant messaging is available.";
            }
          }
        } else if (command === "/buy" || command === "/order") {
          const offer = requestedSalesOffer(messageText);
          replyText = salesMenuText(offer);
          replyMarkup = salesOfferKeyboard(offer ? [offer] : undefined);
        } else if (["/revenue","/funnels","/hero","/reset","/sync"].includes(command)) {
          if (!isAdmin) {
            replyText = "This command is restricted to authorized administrators.";
          } else if (command === "/revenue") {
            const monthStart = new Date();
            monthStart.setUTCDate(1);
            monthStart.setUTCHours(0,0,0,0);
            const [{ data: lifetimeRows, error: lifetimeError }, { data: monthRows, error: monthError }] = await Promise.all([
              db.from("payments").select("amount,gross_amount,net_amount,currency,paid_at,created_at,plan_type,product_sku").eq("status","success").order("created_at",{ascending:false}).limit(2000),
              db.from("payments").select("amount,gross_amount,net_amount,currency,paid_at,created_at,plan_type,product_sku").eq("status","success").gte("created_at",monthStart.toISOString()).order("created_at",{ascending:false}).limit(2000)
            ]);
            if (lifetimeError || monthError) throw new Error("REVENUE_LEDGER_READ_FAILED");
            const sum = (rows: any[]) => (rows ?? []).reduce((total, row) => total + Number(row.gross_amount ?? row.amount ?? 0), 0);
            const fmt = (value: number) => "₦" + Math.round(value).toLocaleString("en-NG");
            const latest = lifetimeRows?.[0];
            replyText = "Verified ResoFit revenue (payments.status = success)\n" +
              "This month: " + fmt(sum(monthRows ?? [])) + " · " + String(monthRows?.length ?? 0) + " payments\n" +
              "Lifetime ledger: " + fmt(sum(lifetimeRows ?? [])) + " · " + String(lifetimeRows?.length ?? 0) + " payments\n" +
              "Latest successful payment: " + (latest ? String(latest.paid_at ?? latest.created_at) : "none") +
              "\nPending, cancelled and expired payments excluded. This is gross payment value, not profit or settlement.";
          } else if (command === "/funnels") {
            const [{ data: stages, error: stageError }, { count: eventCount, error: eventError }] = await Promise.all([
              db.from("chatb2k_funnel_states").select("stage").limit(5000),
              db.from("funnel_events").select("id",{count:"exact",head:true})
            ]);
            if (stageError || eventError) throw new Error("FUNNEL_LEDGER_READ_FAILED");
            const counts = new Map<string,number>();
            for (const row of stages ?? []) {
              const key = String(row.stage ?? "unknown");
              counts.set(key,(counts.get(key) ?? 0)+1);
            }
            const lines = [...counts.entries()].sort((a,b)=>b[1]-a[1]).map(([stage,count])=>stage+": "+count);
            replyText = "ChatB2K funnel snapshot\nTracked actors: " + String(stages?.length ?? 0) +
              "\nFunnel events recorded: " + String(eventCount ?? 0) +
              "\nStages:\n" + (lines.length ? lines.join("\n") : "No stage records found.") +
              "\nThis reports persisted funnel state; it does not imply conversion or paid revenue.";
          } else if (command === "/hero") {
            const { data: heroes, error: heroError } = await db.from("products")
              .select("title,variant_price,fulfillment_mode").eq("published",true)
              .order("variant_price",{ascending:false,nullsFirst:false}).limit(5);
            if (heroError) throw new Error("HERO_PRODUCT_LOOKUP_FAILED");
            const fmt = (value: number) => "₦" + Math.round(value).toLocaleString("en-NG");
            replyText = "Top published ResoFit catalog products by listed price\n" +
              ((heroes ?? []).length ? heroes!.map((item: any,i: number)=>(i+1)+". "+String(item.title).slice(0,90)+" — "+fmt(Number(item.variant_price ?? 0))+" ("+String(item.fulfillment_mode ?? "mode unrecorded")+")").join("\n") : "No published catalog products found.") +
              "\nCatalog listing is not proof of stock, active checkout or fulfillment readiness. Confirm before quoting.";
          } else if (command === "/reset") {
            if (messageText.trim().toUpperCase() !== "/RESET CONFIRM") {
              replyText = "Scoped reset only: clears prior Coach B2K message context in this Telegram chat. It does not delete other chats, customers, payments, funnels, products or credentials.\n\nTo proceed, send exactly: /reset CONFIRM";
            } else {
              const { error: deleteError } = await db.from("telegram_managed_bot_messages")
                .delete().eq("conversation_id",conversation.id).neq("telegram_update_id",childUpdateId);
              if (deleteError) throw new Error("CHAT_CONTEXT_RESET_FAILED");
              const { error: auditError } = await db.from("telegram_managed_bot_control_events").insert({
                bot_id: childBotId, actor_telegram_id: senderId, action: "reset_conversation_context",
                previous_lifecycle_status: child.lifecycle_status, new_lifecycle_status: child.lifecycle_status,
                source_update_id: childUpdateId
              });
              if (auditError) throw new Error("CHAT_CONTEXT_RESET_AUDIT_FAILED");
              replyText = "This chat's prior Coach B2K context has been reset. Payments, customer records, other conversations, products, credentials and system configuration were not changed.";
            }
          } else if (command === "/sync") {
            const [{ count: catalogCount, error: catalogError }, { count: activeStoreCount, error: storeError }, { count: paidCount, error: paidError }, { count: funnelCount, error: funnelError }, { data: botRow, error: botError }] = await Promise.all([
              db.from("products").select("id",{count:"exact",head:true}).eq("published",true),
              db.from("store_products").select("id",{count:"exact",head:true}).eq("is_active",true),
              db.from("payments").select("id",{count:"exact",head:true}).eq("status","success"),
              db.from("chatb2k_funnel_states").select("actor_key",{count:"exact",head:true}),
              db.from("client_bot_registry").select("lifecycle_status,last_verified_at").eq("bot_id",childBotId).maybeSingle()
            ]);
            if (catalogError || storeError || paidError || funnelError || botError || !botRow) throw new Error("ECOSYSTEM_SYNC_AUDIT_FAILED");
            replyText = "ChatB2K ecosystem sync audit (read-only)\n" +
              "Published catalog records: "+String(catalogCount ?? 0)+
              "\nActive commerce offers: "+String(activeStoreCount ?? 0)+
              "\nSuccessful payment records: "+String(paidCount ?? 0)+
              "\nTracked funnel actors: "+String(funnelCount ?? 0)+
              "\nThis bot: "+String(botRow.lifecycle_status)+" · last verified "+String(botRow.last_verified_at ?? "not recorded")+
              "\nNo records, credentials, queues, payments or external systems were modified. Use the source-specific sync workflow for any write operation.";
          }
        } else if (command.startsWith("/")) {
          replyText = "Unknown command. Use /help for available commands.";
        } else {
          const { data: recent, error: historyError } = await db.from("telegram_managed_bot_messages")
            .select("direction,body").eq("conversation_id", conversation.id)
            .order("created_at", {ascending:false}).limit(8);
          if (historyError) throw new Error("TELEGRAM_CONVERSATION_HISTORY_READ_FAILED");
          const history = (recent ?? []).reverse().map((item: any) => ({
            role: item.direction === "outbound" ? "assistant" : "user", content: String(item.body).slice(0,1200)
          }));
          replyText = await callAssistant(messageText, conversationKey, history);
        }
        const sent = await telegram("sendMessage", {
          chat_id: chatId, text: replyText,
          reply_markup: replyMarkup,
          reply_to_message_id: Number(childUpdate.message.message_id) || undefined,
          disable_web_page_preview: true,
        }, childToken);
        const outboundWrite = await db.from("telegram_managed_bot_messages").insert({
          conversation_id: conversation.id, bot_id: childBotId, chat_id: chatId,
          telegram_update_id: childUpdateId, telegram_message_id: Number(sent?.message_id) || null,
          direction: "outbound", delivery_status: "sent", body: replyText
        });
        if (outboundWrite.error) throw new Error("TELEGRAM_OUTBOUND_MESSAGE_PERSISTENCE_FAILED");
        await db.from("telegram_managed_bot_conversations").update({
          last_message_at: new Date().toISOString(), updated_at: new Date().toISOString()
        }).eq("id", conversation.id);
        childResult = { assistant_replied: !command.startsWith("/"), command: command.startsWith("/") ? command : null, persisted: true, telegram_message_id: Number(sent?.message_id) || null };
      } else if (childUpdate.callback_query?.id) {
        await telegram("answerCallbackQuery", { callback_query_id: childUpdate.callback_query.id }, childToken);
        childResult = { callback_answered: true };
      }
      await db.from("telegram_child_webhook_updates").update({
        processing_status: "processed", processed_at: new Date().toISOString()
      }).eq("bot_id", childBotId).eq("update_id", childUpdateId);
      return json({ ok: true, bot_id: childBotId, update_id: childUpdateId, update_type: childUpdateType, result: childResult });
    } catch (childError) {
      const safeCode = String(childError).replace(/[^A-Z0-9_]/gi, "_").slice(0, 140);
      await db.from("telegram_child_webhook_updates").update({
        processing_status: "failed", error_code: safeCode
      }).eq("bot_id", childBotId).eq("update_id", childUpdateId);
      return json({ ok: false, error: "CHILD_UPDATE_PROCESSING_FAILED" }, 500);
    }
  }
  if (!WEBHOOK_SECRET || !MASTER_TOKEN) return json({ ok: false, error: "MASTER_WEBHOOK_NOT_CONFIGURED" }, 503);
  const received = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!constantTimeEqual(received, WEBHOOK_SECRET)) return json({ ok: false, error: "INVALID_WEBHOOK_SECRET" }, 401);
  const update = await req.json().catch(() => null);
  if (!update || !Number.isSafeInteger(Number(update.update_id))) return json({ ok: false, error: "INVALID_TELEGRAM_UPDATE" }, 400);
  const updateId = Number(update.update_id);
  const updateType = update.managed_bot ? "managed_bot" : update.callback_query ? "callback_query" : update.message ? "message" : "other";
  const { error: insertError } = await db.from("telegram_master_webhook_updates").insert({
    update_id: updateId, update_type: updateType, payload: update, processing_status: "received",
  });
  if (insertError) {
    if (String(insertError.code) === "23505") return json({ ok: true, duplicate: true });
    return json({ ok: false, error: "UPDATE_LEDGER_WRITE_FAILED" }, 500);
  }
  try {
    let result: unknown = null;
    if (update.managed_bot) {
      result = await handleManagedBot(update);
    } else if (update.message?.from?.is_bot === true) {
      result = { ignored: "bot_sender" };
    } else if (update.message?.chat?.id && typeof update.message?.text === "string") {
      const chatId = Number(update.message.chat.id);
      const messageText = String(update.message.text).trim();
      const command = messageText.split(/\s+/)[0].split("@")[0];
      if (command === "/start" || command === "/help") {
        await telegram("setMyCommands", { commands: [
          { command: "start", description: "Start ChatB2K" },
          { command: "help", description: "Show available commands" },
          { command: "buy", description: "Buy ResoFit plans and coaching" },
          { command: "order", description: "Open ResoFit secure checkout" },
          { command: "products", description: "Browse ResoFit catalog" },
          { command: "catalog", description: "Explore current collections" },
          { command: "provision", description: "Onboard a client bot" }
        ] }).catch(() => null);
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "Welcome to ChatB2K101 — your assistant and client onboarding hub. Send a message to speak with Coach B2K, or use /provision to onboard a client bot.",
          reply_markup: { inline_keyboard: [[{ text: "Launch ChatB2K Mini App", url: "https://t.me/ChatB2K_bot/chatb2k" }], [{ text: "Provision a client bot", url: "https://t.me/ChatB2K_bot/chatb2k?startapp=provision" }]] },
        });
      } else if (command === "/provision") {
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "Client bot onboarding is managed through Telegram's native managed-bot confirmation flow. Submit the client name and niche in the ChatB2K dashboard; token retrieval and registry provisioning begin only after Telegram confirms bot creation.",
          reply_markup: { inline_keyboard: [[{ text: "Open client provisioning", web_app: { url: "https://chatb2k.resofit.fit/telegram?startapp=provision" } }]] },
        });
      } else if (command === "/buy" || command === "/order") {
        const offer = requestedSalesOffer(messageText);
        await telegram("sendMessage", {
          chat_id: chatId,
          text: salesMenuText(offer),
          reply_markup: salesOfferKeyboard(offer ? [offer] : undefined),
          disable_web_page_preview: true,
        });
        result = { command, destination: "chatb2k_paystack_checkout", sku: offer?.sku ?? null, offers_shown: offer ? 1 : RESOFIT_SALES_OFFERS.length };
      } else if (command === "/products" || command === "/catalog") {
        await telegram("sendMessage", {
          chat_id: chatId,
          text: command === "/products"
            ? "Browse current ResoFit product listings, details and live prices. Product availability is shown on each listing."
            : "Open the current ResoFit catalogue to explore available collections and product details.",
          reply_markup: { inline_keyboard: [[{ text: "Open ResoFit Store", url: "https://t.me/ChatB2K_bot/chatb2k?startapp=" + command.slice(1) }]] },
          disable_web_page_preview: true,
        });
        result = { command, destination: "resofit_store" };
      } else if (command === "/delivery") {
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "For delivery coverage, charges and order tracking, check the options shown during checkout or contact the ResoFit sales team. Delivery terms are confirmed against the specific order.",
          reply_markup: { inline_keyboard: [[{ text: "Ask Sales About Delivery", url: "https://t.me/ChatB2K_bot/chatb2k?startapp=delivery" }]] },
          disable_web_page_preview: true,
        });
        result = { command, destination: "sales_support" };
      } else if (command === "/consult" || command === "/support") {
        await telegram("sendMessage", {
          chat_id: chatId,
          text: command === "/consult"
            ? "For private product consultation and guidance, contact the ResoFit sales team directly."
            : "Connect directly with the ResoFit sales representative for order and product support.",
          reply_markup: { inline_keyboard: [[{ text: "Chat with ResoFit Sales", url: "https://t.me/ChatB2K_bot/chatb2k?startapp=" + command.slice(1) }]] },
          disable_web_page_preview: true,
        });
        result = { command, destination: "sales_support" };
      } else if (!command.startsWith("/")) {
        const reply = await callAssistant(messageText, "master:" + chatId);
        await telegram("sendMessage", {
          chat_id: chatId,
          text: reply,
          reply_to_message_id: Number(update.message.message_id) || undefined,
          disable_web_page_preview: true,
        });
        result = { assistant_replied: true };
      }
    } else if (update.callback_query?.id) {
      const callback = update.callback_query;
      if (typeof callback.data === "string" && callback.data.startsWith("nca:")) {
        result = await handleNoCappnApprovalCallback(callback, updateId);
      } else {
        await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Opening ChatB2K client provisioning." });
        const chatId = callback.message?.chat?.id;
        if (chatId && callback.data === "provision_new") {
          await telegram("sendMessage", { chat_id: Number(chatId), text: "Open the ChatB2K dashboard to register the client and begin the managed-bot confirmation flow: https://chatb2k.resofit.fit/telegram?startapp=provision" });
        }
      }
    }
    await db.from("telegram_master_webhook_updates").update({ processing_status: "processed", processed_at: new Date().toISOString() }).eq("update_id", updateId);
    return json({ ok: true, update_id: updateId, update_type: updateType, result });
  } catch (error) {
    await db.from("telegram_master_webhook_updates").update({ processing_status: "failed", error_code: String(error).slice(0, 160) }).eq("update_id", updateId);
    return json({ ok: false, error: "UPDATE_PROCESSING_FAILED" }, 500);
  }
});
