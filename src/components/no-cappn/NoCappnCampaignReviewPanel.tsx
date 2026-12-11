import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getNoCappnCampaignReviewQueue, reviewNoCappnCampaign } from "@/lib/no-cappn-agency-lifecycle.functions";

export function NoCappnCampaignReviewPanel() {
  const getQueue = useServerFn(getNoCappnCampaignReviewQueue);
  const review = useServerFn(reviewNoCappnCampaign);
  const { data, refetch, isLoading, isFetching } = useQuery({
    queryKey: ["no-cappn-campaign-review-queue"],
    queryFn: () => getQueue(),
    refetchInterval: 30_000,
  });
  const [busyId, setBusyId] = useState("");

  async function decide(campaignId: string, decision: "approved" | "rejected") {
    if (busyId) return;
    setBusyId(campaignId);
    try {
      const result = await review({ data: { campaignId, decision } });
      if (!result.ok) throw new Error(result.error);
      toast.success(decision === "approved" ? "Campaign approved." : "Campaign rejected.");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Campaign review failed.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Pending agency campaign approvals</h2>
        <span className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs">
          {data?.ok ? data.rows.length : 0} pending
        </span>
      </div>
      {isLoading ? (
        <p className="mt-3 text-sm text-muted-foreground">Loading campaign queue…</p>
      ) : data && !data.ok ? (
        <p className="mt-3 text-sm text-red-400" role="alert">{data.error}</p>
      ) : (
        <div className="mt-3 divide-y divide-[var(--glass-border)]">
          {(data?.ok ? data.rows : []).map((row: any) => {
            const busy = busyId === row.id;
            const canApprove = Number(row.approved_assets) > 0;
            return (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">{row.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.agency_name} · {row.primary_platform} · {row.approved_assets} approved highlights
                  </p>
                  <a className="text-xs text-gold underline" href={row.application_url} target="_blank" rel="noreferrer">
                    Application destination
                  </a>
                  {!canApprove && (
                    <p className="mt-1 text-xs text-amber-300">
                      Approval unavailable: this campaign has no approved highlights yet.
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void decide(row.id, "approved")}
                    disabled={Boolean(busyId) || !canApprove}
                    aria-busy={busy}
                    className="min-h-11 touch-manipulation rounded-full bg-gold px-4 py-2 text-xs font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "Saving…" : "Approve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void decide(row.id, "rejected")}
                    disabled={Boolean(busyId)}
                    aria-busy={busy}
                    className="min-h-11 touch-manipulation rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "Saving…" : "Reject"}
                  </button>
                </div>
              </div>
            );
          })}
          {data?.ok && !data.rows.length && (
            <p className="py-3 text-sm text-muted-foreground">No campaigns are waiting for approval.</p>
          )}
        </div>
      )}
      {isFetching && !isLoading && (
        <p className="mt-2 text-[10px] text-muted-foreground" aria-live="polite">Refreshing campaign queue…</p>
      )}
    </section>
  );
}
