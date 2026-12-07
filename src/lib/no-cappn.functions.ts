import { createServerFn } from "@tanstack/react-start";
import { requireNoCappnAuth as requireSupabaseAuth } from "@/lib/no-cappn-auth-middleware";
import { hasPermission } from "@/lib/admin-guard.server";

type Row = Record<string, any>;

export const getNoCappnOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) {
      return { ok: false as const, error: "You need the content.manage capability to access No Cappn operations." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [sources, captureJobs, highlights, assets, queue, agencies, workflowRuns, bufferConnections, destinations, approvals, campaignAssetReviews, publishReceipts] = await Promise.all([
      db.from("bigo_sources")
        .select("id,bigo_id,display_name,active,capture_enabled")
        .order("display_name", { ascending: true })
        .limit(500),
      db.from("bigo_capture_jobs")
        .select("id,source_id,job_type,status,discovered_at,started_at,finished_at,created_at")
        .order("created_at", { ascending: false })
        .limit(20),
      db.from("resofit_live_highlights")
        .select("id,host_id,host_name,title,status,content_asset_id,content_queue_id,created_at,processed_at,metadata")
        .order("created_at", { ascending: false })
        .limit(20),
      db.from("content_asset_registry")
        .select("id,source_asset_id,canonical_url,qa_status,rights_status,commercial_status,created_at", { count: "exact" })
        .eq("campaign", "live_stream_highlights")
        .order("created_at", { ascending: false })
        .limit(30),
      db.from("content_queue")
        .select("id,title,status,platform,campaign_key,scheduled_at,created_at")
        .eq("campaign_key", "live_stream_highlights")
        .order("created_at", { ascending: false })
        .limit(30),
      db.from("no_cappn_agencies")
        .select("id,name,slug,status,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      db.from("no_cappn_workflow_runs")
        .select("id,github_run_id,run_attempt,workflow_name,status,started_at,completed_at,captured_count,capture_failure_count,archive_verified_count,publish_receipt_count,error_summary,receipt")
        .order("created_at", { ascending: false }).limit(10),
      db.from("buffer_oauth_connections")
        .select("id,agency_id,label,account_id,account_email,account_name,status,last_verified_at,expires_at,last_error,connected_at")
        .order("updated_at", { ascending: false }).limit(20),
      db.from("social_destinations")
        .select("id,provider,platform,display_name,active,last_verified_at,metadata")
        .eq("active", true).order("provider").limit(100),
      db.from("no_cappn_approval_events")
        .select("id,decision,created_at").order("created_at", { ascending: false }).limit(100),
      db.from("no_cappn_campaign_assets")
        .select("id,approval_status,reviewed_at,created_at")
        .order("created_at", { ascending: false }).limit(100),
      db.from("content_publish_log")
        .select("id,platform,provider,status,published_at,created_at,error_message")
        .order("created_at", { ascending: false }).limit(100),
    ]);

    const errors = [
      sources.error ? { source: "BIGO source registry", message: sources.error.message } : null,
      captureJobs.error ? { source: "BIGO capture job ledger", message: captureJobs.error.message } : null,
      highlights.error ? { source: "Live highlights", message: highlights.error.message } : null,
      assets.error ? { source: "Content asset registry", message: assets.error.message } : null,
      queue.error ? { source: "Recruitment content queue", message: queue.error.message } : null,
      agencies.error ? { source: "Agency registry", message: agencies.error.message } : null,
      workflowRuns.error ? { source: "Workflow run receipts", message: workflowRuns.error.message } : null,
      bufferConnections.error ? { source: "Buffer OAuth connections", message: bufferConnections.error.message } : null,
      destinations.error ? { source: "Social destinations", message: destinations.error.message } : null,
      approvals.error ? { source: "Approval events", message: approvals.error.message } : null,
      campaignAssetReviews.error ? { source: "Campaign asset reviews", message: campaignAssetReviews.error.message } : null,
      publishReceipts.error ? { source: "Publish receipts", message: publishReceipts.error.message } : null,
    ].filter(Boolean) as { source: string; message: string }[];

    const sourceRows = (sources.data ?? []) as Row[];
    const captureJobRows = (captureJobs.data ?? []) as Row[];
    const captureJobCounts = captureJobRows.reduce((acc: Record<string, number>, row) => {
      const status = String(row.status ?? "unknown");
      acc[status] = (acc[status] ?? 0) + 1;
      return acc;
    }, {});
    const highlightRows = (highlights.data ?? []) as Row[];
    const assetRows = (assets.data ?? []) as Row[];
    const queueRows = (queue.data ?? []) as Row[];
    const eligibleAssets = assetRows.filter((a) =>
      a.rights_status === "verified" &&
      a.commercial_status === "authorized" &&
      a.qa_status === "approved" &&
      typeof a.canonical_url === "string" &&
      a.canonical_url.startsWith("https://")
    );

    const eligibleAssetIds = new Set(eligibleAssets.map((a) => String(a.id)));
    const campaignEligibleHighlights = highlightRows.filter((h) => eligibleAssetIds.has(String(h.content_asset_id ?? "")));

    const queueCounts = queueRows.reduce((acc: Record<string, number>, row) => {
      const status = String(row.status ?? "unknown");
      acc[status] = (acc[status] ?? 0) + 1;
      return acc;
    }, {});

    return {
      ok: true as const,
      generated_at: new Date().toISOString(),
      sources: {
        total: sourceRows.length,
        active: sourceRows.filter((s) => s.active === true).length,
        capture_enabled: sourceRows.filter((s) => s.active === true && s.capture_enabled === true).length,
        source_rows: sourceRows,
      },
      capture_jobs: {
        recent: captureJobRows,
        total: captureJobRows.length,
        status_counts: captureJobCounts,
        latest_created_at: captureJobRows[0]?.created_at ?? null,
      },
      highlights: {
        recent: highlightRows,
        recent_count: highlightRows.length,
        processed: highlightRows.filter((h) => Boolean(h.content_asset_id)).length,
        failed: highlightRows.filter((h) => h.status === "failed").length,
        campaign_eligible: campaignEligibleHighlights,
      },
      assets: {
        total: assets.count ?? assetRows.length,
        recent: assetRows,
        eligible: eligibleAssets.length,
      },
      campaigns: {
        recent: queueRows,
        status_counts: queueCounts,
        total_recent: queueRows.length,
      },
      workflow_runs: {
        recent: workflowRuns.data ?? [],
        latest: (workflowRuns.data ?? [])[0] ?? null,
      },
      integrations: {
        buffer: {
          connections: (bufferConnections.data ?? []).map((row: Row) => ({
            id: row.id, agency_id: row.agency_id, label: row.label,
            account_id_present: Boolean(row.account_id), account_name: row.account_name,
            status: row.status, last_verified_at: row.last_verified_at,
            expires_at: row.expires_at, last_error: row.last_error,
          })),
          verified: (bufferConnections.data ?? []).filter((row: Row) => row.status === "connected" && Boolean(row.account_id) && Boolean(row.last_verified_at)).length,
        },
        destinations: (destinations.data ?? []).map((row: Row) => ({
          provider: row.provider, platform: row.platform, display_name: row.display_name,
          active: row.active, last_verified_at: row.last_verified_at,
          verification_state: row.metadata?.verification_state ?? null,
        })),
      },
      approvals: {
        recent: approvals.data ?? [],
        approved: (approvals.data ?? []).filter((row: Row) => row.decision === "approved").length,
        rejected: (approvals.data ?? []).filter((row: Row) => row.decision === "rejected").length,
        campaign_assets_approved: (campaignAssetReviews.data ?? []).filter((row: Row) => row.approval_status === "approved").length,
        campaign_assets_rejected: (campaignAssetReviews.data ?? []).filter((row: Row) => row.approval_status === "rejected").length,
        campaign_assets_pending: (campaignAssetReviews.data ?? []).filter((row: Row) => row.approval_status === "pending_review").length,
      },
      publish_receipts: {
        recent: publishReceipts.data ?? [],
        published: (publishReceipts.data ?? []).filter((row: Row) => row.status === "published").length,
        failed: (publishReceipts.data ?? []).filter((row: Row) => row.status === "failed").length,
      },
      archive: {
        dropbox_readback_verified: highlightRows.filter((row: Row) => row.metadata?.dropbox_object_readback_verified === true).length,
      },
      errors,
      evidence: {
        capture_workflow: "configured",
        capture_execution: "database_job_ledger_connected_workflow_run_receipt_not_connected",
        media_storage: "configured_readback_unverified",
        publisher: "existing_queue_and_router",
      },
    };
  });
