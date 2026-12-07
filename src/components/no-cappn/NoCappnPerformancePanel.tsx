import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getNoCappnAdminPerformance, getNoCappnAgencyPerformance } from "@/lib/no-cappn-performance.functions";

const shell = "rounded-xl border border-[var(--glass-border)] bg-[var(--ink-soft)]/35 backdrop-blur-xl";
const label = "text-[10px] uppercase tracking-[0.25em] text-muted-foreground";

export function NoCappnAgencyPerformancePanel({ agencyId }: { agencyId: string }) {
  const load = useServerFn(getNoCappnAgencyPerformance);
  const { data, isLoading, error } = useQuery({
    queryKey: ["no-cappn-agency-performance", agencyId],
    queryFn: () => load({ data: { agencyId } }),
    enabled: Boolean(agencyId),
    refetchInterval: 60_000,
  });
  if (isLoading) return <section className={shell + " p-5 text-sm text-muted-foreground"}>Loading publishing and conversion activity…</section>;
  if (error || !data?.ok) return <section className={shell + " p-5 text-sm text-muted-foreground"}>Performance data is currently unavailable. Connect and verify the agency Buffer account, then refresh.</section>;
  const s = data.summary;
  return (
    <section className={shell + " space-y-5 p-5"}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className={label}>Creator intelligence · private workspace</p><h2 className="mt-2 text-xl font-semibold">Publishing & conversion activity</h2></div>
        <p className="text-[10px] text-muted-foreground">Snapshot {new Date(data.freshness).toLocaleString()}</p>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          ["Published", s.published], ["Scheduled", s.scheduled], ["Failed", s.failed],
          ["Reactions", s.reactions], ["Comments", s.comments], ["Tracked conversions", data.conversionTrackingAvailable ? s.conversions : "—"],
        ].map(([name, value]) => <div key={name} className="rounded-lg border border-[var(--glass-border)] p-3"><p className={label}>{name}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div><p className={label}>Buffer connection</p><p className="mt-1 text-sm">{data.connection ? data.connection.account_name || data.connection.label || "Connected account" : "Not connected"}</p><p className="text-xs text-muted-foreground">{data.connection?.last_verified_at ? "Last verified " + new Date(data.connection.last_verified_at).toLocaleString() : "Connection verification pending"}</p></div>
          <div className="space-y-2">
            {(data.channels ?? []).map((channel: any) => <div key={channel.channel_id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--glass-border)] px-3 py-2"><div><p className="text-sm font-medium">{channel.name || channel.handle || channel.platform}</p><p className="text-xs text-muted-foreground">{channel.platform} · {channel.handle || channel.channel_id}</p></div><span className="text-[10px] text-muted-foreground">{channel.provider_disconnected ? "Disconnected" : channel.is_verified ? "Verified" : "Status unverified"}</span></div>)}
            {!data.channels?.length ? <p className="text-xs text-muted-foreground">No active channels are recorded for this connection.</p> : null}
          </div>
        </div>
        <div>
          <p className={label}>Recent managed publishing receipts</p>
          <div className="mt-2 space-y-2">
            {(data.publications ?? []).slice(0, 6).map((post: any) => <div key={post.id} className="rounded-lg border border-[var(--glass-border)] p-3"><div className="flex justify-between gap-2"><p className="text-sm font-medium">{post.platform}</p><span className="text-[10px] uppercase text-muted-foreground">{post.status}</span></div><p className="mt-1 text-xs text-muted-foreground">{post.published_at ? "Published " + new Date(post.published_at).toLocaleString() : post.scheduled_at ? "Scheduled " + new Date(post.scheduled_at).toLocaleString() : "Created " + new Date(post.created_at).toLocaleString()}</p><p className="mt-1 text-[10px] text-muted-foreground">{post.buffer_post_id ? "Buffer receipt " + post.buffer_post_id : "Provider post ID not recorded"}</p></div>)}
            {!data.publications?.length ? <p className="text-xs text-muted-foreground">No managed publishing receipts recorded yet.</p> : null}
          </div>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Metrics shown here are only those stored with managed publishing receipts and attributed funnel events. Conversion tracking is unavailable until secure, tenant-bound attribution is implemented; unverified public events are excluded. Comment totals do not expose individual comment threads or reply controls. Buffer-native drafts and scheduled posts not represented in the managed ledger are not included in these counts.</p>
    </section>
  );
}

export function NoCappnAdminPerformancePanel() {
  const load = useServerFn(getNoCappnAdminPerformance);
  const { data, isLoading, error } = useQuery({
    queryKey: ["no-cappn-admin-performance"],
    queryFn: () => load(),
    refetchInterval: 60_000,
  });
  return (
    <section className={shell + " space-y-4 p-5"}>
      <header><p className={label}>Operator intelligence</p><h2 className="mt-2 text-xl font-semibold">Client publishing & conversion overview</h2></header>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading client summaries…</p> : error || !data?.ok ? <p className="text-sm text-muted-foreground">Operator performance summary is unavailable.</p> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.agencies.map((item: any) => <div key={item.agency.id} className="rounded-lg border border-[var(--glass-border)] p-4"><p className="text-sm font-semibold">{item.agency.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.agency.status} · {item.connections ? "Buffer connected" : "Buffer not connected"}</p><div className="mt-3 grid grid-cols-2 gap-2 text-xs"><span>{item.members} members</span><span>{item.campaigns} campaigns</span></div></div>)}
          {!data.agencies.length ? <p className="text-sm text-muted-foreground">No client workspaces registered.</p> : null}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">This operator view shows aggregate workspace status only. Client post details and conversion records remain tenant-scoped.</p>
    </section>
  );
}
