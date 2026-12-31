import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import {
  attachNoCappnHighlight,
  createNoCappnCampaign,
  getNoCappnAgencyWorkspace,
  saveNoCappnCampaignCreative,
} from "@/lib/no-cappn-agency.functions";
import { acceptNoCappnAgencyInvite } from "@/lib/no-cappn-agency-lifecycle.functions";
import { AgencyLifecyclePanel } from "@/components/no-cappn/AgencyLifecyclePanel";
import { NoCappnAgencyPerformancePanel } from "@/components/no-cappn/NoCappnPerformancePanel";
import { NoCappnMediaShowcase } from "@/components/no-cappn/NoCappnMediaShowcase";
import { NoCappnApplicantsPanel } from "@/components/no-cappn/NoCappnApplicantsPanel";

export const Route = createFileRoute("/_authenticated/agency/no-cappn/workspace")({
  head: () => ({
    meta: [
      { title: "No Cappn — Agency Recruitment Workspace" },
      { name: "theme-color", content: "#fff7f3" },
      { name: "description", content: "No Cappn helps creators and agencies build recruitment campaigns, produce short-form media and grow engaged communities." },
      { name: "application-name", content: "No Cappn" },
      { property: "og:title", content: "No Cappn — Agency Recruitment Workspace" },
      { property: "og:description", content: "Creator recruitment, media production and campaign growth for agencies." },
      { property: "og:site_name", content: "No Cappn" },
      { property: "og:url", content: "https://chatb2k.resofit.fit/agency/no-cappn/workspace" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NoCappnAgencyWorkspace,
});

type Workspace = {
  ok: true;
  agencies: Array<{ id: string; name: string; slug: string; status: string }>;
  memberships: Array<{ agency_id: string; role: string; status: string }>;
  hosts: Array<{ id: string; agency_id: string; status: string; source_id: string }>;
  campaigns: Array<{ id: string; agency_id: string; host_mapping_id: string; name: string; status: string; primary_platform: string; application_url: string }>;
  assets: Array<{ id: string; campaign_id: string; highlight_id: string; approval_status: string }>;
  eligibleHighlights: Array<{ id: string; agency_id: string; host_mapping_id: string; title: string | null; host_name: string | null; created_at: string; asset: { canonical_url: string } }>;
  trials: Array<{ agency_id: string; started_at: string; ends_at: string; terms_accepted_at: string }>;
};


function NoCappnPublicClientExperience() {
  const services = [
    ["Creator recruitment", "Host discovery, recruitment campaigns and creator onboarding support."],
    ["Short-form production", "Vertical edits, highlight selection, hooks, captions and subtitles."],
    ["Creator media management", "Organized media review, source traceability and rights-aware asset handling."],
    ["Campaign growth", "Content planning and channel-specific campaign preparation for creator teams."],
  ];
  const stages = [
    ["01", "Brief", "Share your creator goals, audience and campaign requirements."],
    ["02", "Create", "We prepare the content and campaign assets for your review."],
    ["03", "Approve", "You review the work and authorize the next action."],
    ["04", "Grow", "Approved campaigns move into the agreed distribution workflow."],
  ];
  return (
    <main className="min-h-screen bg-[#080808] px-4 pb-16 text-[#f4f0e7] sm:px-6">
      <header className="mx-auto flex max-w-7xl items-center justify-between border-b border-white/10 py-5">
        <a href="#top" className="text-xs font-semibold tracking-[.22em] text-white">NO CAPPN</a>
        <div className="flex items-center gap-4"><a href="/account" className="text-xs text-white/70 hover:text-[#e2c990]">Account & email settings</a><span className="text-[9px] uppercase tracking-[.3em] text-[#c9a76a]">Creator Growth Studio</span></div>
      </header>
      <section id="top" className="mx-auto max-w-7xl py-10 sm:py-16">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#c9a76a]/30 bg-[radial-gradient(ellipse_at_80%_10%,rgba(201,167,106,.22),transparent_42%),linear-gradient(135deg,#17120e,#080808_65%)] p-6 shadow-[0_35px_120px_rgba(0,0,0,.55)] sm:p-10">
          <p className="text-[10px] uppercase tracking-[.3em] text-[#e2c990]">Creator services · Media · Campaigns</p>
          <h1 className="mt-5 max-w-4xl font-serif text-4xl leading-tight sm:text-6xl">Your creator brand.<br/><span className="text-[#e2c990]">A bigger stage.</span></h1>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-white/65 sm:text-base">No Cappn helps creators and agencies turn live moments into compelling content, build host recruitment campaigns and grow engaged communities.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/login?signup=1&redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#d2b477] px-7 py-3 text-xs font-semibold text-[#17130d]">Create your client account ↗</a>
            <a href="#plans" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 px-7 py-3 text-xs font-semibold text-white">View enrollment terms</a>
            <a href="https://t.me/ChatB2K_bot" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 px-7 py-3 text-xs font-semibold text-white">Talk to the No Cappn team ↗</a>
            <a href="https://slink.bigovideo.tv/YZXtkE?new_source=5" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#d9b98b]/60 bg-[linear-gradient(120deg,#fff8ef,#e9c7b0_52%,#c99a83)] px-7 py-3 text-xs font-bold text-[#35231e] shadow-[0_10px_30px_rgba(201,154,131,.22)] transition hover:-translate-y-1 hover:shadow-[0_14px_38px_rgba(201,154,131,.38)]">No Cappn Agency ↗</a>
            <a href="#services" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 px-7 py-3 text-xs font-semibold text-white">Explore services</a>
          </div>
          <p className="mt-6 text-[10px] tracking-wide text-white/35">Direct client onboarding · Creator services · Agency tools</p>
        </div>
      </section>
      <section id="services" className="mx-auto max-w-7xl py-8">
        <p className="text-[10px] uppercase tracking-[.3em] text-[#c9a76a]">What we do</p>
        <h2 className="mt-3 font-serif text-3xl sm:text-4xl">Creator growth, built around your goals.</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {services.map(([title, description]) => (
            <article key={title} className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
              <h3 className="text-sm font-semibold text-[#e2c990]">{title}</h3>
              <p className="mt-3 text-xs leading-6 text-white/55">{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl py-8">
        <NoCappnMediaShowcase publicView />
      </section>
      <section className="mx-auto max-w-7xl py-10">
        <p className="text-[10px] uppercase tracking-[.3em] text-[#c9a76a]">How we work</p>
        <h2 className="mt-3 font-serif text-3xl sm:text-4xl">A clear process. Your approval at every step.</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stages.map(([number, title, description]) => (
            <article key={number} className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
              <span className="font-serif text-2xl text-[#e2c990]">{number}</span>
              <h3 className="mt-3 text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-xs leading-6 text-white/55">{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl rounded-[2rem] border border-[#c9a76a]/25 bg-[linear-gradient(135deg,rgba(201,167,106,.12),rgba(255,255,255,.025))] p-6 sm:p-9">
        <h2 className="font-serif text-3xl sm:text-4xl">Ready to build your next creator campaign?</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/55">Agency Starter is $99/month. Create your own verified account, review the live NGN conversion, authorize the refundable card check and explicitly accept recurring billing. Your seven-day trial begins only after Paystack confirms the reusable authorization and its verification refund.</p>
        <a href="/login?signup=1&redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-[#d2b477] px-7 py-3 text-xs font-semibold text-[#17130d]">Create account and enroll ↗</a>
      </section>
      <NoCappnHostInviteConcierge />
      <footer className="mx-auto max-w-7xl border-t border-white/10 pt-7 mt-12 text-[10px] text-white/35">NO CAPPN · Creator Growth Studio · Platform intelligence and orchestration by ChatB2K</footer>
    </main>
  );
}

function NoCappnHostInviteConcierge() {
  const [open, setOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const inviteUrl = "https://slink.bigovideo.tv/YZXtkE?new_source=5";
  const telegramUrl = "https://t.me/ChatB2K_bot";

  return (
    <>
      {open ? (
        <aside
          role="dialog"
          aria-modal="false"
          aria-labelledby="no-cappn-concierge-title"
          className="fixed bottom-24 right-4 z-[80] w-[min(92vw,390px)] overflow-hidden rounded-[26px] border border-[#d9b98b]/60 bg-[#fffdfb] text-[#382b29] shadow-[0_24px_80px_rgba(36,22,18,.28)] sm:bottom-6 sm:right-6"
        >
          <div className="bg-[linear-gradient(120deg,#fff8ef,#e9c7b0_55%,#c99a83)] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#795b50]">No Cappn · Host concierge</p>
                <h2 id="no-cappn-concierge-title" className="mt-1 text-xl font-semibold">Your BIGO host journey</h2>
                <p className="mt-1 text-xs text-[#634b43]">A quick guided hand-off. No lengthy form.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close host concierge" className="grid h-9 w-9 place-items-center rounded-full border border-[#8b6558]/25 bg-white/60 text-lg">×</button>
            </div>
          </div>
          <div className="space-y-4 p-5">
            <div className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#f0dfd4] text-xs font-bold text-[#68483e]">1</span>
              <div>
                <p className="text-sm font-semibold">Accept the official No Cappn BIGO invite</p>
                <p className="mt-1 text-xs leading-5 text-[#786864]">Open BIGO’s invitation and complete the agency-join steps in the BIGO app.</p>
                <a href={inviteUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-[linear-gradient(120deg,#d8b59b,#b77c70)] px-5 text-xs font-bold text-white shadow-md transition hover:-translate-y-0.5">Open BIGO invite ↗</a>
              </div>
            </div>
            <div className="rounded-2xl border border-[#eadbd4] bg-[#fff9f5] p-3">
              <p className="text-xs font-semibold">{accepted ? "Step 1 marked complete on this device" : "After accepting in BIGO"}</p>
              <p className="mt-1 text-xs leading-5 text-[#786864]">Return here and confirm so we can show the follow-up contact step. This confirmation is not sent to No Cappn or BIGO.</p>
              <button type="button" onClick={() => setAccepted(true)} className="mt-3 min-h-10 rounded-full border border-[#c99a83] px-4 text-xs font-semibold text-[#68483e]">{accepted ? "Invite accepted ✓" : "I’ve accepted the BIGO invite"}</button>
            </div>
            {accepted ? (
              <div className="rounded-2xl border border-[#eadbd4] p-3">
                <p className="text-sm font-semibold">Continue with No Cappn</p>
                <p className="mt-1 text-xs leading-5 text-[#786864]">Message ChatB2K to request the verified No Cappn WhatsApp or Telegram host-group invite and next steps.</p>
                <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#332724] px-5 text-xs font-bold text-white transition hover:-translate-y-0.5">Continue with ChatB2K ↗</a>
              </div>
            ) : null}
            <p className="text-[10px] leading-4 text-[#8b7b76]">Group access is provided after the agency invite is accepted and verified. No Cappn group URLs are not embedded here until the official group links are configured.</p>
          </div>
        </aside>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "Close No Cappn host concierge" : "Open No Cappn host concierge"}
        className="fixed bottom-5 right-4 z-[81] inline-flex min-h-14 items-center gap-3 rounded-full border border-[#e6c9b5] bg-[linear-gradient(120deg,#fff8ef,#e8c4ae_55%,#c38d7c)] px-5 text-sm font-bold text-[#382724] shadow-[0_12px_36px_rgba(116,70,56,.32)] transition duration-300 hover:-translate-y-1 hover:scale-[1.03] hover:shadow-[0_18px_48px_rgba(116,70,56,.42)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#bd8b78]"
      >
        <span className="relative grid h-8 w-8 place-items-center rounded-full bg-white/70 text-base shadow-inner">✦<span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-ping rounded-full bg-[#9d6559]" /></span>
        <span>Need help joining?</span>
      </button>
    </>
  );
}


function NoCappnEnrollmentPanel({ email, emailVerified, agencyId, agencyName, pendingCheckout }: {
  email: string;
  emailVerified: boolean;
  agencyId: string;
  agencyName: string;
  pendingCheckout: any;
}) {
  const [quote, setQuote] = useState<{ reference: string; amount_ngn: number; fx_rate: number; fx_source: string; fx_updated_at?: string; expires_at: string; authorization_amount_ngn: number } | null>(() => {
    if (pendingCheckout?.status !== "quote_pending") return null;
    return {
      reference: pendingCheckout.reference,
      amount_ngn: Number(pendingCheckout.amount_ngn),
      fx_rate: Number(pendingCheckout.fx_rate),
      fx_source: String(pendingCheckout.fx_source ?? "Current FX quote"),
      expires_at: String(pendingCheckout.expires_at),
      authorization_amount_ngn: 50,
    };
  });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function getQuote() {
    if (!emailVerified) return toast.error("Confirm your account email before enrollment.");
    if (!agencyId) return toast.error("An active No Cappn agency is required.");
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("paystack-init", {
        body: { no_cappn_action: "quote", agency_id: agencyId, agency_name: agencyName },
      });
      if (error) throw error;
      if (!data?.ok || !data.reference || !Number.isFinite(Number(data.amount_ngn)) || !data.expires_at) {
        throw new Error(data?.error || "A live NGN quote is not available.");
      }
      setQuote(data);
      setConsent(false);
      toast.success("Live monthly quote prepared. Review the NGN amount and terms.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not prepare the enrollment quote.");
    } finally {
      setBusy(false);
    }
  }

  async function authorizeCard() {
    if (!quote) return toast.error("Prepare a current monthly quote first.");
    if (new Date(quote.expires_at).getTime() <= Date.now()) return toast.error("This quote has expired. Refresh the quote before continuing.");
    if (!consent) return toast.error("Recurring-payment consent is required.");
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("paystack-init", {
        body: { no_cappn_action: "authorize", reference: quote.reference, recurring_consent: true },
      });
      if (error) throw error;
      if (!data?.ok || !data.authorization_url) throw new Error(data?.error || "Card authorization could not be initialized.");
      window.location.assign(data.authorization_url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Card authorization could not be started.");
      setBusy(false);
    }
  }

  const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(amount);
  const pendingStatus = String(pendingCheckout?.status ?? "");
  const quoteExpired = Boolean(quote && new Date(quote.expires_at).getTime() <= Date.now());

  return (
    <section className="rounded-2xl border border-gold/30 bg-[var(--ink-soft)]/50 p-6">
      <p className="text-[10px] uppercase tracking-[.25em] text-gold">Secure agency billing · Paystack</p>
      <h2 className="mt-2 text-xl font-semibold">No Cappn Agency Starter</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Workspace: {agencyName}. Signed in as {email}. Your existing agency remains in place; billing enrollment will attach to this agency rather than create a duplicate workspace.</p>
      {pendingStatus && pendingStatus !== "quote_pending" ? (
        <div className="mt-5 rounded-xl border border-gold/20 bg-black/15 p-4">
          <p className="text-sm font-semibold">Payment status: {pendingStatus.replaceAll("_", " ")}</p>
          {pendingStatus === "refund_processed" ? (
            <p className="mt-2 text-xs leading-5 text-muted-foreground">The reusable card authorization and refundable verification have been confirmed. Your seven-day trial remains pending until your DevOps team completes the client-consented onboarding sequence and releases trial activation. No monthly subscription debit has started.</p>
          ) : (
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Paystack is processing the card-verification and refund sequence. Do not submit another card authorization while this status is pending.</p>
          )}
          <button type="button" onClick={() => window.location.reload()} className="mt-4 inline-flex min-h-10 items-center justify-center rounded-full border border-white/20 px-4 py-2 text-xs">Refresh payment status</button>
        </div>
      ) : !quote ? (
        <button type="button" disabled={busy || !emailVerified} onClick={getQuote} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-gold px-6 py-3 text-sm font-semibold text-black disabled:opacity-50">{busy ? "Preparing live quote…" : "Get live NGN monthly quote"}</button>
      ) : (
        <div className="mt-5 rounded-2xl border border-gold/25 bg-black/20 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] uppercase tracking-[.2em] text-gold">Agency Starter · Monthly</p><p className="mt-2 text-3xl font-semibold text-gold">{money(quote.amount_ngn)}</p><p className="mt-1 text-xs text-muted-foreground">USD $99.00 equivalent · billed in NGN</p></div>
            <div className="text-right text-[10px] leading-5 text-muted-foreground"><p>FX: 1 USD = ₦{Number(quote.fx_rate).toFixed(2)}</p><p>Source: {quote.fx_source}</p><p>Expires: {new Date(quote.expires_at).toLocaleString()}</p></div>
          </div>
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[.035] p-3 text-xs leading-5 text-white/75">
            A ₦50 card-verification transaction is initiated only after your explicit approval and submitted for refund after Paystack verifies it. If Paystack cannot provide a reusable authorization, the verification amount is still refunded and no trial or subscription is created. The seven-day trial starts only after the reusable authorization, refund and manual DevOps onboarding gate are verified. The first recurring monthly debit is scheduled seven days after trial activation.
          </div>
          <label className="mt-4 flex items-start gap-3 text-xs leading-5 text-white/80">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-4 w-4 accent-[#d2b477]" />
            <span>I authorize the ₦50 refundable card-verification transaction, confirm the displayed {money(quote.amount_ngn)} monthly recurring amount after the seven-day trial, and consent to recurring Paystack billing until I cancel. I understand the trial does not begin until the verification and manual onboarding requirements are satisfied.</span>
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy || !consent || quoteExpired} onClick={authorizeCard} className="inline-flex min-h-11 items-center justify-center rounded-full bg-gold px-6 py-3 text-sm font-semibold text-black disabled:opacity-50">{busy ? "Opening secure card authorization…" : "Verify card for agency onboarding"}</button>
            <button type="button" disabled={busy} onClick={getQuote} className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/20 px-5 py-3 text-sm text-white">{quoteExpired ? "Refresh expired quote" : "Refresh quote"}</button>
          </div>
          {quoteExpired ? <p className="mt-3 text-xs text-amber-300">This quote has expired. Request a fresh quote before card authorization.</p> : null}
          <p className="mt-3 text-[10px] leading-4 text-muted-foreground">Quote expires after 45 minutes. Paystack/bank refund processing time may vary. No recurring subscription begins before the seven-day trial is activated.</p>
        </div>
      )}
    </section>
  );
}


function NoCappnBillingControls({ agencyId, agencyName, email, emailVerified, role }: {
  agencyId: string;
  agencyName: string;
  email: string;
  emailVerified: boolean;
  role: string;
}) {
  const [subscription, setSubscription] = useState<any>(null);
  const [pendingCheckout, setPendingCheckout] = useState<any>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!["owner", "admin"].includes(role)) { setStatusLoaded(true); return () => { mounted = false; }; }
    void supabase.functions.invoke("paystack-init", { body: { no_cappn_action: "status", agency_id: agencyId } })
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error || !data?.ok) { setStatusError("Billing status could not be loaded."); setStatusLoaded(true); return; }
        setSubscription(data.subscription ?? null);
        setPendingCheckout(data.pending_checkout ?? null);
        setStatusLoaded(true);
      })
      .catch(() => { if (mounted) { setStatusError("Billing status could not be loaded."); setStatusLoaded(true); } });
    return () => { mounted = false; };
  }, [agencyId, role]);

  if (!["owner", "admin"].includes(role)) return null;
  if (!statusLoaded) return <section className="rounded-2xl border border-white/10 p-5 text-sm text-muted-foreground">Checking agency billing status…</section>;
  if (statusError) return <section className="rounded-2xl border border-amber-500/25 p-5 text-sm"><p>{statusError}</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-full border border-white/20 px-4 py-2 text-xs">Retry billing status</button></section>;
  if (!subscription) return <NoCappnEnrollmentPanel email={email} emailVerified={emailVerified} agencyId={agencyId} agencyName={agencyName} pendingCheckout={pendingCheckout} />;

  const amount = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(subscription.amount_ngn));
  const canCancel = ["trialing", "active"].includes(String(subscription.status));
  async function cancelSubscription() {
    if (!window.confirm("Cancel this No Cappn subscription and stop the next recurring debit? Paystack may disable access immediately.")) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("paystack-init", { body: { no_cappn_action: "cancel", agency_id: agencyId } });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error === "self_service_cancellation_token_unavailable" ? "Self-service cancellation is unavailable. Contact No Cappn support through the ChatB2K concierge." : data?.error || "Cancellation could not be completed.");
      setSubscription((current: any) => ({ ...current, status: "non_renewing" }));
      toast.success("Cancellation accepted. The next recurring debit is disabled.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cancellation could not be completed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-gold/25 bg-[var(--ink-soft)]/55 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[.22em] text-gold">Billing · No Cappn Agency Starter</p>
          <h2 className="mt-1 text-sm font-semibold">{amount} / month · USD $99 reference</h2>
          <p className="mt-1 text-xs text-muted-foreground">Subscription status: {String(subscription.status).replaceAll("_", " ")}</p>
          <p className="mt-1 text-xs text-muted-foreground">First renewal date: {new Date(subscription.first_charge_at).toLocaleString()}</p>
        </div>
        {canCancel ? (
          <button type="button" disabled={busy} onClick={cancelSubscription} className="rounded-full border border-red-400/35 px-5 py-2.5 text-xs font-semibold text-red-300 disabled:opacity-50">{busy ? "Cancelling…" : "Cancel subscription"}</button>
        ) : null}
      </div>
      {subscription.status === "non_renewing" ? <p className="mt-3 text-xs text-emerald-300">Cancellation accepted. No next recurring debit is scheduled.</p> : null}
    </section>
  );
}


function NoCappnAgencyWorkspace() {
  const { user, signOut, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const getWorkspace = useServerFn(getNoCappnAgencyWorkspace);
  const acceptInvite = useServerFn(acceptNoCappnAgencyInvite);
  const createCampaign = useServerFn(createNoCappnCampaign);
  const attachHighlight = useServerFn(attachNoCappnHighlight);
  const saveCreative = useServerFn(saveNoCappnCampaignCreative);
  const { data, isLoading, error } = useQuery({
    queryKey: ["no-cappn-agency-workspace"],
    queryFn: () => getWorkspace(),
    refetchInterval: 30_000,
    enabled: Boolean(user),
  });

  const [agencyId, setAgencyId] = useState("");
  const [campaignName, setCampaignName] = useState("BIGO Host Recruitment");
  const [hostMappingId, setHostMappingId] = useState("");
  const [platform, setPlatform] = useState("tiktok");
  const [applicationUrl, setApplicationUrl] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [highlightId, setHighlightId] = useState("");
  const [creativeCopy, setCreativeCopy] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("buffer");
    const authorizationReturn = params.get("authorization") === "return";
    if (status === "connected") toast.success("Buffer connected. TikTok, YouTube, Instagram and Facebook channel status has been synchronized.");
    else if (status === "cancelled") toast.message("Buffer connection was cancelled.");
    else if (status) toast.error("Buffer could not be connected. Reopen Connect your Buffer account and try again.");
    if (authorizationReturn) toast.message("Paystack returned your card-verification result. No Cappn is checking the authorization and refund; trial activation follows the manual DevOps onboarding sequence.");
    if (status || authorizationReturn) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!user?.id || !user.email_confirmed_at) return;
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get("agency_invite");
    if (!inviteToken) return;
    params.delete("agency_invite");
    const remaining = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (remaining ? `?${remaining}` : ""));
    void acceptInvite({ data: { token: inviteToken } }).then(async (result) => {
      if (!result.ok) {
        toast.error(result.error || "No Cappn invitation could not be accepted.");
        return;
      }
      toast.success("No Cappn Agency Owner invitation accepted.");
      await queryClient.invalidateQueries({ queryKey: ["no-cappn-agency-workspace"] });
    }).catch((error) => {
      toast.error(error instanceof Error ? error.message : "No Cappn invitation could not be accepted.");
    });
  }, [user?.id, user?.email_confirmed_at, acceptInvite, queryClient]);

  const workspace = data as Workspace | undefined;
  const agencies = workspace?.ok ? workspace.agencies : [];
  const activeAgencyId = agencyId || agencies[0]?.id || "";
  const hosts = workspace?.ok ? workspace.hosts.filter((h) => h.agency_id === activeAgencyId && h.status === "verified") : [];
  const campaigns = workspace?.ok ? workspace.campaigns.filter((c) => c.agency_id === activeAgencyId) : [];
  const allHighlights = workspace?.ok ? workspace.eligibleHighlights.filter((h) => h.agency_id === activeAgencyId) : [];
  const activeCampaign = useMemo(() => campaigns.find((c) => c.id === campaignId) ?? campaigns[0], [campaigns, campaignId]);
  const activeAgency = agencies.find((a) => a.id === activeAgencyId);
  const activeRole = workspace?.memberships.find((m) => m.agency_id === activeAgencyId)?.role ?? "member";
  const highlights = activeCampaign ? allHighlights.filter((h) => h.host_mapping_id === activeCampaign.host_mapping_id) : allHighlights;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["no-cappn-agency-workspace"] });
  }

  async function onCreateCampaign(event: React.FormEvent) {
    event.preventDefault();
    if (!activeAgencyId || !hostMappingId) return toast.error("A verified host assignment is required.");
    setBusy(true);
    try {
      const result = await createCampaign({ data: { agencyId: activeAgencyId, hostMappingId, name: campaignName, platform: platform as "tiktok" | "instagram" | "youtube" | "facebook", applicationUrl } });
      if (!result.ok) throw new Error(result.error);
      setCampaignId(result.campaign.id);
      toast.success("Campaign draft saved.");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Campaign draft could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function generateCreative() {
    if (!activeCampaign || !highlightId) return toast.error("Choose a campaign and a cleared highlight first.");
    const selected = highlights.find((h) => h.id === highlightId);
    if (!selected) return toast.error("Selected highlight is not eligible for this agency.");
    const host = selected.host_name || "a verified BIGO host";
    const moment = selected.title || "a live-stream highlight";
    const copy = [
      `See ${host} in action: ${moment}.`,
      "Ready to build your own audience through live streaming? Join the creator community, develop your on-camera presence and explore BIGO host opportunities with agency support.",
      "",
      `Apply now: ${activeCampaign.application_url}`,
      "",
      "#BIGO #LiveHost #CreatorCommunity #HostRecruitment",
    ].join("\n");
    setCreativeCopy(copy);
    toast.success("Recruitment creative generated from the selected highlight.");
  }

  async function persistCreative() {
    if (!activeCampaign || !creativeCopy.trim()) return toast.error("Generate or enter campaign copy first.");
    setBusy(true);
    try {
      const result = await saveCreative({ data: {
        campaignId: activeCampaign.id,
        creativeCopy,
        campaignCta: `Apply now: ${activeCampaign.application_url}`,
        hashtags: ["#BIGO", "#LiveHost", "#CreatorCommunity", "#HostRecruitment"],
      } });
      if (!result.ok) throw new Error(result.error);
      toast.success("Campaign creative saved to the draft.");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Campaign creative could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function onAttachHighlight() {
    if (!activeCampaign || !highlightId) return toast.error("Choose a campaign and a cleared highlight.");
    setBusy(true);
    try {
      const result = await attachHighlight({ data: { campaignId: activeCampaign.id, highlightId } });
      if (!result.ok) throw new Error(result.error);
      toast.success("Highlight attached and submitted for operator review.");
      setHighlightId("");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Highlight could not be attached.");
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <main className="min-h-screen bg-[#080808] p-8 text-sm text-white/60">Loading No Cappn agency access…</main>;
  if (!user) return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#fffdfb,#fff7f3)] px-5 py-16 text-[#382a30]">
      <section className="mx-auto max-w-xl rounded-3xl border border-[#dfc2c8] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#a66e7d]">No Cappn · Secure Agency Access</p>
        <h1 className="mt-4 text-3xl font-semibold">Your agency workspace invitation</h1>
        <p className="mt-4 text-sm leading-7 text-[#76656b]">This is the private No Cappn agency workspace. Sign in using the exact email address that received your Agency Owner invitation. If you have not received an invitation, contact the No Cappn team. Agency access does not require a ResoFit membership, paid subscription or client trial.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <a href="/login?redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="inline-flex min-h-12 items-center justify-center rounded-full bg-[linear-gradient(115deg,#c38b91,#e4c0b4,#b77d88)] px-7 py-3 text-sm font-semibold text-[#35232a]">Sign in to No Cappn</a>
          <a href="/login?signup=1&redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#c38b91] px-7 py-3 text-sm font-semibold text-[#76545e]">Create Agency Owner account</a>
        </div>
      </section>
    </main>
  );
  if (isLoading) return <main className="mx-auto max-w-6xl p-6 text-sm text-muted-foreground">Loading agency workspace…</main>;
  if (error || !data || !data.ok) return <main className="mx-auto max-w-6xl p-6"><h1 className="text-2xl font-display">No Cappn Agency Workspace</h1><p className="mt-3 text-sm text-muted-foreground">{(data as any)?.error ?? "The workspace could not be loaded."}</p><a href="https://t.me/ChatB2K_bot" className="mt-5 inline-flex rounded-full border border-gold/30 px-5 py-3 text-sm text-gold">Contact No Cappn support</a></main>;

  return (
    <main id="no-cappn-workspace" className="mx-auto max-w-6xl space-y-6 p-4 pb-28 sm:p-8 sm:pb-8">
      <style>{`
        #no-cappn-workspace { color-scheme: light; }
        #no-cappn-workspace :is(input,select,textarea) {
          min-height: 46px; border-radius: 14px; border: 1px solid rgba(212,175,55,.22);
          background: rgba(255,255,255,.045); color: #f8f7f3; padding: .75rem .9rem;
          outline: none; transition: border-color .18s ease, background .18s ease, box-shadow .18s ease;
        }
        #no-cappn-workspace textarea { min-height: 124px; }
        #no-cappn-workspace :is(input,select,textarea)::placeholder { color: rgba(255,255,255,.38); }
        #no-cappn-workspace :is(input,select,textarea):focus-visible {
          border-color: rgba(220,180,100,.8); background: rgba(255,255,255,.07);
          box-shadow: 0 0 0 3px rgba(212,175,55,.13);
        }
        #no-cappn-workspace select option { background: #171614; color: #fff; }
        #no-cappn-workspace button, #no-cappn-workspace a[class*="rounded-full"] {
          border-radius: 999px; min-height: 42px; transition: transform .18s ease, border-color .18s ease, background .18s ease, filter .18s ease;
        }
        #no-cappn-workspace button:not(:disabled):hover,
        #no-cappn-workspace a[class*="rounded-full"]:hover { transform: translateY(-1px); filter: brightness(1.08); }
        #no-cappn-workspace :is(button,a):focus-visible { outline: 2px solid #e6c477; outline-offset: 3px; }
        #no-cappn-workspace section:not(#no-cappn-media) {
          scroll-margin-top: 92px;
        }
        #no-cappn-workspace article {
          border-radius: 22px;
          transition: border-color .2s ease, background-color .2s ease, transform .2s ease;
        }
        #no-cappn-workspace article:hover { border-color: rgba(212,175,55,.32); }
        #no-cappn-workspace :is(h2,h3) { text-wrap: balance; }
        #no-cappn-workspace p { text-wrap: pretty; }
        #no-cappn-workspace .no-cappn-conversion-dock { display: none; }
        @media (max-width: 640px) {
          #no-cappn-workspace .no-cappn-conversion-dock {
            position: fixed; z-index: 50; inset: auto 12px max(12px, env(safe-area-inset-bottom)) 12px;
            display: flex; align-items: center; gap: 8px; padding: 9px;
            border: 1px solid rgba(212,175,55,.28); border-radius: 999px;
            background: rgba(8,8,9,.92); box-shadow: 0 14px 45px rgba(0,0,0,.55);
            backdrop-filter: blur(18px);
          }
          #no-cappn-workspace .no-cappn-conversion-dock a {
            display: inline-flex; flex: 1; min-height: 44px; align-items: center; justify-content: center;
            border-radius: 999px; padding: 0 13px; font-size: 12px; font-weight: 700; text-align: center;
          }
          #no-cappn-workspace .no-cappn-conversion-dock a:first-child { background: #d7b66c; color: #111; }
          #no-cappn-workspace .no-cappn-conversion-dock a:last-child { border: 1px solid rgba(255,255,255,.16); color: #f6f2e9; }
          @media (prefers-reduced-motion: reduce) {
            #no-cappn-workspace * { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; }
          }
        }

        /* No Cappn light luxury refresh: white canvas, rose-gold accents, readable type. */
        #no-cappn-workspace {
          min-height: 100vh;
          width: 100%;
          color: #382a30;
          background:
            radial-gradient(ellipse at 92% 0%, rgba(224, 181, 187, .24), transparent 38%),
            radial-gradient(ellipse at 0% 18%, rgba(245, 224, 216, .52), transparent 42%),
            linear-gradient(180deg, #fffdfc 0%, #fff 54%, #fffaf9 100%);
          font-size: 16px;
        }
        #no-cappn-workspace :is(input, select, textarea) {
          color: #382a30 !important;
          background: #fff !important;
          border-color: #dfc2c8 !important;
          box-shadow: 0 2px 8px rgba(107, 66, 77, .045);
        }
        #no-cappn-workspace :is(input, select, textarea)::placeholder { color: #9b858b !important; }
        #no-cappn-workspace select option { color: #382a30; background: #fff; }
        #no-cappn-workspace :is(input, select, textarea):focus-visible {
          border-color: #bd8797 !important;
          box-shadow: 0 0 0 3px rgba(190, 137, 153, .18) !important;
        }
        #no-cappn-workspace [class~="text-white"],
        #no-cappn-workspace [class*="text-white/"] { color: #493940 !important; }
        #no-cappn-workspace [class~="text-gold"],
        #no-cappn-workspace [class*="text-gold/"] { color: #a66e7d !important; }
        #no-cappn-workspace [class~="text-gold-gradient"] {
          background-image: linear-gradient(110deg, #9f6877 0%, #c58d8f 46%, #b77e68 100%) !important;
          -webkit-background-clip: text !important;
          background-clip: text !important;
          color: transparent !important;
        }
        #no-cappn-workspace .text-muted-foreground { color: #76656b !important; }
        #no-cappn-workspace [class*="bg-black"],
        #no-cappn-workspace [class*="bg-white/"],
        #no-cappn-workspace [class*="bg-[var(--ink"],
        #no-cappn-workspace [class*="bg-[var(--glass"] {
          background-color: #fff !important;
          background-image: none !important;
        }
        #no-cappn-workspace [class*="bg-[radial-gradient"],
        #no-cappn-workspace [class*="bg-[linear-gradient"] {
          background-color: #fff !important;
          background-image: linear-gradient(125deg, rgba(248, 235, 232, .96), rgba(255, 255, 255, .99) 52%, rgba(244, 225, 226, .78)) !important;
        }
        #no-cappn-workspace [class*="border-white/"],
        #no-cappn-workspace [class*="border-gold"],
        #no-cappn-workspace [class*="border-[var(--glass-border)"] {
          border-color: #e6cbd0 !important;
        }
        #no-cappn-workspace article,
        #no-cappn-workspace section[id],
        #no-cappn-workspace section > div[class*="rounded"] {
          box-shadow: 0 10px 28px rgba(91, 57, 67, .055);
        }
        #no-cappn-workspace [class~="bg-gold"],
        #no-cappn-workspace [class~="bg-gold-gradient"] {
          background-image: linear-gradient(115deg, #c38b91 0%, #e4c0b4 52%, #b77d88 100%) !important;
          background-color: #c38b91 !important;
          color: #35232a !important;
        }
        #no-cappn-workspace .no-cappn-conversion-dock {
          border-color: #e4c4cb !important;
          background: rgba(255, 253, 252, .96) !important;
          box-shadow: 0 12px 38px rgba(91, 57, 67, .16) !important;
        }
        #no-cappn-workspace .no-cappn-conversion-dock a:last-child {
          border-color: #dfc2c8 !important;
          color: #694a55 !important;
        }
        #no-cappn-workspace [class*="text-[9px]"] { font-size: 12px !important; }
        #no-cappn-workspace [class*="text-[10px]"] { font-size: 12.5px !important; }
        #no-cappn-workspace [class*="text-[11px]"] { font-size: 13px !important; }
        #no-cappn-workspace [class*="text-[12px]"] { font-size: 14px !important; }
        #no-cappn-workspace .text-xs { font-size: 14px !important; line-height: 1.6 !important; }
        #no-cappn-workspace .text-sm { font-size: 15.5px !important; line-height: 1.6 !important; }
        #no-cappn-workspace :is(h1,h2,h3) { color: #392a31; }
        #no-cappn-workspace :is(button,a):focus-visible { outline-color: #b97d8d !important; }
        @media (max-width: 640px) {
          #no-cappn-workspace { padding-left: 16px; padding-right: 16px; }
          #no-cappn-workspace .no-cappn-conversion-dock a { font-size: 14px !important; }
        }


        /* Premium pill controls and compact, thumb-friendly navigation. */
        #no-cappn-workspace button,
        #no-cappn-workspace a[class*="rounded-full"] {
          min-height: 44px;
          padding-left: 18px;
          padding-right: 18px;
          border-radius: 9999px !important;
          letter-spacing: .005em;
          font-weight: 650;
        }
        #no-cappn-workspace button:not(:disabled),
        #no-cappn-workspace a[class*="rounded-full"] {
          box-shadow: 0 3px 12px rgba(126, 77, 91, .07);
        }
        #no-cappn-workspace button:not(:disabled):active,
        #no-cappn-workspace a[class*="rounded-full"]:active {
          transform: scale(.985);
        }
        #no-cappn-workspace nav[aria-label="Agency workspace sections"] {
          top: max(8px, env(safe-area-inset-top));
          display: flex;
          width: fit-content;
          max-width: 100%;
          gap: 5px;
          padding: 6px;
          border: 1px solid #e8cfd3 !important;
          border-radius: 9999px !important;
          background: rgba(255, 253, 252, .94) !important;
          box-shadow: 0 8px 28px rgba(93, 55, 68, .10) !important;
          backdrop-filter: blur(18px);
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
        }
        #no-cappn-workspace nav[aria-label="Agency workspace sections"]::-webkit-scrollbar {
          display: none;
        }
        #no-cappn-workspace nav[aria-label="Agency workspace sections"] a {
          display: inline-flex;
          flex: 0 0 auto;
          min-height: 40px;
          align-items: center;
          justify-content: center;
          border: 1px solid transparent;
          border-radius: 9999px !important;
          padding: 0 15px;
          white-space: nowrap;
          color: #74545f !important;
          font-size: 13px !important;
          font-weight: 650;
          transition: background .18s ease, color .18s ease, border-color .18s ease;
        }
        #no-cappn-workspace nav[aria-label="Agency workspace sections"] a:first-child,
        #no-cappn-workspace nav[aria-label="Agency workspace sections"] a[aria-current="page"] {
          border-color: #dfbdc5;
          background: linear-gradient(120deg, #f2dfe0, #f8ece8) !important;
          color: #7f4e5e !important;
        }
        #no-cappn-workspace nav[aria-label="Agency workspace sections"] a:hover {
          background: #f8edef !important;
          color: #704552 !important;
        }
        #no-cappn-workspace header,
        #no-cappn-workspace article {
          border-radius: 22px;
        }
        #no-cappn-workspace :is(button,a):focus-visible {
          outline: 3px solid rgba(184, 122, 140, .52) !important;
          outline-offset: 3px;
        }
        @media (max-width: 640px) {
          #no-cappn-workspace nav[aria-label="Agency workspace sections"] {
            position: sticky;
            width: 100%;
            max-width: calc(100vw - 32px);
            margin-left: auto;
            margin-right: auto;
            overflow-x: auto;
            justify-content: flex-start;
          }
          #no-cappn-workspace nav[aria-label="Agency workspace sections"] a {
            min-height: 42px;
            padding-left: 14px;
            padding-right: 14px;
            font-size: 13px !important;
          }
          #no-cappn-workspace .no-cappn-conversion-dock {
            gap: 7px;
            padding: 7px;
            border-radius: 9999px !important;
          }
          #no-cappn-workspace .no-cappn-conversion-dock a {
            min-height: 46px;
            border-radius: 9999px !important;
          }
        }

      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-white/10 bg-black/75 px-4 py-3 shadow-[0_12px_45px_rgba(0,0,0,0.28)] backdrop-blur-xl">
        <a href="#overview" className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full border border-gold/35 bg-gold/10 text-sm font-semibold text-gold">NC</span>
          <span><span className="block text-xs font-semibold tracking-[0.22em] text-white">NO CAPPN</span><span className="block text-[9px] uppercase tracking-[0.2em] text-gold/70">Agency workspace</span></span>
        </a>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden max-w-[220px] truncate text-[11px] text-white/45 sm:inline">{user?.email ?? "Authenticated account"}</span>
          
          <button type="button" onClick={() => { void signOut().then(() => { window.location.assign("/login?redirect=%2Fagency%2Fno-cappn%2Fworkspace"); }).catch(() => toast.error("Sign out could not be completed.")); }} className="rounded-full border border-gold/35 bg-gold/10 px-4 py-2 text-[11px] font-semibold text-gold transition hover:bg-gold/20">Sign out</button>
        </div>
      </div>
      <header id="overview" className="relative isolate overflow-hidden rounded-[2rem] border border-gold/25 bg-[radial-gradient(ellipse_at_80%_10%,rgba(205,166,93,0.20),transparent_38%),linear-gradient(135deg,rgba(18,18,20,0.98),rgba(7,7,9,0.98))] px-6 py-8 shadow-[0_24px_80px_rgba(0,0,0,0.38)] sm:px-10 sm:py-12">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(213,174,103,0.16),rgba(120,92,48,0.06)_42%,transparent_70%)] blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-[-8rem] h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(86,101,125,0.18),transparent_68%)] blur-2xl" />
        <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full border border-gold/15" />
        <div className="pointer-events-none absolute -right-5 -top-12 h-56 w-56 rounded-full border border-gold/20" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.35fr_0.65fr]">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.38em] text-gold">No Cappn · Agency Operations</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/10 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gold"><span className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_12px_rgba(220,180,100,0.9)]" /> Verified-host recruitment</p>
            <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.04] text-gold-gradient sm:text-6xl">Build a creator agency that moves <span className="text-white">at the speed of live.</span></h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-white/65 sm:text-base">Turn creator discovery into a repeatable recruitment engine. Bring verified BIGO hosts, rights-cleared highlights, campaign creative, team approvals and channel distribution into one premium agency command centre.</p>
            <div aria-label="Agency capabilities" className="mt-6 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/[0.08] px-3.5 py-2 text-[10px] font-medium tracking-wide text-gold"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> Verified host pipeline</span>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-2 text-[10px] font-medium tracking-wide text-white/75"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Rights-cleared media</span>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-2 text-[10px] font-medium tracking-wide text-white/75"><span className="h-1.5 w-1.5 rounded-full bg-sky-300" /> Approval-led campaigns</span>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#register" className="inline-flex items-center justify-center rounded-full bg-gold px-6 py-3 text-sm font-semibold text-black shadow-[0_8px_30px_rgba(198,158,83,0.22)] transition hover:-translate-y-0.5 hover:brightness-110">Build your agency workspace <span className="ml-2">↗</span></a>
              <a href="#plans" className="inline-flex items-center justify-center rounded-full border border-white/20 bg-white/[0.04] px-6 py-3 text-sm font-medium text-white transition hover:border-gold/50 hover:bg-white/[0.08]">Explore agency services</a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <div className="rounded-[1.6rem] border border-gold/25 bg-black/45 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4"><span className="text-[10px] uppercase tracking-[0.25em] text-gold">Campaign pipeline</span><span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[9px] uppercase tracking-wider text-emerald-300">Rights-first</span></div>
              <div className="mt-5 space-y-4">
                <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-gold/20 bg-gold/10 text-lg">◎</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Verify creator ownership</p><p className="mt-0.5 text-xs text-white/45">Agency host authorization</p></div><span className="text-[10px] text-gold">01</span></div>
                <div className="ml-5 h-5 border-l border-dashed border-gold/35" />
                <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-gold/20 bg-gold/10 text-lg">◇</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Clear highlight assets</p><p className="mt-0.5 text-xs text-white/45">Rights, commercial use and QA</p></div><span className="text-[10px] text-gold">02</span></div>
                <div className="ml-5 h-5 border-l border-dashed border-gold/35" />
                <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-gold/20 bg-gold/10 text-lg">↗</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Prepare recruitment</p><p className="mt-0.5 text-xs text-white/45">Campaign drafts and approvals</p></div><span className="text-[10px] text-gold">03</span></div>
              </div>
              <p className="mt-5 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-[11px] leading-5 text-white/50">Publishing remains approval-gated. No asset is attached unless it passes eligibility checks.</p>
            </div>
            <p className="mt-3 text-center text-[9px] uppercase tracking-[0.28em] text-gold/60">No Cappn · Creator Growth Studio</p>
          </div>
        </div>
      </header>

      <NoCappnMediaShowcase />

      <nav aria-label="Agency workspace sections" className="sticky top-2 z-30 flex gap-2 overflow-x-auto rounded-full border border-white/10 bg-black/80 p-2 shadow-xl backdrop-blur-xl">
        <a href="#overview" className="shrink-0 rounded-full bg-gold/15 px-4 py-2 text-xs font-medium text-gold">Overview</a>
        <a href="#plans" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Service plans</a>
        <a href="#register" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Agency setup</a>
        <a href="#buffer" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Buffer access</a>
        {agencies.length > 0 ? (
          <>
            <a href="#campaign-builder" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Campaign studio</a>
            <a href="#campaigns" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Campaigns</a>
            <a href="#membership" className="shrink-0 rounded-full px-4 py-2 text-xs text-white/65 transition hover:bg-white/10 hover:text-white">Team & approvals</a>
          </>
        ) : null}
      </nav>

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-white/10 bg-white/[0.035] p-4"><p className="text-[10px] uppercase tracking-[0.22em] text-gold">01 · Verify</p><h2 className="mt-2 text-sm font-semibold">Creator ownership</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Only hosts verified for your agency unlock campaign creation.</p></article>
        <article className="rounded-2xl border border-white/10 bg-white/[0.035] p-4"><p className="text-[10px] uppercase tracking-[0.22em] text-gold">02 · Prepare</p><h2 className="mt-2 text-sm font-semibold">Rights-cleared media</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Highlights must pass rights, commercial-use and technical QA.</p></article>
        <article className="rounded-2xl border border-white/10 bg-white/[0.035] p-4"><p className="text-[10px] uppercase tracking-[0.22em] text-gold">03 · Coordinate</p><h2 className="mt-2 text-sm font-semibold">Approval-led publishing</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Campaign assets move through operator review before publishing.</p></article>
      </section>

      <section id="buffer" className="flex flex-col gap-4 rounded-2xl border border-gold/30 bg-[radial-gradient(ellipse_at_90%_0%,rgba(205,166,93,0.13),transparent_45%),var(--ink-soft)]/60 p-6 shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-gold">Buffer · Account access</p>
          <h2 className="mt-1 text-lg font-semibold">New to Buffer, or need to sign in?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Open Buffer or sign in to your existing Buffer account. Buffer bills your agency directly.</p>
        </div>
        <a href="https://publish.buffer.com/" target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center justify-center rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-black">Open Buffer ↗</a>
      </section>

      <section id="plans" className="rounded-[1.6rem] border border-gold/20 bg-[linear-gradient(145deg,rgba(24,22,19,0.72),rgba(10,10,12,0.88))] p-6 shadow-[0_18px_55px_rgba(0,0,0,0.22)] sm:p-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-gold">No Cappn · Secure enrollment and service terms</p>
            <h2 className="mt-2 text-xl font-semibold">Choose your service level</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">No Cappn service fee: $99/month. A seven-day trial starts only after Paystack verifies a reusable card authorization and the client explicitly consents to recurring billing. No card authorization means no trial and no workspace entitlement. Buffer is billed separately by Buffer.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <article className="rounded-2xl border border-gold/35 bg-black/35 p-5">
            <p className="text-[10px] uppercase tracking-[0.28em] text-gold">Agency Starter · $99/month</p>
            <h3 className="mt-2 text-lg font-semibold">Defined monthly delivery</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4"><p className="text-2xl font-semibold text-gold">30+</p><p className="mt-1 text-xs font-medium">Minimum edited BIGO highlights / month</p><p className="mt-1 text-[11px] text-muted-foreground">30 is the monthly minimum when sufficient rights-cleared, technically usable livestream footage is supplied. Additional edits scale with live volume and agreed capacity.</p></div>
              <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4"><p className="text-2xl font-semibold text-gold">Mon–Fri</p><p className="mt-1 text-xs font-medium">Minimum publishing cadence / week</p><p className="mt-1 text-[11px] text-muted-foreground">At least one scheduled post per weekday on each connected, approved platform when cleared assets and platform availability permit. Additional posts follow live volume and the agreed schedule.</p></div>
              <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4"><p className="text-sm font-semibold">Growth campaigns</p><p className="mt-1 text-[11px] text-muted-foreground">Gifter-focused BIGO promotion, creator discovery and African host recruitment creatives.</p></div>
              <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4"><p className="text-sm font-semibold">Enquiry coordination</p><p className="mt-1 text-[11px] text-muted-foreground">Recruitment lead capture, qualification and follow-up tracking. Community replies are limited to agreed channels and working hours.</p></div>
            </div>
            <p className="mt-4 text-[11px] leading-5 text-muted-foreground">The 30-edit commitment is a minimum, not a production ceiling. Output above the minimum is planned against actual BIGO live frequency, footage quality, creator rights, review turnaround and agreed capacity. Publishing cadence can expand with cleared content and platform availability. Audience, gifter, follower and host-conversion results are objectives, not guarantees; each platform must be connected and authorized.</p>
          </article>
          <article className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
            <p className="text-[10px] uppercase tracking-[0.28em] text-gold">7-day card-verified trial</p>
            <h3 className="mt-2 text-lg font-semibold">Test before subscribing</h3>
            <ul className="mt-4 space-y-3 text-xs leading-5 text-white/75">
              <li><span className="font-semibold text-gold">Up to 7 edited highlights</span> using client-authorized source footage.</li>
              <li>Publishing and scheduling tests on each connected platform after OAuth and channel approval.</li>
              <li>One African-host recruitment campaign with a tracked enquiry pathway.</li>
              <li>Gifter-focused content direction and a seven-day activity summary.</li>
              <li>After successful authorization, the trial begins; the first recurring charge is scheduled for the end of day seven.</li>
            </ul>
            <div className="mt-5 rounded-xl border border-gold/20 bg-gold/[0.06] p-3 text-[11px] leading-5 text-white/65">Trial access is conditional on verified reusable card authorization and explicit recurring-payment consent. The first $99-equivalent NGN renewal is scheduled after seven days. Cancellation before renewal prevents the first subscription debit.</div>
          </article>
        </div>

        <div className="mt-7 grid gap-4 md:grid-cols-3">
          <article className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition duration-200 hover:-translate-y-1 hover:border-gold/35 hover:bg-white/[0.055] sm:p-6">
            <p className="text-xs text-muted-foreground">One-time</p>
            <h3 className="mt-2 font-semibold">Highlight Launch Pack</h3>
            <p className="mt-2 text-2xl font-semibold">$49</p>
            <p className="mt-1 text-xs text-muted-foreground">Editing and delivery package</p>
            <span className="mt-auto inline-flex w-fit items-center rounded-full border border-gold/25 px-5 py-2.5 text-sm text-gold">Secure card authorization required</span>
          </article>
          <article className="relative flex flex-col rounded-2xl border border-gold/50 bg-[radial-gradient(ellipse_at_50%_0%,rgba(205,166,93,0.17),transparent_65%),rgba(255,255,255,0.035)] p-5 shadow-[0_15px_45px_rgba(0,0,0,0.28)] transition duration-200 hover:-translate-y-1 sm:p-6"><span className="absolute right-4 top-4 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[9px] uppercase tracking-[0.18em] text-gold">Agency starter</span>
            <p className="text-xs text-muted-foreground">Monthly · card authorization required</p>
            <h3 className="mt-2 font-semibold">Agency Workspace</h3>
            <p className="mt-2 text-2xl font-semibold">$99<span className="ml-1 text-xs font-normal text-muted-foreground">/ month</span></p>
            <p className="mt-1 text-xs text-muted-foreground">Agency workspace and creator operations</p>
            <span className="mt-auto inline-flex w-fit items-center rounded-full border border-gold/25 px-5 py-2.5 text-sm text-gold">Secure card authorization required</span>
          </article>
          <article className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition duration-200 hover:-translate-y-1 hover:border-gold/35 hover:bg-white/[0.055] sm:p-6">
            <p className="text-xs text-muted-foreground">Monthly · consultation first</p>
            <h3 className="mt-2 font-semibold">Agency Production</h3>
            <p className="mt-2 text-2xl font-semibold">$300<span className="ml-1 text-xs font-normal text-muted-foreground">/ month</span></p>
            <p className="mt-1 text-xs text-muted-foreground">Managed content production and operations</p>
            <p className="mt-4 text-xs text-muted-foreground">Production retainer requires its own verified checkout and authorization.</p>
          </article>
        </div>
        <div className="mt-5 rounded-xl border border-gold/20 bg-gold/[0.05] p-4 text-xs leading-5 text-white/75"><p className="font-semibold text-gold">Full monthly cost for four channels</p><p className="mt-1">Buffer Free supports up to three channels, so it cannot cover all four requested platforms. Buffer Essentials at $6/channel/month is approximately $24/month for four channels (one Buffer user). Buffer Team at $12/channel/month is approximately $48/month for four channels and includes team seats, permissions and approval workflows. Recommended Team total: $99 No Cappn service + $48 Buffer = <strong>$147/month</strong>. Essentials total: $123/month. Buffer bills the client directly; taxes, FX and additional channels are extra.</p><p className="mt-3"><strong>No Cappn setup fee:</strong> $0. <strong>Trial:</strong> seven days only after successful reusable card authorization and explicit recurring consent. <strong>Cancellation:</strong> cancel before the scheduled first renewal to prevent the first subscription debit. Buffer is a separate subscription that the client can manage or cancel directly; annual Buffer billing, if chosen, remains subject to Buffer’s own terms.</p><p className="mt-3"><strong>Commercial benefit:</strong> the agreed $99 service fee is No Cappn’s revenue. No percentage of BIGO gifts, creator earnings or recruitment commissions is taken under this package. The client owns the connected social accounts and Buffer workspace and may revoke access. The client retains ownership of supplied recordings and approved deliverables; No Cappn receives only the limited permission needed to edit and publish for the agreed campaign. No reuse outside that scope.</p><p className="mt-3"><strong>Recruitment and engagement:</strong> the package includes recruitment enquiry capture, basic qualification and follow-up tracking. Automated Telegram bot intake starts only after the client’s bot is provisioned and authorized. Social comment/DM moderation is not included in the $99 package; Buffer Community can be used directly for supported Facebook/Instagram engagement.</p><p className="mt-3"><strong>Optional ManyChat automation:</strong> ManyChat Free is $0 (25 active contacts/month, 2 channels); Essential starts at $17/month (250 active contacts, 2 channels); Pro starts at $39/month (2,500 active contacts, 3 channels). ManyChat prices vary by billing country and contact volume. For Telegram + Instagram + Facebook Messenger recruitment conversations, Pro is the suitable tier. Estimated total with recommended Buffer Team: $147/month without paid ManyChat, $164/month with Essential, or $186/month with Pro. ManyChat is optional, billed directly by ManyChat and not included in the $99 service fee.</p></div>
      </section>

      {!agencies.length ? (
        <section className="mx-auto max-w-3xl rounded-2xl border border-[#dfc2c8] bg-white p-7 text-[#382a30] shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#a66e7d]">No Cappn · Secure agency access</p>
          <h1 className="mt-3 text-2xl font-semibold">Agency access is not assigned yet.</h1>
          <p className="mt-3 text-sm leading-6 text-[#76656b]">You are signed in as {user.email ?? "your account"}, but this account does not have an active No Cappn agency membership. If you were invited, open the invitation email and use its secure acceptance link while signed in with the invited email address. No fitness membership or paid trial is required for agency-owner access.</p>
          <a href="https://t.me/ChatB2K_bot" className="mt-5 inline-flex rounded-full bg-[linear-gradient(115deg,#c38b91,#e4c0b4,#b77d88)] px-6 py-3 text-sm font-semibold text-[#35232a]">Contact No Cappn support</a>
        </section>
      ) : (
        <>
          <section id="register" className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
            <label className="text-xs text-muted-foreground" htmlFor="agency">Agency workspace</label>
            <select id="agency" value={activeAgencyId} onChange={(e) => { setAgencyId(e.target.value); setHostMappingId(""); setCampaignId(""); }} className="mt-2 w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
              {agencies.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.status}</option>)}
            </select>
          </section>

          {activeAgency ? (
            <section className="rounded-2xl border border-[var(--gold)]/25 bg-[var(--ink-soft)]/45 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Client-owned Telegram recruitment bot</h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted-foreground">The agency owner must open the managed-bot flow from their own linked Telegram account. ChatB2K provisions the webhook only after Telegram confirms bot creation. Add and verify the bot in the client’s recruitment group before enabling agency fan-out.</p>
                </div>
                <a href={`/telegram?agency_id=${encodeURIComponent(activeAgencyId)}`} className="inline-flex shrink-0 items-center justify-center rounded-full bg-gold-gradient px-5 py-3 text-sm font-semibold text-[var(--ink)]">Provision client bot</a>
              </div>
            </section>
          ) : null}

          {activeAgency ? (
            <section className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/40 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Connect your Buffer account</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Authorize your own Buffer workspace. No Cappn will sync TikTok, YouTube, Instagram Business/Creator accounts and Facebook Pages. Instagram personal profiles and Facebook Groups may require notification publishing.</p>
                </div>
                <a href={`/api/buffer/oauth/start?agency_id=${encodeURIComponent(activeAgencyId)}`} aria-label="Connect this agency to its own Buffer account" className="inline-flex items-center justify-center rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-black">Connect your Buffer account</a>
              </div>
            </section>
          ) : null}
          {activeAgency ? <div id="membership"><AgencyLifecyclePanel agency={activeAgency} role={workspace.memberships.find((m) => m.agency_id === activeAgencyId)?.role ?? "member"} campaigns={campaigns} assets={workspace.assets} /></div> : <div className="rounded-lg border border-[var(--glass-border)] p-4 text-sm text-muted-foreground">Loading your agency workspace…</div>}
          {activeAgency ? <NoCappnBillingControls agencyId={activeAgencyId} agencyName={activeAgency.name} email={user.email ?? ""} emailVerified={Boolean(user.email_confirmed_at)} role={activeRole} /> : null}
          {activeAgency ? <NoCappnApplicantsPanel agencyId={activeAgencyId} role={workspace.memberships.find((m) => m.agency_id === activeAgencyId)?.role ?? "member"} /> : null}
          {activeAgency ? <NoCappnAgencyPerformancePanel agencyId={activeAgencyId} /> : null}

          <section className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[var(--glass-border)] p-4"><p className="text-xs text-muted-foreground">Verified hosts</p><p className="mt-2 text-2xl font-semibold">{hosts.length}</p></div>
            <div className="rounded-lg border border-[var(--glass-border)] p-4"><p className="text-xs text-muted-foreground">Campaign drafts</p><p className="mt-2 text-2xl font-semibold">{campaigns.length}</p></div>
            <div className="rounded-lg border border-[var(--glass-border)] p-4"><p className="text-xs text-muted-foreground">No Cappn-cleared highlights</p><p className="mt-2 text-2xl font-semibold">{highlights.length}</p></div>
          </section>

          <section id="campaign-builder" className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-6 shadow-lg">
              <h2 className="text-lg font-semibold">Create recruitment campaign</h2>
              <form onSubmit={onCreateCampaign} className="mt-4 space-y-3">
                <input required value={campaignName} onChange={(e) => setCampaignName(e.target.value)} placeholder="Campaign name" className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm" />
                <select required value={hostMappingId} onChange={(e) => setHostMappingId(e.target.value)} className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
                  <option value="">Select verified BIGO host</option>
                  {hosts.map((h) => <option key={h.id} value={h.id}>Verified source · {h.source_id.slice(0, 8)}</option>)}
                </select>
                <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
                  <option value="tiktok">TikTok</option><option value="youtube">YouTube</option><option value="instagram">Instagram</option><option value="facebook">Facebook Page</option>
                </select>
                <input required type="url" value={applicationUrl} onChange={(e) => setApplicationUrl(e.target.value)} placeholder="HTTPS application URL" className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm" />
                <button disabled={busy || !hosts.length} className="rounded-full bg-gold px-5 py-2 text-sm font-semibold text-black disabled:opacity-50">{busy ? "Saving…" : "Save campaign draft"}</button>
                {!hosts.length && <p className="text-xs text-muted-foreground">No host has been assigned and verified for this agency yet. Campaign creation stays disabled until an operator verifies the host authorization.</p>}
              </form>
            </div>

            <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--ink-soft)]/30 p-5">
              <h2 className="text-lg font-semibold">Attach cleared highlight</h2>
              <p className="mt-1 text-xs text-muted-foreground">Only highlights from your verified host mapping are listed. Rights, commercial authorization and QA must all pass.</p>
              <div className="mt-4 space-y-3">
                <select value={campaignId || activeCampaign?.id || ""} onChange={(e) => setCampaignId(e.target.value)} className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
                  <option value="">Select campaign draft</option>
                  {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.status}</option>)}
                </select>
                <select value={highlightId} onChange={(e) => setHighlightId(e.target.value)} className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm">
                  <option value="">Select eligible highlight</option>
                  {highlights.map((h) => <option key={h.id} value={h.id}>{h.host_name || "BIGO host"} · {h.title || h.id.slice(0, 8)}</option>)}
                </select>
                <button type="button" disabled={busy || !campaigns.length || !highlights.length} onClick={generateCreative} className="rounded-full border border-[var(--glass-border)] px-5 py-2 text-sm disabled:opacity-50">Generate recruitment creative</button>
                <textarea rows={5} value={creativeCopy} onChange={(e) => setCreativeCopy(e.target.value)} placeholder="Highlight-led recruitment copy will appear here…" className="w-full rounded-md border border-[var(--glass-border)] bg-background px-3 py-2 text-sm" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !creativeCopy.trim()} onClick={persistCreative} className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50">Save creative to draft</button>
                  <button type="button" disabled={!creativeCopy.trim()} onClick={() => navigator.clipboard.writeText(creativeCopy).then(() => toast.success("Creative copied."), () => toast.error("Clipboard unavailable."))} className="rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs disabled:opacity-50">Copy</button>
                  <button type="button" disabled={busy || !campaigns.length || !highlights.length} onClick={onAttachHighlight} className="rounded-full border border-[var(--glass-border)] px-4 py-2 text-xs disabled:opacity-50">{busy ? "Attaching…" : "Attach highlight for operator review"}</button>
                </div>
                {!highlights.length && <p className="text-xs text-muted-foreground">No assets are cleared for No Cappn use yet. Each highlight appears only after its agency-specific rights review is approved and publishing is unblocked.</p>}
              </div>
            </div>
          </section>

          <section id="campaigns" className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
            <h2 className="text-lg font-semibold">Campaigns</h2>
            <div className="mt-3 divide-y divide-[var(--glass-border)]">
              {campaigns.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{c.primary_platform} · {c.application_url}</p></div><span className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs">{c.status}</span></div>)}
              {!campaigns.length && <p className="py-3 text-sm text-muted-foreground">No campaigns created yet.</p>}
            </div>
          </section>
        </>
      )}

      <aside className="rounded-2xl border border-gold/20 bg-[radial-gradient(ellipse_at_90%_0%,rgba(205,166,93,0.12),transparent_50%),rgba(255,255,255,0.025)] p-6 text-sm shadow-lg">
        <strong>Campaign support</strong>
        <p className="mt-1 text-xs text-muted-foreground">Your No Cappn team coordinates asset review, approvals and publishing workflows for your agency.</p><p className="mt-3 text-[10px] text-muted-foreground">Platform intelligence and orchestration by ChatB2K.</p>
      </aside>
      <div className="no-cappn-conversion-dock" aria-label="Quick actions">
        <a href={agencies.length ? "#campaign-builder" : "#register"}>{agencies.length ? "Build a campaign" : "Start your agency"}</a>
        <a href="#plans">View plans</a>
      </div>
    </main>
  );
}