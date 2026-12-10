import { createClient } from "@supabase/supabase-js";

const url =
  process.env.SUPABASE_URL ||
  process.env.CHATB2K_SUPABASE_URL ||
  process.env.RESOFLEX_EDGE_SUPABASE_URL;

let serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.RESOFLEX_EDGE_SUPABASE_SERVICE_ROLE_KEY ||
  "";

if (!serviceKey && process.env.SUPABASE_SECRET_KEYS) {
  try {
    const parsed = JSON.parse(process.env.SUPABASE_SECRET_KEYS);
    if (typeof parsed.default === "string") serviceKey = parsed.default;
  } catch {
    // Ignore malformed optional secret bundles and fail closed below.
  }
}

if (!url || !serviceKey) {
  throw new Error("Supabase server credentials are not configured.");
}

export const supabaseAdmin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
