import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createServerFn } from "@tanstack/react-start";
import { requireNoCappnAuth } from "@/lib/no-cappn-auth-middleware";

type ArchiveRow = {
  id: string;
  capture_timestamp: string;
  asset_owner_brand: string;
  dropbox_readback_status: "archive_verified" | "media_verified" | "metadata_only" | "not_verified";
  readback_evidence_basis: string;
  rights_review_status: "pending_per_asset_evidence" | "cleared" | "rejected";
  publishing_blocked: boolean;
};

const getNoCappnArchiveInventory = createServerFn({ method: "GET" })
  .middleware([requireNoCappnAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    const { data: memberships, error: membershipError } = await db
      .from("no_cappn_agency_memberships")
      .select("agency_id")
      .eq("user_id", context.userId)
      .eq("status", "active");

    if (membershipError) {
      return { ok: false as const, error: "Agency membership could not be verified." };
    }

    const agencyIds = (memberships ?? []).map((row: { agency_id: string }) => row.agency_id);
    if (!agencyIds.length) return { ok: true as const, rows: [] as ArchiveRow[] };

    const { data, error } = await db
      .from("no_cappn_agency_asset_archive_links")
      .select("id,capture_timestamp,asset_owner_brand,dropbox_readback_status,readback_evidence_basis,rights_review_status,publishing_blocked")
      .in("agency_id", agencyIds)
      .order("capture_timestamp", { ascending: false })
      .limit(100);

    if (error) {
      return { ok: false as const, error: "Archive inventory is not available for this agency." };
    }

    return { ok: true as const, rows: (data ?? []) as ArchiveRow[] };
  });

export const Route = createFileRoute("/_authenticated/agency/no-cappn/archive")({
  head: () => ({
    meta: [
      { title: "No Cappn — Source Archive" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NoCappnArchivePage,
});

function NoCappnArchivePage() {
  const loadArchive = useServerFn(getNoCappnArchiveInventory);
  const { data, isLoading, error } = useQuery({
    queryKey: ["no-cappn-agency-archive-inventory"],
    queryFn: () => loadArchive(),
    refetchInterval: 60_000,
  });

  const rows = data?.ok ? data.rows : [];
  const verified = rows.filter((row) => row.dropbox_readback_status === "archive_verified" || row.dropbox_readback_status === "media_verified").length;
  const rightsPending = rows.filter((row) => row.rights_review_status === "pending_per_asset_evidence").length;
  const blocked = rows.filter((row) => row.publishing_blocked).length;

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 text-foreground sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-amber-300">No Cappn · Source provenance</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">BIGO archive inventory</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Read-only archive records associated with your verified host mapping. Original asset ownership and rights status remain unchanged.
            </p>
          </div>
          <a href="/agency/no-cappn" className="rounded-full border border-white/15 px-4 py-2 text-sm hover:border-amber-300/50">
            Back to agency workspace
          </a>
        </header>

        {isLoading ? <p className="text-sm text-muted-foreground">Loading archive inventory…</p> : null}
        {error || (data && !data.ok) ? (
          <div role="alert" className="rounded-xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200">
            {data && !data.ok ? data.error : "Archive inventory could not be loaded."}
          </div>
        ) : null}

        {data?.ok ? (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
                <p className="text-xs text-muted-foreground">Associated archive records</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{rows.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
                <p className="text-xs text-muted-foreground">Recorded Dropbox read-backs</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{verified}</p>
              </div>
              <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.04] p-5">
                <p className="text-xs text-muted-foreground">Rights reviews pending · publishing blocked</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{rightsPending} · {blocked}</p>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
              <div className="border-b border-white/10 px-5 py-4">
                <h2 className="text-base font-semibold">Archive provenance records</h2>
                <p className="mt-1 text-xs text-muted-foreground">Dropbox verification status is historical evidence, not a fresh playback test or publication approval.</p>
              </div>
              <div className="divide-y divide-white/10">
                {rows.map((row) => (
                  <article key={row.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div>
                      <p className="text-sm font-medium">{new Date(row.capture_timestamp).toLocaleString()}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Original owner: {row.asset_owner_brand}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{row.readback_evidence_basis}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-full border border-white/15 px-3 py-1">{row.dropbox_readback_status.replaceAll("_", " ")}</span>
                      <span className="rounded-full border border-amber-300/30 px-3 py-1 text-amber-200">{row.rights_review_status.replaceAll("_", " ")}</span>
                      {row.publishing_blocked ? <span className="rounded-full border border-red-300/30 px-3 py-1 text-red-200">Publishing blocked</span> : null}
                    </div>
                  </article>
                ))}
                {!rows.length ? <p className="px-5 py-8 text-sm text-muted-foreground">No archive records are associated with this agency yet.</p> : null}
              </div>
            </section>
            <p className="text-xs text-muted-foreground">
              This inventory does not expose playback URLs, grant ownership, clear commercial rights, create campaign assets, or authorize publishing.
            </p>
          </>
        ) : null}
      </div>
    </main>
  );
}
