import { createServerFn } from "@tanstack/react-start";
import { requireNoCappnAuth } from "@/lib/no-cappn-auth-middleware";
import { hasPermission } from "@/lib/admin-guard.server";

type Row = Record<string, any>;

export const getNoCappnAffiliateOverview = createServerFn({ method: "GET" })
  .middleware([requireNoCappnAuth])
  .handler(async ({ context }) => {
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) {
      return { ok: false as const, error: "You need the content.manage capability to view affiliate revenue." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [applications, referrals, attributions, payoutRequests, payoutItems, rules] = await Promise.all([
      db.from("chatb2k_affiliate_applications")
        .select("id,user_id,status,created_at,reviewed_at")
        .order("created_at", { ascending: false }).limit(200),
      db.from("referrals")
        .select("id,referrer_id,referred_id,created_at")
        .order("created_at", { ascending: false }).limit(500),
      db.from("chatb2k_referral_attributions")
        .select("id,payment_id,referrer_id,referred_id,eligible_amount_ngn,rate_bps,commission_ngn,status,product_sku,reversed_commission_ngn,created_at")
        .order("created_at", { ascending: false }).limit(500),
      db.from("chatb2k_affiliate_payout_requests")
        .select("id,user_id,amount_ngn,status,requested_at,reviewed_at,paid_at,provider_reference")
        .order("requested_at", { ascending: false }).limit(200),
      db.from("chatb2k_affiliate_payout_items")
        .select("id,payout_request_id,attribution_id,commission_amount_ngn,released_at,paid_at")
        .order("created_at", { ascending: false }).limit(500),
      db.from("chatb2k_commission_rules")
        .select("id,rule_code,scope_type,scope_value,rate_bps,max_rate_bps,payout_min_ngn,attribution_window_days,active")
        .eq("active", true).order("scope_type").limit(100),
    ]);

    const errors = [
      applications.error ? { source: "Affiliate applications", message: applications.error.message } : null,
      referrals.error ? { source: "Referral records", message: referrals.error.message } : null,
      attributions.error ? { source: "Commission attributions", message: attributions.error.message } : null,
      payoutRequests.error ? { source: "Payout requests", message: payoutRequests.error.message } : null,
      payoutItems.error ? { source: "Payout ledger items", message: payoutItems.error.message } : null,
      rules.error ? { source: "Commission rules", message: rules.error.message } : null,
    ].filter(Boolean) as { source: string; message: string }[];

    const applicationRows = (applications.data ?? []) as Row[];
    const referralRows = (referrals.data ?? []) as Row[];
    const attributionRows = (attributions.data ?? []) as Row[];
    const payoutRows = (payoutRequests.data ?? []) as Row[];
    const payoutItemRows = (payoutItems.data ?? []) as Row[];
    const ruleRows = (rules.data ?? []) as Row[];

    const sum = (rows: Row[], field: string) =>
      rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
    const commissionNet = (row: Row) =>
      Math.max(0, Number(row.commission_ngn ?? 0) - Number(row.reversed_commission_ngn ?? 0));
    const byStatus = (rows: Row[], field = "status") =>
      rows.reduce((counts: Record<string, number>, row) => {
        const key = String(row[field] ?? "unknown");
        counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      }, {});

    const paidItems = payoutItemRows.filter((row) => Boolean(row.paid_at));
    const recentAttributions = attributionRows.slice(0, 12).map((row) => ({
      id: row.id,
      partner_label: String(row.referrer_id ?? "").slice(0, 8) || "Partner",
      product_sku: row.product_sku ?? "Unspecified product",
      eligible_amount_ngn: Number(row.eligible_amount_ngn ?? 0),
      commission_ngn: commissionNet(row),
      rate_bps: Number(row.rate_bps ?? 0),
      status: row.status,
      created_at: row.created_at,
    }));

    return {
      ok: true as const,
      generated_at: new Date().toISOString(),
      summary: {
        approved_partners: applicationRows.filter((row) => row.status === "approved").length,
        pending_applications: applicationRows.filter((row) => row.status === "pending").length,
        referral_records: referralRows.length,
        commission_attributions: attributionRows.length,
        net_commission_ngn: attributionRows.reduce((total, row) => total + commissionNet(row), 0),
        pending_commission_ngn: attributionRows.filter((row) => row.status === "pending").reduce((total, row) => total + commissionNet(row), 0),
        approved_commission_ngn: attributionRows.filter((row) => row.status === "approved").reduce((total, row) => total + commissionNet(row), 0),
        requested_commission_ngn: attributionRows.filter((row) => row.status === "requested").reduce((total, row) => total + commissionNet(row), 0),
        paid_commission_ngn: sum(paidItems, "commission_amount_ngn"),
        payout_minimum_ngn: ruleRows.reduce((minimum, row) => Math.max(minimum, Number(row.payout_min_ngn ?? 0)), 5000),
        active_rules: ruleRows.length,
        payout_requests: payoutRows.length,
        paid_payout_requests: payoutRows.filter((row) => row.status === "paid").length,
        held_payout_requests: payoutRows.filter((row) => row.status === "on_hold").length,
      },
      application_status_counts: byStatus(applicationRows),
      attribution_status_counts: byStatus(attributionRows),
      payout_status_counts: byStatus(payoutRows),
      rules: ruleRows.map((row) => ({
        code: row.rule_code,
        scope: row.scope_value,
        scope_type: row.scope_type,
        rate_bps: Number(row.rate_bps ?? 0),
        max_rate_bps: Number(row.max_rate_bps ?? 0),
        attribution_window_days: Number(row.attribution_window_days ?? 30),
      })),
      recent_attributions: recentAttributions,
      errors,
    };
  });
