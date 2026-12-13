import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { getNoCappnHostApplicationReviewQueue, reviewNoCappnHostApplication } from "@/lib/no-cappn-agency-lifecycle.functions";

export function NoCappnHostApplicationReviewPanel() {
  const getQueue = useServerFn(getNoCappnHostApplicationReviewQueue);
  const review = useServerFn(reviewNoCappnHostApplication);
  const { data, refetch, isLoading } = useQuery({
    queryKey: ["no-cappn-host-application-review-queue"],
    queryFn: () => getQueue(),
    refetchInterval: 20_000,
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  async function decide(applicationId: string, decision: "approved" | "rejected") {
    setBusy(applicationId);
    try {
      const result = await review({ data: { applicationId, decision, note: notes[applicationId] ?? "" } });
      if (!result.ok) throw new Error(result.error);
      toast.success(decision === "approved" ? "Host application approved and recorded." : "Host application rejected and recorded.");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Host application review failed.");
    } finally {
      setBusy("");
    }
  }
  const rows = data?.ok ? data.rows : [];
  return <section className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground">Operator review · private applicant data</p><h2 className="mt-1 text-lg font-semibold">Pending host applications</h2></div>
      <span className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs">{data?.ok ? rows.length : "—"} pending</span>
    </div>
    {isLoading ? <p className="mt-4 text-sm text-muted-foreground">Loading applicant queue…</p> : data && !data.ok ? <p className="mt-4 text-sm text-red-400">{data.error}</p> : <div className="mt-4 space-y-4">
      {rows.map((row: any) => <article key={row.id} className="rounded-md border border-[var(--glass-border)] bg-[var(--ink)]/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="font-medium">{row.full_name}</h3><p className="mt-1 text-xs text-muted-foreground">{row.city}{row.state ? ", " + row.state : ""} · {row.country} · Age {row.age}</p><p className="mt-1 text-xs text-muted-foreground">Submitted {new Date(row.created_at).toLocaleString()}</p></div>
          <span className="rounded-full border border-amber-500/40 px-2 py-1 text-[10px] uppercase tracking-wider text-amber-300">Pending</span>
        </div>
        <details className="mt-3 rounded-md border border-[var(--glass-border)] px-3 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">Applicant details & consent</summary>
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <p><span className="text-muted-foreground">Email:</span> {row.email}</p><p><span className="text-muted-foreground">Phone:</span> {row.phone}</p>
            <p><span className="text-muted-foreground">BIGO username:</span> {row.bigo_username || "Not supplied"}</p><p><span className="text-muted-foreground">BIGO UID:</span> {row.bigo_uid || "Not supplied"}</p>
            <p><span className="text-muted-foreground">TikTok:</span> {row.tiktok || "Not supplied"}</p><p><span className="text-muted-foreground">Telegram:</span> {row.telegram_handle || "Not supplied"}</p>
            <p><span className="text-muted-foreground">Availability:</span> {row.availability || "Not supplied"}</p><p><span className="text-muted-foreground">Experience:</span> {row.experience || "Not supplied"}</p>
            <p><span className="text-muted-foreground">Languages:</span> {row.languages || "Not supplied"}</p><p><span className="text-muted-foreground">Device:</span> {row.device || "Not supplied"}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            <span>18+ consent: {row.consent_age ? "Yes" : "No"}</span><span>Identity consent: {row.consent_identity ? "Yes" : "No"}</span><span>Terms consent: {row.consent_terms ? "Yes" : "No"}</span>
          </div>
        </details>
        <textarea value={notes[row.id] ?? ""} onChange={(e) => setNotes((old) => ({ ...old, [row.id]: e.target.value }))} maxLength={1000} placeholder="Review note / verification conditions" className="mt-3 w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-xs" rows={2} />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void decide(row.id, "approved")} disabled={busy === row.id || !row.consent_age || !row.consent_identity || !row.consent_terms || Number(row.age) < 18} className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-40">{busy === row.id ? "Saving…" : "Approve application"}</button>
          <button type="button" onClick={() => void decide(row.id, "rejected")} disabled={busy === row.id} className="rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs disabled:opacity-40">Reject</button>
        </div>
        {(!row.consent_age || !row.consent_identity || !row.consent_terms || Number(row.age) < 18) && <p className="mt-2 text-[11px] text-amber-300">Approval is disabled until age and required consent checks pass.</p>}
      </article>)}
      {data?.ok && !rows.length && <p className="py-3 text-sm text-muted-foreground">No host applications are awaiting review.</p>}
    </div>}
  </section>;
}
