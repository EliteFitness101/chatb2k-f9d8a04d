import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY")!;
if (!PAYSTACK_SECRET_KEY?.startsWith("sk_live_")) throw new Error("Production Paystack live secret is required");
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const json = (status: number, body: unknown, origin = "") => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  },
});

async function paystack(path: string, body: unknown) {
  const response = await fetch("https://api.paystack.co" + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + PAYSTACK_SECRET_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.status !== true) {
    console.error("No Cappn Paystack request failed", { path, status: response.status, message: payload?.message ?? null });
    throw new Error("paystack_request_failed");
  }
  return payload.data;
}

async function getUsdNgnRate() {
  const response = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8000) });
  const payload = await response.json().catch(() => null);
  const rate = Number(payload?.rates?.NGN);
  const updated = Number(payload?.time_last_update_unix);
  if (!response.ok || payload?.result !== "success" || !Number.isFinite(rate) || rate <= 0 ||
      !Number.isFinite(updated) || Date.now() - updated * 1000 > 48 * 60 * 60 * 1000) {
    throw new Error("fx_quote_unavailable");
  }
  return { rate, source: "open.er-api.com", updated_at: new Date(updated * 1000).toISOString() };
}

function slugify(value: string) {
  const base = value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "no-cappn-agency";
  return base + "-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const allowed = new Set(["https://chatb2k.resofit.fit", "https://resofit.fit", "https://www.resofit.fit"]);
  const corsOrigin = allowed.has(origin) ? origin : "https://chatb2k.resofit.fit";
  if (req.method === "OPTIONS") return new Response("ok", { headers: { "Access-Control-Allow-Origin": corsOrigin, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" } });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, corsOrigin);

  try {
    const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return json(401, { error: "authentication_required" }, corsOrigin);
    const { data: { user }, error: userError } = await admin.auth.getUser(bearer);
    if (userError || !user?.id || !user.email || !user.email_confirmed_at) return json(403, { error: "verified_client_account_required" }, corsOrigin);

    const body = await req.json().catch(() => null);
    if (!body || !["quote", "authorize"].includes(String(body.action))) return json(400, { error: "invalid_action" }, corsOrigin);

    if (body.action === "quote") {
      const agencyName = String(body.agency_name ?? "").trim().slice(0, 120);
      if (agencyName.length < 2) return json(400, { error: "agency_name_required" }, corsOrigin);
      const fx = await getUsdNgnRate();
      const amountNgn = Math.round(99 * fx.rate);
      if (!Number.isSafeInteger(amountNgn) || amountNgn < 100) return json(503, { error: "invalid_fx_quote" }, corsOrigin);

      let { data: plan, error: planLookupError } = await admin.from("no_cappn_billing_plans")
        .select("paystack_plan_code").eq("amount_ngn", amountNgn).maybeSingle();
      if (planLookupError) throw planLookupError;
      if (!plan) {
        const created = await paystack("/plan", {
          name: "No Cappn Agency Workspace — USD 99 equivalent",
          amount: amountNgn * 100,
          interval: "monthly",
          currency: "NGN",
        });
        const planCode = String(created?.plan_code ?? "");
        if (!planCode) throw new Error("paystack_plan_code_missing");
        const { error: planInsertError } = await admin.from("no_cappn_billing_plans").insert({
          amount_ngn: amountNgn, usd_monthly: 99, fx_rate: fx.rate,
          fx_source: fx.source, paystack_plan_code: planCode,
        });
        if (planInsertError && planInsertError.code !== "23505") throw planInsertError;
        const { data: savedPlan, error: savedPlanError } = await admin.from("no_cappn_billing_plans")
          .select("paystack_plan_code").eq("amount_ngn", amountNgn).single();
        if (savedPlanError) throw savedPlanError;
        plan = savedPlan;
      }

      const reference = "NC-" + Date.now() + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();
      const slug = slugify(agencyName);
      const { error: checkoutError } = await admin.from("no_cappn_billing_checkouts").insert({
        reference, auth_user_id: user.id, email: user.email.trim().toLowerCase(),
        agency_name: agencyName, agency_slug: slug, usd_monthly: 99,
        fx_rate: fx.rate, fx_source: fx.source, amount_ngn: amountNgn,
        currency: "NGN", paystack_plan_code: plan.paystack_plan_code,
        status: "quote_pending", recurring_consent: false,
        metadata: { fx_updated_at: fx.updated_at, quote_created_at: new Date().toISOString() },
      });
      if (checkoutError) throw checkoutError;
      return json(200, {
        ok: true, reference, usd_monthly: 99, amount_ngn: amountNgn,
        currency: "NGN", fx_rate: fx.rate, fx_source: fx.source,
        fx_updated_at: fx.updated_at, authorization_amount_ngn: 50,
        authorization_refundable: true, expires_in_minutes: 45,
      }, corsOrigin);
    }

    const reference = String(body.reference ?? "").trim();
    if (!/^NC-[A-Z0-9-]{12,80}$/.test(reference) || body.recurring_consent !== true) {
      return json(400, { error: "explicit_recurring_consent_and_checkout_reference_required" }, corsOrigin);
    }
    const { data: checkout, error: checkoutLookupError } = await admin.from("no_cappn_billing_checkouts")
      .select("reference,auth_user_id,email,amount_ngn,currency,paystack_plan_code,status,recurring_consent,expires_at")
      .eq("reference", reference).eq("auth_user_id", user.id).maybeSingle();
    if (checkoutLookupError) throw checkoutLookupError;
    if (!checkout || checkout.email !== user.email.trim().toLowerCase()) return json(404, { error: "checkout_not_found" }, corsOrigin);
    if (checkout.status !== "quote_pending" || new Date(checkout.expires_at).getTime() <= Date.now()) {
      return json(409, { error: "quote_expired_or_already_used" }, corsOrigin);
    }

    const consentAt = new Date().toISOString();
    const { data: updated, error: consentError } = await admin.from("no_cappn_billing_checkouts").update({
      recurring_consent: true, recurring_consent_at: consentAt,
      recurring_consent_version: "no-cappn-recurring-v1", status: "authorization_pending",
      metadata: { consent_source: "client_enrollment", consent_ip_present: Boolean(req.headers.get("x-forwarded-for")) },
      updated_at: consentAt,
    }).eq("reference", reference).eq("auth_user_id", user.id).eq("status", "quote_pending")
      .select("reference").maybeSingle();
    if (consentError) throw consentError;
    if (!updated) return json(409, { error: "checkout_already_submitted" }, corsOrigin);

    const callbackUrl = "https://chatb2k.resofit.fit/agency/no-cappn/workspace?authorization=return";
    const initialized = await paystack("/transaction/initialize", {
      email: checkout.email,
      amount: 5000,
      currency: "NGN",
      callback_url: callbackUrl,
      channels: ["card"],
      metadata: {
        checkout_channel: "no_cappn_card_auth",
        checkout_reference: reference,
        authorization_amount_kobo: 5000,
        recurring_consent: true,
        recurring_consent_at: consentAt,
        recurring_consent_version: "no-cappn-recurring-v1",
        monthly_amount_ngn: checkout.amount_ngn,
        monthly_currency: "NGN",
        monthly_usd_reference: 99,
        paystack_plan_code: checkout.paystack_plan_code,
        auth_user_id: user.id,
      },
    });
    const transactionReference = String(initialized?.reference ?? "");
    const authorizationUrl = String(initialized?.authorization_url ?? "");
    if (!transactionReference || !authorizationUrl) throw new Error("paystack_authorization_url_missing");
    const { error: referenceUpdateError } = await admin.from("no_cappn_billing_checkouts")
      .update({ verification_transaction_reference: transactionReference, updated_at: new Date().toISOString() })
      .eq("reference", reference);
    if (referenceUpdateError) throw referenceUpdateError;
    return json(200, { ok: true, authorization_url: authorizationUrl, reference, authorization_amount_ngn: 50 }, corsOrigin);
  } catch (error) {
    console.error("No Cappn billing initialization failed", String(error));
    return json(500, { error: error instanceof Error && error.message === "fx_quote_unavailable" ? "fx_quote_unavailable" : "no_cappn_checkout_initialization_failed" }, corsOrigin);
  }
});
