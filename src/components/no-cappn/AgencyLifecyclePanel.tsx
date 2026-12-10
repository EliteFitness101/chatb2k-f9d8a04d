import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { acceptNoCappnAgencyInvite, createNoCappnAgencyInvite, getNoCappnTelegramLinkStatus, submitNoCappnCampaign } from "@/lib/no-cappn-agency-lifecycle.functions";

type Campaign = { id: string; name: string; status: string };
type Asset = { id: string; campaign_id: string; approval_status: string };

export function AgencyLifecyclePanel({ agency, role, campaigns, assets }: {
  agency: { id: string };
  role: string;
  campaigns: Campaign[];
  assets: Asset[];
}) {
  const qc = useQueryClient();
  const invite = useServerFn(createNoCappnAgencyInvite);
  const acceptInvite = useServerFn(acceptNoCappnAgencyInvite);
  const submitCampaign = useServerFn(submitNoCappnCampaign);
  const getTelegramStatus = useServerFn(getNoCappnTelegramLinkStatus);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [telegramLinked, setTelegramLinked] = useState(false);
  const canManage = ["owner", "admin"].includes(role);
  const pendingAssets = useMemo(
    () => assets.filter((asset) => asset.approval_status === "pending_review"),
    [assets],
  );

  useEffect(() => {
    let cancelled = false;
    void getTelegramStatus().then((result) => {
      if (!cancelled && result.ok) setTelegramLinked(result.linked);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [getTelegramStatus]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const inviteToken = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      if (inviteToken) setToken(inviteToken);
      if (window.location.hash.includes("invite=")) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
  }, []);

  async function callApprovalEndpoint(path: "link" | "request", body: Record<string, unknown>) {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session?.access_token) {
      throw new Error("Sign in to the agency workspace before linking Telegram.");
    }
    const baseUrl = import.meta.env.VITE_SUPABASE_URL;
    const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!baseUrl || !apiKey) throw new Error("Supabase browser configuration is missing.");
    const response = await fetch(
      `${baseUrl}/functions/v1/telegram-master-webhook/client-approval/${path}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok) {
      throw new Error(typeof result?.error === "string" ? result.error : "Telegram approval request failed.");
    }
    return result;
  }

  async function linkTelegram() {
    setBusy(true);
    try {
      const webApp = (window as any).Telegram?.WebApp;
      const initData = typeof webApp?.initData === "string" ? webApp.initData.trim() : "";
      if (!initData) {
        throw new Error("Open this workspace inside the ChatB2K Telegram Mini App, then link your Telegram account.");
      }
      const result = await callApprovalEndpoint("link", { initData });
      setTelegramLinked(true);
      toast.success(`Telegram identity linked for ${result.agencies} agency workspace(s).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Telegram identity could not be linked.");
    } finally {
      setBusy(false);
    }
  }

  async function requestTelegramReview(assetId: string) {
    setBusy(true);
    try {
      const result = await callApprovalEndpoint("request", { assetId });
      toast.success("Telegram approval request sent.");
      await qc.invalidateQueries({ queryKey: ["no-cappn-agency-workspace"] });
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Telegram review request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function issue(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await invite({ data: { agencyId: agency.id, email, role: inviteRole } });
      if (!result.ok) throw new Error(result.error);
      setUrl(result.inviteUrl);
      setEmail("");
      toast.success("Single-use invitation created. Share it with the invited email account.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invite failed.");
    } finally {
      setBusy(false);
    }
  }

  async function accept(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await acceptInvite({ data: { token: token.trim() } });
      if (!result.ok) throw new Error(result.error);
      setToken("");
      toast.success("Agency invitation accepted.");
      await qc.invalidateQueries({ queryKey: ["no-cappn-agency-workspace"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invitation acceptance failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(id: string) {
    setBusy(true);
    try {
      const result = await submitCampaign({ data: { campaignId: id } });
      if (!result.ok) throw new Error(result.error);
      toast.success("Campaign submitted for operator approval.");
      await qc.invalidateQueries({ queryKey: ["no-cappn-agency-workspace"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Campaign submission failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5">
        <h2 className="text-lg font-semibold">Agency membership</h2>
        {canManage ? (
          <form onSubmit={issue} className="mt-3 space-y-2">
            <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Team member email" className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm" />
            <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "admin" | "member")} className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
              <option value="member">Member</option><option value="admin">Agency admin</option>
            </select>
            <button disabled={busy} className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50">{busy ? "Working…" : "Create 7-day invitation"}</button>
          </form>
        ) : <p className="mt-2 text-xs text-muted-foreground">Only agency owners and admins can invite members.</p>}
        {url && <div className="mt-3 rounded-md border border-[var(--glass-border)] p-3">
          <p className="text-xs text-muted-foreground">One-time invite link · expires in 7 days</p>
          <input readOnly value={url} className="mt-2 w-full bg-transparent text-xs" />
          <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Invite link copied."), () => toast.error("Clipboard unavailable."))} className="mt-2 rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs">Copy invitation link</button>
        </div>}
        <form onSubmit={accept} className="mt-4 border-t border-[var(--glass-border)] pt-3">
          <label className="text-xs text-muted-foreground">Accept invitation for the signed-in email</label>
          <input required value={token} onChange={(event) => setToken(event.target.value)} placeholder="64-character invitation token" className="mt-2 w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm" />
          <button disabled={busy} className="mt-2 rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs disabled:opacity-50">Accept invitation</button>
        </form>
      </div>

      <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5">
        <h2 className="text-lg font-semibold">Campaign approval</h2>
        <p className="mt-1 text-xs text-muted-foreground">Submit after at least one attached highlight passes operator asset review. Submission locks the draft for operator review.</p>
        <div className="mt-3 space-y-3">
          {campaigns.map((campaign) => {
            const count = assets.filter((asset) => asset.campaign_id === campaign.id && asset.approval_status === "approved").length;
            return <div key={campaign.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--glass-border)] pb-3">
              <div><p className="text-sm font-medium">{campaign.name}</p><p className="text-xs text-muted-foreground">{campaign.status} · {count} approved highlights</p></div>
              <button type="button" disabled={busy || campaign.status !== "draft" || count === 0} onClick={() => submit(campaign.id)} className="rounded-full bg-gold px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">Submit for approval</button>
            </div>;
          })}
          {!campaigns.length && <p className="text-sm text-muted-foreground">Create a campaign draft to begin.</p>}
        </div>
      </div>

      {canManage && <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Telegram asset approval</h2>
            <p className="mt-1 text-xs text-muted-foreground">Link the agency owner/admin Telegram identity, then send cleared highlights to Telegram for an auditable approve/reject decision.</p>
          </div>
          <button type="button" disabled={busy} onClick={linkTelegram} className="rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs font-semibold disabled:opacity-50">
            {busy ? "Working…" : telegramLinked ? "Refresh Telegram link" : "Link Telegram identity"}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          This identity-link step requires the page to be opened inside the ChatB2K Telegram Mini App. <a className="text-gold underline" href="https://t.me/ChatB2K_bot/chatb2k" target="_blank" rel="noreferrer">Open ChatB2K in Telegram</a>
        </p>
        <div className="mt-4 space-y-3">
          {pendingAssets.map((asset) => {
            const campaign = campaigns.find((item) => item.id === asset.campaign_id);
            return <div key={asset.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--glass-border)] pt-3">
              <div><p className="text-sm font-medium">{campaign?.name ?? "Campaign highlight"}</p><p className="text-xs text-muted-foreground">Asset awaiting agency Telegram review · {asset.id.slice(0, 8)}</p></div>
              <button type="button" disabled={busy || !telegramLinked} onClick={() => requestTelegramReview(asset.id)} className="rounded-full bg-gold px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">Send Telegram approval</button>
            </div>;
          })}
          {!pendingAssets.length && <p className="text-sm text-muted-foreground">No attached highlights are currently awaiting agency Telegram approval.</p>}
        </div>
      </div>}
    </section>
  );
}
