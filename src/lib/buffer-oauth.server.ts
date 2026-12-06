import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const SESSION_COOKIE = "rf_auth_session_v1";

function parseCookies(header: string) {
  const out = new Map<string, string>();
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    try { out.set(key, decodeURIComponent(raw)); } catch { out.set(key, raw); }
  }
  return out;
}

function sessionAccessToken(header: string) {
  const cookies = parseCookies(header);
  const count = Number(cookies.get(SESSION_COOKIE + "_count") ?? "0");
  if (!Number.isInteger(count) || count < 1 || count > 64) return null;
  let serialized = "";
  for (let i = 0; i < count; i++) {
    const chunk = cookies.get(SESSION_COOKIE + "_" + i);
    if (chunk === undefined) return null;
    serialized += chunk;
  }
  try {
    const session = JSON.parse(serialized);
    return typeof session?.access_token === "string" ? session.access_token : null;
  } catch { return null; }
}

export async function authenticatedUser(cookieHeader: string) {
  const accessToken = sessionAccessToken(cookieHeader);
  const url = process.env.CHATB2K_SUPABASE_URL ?? process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.CHATB2K_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!accessToken || !url || !key) return null;
  const supabase = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getClaims(accessToken);
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string" || !userId) return null;
  return { userId, accessToken, supabase };
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function fromHex(value: string) {
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error("Buffer token encryption key must be 32-byte hex.");
  return new Uint8Array(value.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
}

export async function encryptBufferTokens(tokens: unknown) {
  const secret = process.env.BUFFER_TOKEN_ENCRYPTION_KEY;
  if (!secret) throw new Error("Buffer token encryption is not configured.");
  const key = await crypto.subtle.importKey("raw", fromHex(secret), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(tokens));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded));
  const tag = encrypted.slice(encrypted.length - 16);
  const ciphertext = encrypted.slice(0, encrypted.length - 16);
  return { token_ciphertext: hex(ciphertext), token_iv: hex(iv), token_tag: hex(tag) };
}

export async function bufferGraphQL<T = any>(accessToken: string, query: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, ...(variables ? { variables } : {}) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.errors?.length) {
    const message = body.errors?.map((e: any) => e.message).join("; ") || `Buffer API returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return body.data as T;
}

export async function decryptBufferTokens(row: { token_ciphertext: string; token_iv: string; token_tag: string }) {
  const secret = process.env.BUFFER_TOKEN_ENCRYPTION_KEY;
  if (!secret) throw new Error("Buffer token encryption is not configured.");
  const key = await crypto.subtle.importKey("raw", fromHex(secret), "AES-GCM", false, ["decrypt"]);
  const ciphertext = new Uint8Array(row.token_ciphertext.match(/.{2}/g)?.map((b) => parseInt(b, 16)) ?? []);
  const iv = new Uint8Array(row.token_iv.match(/.{2}/g)?.map((b) => parseInt(b, 16)) ?? []);
  const tag = new Uint8Array(row.token_tag.match(/.{2}/g)?.map((b) => parseInt(b, 16)) ?? []);
  if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) throw new Error("Stored Buffer token is malformed.");
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext); combined.set(tag, ciphertext.length);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, combined);
  return JSON.parse(new TextDecoder().decode(plaintext)) as { access_token: string; refresh_token: string | null };
}
