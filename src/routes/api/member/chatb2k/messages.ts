import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authenticatedClient(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
  const url =
    process.env.SUPABASE_URL ??
    process.env.CHATB2K_SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.CHATB2K_SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!token || !url || !key) return null;

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { client, user: data.user };
}

export const Route = createFileRoute("/api/member/chatb2k/messages")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticatedClient(request);
        if (!auth) return json({ ok: false, error: "AUTHENTICATION_REQUIRED" }, 401);

        const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
        if (!UUID.test(sessionId)) return json({ ok: false, error: "INVALID_SESSION_ID" }, 400);

        const { data, error } = await auth.client.rpc("sanctuary_chat_history", {
          p_session_id: sessionId,
        });

        if (error) {
          console.error("sanctuary_chat_history_read_failed", { code: error.code });
          return json({ ok: false, error: "CHAT_HISTORY_UNAVAILABLE" }, 503);
        }
        return json({ ok: true, messages: data ?? [] });
      },

      POST: async ({ request }) => {
        const auth = await authenticatedClient(request);
        if (!auth) return json({ ok: false, error: "AUTHENTICATION_REQUIRED" }, 401);

        const raw = await request.text();
        if (raw.length > 24000) return json({ ok: false, error: "MESSAGE_PAYLOAD_TOO_LARGE" }, 413);

        let body: Record<string, unknown>;
        try {
          body = JSON.parse(raw);
        } catch {
          return json({ ok: false, error: "INVALID_JSON" }, 400);
        }

        const id = typeof body.id === "string" ? body.id : "";
        const sessionId = typeof body.session_id === "string" ? body.session_id : "";
        const role = body.role;
        const content = typeof body.content === "string" ? body.content.trim() : "";

        if (!UUID.test(id) || !UUID.test(sessionId)) {
          return json({ ok: false, error: "INVALID_MESSAGE_OR_SESSION_ID" }, 400);
        }
        if (role !== "user" && role !== "assistant") {
          return json({ ok: false, error: "INVALID_MESSAGE_ROLE" }, 400);
        }
        if (!content || content.length > 12000) {
          return json({ ok: false, error: "MESSAGE_CONTENT_REQUIRED_MAX_12000" }, 400);
        }

        const { error } = await auth.client.rpc("sanctuary_chat_save_message", {
          p_id: id,
          p_session_id: sessionId,
          p_role: role,
          p_content: content,
        });

        if (error) {
          console.error("sanctuary_chat_message_write_failed", { code: error.code, role });
          return json({ ok: false, error: "CHAT_MESSAGE_SAVE_FAILED" }, 503);
        }
        return json({ ok: true }, 201);
      },
    },
  },
});
