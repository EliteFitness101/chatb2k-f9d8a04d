import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Panel, StatCard, StatusPill } from "@/components/admin/AdminUI";
import { getNoCappnAffiliateOverview } from "@/lib/no-cappn-affiliate.functions";

const ngn = (amount: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(amount);

export function NoCappnAffiliateRevenuePanel() {
  const loadOverview = useServerFn(getNoCappnAffiliateOverview);
  const { data, isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: ["no-cappn-affiliate-revenue"],
    queryFn: () => loadOverview(),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });

  if (isLoading) {
    return <Panel title="Affiliate & creator revenue"><p className="text-xs text-muted-foreground">Loading verified affiliate records…</p></Panel>;
  }
  if (error || !data || !data.ok) {
    return <Panel title="Affiliate & creator revenue"><p className="text-xs text-muted-foreground">{data?.ok === false ? data.error : "Affiliate records could not be loaded."}</p></Panel>;
  }

  const summary = data.summary;
  return (
    <Panel title="Affiliate & creator revenue">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs text-muted-foreground">
          Read-only production ledger view. Commission is counted only when the canonical payment attribution record exists; clicks and campaign visits are not earnings.
        </p>
        <StatusPill value={`${summary.active_rules} active commission rules`} />
      </div>
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Approved partners" value={summary.approved_partners} hint={`${summary.pending_applications} pending applications`} />
        <StatCard label="Referral records" value={summary.referral_records} hint="Persisted referral relationships" />
        <StatCard label="Commission attributions" value={summary.commission_attributions} hint="Successful-payment attribution rows" />
        <StatCard label="Net recorded commission" value={ngn(summary.net_commission_ngn)} hint="After recorded reversals" />
        <StatCard label="Pending commission" value={ngn(summary.pending_commission_ngn)} hint="Awaiting commission review" />
        <StatCard label="Approved commission" value={ngn(summary.approved_commission_ngn)} hint="Approved, not necessarily paid" />
        <StatCard label="Paid commission ledger" value={ngn(summary.paid_commission_ngn)} hint="Payout items with paid timestamps" />
        <StatCard label="Payout threshold" value={ngn(summary.payout_minimum_ngn)} hint={`${summary.payout_requests} payout requests · ${summary.held_payout_requests} held`} />
      </section>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
        <div>
          <p className="text-[10px] uppercase tracking-[.25em] text-muted-foreground">Recent commission attribution</p>
          <div className="mt-3 space-y-3">
            {data.recent_attributions.length ? data.recent_attributions.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3 last:border-0">
                <div className="min-w-0">
                  <p className="text-sm">{row.product_sku}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">Partner ref {row.partner_label} · {new Date(row.created_at).toLocaleString()} · {(row.rate_bps / 100).toFixed(2)}%</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">{ngn(row.commission_ngn)}</p>
                  <StatusPill value={row.status} />
                </div>
              </div>
            )) : <p className="rounded-sm border border-[var(--glass-border)] p-4 text-xs text-muted-foreground">No commission attributions have been recorded in production.</p>}
          </div>
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-[.25em] text-muted-foreground">Active commission rules</p>
          <div className="mt-3 space-y-2">
            {data.rules.map((rule) => (
              <div key={rule.code} className="flex items-center justify-between gap-3 rounded-sm border border-[var(--glass-border)] bg-[var(--ink)]/35 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{rule.scope || rule.code}</p>
                  <p className="text-[10px] text-muted-foreground">{rule.scope_type} · {rule.attribution_window_days}-day attribution</p>
                </div>
                <p className="shrink-0 text-xs font-semibold text-gold">{(rule.rate_bps / 100).toFixed(2)}%</p>
              </div>
            ))}
            {!data.rules.length && <p className="text-xs text-muted-foreground">No active commission rules returned.</p>}
          </div>
        </div>
      </div>

      {data.errors.length > 0 ? (
        <div className="mt-5 rounded-sm border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="text-xs font-semibold text-amber-200">Affiliate data-source exceptions</p>
          {data.errors.map((item) => <p key={item.source} className="mt-1 text-[10px] text-muted-foreground">{item.source}: {item.message}</p>)}
        </div>
      ) : null}
      <p className="mt-4 text-[10px] text-muted-foreground">Last refreshed: {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleString() : new Date(data.generated_at).toLocaleString()} · Payout status is displayed from the existing ledger; this panel does not initiate payments or approve commissions.</p>
    </Panel>
  );
}
