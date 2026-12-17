import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AdminGate, AdminLoading, DataTable, Panel, StatCard, StatusPill } from "@/components/admin/AdminUI";
import { getBigoArchiveInventory } from "@/lib/ops.functions";

type ArchiveRow = {
  asset_ref: string; host_label: string; title: string; captured_at: string; asset_type: string;
  width: number | null; height: number | null; duration_seconds: number | null;
  rights_cleared: boolean; rights_evidence_status: string; rights_evidence_basis: string;
  technical_qa_passed: boolean; technical_qa_status: string; asset_review_passed: boolean;
  qa_status: string; origin_review_status: string; archive_provider: string; archive_reference_present: boolean;
  dropbox_readback_status: string; no_cappn_dropbox_readback_status: string; dropbox_rights_review_status: string;
  drive_archive_status: string; drive_archive_class: string; distribution_state: string;
};

export const Route = createFileRoute("/_authenticated/admin/bigo-archive")({
  head: () => ({ meta: [{ title: "BIGO Archive — Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: BigoArchivePage,
});

function BigoArchivePage() {
  const fetchArchive = useServerFn(getBigoArchiveInventory);
  const { data, isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: ["admin-bigo-archive-inventory"],
    queryFn: () => fetchArchive(),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });

  if (isLoading) return <AdminLoading />;
  if (!data?.ok) return <AdminGate error={data?.error ?? (error ? "BIGO archive inventory could not be loaded." : undefined)} />;

  const summary = data.summary;
  const rows = data.rows as ArchiveRow[];
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground">ChatB2K · Secure media operations</p>
          <h1 className="font-display text-3xl sm:text-4xl mt-2">BIGO host archive</h1>
          <p className="text-sm text-muted-foreground mt-2 max-w-3xl">Admin-only inventory of persisted BIGO asset records, per-asset rights evidence, QA and archive read-back. Host identifiers are masked; source URLs and storage paths remain server-side.</p>
        </div>
        <p className="text-[10px] tracking-[0.2em] uppercase text-muted-foreground">Refreshed {new Date(dataUpdatedAt || Date.now()).toLocaleTimeString()}</p>
      </header>
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Persisted assets" value={summary.total} />
        <StatCard label="Rights evidence cleared" value={summary.rights_cleared} tone="good" />
        <StatCard label="Technical QA passed" value={summary.technical_qa_passed} />
        <StatCard label="Rights + QA ready" value={summary.review_ready} tone="good" />
      </section>
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Dropbox references" value={summary.dropbox_reference_recorded} />
        <StatCard label="Legacy Vercel Blob refs" value={summary.legacy_blob_references} tone="warn" />
        <StatCard label="Supabase Storage refs" value={summary.supabase_storage_references} />
        <StatCard label="Google Drive refs" value={summary.google_drive_references} />
        <StatCard label="Media-domain refs" value={summary.media_domain_references} />
        <StatCard label="Dropbox read-back proof" value={summary.dropbox_readback_verified} />
        <StatCard label="No Cappn Dropbox read-back" value={summary.no_cappn_dropbox_readback_verified} />
        <StatCard label="Drive archive ledger" value={"Archived " + summary.drive_archived + " · Pending " + summary.drive_pending + " · Failed " + summary.drive_failed} />
      </section>
      <p className="text-xs text-muted-foreground">Historical Vercel Blob and Supabase Storage references are classified for audit only. This view does not fetch or use those URLs; the current capture path remains Dropbox-first.</p>
      <Panel title="Persisted BIGO asset ledger">
        <DataTable rows={rows} empty="No BIGO assets are currently recorded in the content asset registry." columns={[
          { key: "asset", label: "Asset / host", render: (row) => <><span className="font-medium">{row.asset_ref}</span><span className="block text-xs text-muted-foreground">{row.host_label}</span></> },
          { key: "capture", label: "Capture", render: (row) => <><span>{row.title}</span><span className="block text-xs text-muted-foreground">{row.captured_at}</span></> },
          { key: "media", label: "Media", render: (row) => <><span>{row.asset_type}</span><span className="block text-xs text-muted-foreground">{row.width && row.height ? row.width + "×" + row.height : "Dimensions unavailable"}{row.duration_seconds ? " · " + Math.round(row.duration_seconds) + "s" : ""}</span></> },
          { key: "rights", label: "Rights", render: (row) => <><StatusPill value={row.rights_cleared ? "cleared" : "review_required"} /><span className="block mt-1 text-[10px] text-muted-foreground">{row.rights_evidence_status} · {row.rights_evidence_basis}</span></> },
          { key: "qa", label: "QA / origin", render: (row) => <><StatusPill value={row.technical_qa_status} /><span className="block mt-1 text-[10px] text-muted-foreground">Asset review: {row.qa_status} · Origin: {row.origin_review_status}</span></> },
          { key: "archive", label: "Archive evidence", render: (row) => <><StatusPill value={row.archive_provider === "legacy_vercel_blob" ? "legacy_blob_not_used" : row.archive_provider} /><span className="block mt-1 text-[10px] text-muted-foreground">Dropbox read-back: {row.dropbox_readback_status} · No Cappn link: {row.no_cappn_dropbox_readback_status} · Drive: {row.drive_archive_status}</span><span className="block mt-1 text-[10px] text-muted-foreground">No Cappn rights: {row.dropbox_rights_review_status}</span></> },
          { key: "distribution", label: "Distribution", render: (row) => <StatusPill value={row.distribution_state} /> },
        ]} />
      </Panel>
      <p className="text-xs text-muted-foreground">This view is read-only. It does not expose playback links, alter capture records, grant rights, approve campaign assets, or publish externally. Archive read-back and rights clearance are reported independently.</p>
    </div>
  );
}
