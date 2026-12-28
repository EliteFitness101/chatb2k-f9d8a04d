import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { productBySku } from "@/lib/catalog";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { publishEvent } from "@/lib/events.server";

const InitSchema = z.object({
  email: z.string().email(), name: z.string().min(1),
  items: z.array(z.object({ sku: z.string(), quantity: z.number().int().positive() })).min(1),
  rsid: z.string().max(64).optional(), utm: z.record(z.string(), z.string().max(256)).optional(),
  source: z.string().max(64).optional(), variant: z.string().max(64).optional(),
});

export const initPaystackTransaction = createServerFn({ method: "POST" })
  .inputValidator((data) => InitSchema.parse(data))
  .handler(async ({ data }) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) return { ok: false as const, error: "Paystack not configured" };

    let amountKobo = 0;
    const lines: { sku: string; title: string; quantity: number; unit: number; category: string }[] = [];
    for (const item of data.items) {
      const uiProduct = productBySku(item.sku);
      const { data: canonical, error: canonicalError } = await supabaseAdmin
        .from("products")
        .select("sku,title,variant_price,product_type,published,fulfillment_mode")
        .eq("sku", item.sku)
        .maybeSingle();

      // A database row is authoritative: never bypass an unpublished or invalid
      // canonical product. The server-owned catalog is the fallback only when
      // this SKU has not yet been seeded into public.products.
      if (canonicalError) {
        console.error("[paystack] canonical product lookup failed", item.sku, canonicalError);
        return { ok: false as const, error: "Product pricing could not be verified. Please try again." };
      }
      if (data.source === "chatb2k" && !canonical) {
        return { ok: false as const, error: `Product ${item.sku} is not mapped to a published ResoFit product and cannot enter ChatB2K checkout` };
      }
      if (data.source === "chatb2k" && canonical?.fulfillment_mode !== "physical" && item.sku !== "res-dig-reset") {
        return { ok: false as const, error: "This digital product is not enabled for ChatB2K checkout because its delivery readiness has not been verified." };
      }
      if (canonical && !canonical.published) {
        return { ok: false as const, error: `Product ${item.sku} is not currently available for secure checkout` };
      }

      const canonicalPrice = canonical?.variant_price == null
        ? null
        : Number(canonical.variant_price);
      const catalogPrice = uiProduct ? uiProduct.ngnMinor / 100 : null;
      const unitMajor = canonicalPrice ?? catalogPrice;
      if (!uiProduct && !canonical) {
        return { ok: false as const, error: `Product ${item.sku} is not currently available for secure checkout` };
      }
      if (unitMajor == null || !Number.isFinite(unitMajor) || unitMajor <= 0) {
        return { ok: false as const, error: `Product ${item.sku} has no valid production price` };
      }

      const unitMinor = Math.round(unitMajor * 100);
      const category = uiProduct?.category ?? canonical?.product_type ?? "digital";
      amountKobo += unitMinor * item.quantity;
      lines.push({
        sku: canonical?.sku ?? uiProduct!.sku,
        title: canonical?.title ?? uiProduct!.title,
        quantity: item.quantity,
        unit: unitMinor,
        category,
      });
    }

    const reference = `RES-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const amountMajor = amountKobo / 100;
    const first = lines[0];

    // Canonical Supabase RPC owns pending-payment creation. This keeps the
    // financial boundary centralized and avoids public table privileges.
    const { data: paymentResult, error: paymentError } = await supabaseAdmin.rpc("create_chatb2k_pending_payment", {
      p_amount: amountMajor,
      p_currency: "NGN",
      p_customer_email: data.email,
      p_funnel_origin: "chatb2k",
      p_paystack_ref: reference,
      p_product_sku: first?.sku ?? null,
      p_rsid: data.rsid ?? null,
      p_plan_type: first?.category ?? "commerce",
    });

    if (paymentError || !paymentResult?.ok) {
      // Compatibility path for a stale PostgREST/RPC deployment. This remains
      // server-only and uses the service-role client, so the hardened public
      // table permissions are unchanged. The reference remains unique to keep
      // retries idempotent at the payment-record boundary.
      console.error("[paystack] canonical pending payment RPC failed", {
        code: paymentError?.code ?? null,
        message: paymentError?.message ?? paymentResult?.error ?? null,
        details: paymentError?.details ?? null,
        hint: paymentError?.hint ?? null,
        reference,
      });

      const { error: fallbackError } = await supabaseAdmin.from("payments").insert({
        amount: amountMajor,
        gross_amount: amountMajor,
        currency: "NGN",
        customer_email: data.email,
        funnel_origin: "chatb2k",
        paystack_ref: reference,
        product_sku: first?.sku ?? null,
        rsid: data.rsid ?? null,
        status: "pending",
        gateway_response: null,
        plan_type: first?.category ?? "commerce",
      });

      if (fallbackError) {
        console.error("[paystack] fallback pending payment creation failed", {
          code: fallbackError.code,
          message: fallbackError.message,
          details: fallbackError.details,
          hint: fallbackError.hint,
          reference,
        });
        return { ok: false as const, error: "Could not create payment record" };
      }
    }

    await publishEvent("OrderCreated", reference, reference, {
      reference, amount_minor: amountKobo, amount: amountMajor, currency: "NGN",
      email: data.email, name: data.name, rsid: data.rsid ?? null, utm: data.utm ?? {},
      sku: first?.sku ?? null, items: lines, high_ticket: amountKobo >= 38_000_000,
    });

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: data.email, amount: amountKobo, currency: "NGN", reference,
        metadata: {
          name: data.name, rsid: data.rsid ?? null, utm: data.utm ?? {}, source: data.source ?? null,
          variant: data.variant ?? null, sku: first?.sku ?? null, funnel_origin: "chatb2k",
          high_ticket: amountKobo >= 38_000_000,
        },
      }),
    });

    const json = (await res.json()) as {
      status: boolean; message: string;
      data?: { authorization_url: string; access_code: string; reference: string };
    };

    if (!res.ok || !json.status || !json.data) {
      await supabaseAdmin.from("payments")
        .update({ status: "failed", gateway_response: json.message || "Paystack init failed" })
        .eq("paystack_ref", reference);
      return { ok: false as const, error: json.message || "Paystack init failed" };
    }

    return {
      ok: true as const, reference, access_code: json.data.access_code,
      authorization_url: json.data.authorization_url, amount: amountKobo,
      publicKey: process.env.PAYSTACK_PUBLIC_KEY ?? null,
    };
  });

export const verifyPaystackTransaction = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ reference: z.string() }).parse(data))
  .handler(async ({ data }) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) return { ok: false as const, error: "Not configured" };
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(data.reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const json = (await res.json()) as { status: boolean; data?: { status: string; amount: number } };
    if (!json.status || !json.data) return { ok: false as const, error: "Verify failed" };
    const paystackStatus = json.data.status;
    const mapped = paystackStatus === "success" ? ("paid" as const)
      : paystackStatus === "failed" || paystackStatus === "reversed" ? ("failed" as const) : ("pending" as const);
    return { ok: true as const, status: mapped };
  });

export const getOrderByReference = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ reference: z.string() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });
    const { data: payment } = await supabaseAdmin.from("payments").select("*").eq("paystack_ref", data.reference).maybeSingle();
    return { order: payment };
  });
