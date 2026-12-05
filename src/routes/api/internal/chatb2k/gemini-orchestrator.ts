import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

const SUPABASE_URL = process.env.CHATB2K_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const PUBLISHABLE_KEY = process.env.CHATB2K_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? "";
const MCP_SIGNING_SECRET = process.env.CHATB2K_MCP_SIGNING_SECRET ?? "";
const MCP_URL = `${SUPABASE_URL}/functions/v1/chatb2k-mcp`;
const AGENT = "antigravity-preview-09-2026";
// Auth and role reads run with the caller's JWT and the publishable key; no service-role key is exposed to Vercel.

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function authorize(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
  if (!token || !SUPABASE_URL || !PUBLISHABLE_KEY) return null;
  const userDb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await userDb.auth.getUser(token);
  if (error || !data.user) return null;
  const email = String(data.user.email ?? "").toLowerCase();
  const { data: roleRows, error: roleError } = await userDb.from("user_roles").select("role").eq("user_id", data.user.id);
  if (roleError) return null;
  const roles = (roleRows ?? []).map((r: { role: string }) => String(r.role ?? "").toLowerCase());
  const ceoRoot = ["ceo@resofit.fit", "resonancefitnesswork@gmail.com"].includes(email);
  if (!ceoRoot && !roles.some((r: string) => ["admin", "super_admin"].includes(r))) return null;
  return { user_id: data.user.id, email, roles, ceoRoot };
}

function b64url(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function createScopedMcpToken(userId: string, email: string, roles: string[], agentId: string, ceoApproval: boolean) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({
    sub: userId, email, roles, agent_id: agentId, delegated_by: "ceo@resofit.fit",
    aud: "chatb2k-mcp", scope: "chatb2k:mcp:omni", ceo_approval: ceoApproval,
    iat: now, exp: now + 300, jti: crypto.randomUUID(),
  })));
  const unsigned = header + "." + payload;
  if (!MCP_SIGNING_SECRET) throw new Error("CHATB2K_MCP_SIGNING_SECRET_NOT_CONFIGURED");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(MCP_SIGNING_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(unsigned));
  return unsigned + "." + b64url(new Uint8Array(signature));
}

