import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const createTelegramClientOnboardingRequest = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    initData: z.string().min(1).max(8192),
    agencyId: z.string().uuid().optional(),
    sessionToken: z.string().min(20).max(8192).optional(),
    clientName: z.string().trim().min(2).max(120),
    niche: z.string().trim().min(2).max(120),
    proposedBotUsername: z.string().trim().regex(/^[A-Za-z0-9_]{5,32}bot$/i),
  }).parse(input))
  .handler(async ({ data }) => {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!supabaseUrl || !publishableKey) {
      return { ok: false as const, error: "ChatB2K service configuration is incomplete. Contact support." };
    }
    try {
      const response = await fetch(
        supabaseUrl.replace(/\/$/, "") + "/functions/v1/telegram-master-webhook/client-onboarding/register",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            apikey: publishableKey,
            authorization: "Bearer " + (data.sessionToken || publishableKey),
          },
          body: JSON.stringify(data),
          signal: AbortSignal.timeout(20000),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        return { ok: false as const, error: typeof result?.error === "string" ? result.error : "Client onboarding could not be completed." };
      }
      return result as {
        ok: true;
        requestId: string;
        status: string;
        telegramCreateUrl: string;
        reused: boolean;
        managerPermissionEnabled: boolean;
      };
    } catch {
      return { ok: false as const, error: "ChatB2K onboarding service is temporarily unavailable. Please retry." };
    }
  });
