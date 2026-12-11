import { decryptBufferTokens, encryptBufferTokens, bufferGraphQL } from "../_shared/buffer.js";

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
  const body = req.body ?? {};
  const queueId = String(body.queue_id ?? "");
  const platform = String(body.platform ?? "").toLowerCase();
  const channel = body.channel ?? {};
  const connection = body.connection ?? {};
  const assetUrl = String(body.asset_url ?? "");
  const title = String(body.title ?? "ResoFlex live highlight");
  const caption = String(body.caption ?? "");
  const duration = Number(body.duration_seconds ?? 0);
  if (!/^[0-9a-f-]{36}$/i.test(queueId) || !["tiktok", "youtube"].includes(platform) ||
      !channel.channel_id || !channel.organization_id || !connection.token_ciphertext ||
      !connection.token_iv || !connection.token_tag || !assetUrl.startsWith("https://vbqjvmnhdtdhmeeudqnn.supabase.co/storage/v1/object/public/resofit-social-media/"))
    return json(res, 400, { ok: false, error: "VERIFIED_QUEUE_CHANNEL_CONNECTION_AND_MEDIA_REQUIRED" });
  if (platform === "youtube" && body.youtube_made_for_kids !== false)
    return json(res, 409, { ok: false, error: "YOUTUBE_AUDIENCE_CLASSIFICATION_REQUIRED" });
  let tokens;
  let tokenUpdate: Record<string, unknown> | null = null;
  try {
    tokens = await decryptBufferTokens(connection);
    if (!tokens.access_token) throw new Error("BUFFER_ACCESS_TOKEN_MISSING");
    if (new Date(connection.expires_at ?? 0).getTime() <= Date.now() + 60_000) {
      if (!tokens.refresh_token) return json(res, 401, { ok: false, error: "BUFFER_REAUTHORIZATION_REQUIRED" });
      const refreshResponse = await fetch("https://auth.buffer.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
        body: new URLSearchParams({ client_id: process.env.BUFFER_CLIENT_ID ?? "", client_secret: process.env.BUFFER_CLIENT_SECRET ?? "", grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
      });
      const refreshed = await refreshResponse.json().catch(() => ({}));
      if (!refreshResponse.ok || !refreshed.access_token) return json(res, 401, { ok: false, error: "BUFFER_REAUTHORIZATION_REQUIRED" });
      tokens = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token ?? tokens.refresh_token };
      const encrypted = await encryptBufferTokens(tokens);
      tokenUpdate = {
        ...encrypted,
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
    return json(res, 200, {
      ok: true, status: "scheduled", queue_id: queueId, platform,
      buffer_post_id: action.post.id, due_at: action.post.dueAt ?? null,
      provider_status: action.post.status ?? "scheduled", channel: channel.name ?? channel.channel_id,
      token_update: tokenUpdate,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "BUFFER_PUBLISH_FAILED";
    return json(res, 502, { ok: false, error: message.slice(0, 500) });
  }
}
