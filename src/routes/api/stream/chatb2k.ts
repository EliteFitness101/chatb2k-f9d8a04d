import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 16_000;
const MAX_PROMPT_CHARS = 12_000;

async function authenticatedClient(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  const url = process.env.SUPABASE_URL ?? process.env.CHATB2K_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.CHATB2K_SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { client, user: data.user, token, url, key };
}

type ChatRow = { role: "user" | "assistant"; content: string };

export const Route = createFileRoute("/api/stream/chatb2k")({
  server: {
    handlers: {
      GET: async () => json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405),
      POST: async ({ request }) => {
        const auth = await authenticatedClient(request);
        if (!auth) return json({ ok: false, error: "AUTHENTICATION_REQUIRED" }, 401);

        if (!process.env.OPENAI_API_KEY) {
          return json({ ok: false, error: "CHAT_PROVIDER_NOT_CONFIGURED" }, 503);
        }
        if (!process.env.CHATB2K_SANCTUARY_WRITER_SECRET) {
          return json({ ok: false, error: "TRUSTED_CHAT_PERSISTENCE_NOT_CONFIGURED" }, 503);
        }

        const raw = await request.text();
        if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
          return json({ ok: false, error: "MESSAGE_PAYLOAD_TOO_LARGE" }, 413);
        }

        let body: Record<string, unknown>;
        try {
          body = JSON.parse(raw);
        } catch {
          return json({ ok: false, error: "INVALID_JSON" }, 400);
        }

        const sessionId = typeof body.session_id === "string" ? body.session_id : "";
        const message = typeof body.message === "string" ? body.message.trim() : "";
        if (!UUID.test(sessionId)) return json({ ok: false, error: "INVALID_SESSION_ID" }, 400);
        if (!message || message.length > MAX_PROMPT_CHARS) {
          return json({ ok: false, error: "MESSAGE_REQUIRED_MAX_12000" }, 400);
        }

        const { data: quotaAllowed, error: quotaError } = await auth.client.rpc("sanctuary_chat_consume_quota");
        if (quotaError) {
          console.error("sanctuary_chat_quota_check_failed", { code: quotaError.code });
          return json({ ok: false, error: "CHAT_QUOTA_UNAVAILABLE" }, 503);
        }
        if (quotaAllowed !== true) {
          return Response.json(
            { ok: false, error: "CHAT_RATE_LIMITED" },
            { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "600" } },
          );
        }

        const { data: history, error: historyError } = await auth.client.rpc("sanctuary_chat_history", {
          p_session_id: sessionId,
        });
        if (historyError) {
          console.error("sanctuary_chat_stream_history_failed", { code: historyError.code });
          return json({ ok: false, error: "CHAT_HISTORY_UNAVAILABLE" }, 503);
        }

        const priorMessagesRaw = ((history ?? []) as ChatRow[])
          .filter((item) => (item.role === "user" || item.role === "assistant") && typeof item.content === "string")
          .slice(-8);
        const latest = priorMessagesRaw[priorMessagesRaw.length - 1];
        if (latest?.role === "user" && latest.content.trim() === message) priorMessagesRaw.pop();
        const priorMessages = priorMessagesRaw.slice(-12).map((item) => ({
          role: item.role,
          content: item.content.slice(-2000),
        }));

        const model = process.env.CHATB2K_OPENAI_MODEL || "gpt-4o-mini";
        const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            stream: true,
            max_completion_tokens: 1200,
            messages: [
              {
                role: "system",
                content: "You are ChatB2K, the ResoFit member companion. Be accurate, concise, and practical. Use only member details explicitly present in this conversation or verified application context. Never invent member metrics, weight, rewards, XP, points, orders, or account status. Do not claim an action was completed unless a trusted tool confirms it. For health or training questions, give general guidance and flag when individualized professional advice is needed.",
              },
              ...priorMessages,
              { role: "user", content: message },
            ],
          }),
          signal: request.signal,
        });

        if (!upstream.ok || !upstream.body) {
          console.error("sanctuary_chat_provider_failed", { status: upstream.status });
          return json({ ok: false, error: "CHAT_PROVIDER_UNAVAILABLE" }, 502);
        }

        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        const reader = upstream.body.getReader();
        let assistantContent = "";
        let pending = "";

        const persistAssistant = async () => {
          const content = assistantContent.trim();
          if (!content) return;
          const writerClient = createClient(auth.url, auth.key, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: {
              headers: {
                Authorization: `Bearer ${auth.token}`,
                "x-chatb2k-server-secret": process.env.CHATB2K_SANCTUARY_WRITER_SECRET!,
              },
            },
          });
          const { error } = await writerClient.rpc("sanctuary_chat_save_assistant_message", {
            p_id: crypto.randomUUID(),
            p_session_id: sessionId,
            p_content: content,
          });
          if (error) {
            console.error("sanctuary_chat_assistant_persist_failed", { code: error.code });
            throw new Error("ASSISTANT_PERSISTENCE_FAILED");
          }
        };

        const stream = new ReadableStream<Uint8Array>({
          async pull(controller) {
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  pending += decoder.decode();
                  if (pending.startsWith("data:")) {
                    const payload = pending.slice(5).trim();
                    if (payload && payload !== "[DONE]") {
                      try {
                        const frame = JSON.parse(payload);
                        const delta = frame.choices?.[0]?.delta?.content;
                        if (typeof delta === "string" && delta.length) assistantContent += delta;
                      } catch {
                        // Ignore an incomplete final provider frame.
                      }
                    }
                  }
                  await persistAssistant();
                  controller.close();
                  return;
                }

                pending += decoder.decode(value, { stream: true });
                const lines = pending.split(String.fromCharCode(10)).map((line) =>
                  line.endsWith(String.fromCharCode(13)) ? line.slice(0, -1) : line,
                );
                pending = lines.pop() ?? "";

                for (const line of lines) {
                  if (!line.startsWith("data:")) continue;
                  const payload = line.slice(5).trim();
                  if (!payload || payload === "[DONE]") continue;
                  try {
                    const frame = JSON.parse(payload);
                    const delta = frame.choices?.[0]?.delta?.content;
                    if (typeof delta === "string" && delta.length) {
                      assistantContent += delta;
                      controller.enqueue(encoder.encode(delta));
                    }
                  } catch {
                    // Ignore malformed provider frames; never forward provider metadata to the browser.
                  }
                }
                if (assistantContent.length > 24_000) {
                  await reader.cancel();
                  await persistAssistant();
                  controller.close();
                  return;
                }
                if (assistantContent.length > 0) return;
              }
            } catch (error) {
              console.error("sanctuary_chat_stream_failed", {
                name: error instanceof Error ? error.name : "unknown",
              });
              controller.error(error);
            }
          },
          async cancel() {
            await reader.cancel();
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store, no-transform",
            "X-Content-Type-Options": "nosniff",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
