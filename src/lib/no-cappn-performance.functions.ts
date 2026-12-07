import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNoCappnAuth } from "@/lib/no-cappn-auth-middleware";

const denied = { ok: false as const, error: "Agency access is not authorized." };

async function loadAgencyPerformance(agencyId: string, userId: string, db: any) {
  const { data: membership, error: membershipError } = await db
    .from("no_cappn_agency_memberships")
    .select("agency_id,role")
    .eq("agency_id", agencyId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (membershipError || !membership) return denied;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data: connection, error: connectionError } = await admin
    .from("buffer_oauth_connections")
    .select("id,label,account_id,account_name,account_email,status,last_verified_at,connected_at,updated_at")
    .eq("agency_id", agencyId)
    .eq("status", "connected")
    .not("account_id", "is", null)
    .not("last_verified_at", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (connectionError) return { ok: false as const, error: "Buffer connection status could not be loaded." };

  if (!connection) {
    return { ok: true as const, agencyId, connection: null, organizations: [], channels: [], publications: [], events: [], summary: {
      published: 0, scheduled: 0, failed: 0, reactions: 0, comments: 0, conversions: null
    }, conversionTrackingAvailable: false, freshness: new Date().toISOString() };
  }

  const [{ data: organizations, error: orgError }, { data: channels, error: channelError },
    { data: publications, error: publicationError }, { data: events, error: eventError }] = await Promise.all([
    admin.from("buffer_organizations").select("organization_id,name,active,last_synced_at")
      .eq("connection_id", connection.id).eq("active", true),
    admin.from("buffer_channels").select("channel_id,organization_id,platform,name,handle,active,is_verified,publishing_enabled,provider_disconnected,provider_locked,last_synced_at")
      .eq("connection_id", connection.id).eq("active", true),
    admin.from("buffer_publications").select("id,platform,channel_id,organization_id,status,scheduled_at,published_at,buffer_post_id,response,created_at,updated_at")
      .eq("connection_id", connection.id).order("created_at", { ascending: false }).limit(100),
    admin.from("funnel_events").select("id,event_name,rsid,props,occurred_at")
      .contains("props", { agency_id: agencyId }).order("occurred_at", { ascending: false }).limit(200),
  ]);
  if (orgError || channelError || publicationError) {
    return { ok: false as const, error: "Agency performance records could not be loaded." };
  }
  const rows = publications ?? [];
  const summary = {
    published: rows.filter((r: any) => r.status === "published" || r.status === "sent").length,
    scheduled: rows.filter((r: any) => r.status === "scheduled").length,
    failed: rows.filter((r: any) => r.status === "failed" || r.status === "error").length,
    reactions: rows.reduce((n: number, r: any) => n + Number(r.response?.metrics?.reactions ?? 0), 0),
    comments: rows.reduce((n: number, r: any) => n + Number(r.response?.metrics?.comments ?? 0), 0),
    conversions: eventError ? null : (events ?? []).filter((e: any) => ["lead", "qualified_lead", "trial_started", "subscription_started", "purchase", "telegram_join"].includes(e.event_name)).length,
  };
  const conversionTrackingAvailable = !eventError;
  return {
    ok: true as const,
    agencyId,
    connection: { id: connection.id, label: connection.label, account_name: connection.account_name, account_email: connection.account_email, status: connection.status, last_verified_at: connection.last_verified_at, connected_at: connection.connected_at },
    organizations: organizations ?? [],
    channels: channels ?? [],
    publications: rows,
    events: events ?? [],
    summary,
    conversionTrackingAvailable,
    freshness: new Date().toISOString(),
  };
}

export const getNoCappnAgencyPerformance = createServerFn({ method: "GET" })
  .middleware([requireNoCappnAuth])
  .inputValidator((d: unknown) => z.object({ agencyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => loadAgencyPerformance(data.agencyId, context.userId, context.supabase as any));

export const getNoCappnAdminPerformance = createServerFn({ method: "GET" })
  .middleware([requireNoCappnAuth])
  .handler(async ({ context }) => {
    const { hasPermission } = await import("@/lib/admin-guard.server");
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: agencies, error } = await admin.from("no_cappn_agencies")
      .select("id,name,slug,status").order("created_at", { ascending: false }).limit(100);
    if (error) return { ok: false as const, error: "Agency overview could not be loaded." };
    // Operator view uses aggregate counts only; client-level records remain tenant-scoped.
    const summaries = await Promise.all((agencies ?? []).map(async (a: any) => {
      const [{ count: members }, { count: campaigns }, { count: connections }] = await Promise.all([
        admin.from("no_cappn_agency_memberships").select("*", { count: "exact", head: true }).eq("agency_id", a.id).eq("status", "active"),
        admin.from("no_cappn_campaigns").select("*", { count: "exact", head: true }).eq("agency_id", a.id),
        admin.from("buffer_oauth_connections").select("*", { count: "exact", head: true }).eq("agency_id", a.id).eq("status", "connected"),
      ]);
      return { agency: a, members: members ?? 0, campaigns: campaigns ?? 0, connections: connections ?? 0 };
    }));
    return { ok: true as const, agencies: summaries, freshness: new Date().toISOString() };
  });
