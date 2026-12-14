import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNoCappnAuth as requireSupabaseAuth } from "@/lib/no-cappn-auth-middleware";

const denied = { ok: false as const, error: "Agency access is not authorized." };

/** Client owner/manager access to the agency's own No Cappn applicant pipeline. Staff are denied. */
export const getNoCappnAgencyApplicants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ agencyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: membership, error: membershipError } = await db.from("no_cappn_agency_memberships")
      .select("role").eq("agency_id", data.agencyId).eq("user_id", context.userId).eq("status", "active").maybeSingle();
    if (membershipError || !membership || !["owner", "manager", "admin"].includes(membership.role)) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: applicants, error } = await admin.from("no_cappn_applicants")
      .select("id,display_name,email,phone,source,stage,status,consent_to_store,consent_to_ai,consent_recorded_at,last_message_at,next_followup_at,followup_status,created_at")
      .eq("agency_id", data.agencyId).order("created_at", { ascending: false }).limit(100);
    if (error) return { ok: false as const, error: "Applicant pipeline could not be loaded." };
    return { ok: true as const, applicants: applicants ?? [] };
  });

export const getNoCappnApplicantConversation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ agencyId: z.string().uuid(), applicantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: membership, error: membershipError } = await db.from("no_cappn_agency_memberships")
      .select("role").eq("agency_id", data.agencyId).eq("user_id", context.userId).eq("status", "active").maybeSingle();
    if (membershipError || !membership || !["owner", "manager", "admin"].includes(membership.role)) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: applicant } = await admin.from("no_cappn_applicants")
      .select("id,agency_id").eq("id", data.applicantId).eq("agency_id", data.agencyId).maybeSingle();
    if (!applicant) return denied;
    const { data: messages, error } = await admin.from("no_cappn_applicant_messages")
      .select("id,role,content,delivery_channel,created_at").eq("agency_id", data.agencyId)
      .eq("applicant_id", data.applicantId).order("created_at", { ascending: true }).limit(60);
    if (error) return { ok: false as const, error: "Applicant conversation could not be loaded." };
    return { ok: true as const, messages: messages ?? [] };
  });

/** Schedules an in-app return reminder only. It never sends email, Telegram, WhatsApp or SMS. */
export const scheduleNoCappnApplicantFollowup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    agencyId: z.string().uuid(), applicantId: z.string().uuid(), dueAt: z.string().min(10).max(40),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: membership, error: membershipError } = await db.from("no_cappn_agency_memberships")
      .select("role").eq("agency_id", data.agencyId).eq("user_id", context.userId).eq("status", "active").maybeSingle();
    if (membershipError || !membership || !["owner", "manager", "admin"].includes(membership.role)) return denied;
    const dueAt = new Date(data.dueAt);
    if (!Number.isFinite(dueAt.getTime()) || dueAt.getTime() < Date.now() + 5 * 60_000 || dueAt.getTime() > Date.now() + 30 * 86400_000) {
      return { ok: false as const, error: "Choose a follow-up time between five minutes and 30 days from now." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: applicant } = await admin.from("no_cappn_applicants")
      .select("id,agency_id,consent_to_store,status").eq("id", data.applicantId).eq("agency_id", data.agencyId).maybeSingle();
    if (!applicant || applicant.status === "closed" || applicant.consent_to_store !== true) return denied;
    const now = new Date().toISOString();
    const cancelled = await admin.from("no_cappn_applicant_followups").update({ status: "cancelled", updated_at: now })
      .eq("agency_id", data.agencyId).eq("applicant_id", data.applicantId).eq("channel", "web").eq("status", "queued");
    if (cancelled.error) return { ok: false as const, error: "Existing follow-up could not be safely rescheduled." };
    const { error } = await admin.from("no_cappn_applicant_followups").insert({
      agency_id: data.agencyId, applicant_id: data.applicantId, channel: "web", due_at: dueAt.toISOString(),
      status: "queued", dedupe_key: "agency-web-followup:" + data.applicantId + ":" + Date.now(),
      message_template: "When this applicant returns to the No Cappn web concierge, show a reminder to continue the conversation. Do not send an external message.",
    });
    if (error) return { ok: false as const, error: "Follow-up could not be scheduled." };
    const { error: updateError } = await admin.from("no_cappn_applicants").update({
      next_followup_at: dueAt.toISOString(), followup_status: "queued", updated_at: now,
    }).eq("id", data.applicantId).eq("agency_id", data.agencyId);
    if (updateError) return { ok: false as const, error: "Follow-up was queued but applicant status could not be updated." };
    return { ok: true as const, dueAt: dueAt.toISOString() };
  });


