import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import { authenticatedUser } from "@/lib/buffer-oauth.server";

const CALLBACK = "https://chatb2k.resofit.fit/api/buffer/oauth/callback";
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export const Route = createFileRoute("/api/buffer/oauth/start")({
  server: {
    handlers: {
      GET: async () => {
        const request = getRequest();
        const auth = await authenticatedUser(request?.headers.get("cookie") ?? "");
        if (!auth) return new Response("Sign in to connect Buffer.", { status: 401 });
        const url = new URL(request.url);
        const agencyId = url.searchParams.get("agency_id") ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(agencyId)) return new Response("A valid agency workspace is required.", { status: 400 });
        const { data: membership } = await auth.supabase.from("no_cappn_agency_memberships")
          .select("agency_id,role").eq("agency_id", agencyId).eq("user_id", auth.userId).eq("status", "active").maybeSingle();
        if (!membership || !["owner","manager","admin"].includes(membership.role)) return new Response("Only agency owners and managers can connect Buffer.", { status: 403 });
        const clientId = process.env.BUFFER_CLIENT_ID;
        const redirectUri = process.env.BUFFER_REDIRECT_URI ?? CALLBACK;
        if (!clientId || redirectUri !== CALLBACK) return new Response("Buffer OAuth configuration is incomplete.", { status: 503 });
        const state = randomToken();
        const verifier = randomToken();
        const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: "code",
          scope: "posts:read posts:write account:read offline_access",
          state,
          code_challenge: challenge,
          code_challenge_method: "S256",
          prompt: "consent",
        });
        const cookieValue = encodeURIComponent(JSON.stringify({ state, verifier, userId: auth.userId, agencyId, createdAt: Date.now() }));
        return new Response(null, { status: 302, headers: {
          Location: `https://auth.buffer.com/auth?${params.toString()}`,
          "Set-Cookie": `no_cappn_buffer_oauth=${cookieValue}; Max-Age=600; Path=/api/buffer/oauth; HttpOnly; Secure; SameSite=Lax`,
          "Cache-Control": "no-store",
        }});
      },
    },
  },
});
