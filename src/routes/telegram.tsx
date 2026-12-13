import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createTelegramClientOnboardingRequest } from "@/lib/telegram-client-onboarding.functions";
import { useAuth } from "@/hooks/use-auth";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready: () => void;
        expand: () => void;
        openTelegramLink?: (url: string) => void;
      };
    };
  }
}

export const Route = createFileRoute("/telegram")({
  head: () => ({
    meta: [
      { title: "ChatB2K — Managed Client Bot Onboarding" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: TelegramOnboardingPage,
});

function TelegramOnboardingPage() {
  const { session } = useAuth();
  const submitRequest = useServerFn(createTelegramClientOnboardingRequest);
  const [clientName, setClientName] = useState("");
  const [niche, setNiche] = useState("");
  const [username, setUsername] = useState("");
  const [initData, setInitData] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [request, setRequest] = useState<{ requestId: string; status: string; telegramCreateUrl: string; managerPermissionEnabled: boolean } | null>(null);

  useEffect(() => {
    const initialize = () => {
      const webApp = window.Telegram?.WebApp;
      const requestedAgencyId = new URLSearchParams(window.location.search).get("agency_id") || "";
      if (/^[0-9a-f-]{36}$/i.test(requestedAgencyId)) setAgencyId(requestedAgencyId);
      if (!webApp) return;
      webApp.ready();
      webApp.expand();
      const launchParam = (
        new URLSearchParams(window.location.search).get("tgWebAppStartParam") ||
        new URLSearchParams(window.location.search).get("startapp") ||
        ""
      ).trim().toLowerCase();
      if (launchParam !== "provision") {
        window.location.replace("/chatb2k");
        return;
      }
      setInitData(webApp.initData || "");
    };
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.onload = initialize;
    document.head.appendChild(script);
    return () => { script.onload = null; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setRequest(null);
    try {
      const result = await submitRequest({ data: { initData, clientName, niche, proposedBotUsername: username, ...(agencyId ? { agencyId, sessionToken: session?.access_token ?? "" } : {}) } });
      if (!result.ok) throw new Error(result.error);
      setRequest({ requestId: result.requestId, status: result.status, telegramCreateUrl: result.telegramCreateUrl, managerPermissionEnabled: result.managerPermissionEnabled === true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit onboarding request.");
    } finally {
      setBusy(false);
    }
  }

  function openTelegramCreation() {
    if (!request) return;
    const webApp = window.Telegram?.WebApp;
    if (webApp?.openTelegramLink) webApp.openTelegramLink(request.telegramCreateUrl);
    else window.location.assign(request.telegramCreateUrl);
  }

  async function copyClientCreationLink() {
    if (!request) return;
    try {
      await navigator.clipboard.writeText(request.telegramCreateUrl);
      setCopyNotice("Client creation link copied. Send it to the client so they can create the bot from their own Telegram account.");
    } catch {
      setCopyNotice("Copy is unavailable in this Telegram client. Share this link with the client: " + request.telegramCreateUrl);
    }
  }

  const usernameValid = /^[A-Za-z0-9_]{5,32}bot$/i.test(username.trim());

  return (
    <main className="min-h-screen bg-background text-foreground ember-bg px-4 py-8 sm:py-14">
      <section className="mx-auto max-w-xl">
        <div className="text-[10px] uppercase tracking-[0.35em] text-gold">ChatB2K101 · Managed services</div>
        <h1 className="mt-4 font-display text-4xl sm:text-5xl">Client bot onboarding.</h1>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          For No Cappn, open this page from the agency workspace while signed in to the agency-owner account. ChatB2K verifies the account's agency role and signed Telegram identity, then records the bot request against that agency. The client must complete Telegram’s native managed-bot creation from their own Telegram account.
          BotFather captures show Bot Management Mode enabled for @ChatB2K_bot. Telegram’s Bot API must also acknowledge that permission before managed-bot creation can complete.
          The bot becomes active only after Telegram sends its managed-bot confirmation and the master webhook verifies its credentials.
        </p>

        {!initData ? (
          <div className="mt-8 rounded-md border border-[var(--glass-border)] bg-[var(--ink-soft)]/60 p-5">
            <p className="font-medium">Open this page inside Telegram.</p>
            <p className="mt-2 text-sm text-muted-foreground">Launch the dashboard from @ChatB2K_bot so Telegram can provide a verifiable signed identity. A normal browser session cannot register a managed bot.</p>
            <a className="mt-4 inline-flex rounded-full bg-gold-gradient px-5 py-3 text-sm font-semibold text-[var(--ink)]" href="https://t.me/ChatB2K_bot?start=onboarding">Open ChatB2K bot</a>
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-8 space-y-4 rounded-md border border-[var(--glass-border)] bg-[var(--ink-soft)]/60 p-5 sm:p-7">
          <label className="block">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Client / business name</span>
            <input required minLength={2} maxLength={120} value={clientName} onChange={(e) => setClientName(e.target.value)} className="mt-2 w-full rounded-sm border border-[var(--glass-border)] bg-background px-4 py-3 text-sm" placeholder="e.g. Client Business" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Business niche</span>
            <input required minLength={2} maxLength={120} value={niche} onChange={(e) => setNiche(e.target.value)} className="mt-2 w-full rounded-sm border border-[var(--glass-border)] bg-background px-4 py-3 text-sm" placeholder="e.g. Fitness, hospitality, retail" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Suggested Telegram bot username</span>
            <div className="mt-2 flex items-center rounded-sm border border-[var(--glass-border)] bg-background px-4">
              <span className="text-muted-foreground">@</span>
              <input required minLength={5} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value.replace(/^@/, ""))} className="w-full bg-transparent px-2 py-3 text-sm outline-none" placeholder="ClientAssistBot" />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">5–32 letters, digits or underscores; must end in “bot”. Telegram checks final availability during creation.</p>
          </label>
          {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
          <button type="submit" disabled={!initData || busy || !clientName.trim() || !niche.trim() || !usernameValid} className="w-full rounded-full bg-gold-gradient px-5 py-3 text-sm font-semibold text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? "Registering client…" : "Register client and continue"}
          </button>
        </form>

        {request ? (
          <div className="mt-6 rounded-md border border-[var(--gold)]/50 bg-[var(--ink-soft)]/70 p-5">
            <div className="text-xs uppercase tracking-[0.25em] text-gold">Request persisted</div>
            <p className="mt-2 text-sm">Request ID: <span className="font-mono">{request.requestId}</span></p>
            <p className="mt-1 text-sm text-muted-foreground">Status: {request.status}. The client must create the bot from their own Telegram account if they are to remain its owner; ChatB2K will manage it after Telegram confirms creation.</p>
            {request.managerPermissionEnabled ? (
              <p className="mt-3 text-sm text-emerald-300">Telegram API confirms Bot Management Mode. Continue with the native creation flow.</p>
            ) : (
              <p className="mt-3 text-sm text-amber-300">Your BotFather capture shows Bot Management Mode ON. Telegram’s Bot API has not yet acknowledged can_manage_bots, so this request is saved as pending; the native creation flow will perform Telegram’s final permission check.</p>
            )}
            <button type="button" onClick={copyClientCreationLink} className="mt-4 w-full rounded-full border border-[var(--gold)] px-5 py-3 text-sm font-semibold text-gold">
              Copy managed-bot creation link for client
            </button>
            <button type="button" onClick={openTelegramCreation} className="mt-3 w-full rounded-full bg-gold-gradient px-5 py-3 text-sm font-semibold text-[var(--ink)]">
              Create under this Telegram account instead
            </button>
            {copyNotice ? <p role="status" className="mt-3 break-words text-xs text-muted-foreground">{copyNotice}</p> : null}
          </div>
        ) : null}
        <p className="mt-8 text-center text-[10px] text-muted-foreground">ChatB2K · Observe. Verify. Execute. Verify.</p>
      </section>
    </main>
  );
}
