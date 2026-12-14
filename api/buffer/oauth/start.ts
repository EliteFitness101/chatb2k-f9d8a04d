import { authenticatedUser } from "../../_shared/buffer.js";

const CALLBACK = "https://chatb2k.resofit.fit/api/buffer/oauth/callback";
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).send("Method not allowed");
  const cookieHeader = String(req.headers.cookie ?? "");
  const auth = await authenticatedUser(cookieHeader);
  if (!auth) return res.status(401).send("Sign in to connect Buffer.");
  const url = new URL(req.url ?? "/", "https://chatb2k.resofit.fit");
  const agencyId = url.searchParams.get("agency_id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(agencyId)) return res.status(400).send("A valid agency workspace is required.");
  const { data: membership } = await auth.supabase.from("no_cappn_agency_memberships")
    .select("agency_id,role").eq("agency_id", agencyId).eq("user_id", auth.userId).eq("status", "active").maybeSingle();
  if (!membership || !["owner","manager","admin"].includes(membership.role)) return res.status(403).send("Only agency owners and managers can connect Buffer.");
  const clientId = process.env.BUFFER_CLIENT_ID;
  const redirectUri = process.env.BUFFER_REDIRECT_URI ?? CALLBACK;
  if (!clientId || redirectUri !== CALLBACK) return res.status(503).send("Buffer OAuth configuration is incomplete.");
  const state = randomToken();
  const verifier = randomToken();
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code",
    scope: "posts:read posts:write account:read offline_access", state,
    code_challenge: challenge, code_challenge_method: "S256", prompt: "consent",
  });
  const cookieValue = encodeURIComponent(JSON.stringify({ state, verifier, userId: auth.userId, agencyId, createdAt: Date.now() }));
  res.setHeader("Set-Cookie", `no_cappn_buffer_oauth=${cookieValue}; Max-Age=600; Path=/api/buffer/oauth; HttpOnly; Secure; SameSite=Lax`);
  res.setHeader("Cache-Control", "no-store");
  return res.redirect(302, `https://auth.buffer.com/auth?${params.toString()}`);
}