export const getNoCappnAgencyWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    const { data: memberships, error: membershipError } = await db
      .from("no_cappn_agency_memberships")
      .select("agency_id,role,status")
      .eq("user_id", context.userId)
      .eq("status", "active");
    if (membershipError) {
      return { ok: false as const, error: "Agency workspace schema is not deployed or membership lookup failed." };
    }

    const agencyIds = (memberships ?? []).map((m: any) => m.agency_id);
    if (!agencyIds.length) return { ok: true as const, agencies: [], memberships: [], hosts: [], campaigns: [], eligibleHighlights: [], assets: [], trials: [] };

    const [agencies, hosts, campaigns, campaignAssets, trials] = await Promise.all([
      db.from("no_cappn_agencies").select("id,name,slug,status,created_at").in("id", agencyIds),
      db.from("no_cappn_agency_hosts").select("id,agency_id,source_id,status,created_at").in("agency_id", agencyIds),
      db.from("no_cappn_campaigns").select("id,agency_id,host_mapping_id,name,objective,primary_platform,application_url,status,created_at").in("agency_id", agencyIds).order("created_at", { ascending: false }),
      db.from("no_cappn_campaign_assets").select("id,agency_id,campaign_id,highlight_id,asset_id,approval_status,review_note,created_at").in("agency_id", agencyIds),
      db.from("no_cappn_agency_trials").select("agency_id,started_at,ends_at,terms_accepted_at").in("agency_id", agencyIds),
    ]);
    const failedQueries = [
      { resource: "agencies", error: agencies.error },
      { resource: "host assignments", error: hosts.error },
      { resource: "campaigns", error: campaigns.error },
      { resource: "campaign assets", error: campaignAssets.error },
      { resource: "trial status", error: trials.error },
    ].filter((item) => item.error);
    if (failedQueries.length) {
      console.error("[no-cappn-workspace] Tenant-scoped query failure", failedQueries.map((item) => ({
        resource: item.resource,
        code: item.error?.code,
        message: item.error?.message,
      })));
      return {
        ok: false as const,
        error: `Agency workspace could not load: ${failedQueries.map((item) => item.resource).join(", ")}. Please contact No Cappn support with reference NCW-QUERY.`,
      };
    }

    const verifiedHosts = (hosts.data ?? []).filter((h: any) => h.status === "verified");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const sourceIds = [...new Set(verifiedHosts.map((h: any) => h.source_id))];
    const { data: sources } = sourceIds.length
      ? await admin.from("bigo_sources").select("id,bigo_id,display_name").in("id", sourceIds)
      : { data: [] as any[] };
    const sourceById = new Map((sources ?? []).map((s: any) => [s.id, s]));
    const bigoIds = [...new Set(verifiedHosts.map((h: any) => sourceById.get(h.source_id)?.bigo_id).filter(Boolean))] as string[];

    let eligibleHighlights: any[] = [];
    if (bigoIds.length) {
      const { data: highlights } = await admin
        .from("resofit_live_highlights")
        .select("id,host_id,host_name,title,status,content_asset_id,created_at,processed_at")
        .in("host_id", bigoIds)
        .not("content_asset_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(100);
      const assetIds = [...new Set((highlights ?? []).map((h: any) => h.content_asset_id).filter(Boolean))];
      const { data: assets } = assetIds.length
        ? await admin.from("content_asset_registry")
            .select("id,canonical_url,rights_status,commercial_status,qa_status,asset_type")
            .in("id", assetIds)
        : { data: [] as any[] };
      const assetById = new Map((assets ?? []).map((a: any) => [a.id, a]));
      eligibleHighlights = (highlights ?? []).flatMap((h: any) => {
        const asset = assetById.get(h.content_asset_id);
        const host = verifiedHosts.find((m: any) => sourceById.get(m.source_id)?.bigo_id === h.host_id);
        if (!asset || !host || asset.rights_status !== "verified" || asset.commercial_status !== "authorized" || asset.qa_status !== "approved" || !String(asset.canonical_url ?? "").startsWith("https://")) return [];
        return [{ ...h, agency_id: host.agency_id, host_mapping_id: host.id, asset }];
      });
    }

    return {
      ok: true as const,
      agencies: agencies.data ?? [],
      memberships: memberships ?? [],
      hosts: hosts.data ?? [],
      campaigns: campaigns.data ?? [],
      assets: campaignAssets.data ?? [],
      eligibleHighlights,
      trials: trials.data ?? [],
    };
  });