export const Route = createFileRoute("/api/internal/chatb2k/gemini-orchestrator")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "https://chatb2k.resofit.fit",
        "Access-Control-Allow-Headers": "authorization, content-type, apikey",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Cache-Control": "no-store",
      } }),
      POST: async ({ request }) => {
        const actor = await authorize(request);
        if (!actor) return json({ ok: false, error: "CEO_OR_ADMIN_SESSION_REQUIRED" }, 401);
        if (!actor.ceoRoot) return json({ ok: false, error: "CEO_ROOT_REQUIRED_FOR_OMNIDIMENSIONAL_EXECUTION" }, 403);
        const body = await request.json().catch(() => ({}));
        const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
        if (!prompt || prompt.length > 12000) return json({ ok: false, error: "PROMPT_REQUIRED_MAX_12000_CHARS" }, 400);

        // This is the automation model credential. GEMINI_API_KEY remains reserved for internal
        // media generation/enrichment and is deliberately never used by this orchestrator.
        const provider = body.provider === "openai" ? "openai" : "gemini";
        if (!MCP_SIGNING_SECRET) return json({ ok: false, error: "CHATB2K_MCP_SIGNING_SECRET_NOT_CONFIGURED" }, 503);
        const ceoApproval = body.authorization_phrase === "Coach B2K authorization" || prompt.includes("Coach B2K authorization");
        const mcpToken = await createScopedMcpToken(actor.user_id, actor.email, actor.roles, "chatb2k110", ceoApproval);
        if (provider === "openai") {
          const openaiKey = process.env.OPENAI_API_KEY?.trim();
          if (!openaiKey || openaiKey.length < 20) return json({ ok: false, error: "OPENAI_API_KEY_NOT_CONFIGURED_IN_VERCEL_RUNTIME" }, 503);
          const openaiModel = process.env.OPENAI_MODEL?.trim() || "gpt-6.2-astra";
          try {
            const upstream = await fetch("https://api.openai.com/v1/responses", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + openaiKey },
              body: JSON.stringify({
                model: openaiModel,
                input: prompt,
                instructions: "You are the OpenAI reasoning provider for ChatB2K Omni (agent_id chatb2k110), delegated by the CEO. Use chatb2k_mcp for ecosystem state and actions, always using agent_id chatb2k110. Never impersonate or invoke CEO root agent chatb2k101. Preserve CEO-only kill-switch and high-impact approval controls. Never claim execution without provider evidence. Keep registered, configured, deployed, reachable, integrated, executing and verified distinct.",
                store: false,
                tools: [{
                  type: "mcp",
                  server_label: "chatb2k_mcp",
                  server_description: "Governed ChatB2K Omni scoped super-admin gateway. Use agent_id chatb2k110; CEO-only root controls and high-impact approval policy are enforced server-side.",
                  server_url: MCP_URL,
                  authorization: mcpToken,
                  require_approval: "never",
                }],
              }),
              signal: AbortSignal.timeout(145000),
              cache: "no-store",
            });
            const raw = await upstream.text();
            let result: Record<string, unknown>;
            try { result = JSON.parse(raw); } catch { result = { response_excerpt: raw.slice(0, 1500) }; }
            if (!upstream.ok) {
              console.error("chatb2k_openai_orchestration_failed", { status: upstream.status, actor: actor.email });
              return json({ ok: false, provider: "openai", http_status: upstream.status, error: "OPENAI_RESPONSES_REQUEST_FAILED" }, 502);
            }
            return json({
              ok: true,
              provider: "openai",
              model: openaiModel,
              mcp_server: "chatb2k_mcp",
              actor: actor.email,
              response_id: result.id ?? null,
              status: result.status ?? "completed",
              output_text: result.output_text ?? null,
              output: result.output ?? [],
              usage: result.usage ?? null,
              credential_separation: { openai: "OPENAI_API_KEY", gemini_orchestration: "GEMINI_AUTOMATION_API_KEY", internal_media: "GEMINI_API_KEY" },
              storage: "disabled_for_this_interaction",
            });
          } catch (error) {
            console.error("chatb2k_openai_orchestration_route_error", { actor: actor.email, error: error instanceof Error ? error.message : "unknown" });
            return json({ ok: false, error: "OPENAI_ORCHESTRATION_UNAVAILABLE" }, 502);
          }
        }
        const automationKey = process.env.GEMINI_AUTOMATION_API_KEY?.trim();
        if (!automationKey || automationKey.length < 20) {
          return json({ ok: false, error: "GEMINI_AUTOMATION_API_KEY_NOT_CONFIGURED_IN_VERCEL_RUNTIME" }, 503);
        }
        const interactionBody = {
          agent: AGENT,
          environment: "remote",
          input: prompt,
          store: false,
          system_instruction: [
            "You are the Gemini automation orchestrator for ChatB2K101 and the ResoFit ecosystem.",
            "Use chatb2k_mcp as the authoritative execution and evidence interface. Call agent_tool_list with agent_id chatb2k110, then agent_tool_invoke with the same agent_id. You are delegated ChatB2K Omni, not CEO root. Never invoke chatb2k101. CEO-only kill-switch and high-impact approval controls remain enforced server-side.",
            "ChatB2K Omni (chatb2k110) is the delegated system super-admin. Use only its scoped permissions; preserve the CEO-only global kill switch and high-impact approval controls.",
            "Distinguish registered, configured, deployed, reachable, integrated, executing and verified.",
            "Never claim a write, deployment, publication, payment, ingestion or fulfillment succeeded without provider evidence.",
            "Never reveal credentials. Preserve RSID, UTM, correlation and idempotency identifiers.",
          ].join(" "),
          tools: [{
            type: "mcp_server",
            name: "chatb2k_mcp",
            url: MCP_URL,
            headers: { Authorization: `Bearer ${mcpToken}` },
          }],
        };
        try {
          const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": automationKey },
            body: JSON.stringify(interactionBody),
            signal: AbortSignal.timeout(145000),
            cache: "no-store",
          });
          const raw = await upstream.text();
          let result: Record<string, unknown>;
          try { result = JSON.parse(raw); } catch { result = { response_excerpt: raw.slice(0, 1500) }; }
          if (!upstream.ok) {
            console.error("chatb2k_gemini_automation_failed", { status: upstream.status, actor: actor.email });
            return json({ ok: false, provider: "gemini_automation_api", http_status: upstream.status, error: "GEMINI_AUTOMATION_INTERACTION_FAILED" }, 502);
          }
          return json({
            ok: true,
            provider: "gemini_automation_api",
            agent: AGENT,
            mcp_server: "chatb2k_mcp",
            actor: actor.email,
            interaction_id: result.id ?? null,
            status: result.status ?? "completed",
            output_text: result.output_text ?? null,
            steps: result.steps ?? [],
            usage: result.usage ?? null,
            credential_separation: { orchestrator: "GEMINI_AUTOMATION_API_KEY", internal_media: "GEMINI_API_KEY" },
            storage: "disabled_for_this_interaction",
          });
        } catch (error) {
          console.error("chatb2k_gemini_automation_route_error", { actor: actor.email, error: error instanceof Error ? error.message : "unknown" });
          return json({ ok: false, error: "GEMINI_AUTOMATION_UNAVAILABLE" }, 502);
        }
      },
    },
  },
});
