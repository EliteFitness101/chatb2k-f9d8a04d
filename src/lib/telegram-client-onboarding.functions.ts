import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

type TelegramInitUser = { id: number; username?: string; first_name?: string; last_name?: string };

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<{ user: TelegramInitUser; authDate: number }> {
  if (!initData || initData.length > 8192) throw new Error("Open this page inside the ChatB2K Telegram bot.");
  const params = new URLSearchParams(initData);
  const suppliedHash = params.get("hash") ?? "";
  const authDate = Number(params.get("auth_date") ?? 0);
  const userRaw = params.get("user");
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash) || !Number.isSafeInteger(authDate) || !userRaw) {
    throw new Error("Telegram identity data is incomplete. Reopen the dashboard from Telegram.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 60 || now - authDate > 900) throw new Error("Telegram session expired. Reopen the dashboard from the ChatB2K bot.");
  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash" && key !== "signature")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const secretKey = await hmacSha256(new TextEncoder().encode("WebAppData"), botToken);
  const calculatedHash = hex(await crypto.subtle.sign(
    "HMAC",
    await crypto.subtle.importKey("raw", secretKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    new TextEncoder().encode(dataCheckString),
  ));
  if (!constantTimeEqual(calculatedHash, suppliedHash.toLowerCase())) throw new Error("Telegram identity could not be verified.");
  let user: TelegramInitUser;
  try { user = JSON.parse(userRaw) as TelegramInitUser; } catch { throw new Error("Telegram identity payload is invalid."); }
  if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("Telegram user identity is invalid.");
  return { user, authDate };
}

export const createTelegramClientOnboardingRequest = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    initData: z.string().min(1).max(8192),
    clientName: z.string().trim().min(2).max(120),
    niche: z.string().trim().min(2).max(120),
    proposedBotUsername: z.string().trim().regex(/^[A-Za-z0-9_]{5,32}bot$/i),
  }).parse(input))
  .handler(async ({ data }) => {
    try {
      const { data: token, error: tokenError } = await (supabaseAdmin as any)
        .rpc("chatb2k_get_runtime_secret", { p_name: "CHATB2K_MASTER_TOKEN" });
      if (tokenError || typeof token !== "string" || token.length < 20) {
        throw new Error("ChatB2K managed-bot credentials are not available.");
      }
      const { user, authDate } = await verifyTelegramInitData(data.initData, token);
      const { data: admin, error: adminError } = await (supabaseAdmin as any)
        .from("chatb2k_telegram_admins")
        .select("telegram_user_id, role_code, status")
        .eq("telegram_user_id", user.id)
        .eq("status", "active")
        .maybeSingle();
      if (adminError || !admin || admin.role_code !== "super_admin") {
        throw new Error("This Telegram account is not authorized to register managed client bots.");
      }
      const managerResponse = await fetch("https://api.telegram.org/bot" + token + "/getMe", {
        method: "GET",
        signal: AbortSignal.timeout(10000),
      });
      const managerPayload = await managerResponse.json().catch(() => null);
      if (!managerResponse.ok || managerPayload?.ok !== true || managerPayload?.result?.can_manage_bots !== true) {
        throw new Error("ChatB2K master bot is not enabled for managed-bot creation. Enable the managed-bot manager permission in Telegram before registering clients.");
      }

      const username = data.proposedBotUsername.replace(/^@/, "").toLowerCase();
      const { data: existing, error: existingError } = await (supabaseAdmin as any)
        .from("client_bot_provisioning_jobs")
        .select("id, status, proposed_bot_username")
        .eq("requested_by_telegram_id", user.id)
        .ilike("proposed_bot_username", username)
        .eq("status", "requested")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingError) throw new Error("Could not check existing onboarding requests.");
      if (existing) {
        const url = new URL("https://t.me/newbot/ChatB2K_bot/" + username);
        url.searchParams.set("name", data.clientName);
        return { ok: true as const, requestId: existing.id, status: existing.status, telegramCreateUrl: url.toString(), reused: true };
      }

      const idempotencyKey = "telegram-client-request:" + crypto.randomUUID();
      const { data: job, error: insertError } = await (supabaseAdmin as any)
        .from("client_bot_provisioning_jobs")
        .insert({
          idempotency_key: idempotencyKey,
          requested_by_telegram_id: user.id,
          client_name: data.clientName.trim(),
          niche: data.niche.trim(),
          proposed_bot_username: username,
          status: "requested",
          metadata: {
            source: "chatb2k_telegram_mini_app",
            requested_by_admin_telegram_id: user.id,
            requester_username: user.username ?? null,
            telegram_auth_date: authDate,
            manager_bot: "ChatB2K_bot",
          },
        })
        .select("id, status")
        .single();
      if (insertError || !job) throw new Error("Client onboarding request could not be saved. Please retry.");
      const telegramUrl = new URL("https://t.me/newbot/ChatB2K_bot/" + username);
      telegramUrl.searchParams.set("name", data.clientName.trim());
      return { ok: true as const, requestId: job.id, status: job.status, telegramCreateUrl: telegramUrl.toString(), reused: false };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : "Client onboarding failed." };
    }
  });