export const createNoCappnAgency = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().trim().min(2).max(120),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
    acceptTrialTerms: z.literal(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: agencyId, error } = await db.rpc("create_no_cappn_agency_with_trial", {
      p_name: data.name,
      p_slug: data.slug,
      p_accept_trial_terms: data.acceptTrialTerms,
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, agencyId };
  });

export const startNoCappnAgencyTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    agencyId: z.string().uuid(),
    acceptTrialTerms: z.literal(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: trialEndsAt, error } = await db.rpc("start_no_cappn_agency_trial", {
      p_agency_id: data.agencyId,
      p_accept_terms: data.acceptTrialTerms,
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, trialEndsAt };
  });

export const createNoCappnCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    agencyId: z.string().uuid(),
    hostMappingId: z.string().uuid(),
    name: z.string().trim().min(2).max(160),
    platform: z.enum(["tiktok", "youtube", "instagram", "facebook", "telegram"]),
    applicationUrl: z.string().url().refine((v) => v.startsWith("https://"), "HTTPS URL required"),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: row, error } = await db.from("no_cappn_campaigns").insert({
      agency_id: data.agencyId,
      host_mapping_id: data.hostMappingId,
      name: data.name,
      primary_platform: data.platform,
      application_url: data.applicationUrl,
      created_by: context.userId,
      status: "draft",
    }).select("id,agency_id,name,status").single();
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, campaign: row };
  });

export const attachNoCappnHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    campaignId: z.string().uuid(),
    highlightId: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: campaign } = await admin.from("no_cappn_campaigns")
      .select("id,agency_id,host_mapping_id,status")
      .eq("id", data.campaignId).maybeSingle();
    if (!campaign || campaign.status !== "draft") return denied;

    const { data: membership } = await admin.from("no_cappn_agency_memberships")
      .select("agency_id").eq("agency_id", campaign.agency_id)
      .eq("user_id", context.userId).eq("status", "active").maybeSingle();
    if (!membership) return denied;

    const { data: host } = await admin.from("no_cappn_agency_hosts")
      .select("id,source_id,status").eq("id", campaign.host_mapping_id)
      .eq("agency_id", campaign.agency_id).eq("status", "verified").maybeSingle();
    if (!host) return denied;

    const { data: source } = await admin.from("bigo_sources")
      .select("bigo_id").eq("id", host.source_id).maybeSingle();
    if (!source) return denied;

    const { data: highlight } = await admin.from("resofit_live_highlights")
      .select("id,host_id,content_asset_id").eq("id", data.highlightId)
      .eq("host_id", source.bigo_id).maybeSingle();
    if (!highlight?.content_asset_id) return { ok: false as const, error: "Highlight is not owned by the verified agency host." };

    const { data: asset } = await admin.from("content_asset_registry")
      .select("id,canonical_url,rights_status,commercial_status,qa_status")
      .eq("id", highlight.content_asset_id).maybeSingle();
    if (!asset || asset.rights_status !== "verified" || asset.commercial_status !== "authorized" ||
      asset.qa_status !== "approved" || !String(asset.canonical_url ?? "").startsWith("https://")) {
      return { ok: false as const, error: "Highlight asset has not passed rights, commercial authorization and technical QA." };
    }

    const { data: inserted, error } = await admin.from("no_cappn_campaign_assets").upsert({
      agency_id: campaign.agency_id,
      campaign_id: campaign.id,
      highlight_id: highlight.id,
      asset_id: asset.id,
      approval_status: "pending_review",
      created_by: context.userId,
    }, { onConflict: "campaign_id,asset_id" }).select("id,approval_status").single();
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, asset: inserted };
  });


