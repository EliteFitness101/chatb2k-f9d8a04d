import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import { authenticatedUser, bufferGraphQL, encryptBufferTokens } from "@/lib/buffer-oauth.server";

function readCookie(header: string, name: string) {
  const entry = header.split(";").map((v) => v.trim()).find((v) => v.startsWith(name + "="));
  if (!entry) return null;
  try { return JSON.parse(decodeURIComponent(entry.slice(name.length + 1))); } catch { return null; }
}
function clearCookie() {
  return "no_cappn_buffer_oauth=; Max-Age=0; Path=/api/buffer/oauth; HttpOnly; Secure; SameSite=Lax";
}
function redirect(status: string) {
  return new Response(null, { status: 302, headers: { Location: `https://chatb2k.resofit.fit/agency/no-cappn/workspace?buffer=${encodeURIComponent(status)}`, "Set-Cookie": clearCookie(), "Cache-Control": "no-store" } });
}
type AccountData = { account: { id: string; email?: string | null; name?: string | null; organizations: Array<{ id: string; name: string }> } };
type ChannelData = { channels: Array<{ id: string; name: string; service: string; type: string; isDisconnected: boolean; isLocked: boolean; isQueuePaused: boolean }> };

export const Route = createFileRoute("/api/buffer/oauth/callback")({
  server: {
    handlers: {
      GET: async () => {
        const request = getRequest();
        const url = new URL(request.url);
        const state = url.searchParams.get("state");
        const code = url.searchParams.get("code");
        const cookieHeader = request.headers.get("cookie") ?? "";
        const oauth = readCookie(cookieHeader, "no_cappn_buffer_oauth");
        const auth = await authenticatedUser(cookieHeader);
        if (!oauth || !state || oauth.state !== state || !oauth.verifier || !oauth.agencyId ||
            !auth || oauth.userId !== auth.userId || Date.now() - Number(oauth.createdAt) > 600_000) return redirect("error");
        if (url.searchParams.has("error") || !code) return redirect("cancelled");
        const clientId = process.env.BUFFER_CLIENT_ID;
        const redirectUri = process.env.BUFFER_REDIRECT_URI;
        const supabaseUrl = process.env.CHATB2K_SUPABASE_URL ?? process.env.SUPABASE_URL;
        const dispatchSecret = process.env.BUFFER_PUBLISH_DISPATCH_SECRET;
        if (!clientId || !redirectUri || !supabaseUrl || !dispatchSecret || !process.env.BUFFER_TOKEN_ENCRYPTION_KEY) return redirect("configuration-error");
        const { data: membership } = await auth.supabase.from("no_cappn_agency_memberships")
          .select("agency_id,role").eq("agency_id", oauth.agencyId).eq("user_id", auth.userId).eq("status", "active").maybeSingle();
        if (!membership || !["owner","manager","admin"].includes(membership.role)) return redirect("unauthorized");
        try {
          const tokenResponse = await fetch("https://auth.buffer.com/token", {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: oauth.verifier, ...(process.env.BUFFER_CLIENT_SECRET ? { client_secret: process.env.BUFFER_CLIENT_SECRET } : {}) }),
          });
          const tokens = await tokenResponse.json();
          if (!tokenResponse.ok || !tokens.access_token) throw new Error(tokens.error_description || tokens.error || "Buffer token exchange failed.");
          const account = await bufferGraphQL<AccountData>(tokens.access_token, "query { account { id email name organizations { id name } } }");
          if (!account.account?.id) throw new Error("Buffer did not return an account identity.");
          const channels: Array<Record<string, unknown>> = [];
          for (const organization of account.account.organizations ?? []) {
            const result = await bufferGraphQL<ChannelData>(tokens.access_token,
              `query { channels(input: { organizationId: "${organization.id}" }) { id name service type isDisconnected isLocked isQueuePaused } }`);
            for (const channel of result.channels ?? []) channels.push({ organization_id: organization.id, ...channel });
          }
          const encrypted = await encryptBufferTokens({ access_token: tokens.access_token, refresh_token: tokens.refresh_token ?? null });
          const edge = await fetch(supabaseUrl.replace(/\/$/, "") + "/functions/v1/buffer-oauth-refresh", {
            method: "POST", headers: { "Content-Type": "application/json", "x-no-cappn-publish-secret": dispatchSecret },
            body: JSON.stringify({
              action: "connect", agency_id: oauth.agencyId, user_id: auth.userId,
              account: account.account, encrypted_tokens: encrypted,
              expires_at: new Date(Date.now() + Number(tokens.expires_in ?? 3600) * 1000).toISOString(),
              token_type: tokens.token_type ?? "Bearer",
              scope: tokens.scope ?? "posts:read posts:write account:read offline_access",
              channels,
            }),
          });
          const stored = await edge.json().catch(() => ({}));
          if (!edge.ok || stored?.ok !== true) throw new Error(String(stored?.error || "Buffer connection persistence failed."));
          return redirect("connected");
        } catch (error) {
          const message = error instanceof Error ? error.message : "Buffer connection failed.";
          console.error("no_cappn_buffer_oauth_callback_failed", message);
          return redirect("error");
        }
      },
    },
  },
});
