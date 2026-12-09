import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

type ApiRequest = IncomingMessage & { body?: unknown };
type ApiResponse = ServerResponse;
type ChatRow = { role: "user" | "assistant"; content: string };
type AuthContext = {
  client: ReturnType<typeof createClient>;
  userId: string;
  token: string;
  url: string;
  key: string;
};
type AuthResult = AuthContext | { status: number; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 16_000;
const MAX_PROMPT_CHARS = 12_000;
const MAX_ASSISTANT_CHARS = 24_000;

function sendJson(res: ApiResponse, status: number, body: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

function getBearerToken(req: ApiRequest) {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header ?? "";
  return value.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
}

async function authenticate(req: ApiRequest): Promise<AuthResult> {
  const token = getBearerToken(req);
  if (!token) return { status: 401, error: "AUTHENTICATION_REQUIRED" };

  const url =
    process.env.SUPABASE_URL ??
    process.env.CHATB2K_SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.CHATB2K_SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { status: 503, error: "SUPABASE_NOT_CONFIGURED" };

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return { status: 401, error: "AUTHENTICATION_REQUIRED" };
  return { client, userId: data.user.id, token, url, key };
}

async function readJsonBody(req: ApiRequest, maxBytes: number): Promise<Record<string, unknown>> {
  let raw: string;
  if (req.body !== undefined) {
    raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  } else {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      if (Buffer.concat(chunks).byteLength > maxBytes) {
        throw Object.assign(new Error("MESSAGE_PAYLOAD_TOO_LARGE"), { status: 413 });
      }
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    throw Object.assign(new Error("MESSAGE_PAYLOAD_TOO_LARGE"), { status: 413 });
  }
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_JSON");
    return value as Record<string, unknown>;
  } catch {
    throw Object.assign(new Error("INVALID_JSON"), { status: 400 });
  }
}

function sessionFromUrl(req: ApiRequest) {
  const url = new URL(req.url ?? "/", `https://${req.headers.host ?? "localhost"}`);
  return url.searchParams.get("session_id") ?? "";
}

function isAuthContext(value: AuthResult): value is AuthContext {
  return "client" in value;
}

export async function handleSanctuaryMessages(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const auth = await authenticate(req);
  if (!isAuthContext(auth)) return sendJson(res, auth.status, { ok: false, error: auth.error });

  if (req.method === "GET") {
    const sessionId = sessionFromUrl(req);
    if (!UUID.test(sessionId)) return sendJson(res, 400, { ok: false, error: "INVALID_SESSION_ID" });

    const { data, error } = await auth.client.rpc("sanctuary_chat_history", {
      p_session_id: sessionId,
    });
    if (error) {
      console.error("sanctuary_chat_history_read_failed", { code: error.code });
      return sendJson(res, 503, { ok: false, error: "CHAT_HISTORY_UNAVAILABLE" });
    }
    return sendJson(res, 200, { ok: true, messages: data ?? [] });
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req, 24_000);
  } catch (error) {
    const status = typeof (error as { status?: unknown }).status === "number"
      ? (error as { status: number }).status
      : 400;
    const message = error instanceof Error ? error.message : "INVALID_JSON";
    return sendJson(res, status, { ok: false, error: message });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const sessionId = typeof body.session_id === "string" ? body.session_id : "";
  const role = body.role;
  const content = typeof body.content === "string" ? body.content.trim() : "";

  if (!UUID.test(id) || !UUID.test(sessionId)) {
    return sendJson(res, 400, { ok: false, error: "INVALID_MESSAGE_OR_SESSION_ID" });
  }
  if (role !== "user") return sendJson(res, 400, { ok: false, error: "USER_MESSAGE_ROLE_REQUIRED" });
  if (!content || content.length > MAX_PROMPT_CHARS) {
    return sendJson(res, 400, { ok: false, error: "MESSAGE_CONTENT_REQUIRED_MAX_12000" });
  }

  const { error } = await auth.client.rpc("sanctuary_chat_save_message", {
    p_id: id,
    p_session_id: sessionId,
    p_role: "user",
    p_content: content,
  });
  if (error) {
    console.error("sanctuary_chat_message_write_failed", { code: error.code });
    return sendJson(res, 503, { ok: false, error: "CHAT_MESSAGE_SAVE_FAILED" });
  }
  return sendJson(res, 201, { ok: true });
}

export async function handleSanctuaryStream(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const auth = await authenticate(req);
  if (!isAuthContext(auth)) return sendJson(res, auth.status, { ok: false, error: auth.error });

  const openAiKey = process.env.OPENAI_API_KEY;
  const writerSecret = process.env.CHATB2K_SANCTUARY_WRITER_SECRET;
  if (!openAiKey) return sendJson(res, 503, { ok: false, error: "CHAT_PROVIDER_NOT_CONFIGURED" });
  if (!writerSecret) return sendJson(res, 503, { ok: false, error: "TRUSTED_CHAT_PERSISTENCE_NOT_CONFIGURED" });

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    const status = typeof (error as { status?: unknown }).status === "number"
      ? (error as { status: number }).status
      : 400;
    const message = error instanceof Error ? error.message : "INVALID_JSON";
    return sendJson(res, status, { ok: false, error: message });
  }

  const sessionId = typeof body.session_id === "string" ? body.session_id : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!UUID.test(sessionId)) return sendJson(res, 400, { ok: false, error: "INVALID_SESSION_ID" });
  if (!message || message.length > MAX_PROMPT_CHARS) {
    return sendJson(res, 400, { ok: false, error: "MESSAGE_REQUIRED_MAX_12000" });
  }

  const { data: quotaAllowed, error: quotaError } = await auth.client.rpc("sanctuary_chat_consume_quota");
  if (quotaError) {
    console.error("sanctuary_chat_quota_check_failed", { code: quotaError.code });
    return sendJson(res, 503, { ok: false, error: "CHAT_QUOTA_UNAVAILABLE" });
  }
  if (quotaAllowed !== true) {
    res.setHeader("Retry-After", "600");
    return sendJson(res, 429, { ok: false, error: "CHAT_RATE_LIMITED" });
  }

  const { data: history, error: historyError } = await auth.client.rpc("sanctuary_chat_history", {
    p_session_id: sessionId,
  });
  if (historyError) {
    console.error("sanctuary_chat_stream_history_failed", { code: historyError.code });
    return sendJson(res, 503, { ok: false, error: "CHAT_HISTORY_UNAVAILABLE" });
  }

  const priorMessagesRaw = ((history ?? []) as ChatRow[])
    .filter((item) => (item.role === "user" || item.role === "assistant") && typeof item.content === "string")
    .slice(-8);
  const latest = priorMessagesRaw[priorMessagesRaw.length - 1];
  if (latest?.role === "user" && latest.content.trim() === message) priorMessagesRaw.pop();
  const priorMessages = priorMessagesRaw.map((item) => ({
    role: item.role,
    content: item.content.slice(-2_000),
  }));

  const abortController = new AbortController();
  let disconnected = false;
  req.on("aborted", () => {
    disconnected = true;
    abortController.abort();
  });
  res.on("close", () => {
    if (!res.writableEnded) {
      disconnected = true;
      abortController.abort();
    }
  });

  const model = process.env.CHATB2K_OPENAI_MODEL || "gpt-4o-mini";
  let upstream: Response;
  try {
    upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        stream: true,
        max_completion_tokens: 1_200,
        messages: [
          {
            role: "system",
            content: "You are ChatB2K, the ResoFit member companion. Be accurate, concise, and practical. Use only member details explicitly present in this conversation or verified application context. Never invent member metrics, weight, rewards, XP, points, orders, or account status. Do not claim an action was completed unless a trusted tool confirms it. For health or training questions, give general guidance and flag when individualized professional advice is needed.",
          },
          ...priorMessages,
          { role: "user", content: message },
        ],
      }),
      signal: abortController.signal,
    });
  } catch (error) {
    if (disconnected) return;
    console.error("sanctuary_chat_provider_request_failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return sendJson(res, 502, { ok: false, error: "CHAT_PROVIDER_UNAVAILABLE" });
  }

  if (!upstream.ok || !upstream.body) {
    let providerCode: string | undefined;
    let providerType: string | undefined;
    try {
      const rawError = await upstream.text();
      const parsed = JSON.parse(rawError) as {
        error?: { code?: unknown; type?: unknown };
      };
      if (typeof parsed.error?.code === "string") providerCode = parsed.error.code.slice(0, 80);
      if (typeof parsed.error?.type === "string") providerType = parsed.error.type.slice(0, 80);
    } catch {
      // Provider error bodies are optional; never log raw response content.
    }
    console.error("sanctuary_chat_provider_failed", {
      status: upstream.status,
      code: providerCode,
      type: providerType,
    });
    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get("retry-after");
      if (retryAfter && /^[0-9]+$/.test(retryAfter)) res.setHeader("Retry-After", retryAfter);
      const quotaExceeded = providerCode === "insufficient_quota" || providerType === "insufficient_quota";
      return sendJson(res, 429, {
        ok: false,
        error: quotaExceeded ? "CHAT_PROVIDER_QUOTA_EXCEEDED" : "CHAT_PROVIDER_RATE_LIMITED",
      });
    }
    return sendJson(res, 502, { ok: false, error: "CHAT_PROVIDER_UNAVAILABLE" });
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-transform");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let assistantContent = "";
  let streamComplete = false;

  const persistAssistant = async () => {
    const content = assistantContent.trim();
    if (!content) return;
    const writerClient = createClient(auth.url, auth.key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${auth.token}`,
          "x-chatb2k-server-secret": writerSecret,
        },
      },
    });
    const { error } = await writerClient.rpc("sanctuary_chat_save_assistant_message", {
      p_id: randomUUID(),
      p_session_id: sessionId,
      p_content: content,
    });
    if (error) {
      console.error("sanctuary_chat_assistant_persist_failed", { code: error.code });
      throw new Error("ASSISTANT_PERSISTENCE_FAILED");
    }
  };

  const emitLine = async (line: string) => {
    if (!line.startsWith("data:")) return false;
    const payload = line.slice(5).trim();
    if (!payload) return false;
    if (payload === "[DONE]") {
      streamComplete = true;
      return true;
    }
    try {
      const frame = JSON.parse(payload);
      const delta = frame.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length) {
        const remaining = MAX_ASSISTANT_CHARS - assistantContent.length;
        const piece = delta.slice(0, Math.max(remaining, 0));
        if (piece) {
          assistantContent += piece;
          if (!res.write(piece)) await new Promise<void>((resolve) => res.once("drain", resolve));
        }
        if (assistantContent.length >= MAX_ASSISTANT_CHARS) {
          await reader.cancel();
          streamComplete = true;
          return true;
        }
      }
    } catch {
      // Ignore malformed provider frames; do not forward provider metadata.
    }
    return false;
  };

  try {
    while (!streamComplete && !disconnected) {
      const { done, value } = await reader.read();
      if (done) {
        pending += decoder.decode();
        if (pending) await emitLine(pending);
        break;
      }
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (await emitLine(line.endsWith("\r") ? line.slice(0, -1) : line)) break;
      }
    }
    if (!disconnected) await persistAssistant();
  } catch (error) {
    console.error("sanctuary_chat_stream_failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    if (!disconnected) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }
  } finally {
    if (!streamComplete) {
      try { await reader.cancel(); } catch { /* no-op */ }
    }
    if (!res.writableEnded && !res.destroyed) res.end();
  }
}