/** Internal operator: create or update an agency-to-host authorization mapping. */
export const setNoCappnHostAuthorization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    agencyId: z.string().uuid(),
    sourceId: z.string().uuid(),
    evidenceUrl: z.string().url().refine((v) => v.startsWith("https://"), "HTTPS evidence URL required").optional(),
    decision: z.enum(["pending", "verified", "rejected"]),
    note: z.string().max(1000).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { hasPermission } = await import("@/lib/admin-guard.server");
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const [{ data: agency }, { data: source }] = await Promise.all([
      admin.from("no_cappn_agencies").select("id").eq("id", data.agencyId).maybeSingle(),
      admin.from("bigo_sources").select("id,active,capture_enabled").eq("id", data.sourceId).maybeSingle(),
    ]);
    if (!agency || !source) return { ok: false as const, error: "Agency or BIGO source not found." };
    if (data.decision === "verified" && (!source.active || !source.capture_enabled)) return { ok: false as const, error: "Only active, capture-enabled BIGO sources can be verified for automated campaigns." };
    if (data.decision === "verified" && !data.evidenceUrl) return { ok: false as const, error: "An HTTPS host-ownership evidence URL is required before verification." };
    const verified = data.decision === "verified";
    const { data: mapping, error } = await admin.from("no_cappn_agency_hosts").upsert({
      agency_id: data.agencyId,
      source_id: data.sourceId,
      status: data.decision,
      evidence_url: data.evidenceUrl ?? null,
      verification_note: data.note ?? null,
      verified_by: verified ? context.userId : null,
      verified_at: verified ? new Date().toISOString() : null,
      created_by: context.userId,
    }, { onConflict: "agency_id,source_id" }).select("id,status").single();
    if (error) return { ok: false as const, error: error.message };
    if (verified) await admin.from("no_cappn_agencies").update({ status: "active" }).eq("id", data.agencyId);
    return { ok: true as const, mapping };
  });

/** Internal operator: view campaign assets awaiting a rights/creative decision. */
export const getNoCappnAgencyReviewQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { hasPermission } = await import("@/lib/admin-guard.server");
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: rows, error } = await admin.from("no_cappn_campaign_assets")
      .select("id,agency_id,campaign_id,highlight_id,asset_id,approval_status,created_at")
      .eq("approval_status", "pending_review")
      .order("created_at", { ascending: true }).limit(100);
    if (error) return { ok: false as const, error: error.message };
    const agencyIds = [...new Set((rows ?? []).map((r: any) => r.agency_id))];
    const campaignIds = [...new Set((rows ?? []).map((r: any) => r.campaign_id))];
    const highlightIds = [...new Set((rows ?? []).map((r: any) => r.highlight_id))];
    const assetIds = [...new Set((rows ?? []).map((r: any) => r.asset_id))];
    const [agencies, campaigns, highlights, assets] = await Promise.all([
      agencyIds.length ? admin.from("no_cappn_agencies").select("id,name").in("id", agencyIds) : { data: [] },
      campaignIds.length ? admin.from("no_cappn_campaigns").select("id,name,primary_platform").in("id", campaignIds) : { data: [] },
      highlightIds.length ? admin.from("resofit_live_highlights").select("id,title,host_name,host_id").in("id", highlightIds) : { data: [] },
      assetIds.length ? admin.from("content_asset_registry").select("id,canonical_url,rights_status,commercial_status,qa_status").in("id", assetIds) : { data: [] },
    ]);
    const byId = (items: any[]) => new Map((items ?? []).map((item: any) => [item.id, item]));
    const agencyById = byId(agencies.data ?? []);
    const campaignById = byId(campaigns.data ?? []);
    const highlightById = byId(highlights.data ?? []);
    const assetById = byId(assets.data ?? []);
    return {
      ok: true as const,
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        agency_name: agencyById.get(r.agency_id)?.name ?? "Agency",
        campaign_name: campaignById.get(r.campaign_id)?.name ?? "Campaign",
        platform: campaignById.get(r.campaign_id)?.primary_platform ?? "unknown",
        highlight_title: highlightById.get(r.highlight_id)?.title ?? "Untitled highlight",
        host_name: highlightById.get(r.highlight_id)?.host_name ?? "BIGO host",
        asset: assetById.get(r.asset_id) ?? null,
      })),
    };
  });

export const reviewNoCappnCampaignAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    campaignAssetId: z.string().uuid(),
    decision: z.enum(["approved", "rejected"]),
    note: z.string().max(1000).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { hasPermission } = await import("@/lib/admin-guard.server");
    if (!(await hasPermission(context.supabase, context.userId, "content.manage"))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: link } = await admin.from("no_cappn_campaign_assets")
      .select("id,agency_id,campaign_id,highlight_id,asset_id,approval_status")
      .eq("id", data.campaignAssetId).maybeSingle();
    if (!link || link.approval_status !== "pending_review") return { ok: false as const, error: "Pending campaign asset not found." };
    const [{ data: campaign }, { data: highlight }, { data: asset }] = await Promise.all([
      admin.from("no_cappn_campaigns").select("id,agency_id,host_mapping_id").eq("id", link.campaign_id).maybeSingle(),
      admin.from("resofit_live_highlights").select("id,host_id,content_asset_id").eq("id", link.highlight_id).maybeSingle(),
      admin.from("content_asset_registry").select("id,rights_status,commercial_status,qa_status,canonical_url").eq("id", link.asset_id).maybeSingle(),
    ]);
    const { data: host } = campaign
      ? await admin.from("no_cappn_agency_hosts").select("id,agency_id,source_id,status")
          .eq("id", campaign.host_mapping_id).eq("agency_id", link.agency_id).eq("status", "verified").maybeSingle()
      : { data: null };
    const { data: source } = host
      ? await admin.from("bigo_sources").select("bigo_id").eq("id", host.source_id).maybeSingle()
      : { data: null };
    if (data.decision === "approved" && (
      !campaign || campaign.agency_id !== link.agency_id || !host || !source ||
      !highlight || highlight.host_id !== source.bigo_id || highlight.content_asset_id !== link.asset_id ||
      !asset || asset.rights_status !== "verified" || asset.commercial_status !== "authorized" ||
      asset.qa_status !== "approved" || !String(asset.canonical_url ?? "").startsWith("https://")
    )) {
      return { ok: false as const, error: "Approval denied: verified host ownership, highlight provenance, rights, commercial authorization and QA must all still pass." };
    }
    const { error } = await admin.from("no_cappn_campaign_assets").update({
      approval_status: data.decision,
      review_note: data.note ?? null,
      reviewed_by: context.userId,
      reviewed_at: new Date().toISOString(),
    }).eq("id", link.id);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });


export const saveNoCappnCampaignCreative = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    campaignId: z.string().uuid(),
    creativeCopy: z.string().trim().min(20).max(3000),
    campaignCta: z.string().trim().min(5).max(300),
    hashtags: z.array(z.string().regex(/^#[A-Za-z0-9_]{2,40}$/)).max(12),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: campaign, error } = await db.from("no_cappn_campaigns").update({
      creative_copy: data.creativeCopy,
      campaign_cta: data.campaignCta,
      hashtags: data.hashtags,
    }).eq("id", data.campaignId).eq("status", "draft")
      .select("id,creative_copy,campaign_cta,hashtags").maybeSingle();
    if (error) return { ok: false as const, error: error.message };
    if (!campaign) return { ok: false as const, error: "Draft campaign not found or access denied." };
    return { ok: true as const, campaign };
  });
