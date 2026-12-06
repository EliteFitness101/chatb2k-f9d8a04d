import { supabaseAdmin } from "../../../src/integrations/supabase/client.server.ts";
import { authenticatedUser, bufferGraphQL, encryptBufferTokens } from "../../../src/lib/buffer-oauth.server.ts";

function readCookie(header: string, name: string) {
  const entry = header.split(";").map((v) => v.trim()).find((v) => v.startsWith(name + "="));
  if (!entry) return null;
  try { return JSON.parse(decodeURIComponent(entry.slice(name.length + 1))); } catch { return null; }
}
function redirect(res: any, status: string) {
  res.setHeader("Set-Cookie", "no_cappn_buffer_oauth=; Max-Age=0; Path=/api/buffer/oauth; HttpOnly; Secure; SameSite=Lax");
  res.setHeader("Cache-Control", "no-store");
  return res.redirect(302, `https://chatb2k.resofit.fit/agency/no-cappn?buffer=${encodeURIComponent(status)}`);
}
type AccountData = { account: { id: string; email?: string | null; name?: string | null; organizations: Array<{ id: string; name: string }> } };
type ChannelData = { channels: Array<{ id: string; name: string; service: string; type: string; isDisconnected: boolean; isLocked: boolean; isQueuePaused: boolean }> };

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).send("Method not allowed");
  const url = new URL(req.url ?? "/", "https://chatb2k.resofit.fit");
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const cookieHeader = String(req.headers.cookie ?? "");
  const oauth = readCookie(cookieHeader, "no_cappn_buffer_oauth");
  const auth = await authenticatedUser(cookieHeader);
  if (!oauth || !state || oauth.state !== state || !oauth.verifier || !oauth.agencyId ||
      !auth || oauth.userId !== auth.userId || Date.now() - Number(oauth.createdAt) > 600_000) return redirect(res, "error");
  if (url.searchParams.has("error") || !code) return redirect(res, "cancelled");
  const clientId = process.env.BUFFER_CLIENT_ID;
  const redirectUri = process.env.BUFFER_REDIRECT_URI;
  if (!clientId || !redirectUri || !process.env.BUFFER_TOKEN_ENCRYPTION_KEY) return redirect(res, "configuration-error");
  const { data: membership } = await auth.supabase.from("no_cappn_agency_memberships")
    .select("agency_id").eq("agency_id", oauth.agencyId).eq("user_id", auth.userId).eq("status", "active").maybeSingle();
  if (!membership) return redirect(res, "unauthorized");
  try {
    const tokenResponse = await fetch("https://auth.buffer.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: oauth.verifier }),
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.access_token) throw new Error(tokens.error_description || tokens.error || "Buffer token exchange failed.");
    const account = await bufferGraphQL<AccountData>(tokens.access_token, "query { account { id email organizations { id name } } }");
    if (!account.account?.id) throw new Error("Buffer did not return an account identity.");
    const encrypted = await encryptBufferTokens({ access_token: tokens.access_token, refresh_token: tokens.refresh_token ?? null });
    const now = new Date().toISOString();
    const { data: connection, error: saveError } = await (supabaseAdmin as any).from("buffer_oauth_connections").upsert({
      owner_user_id: auth.userId, agency_id: oauth.agencyId, label: "No Cappn Buffer",
      account_id: account.account.id, account_email: account.account.email ?? null, account_name: account.account.name ?? null,
      ...encrypted, token_type: tokens.token_type ?? "Bearer",
      scope: tokens.scope ?? "posts:read posts:write account:read offline_access",
      expires_at: new Date(Date.now() + Number(tokens.expires_in ?? 3600) * 1000).toISOString(),
      status: "connected", last_error: null, last_verified_at: now, connected_at: now, updated_at: now,
    }, { onConflict: "agency_id" }).select("id").single();
    if (saveError || !connection) throw new Error(saveError?.message ?? "Buffer connection could not be saved.");
    const supported = new Set(["tiktok", "youtube"]);
    for (const organization of account.account.organizations ?? []) {
      const channels = await bufferGraphQL<ChannelData>(tokens.access_token,
        `query { channels(input: { organizationId: "${organization.id}" }) { id name service type isDisconnected isLocked isQueuePaused } }`);
      for (const channel of channels.channels ?? []) {
        const service = String(channel.service ?? "").toLowerCase();
        const enabled = supported.has(service) && channel.isDisconnected !== true && channel.isLocked !== true && channel.isQueuePaused !== true;
        const { error } = await (supabaseAdmin as any).from("buffer_channels").upsert({
          organization_id: organization.id, channel_id: channel.id, platform: service, name: channel.name,
          handle: channel.name, channel_type: channel.type ?? service, connection_id: connection.id,
          owner_user_id: auth.userId, active: channel.isDisconnected !== true && channel.isLocked !== true,
          is_verified: true, verified_at: now, publishing_enabled: enabled,
          provider_disconnected: channel.isDisconnected === true, provider_locked: channel.isLocked === true,
          last_synced_at: now, updated_at: now,
        }, { onConflict: "connection_id,channel_id" });
        if (error) throw new Error("A Buffer channel could not be synchronized: " + error.message);
      }
    }
    return redirect(res, "connected");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Buffer connection failed.";
    await (supabaseAdmin as any).from("buffer_oauth_connections")
      .update({ status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("owner_user_id", auth.userId).eq("agency_id", oauth.agencyId);
    return redirect(res, "error");
  }
}
