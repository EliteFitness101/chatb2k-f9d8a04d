import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { SiteShell } from "@/components/site/SiteShell";
import { SectionHeading } from "@/components/site/SectionHeading";
import { productBySku, formatNGN } from "@/lib/catalog";
import { pageMeta, breadcrumbScript, canonicalLink, SITE_URL } from "@/lib/site-meta";
import { getAttribution } from "@/lib/attribution";
import { submitAssessment } from "@/lib/assessment.functions";
import {
  ASSESSMENT_QUESTIONS,
  recommend,
  type AssessmentInput,
  type Recommendation,
} from "@/lib/commerce/recommendation";
import { cryptoEligible, FALLBACK_ROUTE } from "@/lib/commerce/regions";

export const Route = createFileRoute("/chatb2k")({
  head: () => ({
    meta: pageMeta({
      title: "ChatB2K",
      description:
        "ChatB2K — your personal wellness intelligence. Assessment, health profile, recommendation and checkout in one concierge journey.",
      url: SITE_URL + "/chatb2k",
    }),
    links: [canonicalLink(SITE_URL + "/chatb2k")],
    scripts: [
      { src: "https://telegram.org/js/telegram-web-app.js?65" },
      breadcrumbScript([
        { name: "Home", url: SITE_URL + "/" },
        { name: "ChatB2K", url: SITE_URL + "/chatb2k" },
      ]),
    ],
  }),
  component: ChatB2KPage,
});

const STORAGE_KEY = "chatb2k_assessment_v3";

const JOURNEY = [
  "Assessment",
  "Health Profile",
  "Recommendation",
  "Checkout",
  "Payment",
  "Fulfilment",
  "Follow-up",
];

type Answers = Partial<AssessmentInput>;

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        ready?: () => void;
        expand?: () => void;
      };
    };
  }
}

type TelegramSession =
  | { status: "verified"; displayName: string; botUsername: string; startParam: string }
  | { status: "failed" };

const TELEGRAM_MINIAPP_ENDPOINT =
  "https://vbqjvmnhdtdhmeeudqnn.supabase.co/functions/v1/telegram-miniapp";

const TELEGRAM_ACTIONS: Record<string, { title: string; description: string; href: string; label: string }> = {
  products: {
    title: "Products & body-enhancement collections",
    description: "Browse current product listings, details, prices and availability in the ResoFit store.",
    href: "https://shop.resofit.fit",
    label: "Browse ResoFit Store",
  },
  catalog: {
    title: "Explore the catalogue",
    description: "View current collections and product details in the ResoFit store.",
    href: "https://shop.resofit.fit",
    label: "Open Product Catalogue",
  },
  order: {
    title: "Continue your ResoFit order",
    description: "Choose a published ResoFit plan or coaching offer and continue to secure Paystack checkout. The final price is validated against the live catalog.",
    href: "https://chatb2k.resofit.fit/paystack?sku=res-dig-reset",
    label: "Continue to Secure Checkout",
  },
  delivery: {
    title: "Delivery assistance",
    description: "Ask the sales team to confirm delivery coverage, charges and tracking for your order.",
    href: "https://wa.me/2348132255842?text=Hello%20ResoFit%2C%20please%20confirm%20delivery%20coverage%2C%20charges%20and%20tracking.",
    label: "Ask About Delivery",
  },
  consult: {
    title: "Private consultation",
    description: "Connect with the ResoFit sales team for product guidance and a private consultation.",
    href: "https://wa.me/2348132255842?text=Hello%20ResoFit%2C%20I%20would%20like%20private%20product%20guidance.",
    label: "Request Consultation",
  },
  provision: {
    title: "Client bot onboarding",
    description: "Register a client and begin Telegram’s native managed-bot confirmation flow. The client retains ownership of the bot.",
    href: "https://chatb2k.resofit.fit/telegram?startapp=provision",
    label: "Open Client Onboarding",
  },
  support: {
    title: "Customer support",
    description: "Connect directly with a ResoFit sales representative for product and order support.",
    href: "https://wa.me/2348132255842?text=Hello%20ResoFit%2C%20I%20need%20product%20or%20order%20support.",
    label: "Chat with Sales",
  },
};

function getSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    const key = "rf_session";
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return "";
  }
}

function ChatB2KPage() {
  const [stage, setStage] = useState<"landing" | "assessment" | "result">("landing");
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<Recommendation | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [telegramSession, setTelegramSession] = useState<TelegramSession | null>(null);
  const submit = useServerFn(submitAssessment);

  useEffect(() => {
    let active = true;
    const webApp = window.Telegram?.WebApp;
    if (!webApp) return;
    webApp.ready?.();
    webApp.expand?.();
    const initData = webApp.initData?.trim() ?? "";
    if (!initData) {
      setTelegramSession({ status: "failed" });
      return;
    }

    void fetch(TELEGRAM_MINIAPP_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bootstrap", initData }),
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.ok !== true) throw new Error("Telegram identity could not be verified.");
        return payload;
      })
      .then((payload) => {
        if (!active) return;
        const user = payload.user ?? {};
        const displayName = [user.first_name, user.last_name].filter((part) => typeof part === "string" && part.trim()).join(" ") || "Telegram user";
        setTelegramSession({
          status: "verified",
          displayName,
          botUsername: String(payload.client?.bot_username ?? "ChatB2K_bot"),
          startParam: String(
            new URLSearchParams(window.location.search).get("tgWebAppStartParam") ??
            payload.start_param ??
            ""
          ).trim().toLowerCase(),
        });
      })
      .catch(() => {
        if (active) setTelegramSession({ status: "failed" });
      });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { answers?: Answers; result?: Recommendation | null };
      if (parsed.answers) setAnswers(parsed.answers);
      if (parsed.result) {
        setResult(parsed.result);
        setStage("result");
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ answers, result }));
    } catch {
      /* ignore */
    }
  }, [answers, result]);

  const total = ASSESSMENT_QUESTIONS.length;
  const current = ASSESSMENT_QUESTIONS[step];
  const complete = ASSESSMENT_QUESTIONS.every((q) => Boolean(answers[q.key]));

  async function finish(final: Answers) {
    const input = final as AssessmentInput;
    setResult(recommend(input));
    setStage("result");
    setSaving(true);
    setSaveError(null);
    try {
      const { rsid } = getAttribution();
      const res = await submit({
        data: {
          rsid,
          anon_id: rsid || null,
          session_id: getSessionId() || null,
          health_profile_consent: true,
          telegram_init_data: window.Telegram?.WebApp?.initData?.trim() || null,
          answers: input,
        },
      });
      if (res?.recommendation) setResult(res.recommendation);
      else throw new Error("Profile persistence was not confirmed.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Your profile could not be saved. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  function choose(value: string) {
    const next = { ...answers, [current.key]: value } as Answers;
    setAnswers(next);
    if (step + 1 < total) setStep(step + 1);
    else void finish(next);
  }

  function restart() {
    setAnswers({});
    setResult(null);
    setStep(0);
    setStage("assessment");
  }

  const stageIndex = stage === "result" ? 2 : stage === "assessment" ? 0 : -1;

  return (
    <SiteShell>
      <section className="mx-auto max-w-3xl px-4 sm:px-6 pt-12 pb-20">
        <SectionHeading
          eyebrow="Layer · Intelligence"
          title="ChatB2K."
          sub="One continuous journey: assessment → health profile → recommendation → checkout → fulfilment."
        />
        <JourneyTimeline activeIndex={stageIndex} />
        {telegramSession?.status === "verified" && (
          <div className="mt-6 glass rounded-md p-5 border border-[var(--gold)]/40">
            <div className="text-xs tracking-[0.25em] uppercase text-gold">Telegram identity verified · @{telegramSession.botUsername}</div>
            <p className="mt-2 text-sm text-foreground">Welcome, {telegramSession.displayName}.</p>
            {TELEGRAM_ACTIONS[telegramSession.startParam] ? (
              <div className="mt-4">
                <h2 className="font-display text-xl">{TELEGRAM_ACTIONS[telegramSession.startParam].title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{TELEGRAM_ACTIONS[telegramSession.startParam].description}</p>
                <a href={TELEGRAM_ACTIONS[telegramSession.startParam].href} className="mt-4 inline-flex rounded-sm bg-gold-gradient px-5 py-3 text-sm font-semibold text-[var(--ink)]">
                  {TELEGRAM_ACTIONS[telegramSession.startParam].label} →
                </a>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Your Telegram session is authenticated. Choose a wellness pathway below or continue exploring ChatB2K.</p>
            )}
          </div>
        )}
        {telegramSession?.status === "failed" && (
          <div className="mt-6 glass rounded-md p-4 border border-amber-500/40 text-sm text-amber-200">
            Telegram could not verify this session. Reopen the Mini App from @ChatB2K_bot. No unverified identity data has been accepted.
          </div>
        )}
        {stage === "landing" && (
          <div className="mt-8 glass rounded-md p-8">
            <h2 className="font-display text-2xl">Your personal wellness intelligence.</h2>
            <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
              Seven questions. ChatB2K builds a normalized health profile, then returns a primary
              programme, the equipment that fits your space, a nutrition protocol and — where it is
              warranted — a coaching membership. Every recommendation carries a confidence score.
            </p>
            <label className="mt-6 flex items-start gap-3 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(event) => setConsentAccepted(event.target.checked)}
                className="mt-1 accent-[var(--gold)]"
              />
              <span>
                I consent to ResoFlex storing and using these fitness and health-profile answers
                to personalize my recommendations and order journey. I can request deletion later.
              </span>
            </label>
            <button
              type="button"
              disabled={!consentAccepted || telegramSession?.status === "failed"}
              onClick={() => setStage("assessment")}
              className="mt-8 px-6 py-3 rounded-sm bg-gold-gradient text-[var(--ink)] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Begin assessment →
            </button>
          </div>
        )}
        {stage === "assessment" && current && (
          <div className="mt-8 glass rounded-md p-6 sm:p-8">
            <div className="flex items-center justify-between text-xs tracking-[0.25em] uppercase text-muted-foreground">
              <span>Step {step + 1} / {total}</span>
              {complete && <button type="button" className="text-gold" onClick={() => void finish(answers)}>Jump to result</button>}
            </div>
            <div className="mt-3 h-1 w-full rounded-full bg-[var(--glass-border)]">
              <div className="h-1 rounded-full bg-gold-gradient transition-all" style={{ width: `${((step + 1) / total) * 100}%` }} />
            </div>
            <div className="mt-8">
              <Question
                label={current.label}
                options={current.options.map((o) => ({ v: o.value, l: o.label }))}
                value={(answers[current.key] as string | undefined) ?? null}
                onChange={choose}
              />
            </div>
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="mt-8 text-sm text-muted-foreground hover:text-gold">← Back</button>}
          </div>
        )}
        {stage === "result" && result && <ResultPanel result={result} answers={answers as AssessmentInput} saving={saving} saveError={saveError} onRestart={restart} />}
      </section>
    </SiteShell>
  );
}

function JourneyTimeline({ activeIndex }: { activeIndex: number }) {
  return (
    <ol className="mt-8 flex flex-wrap gap-2 text-[10px] tracking-[0.2em] uppercase">
      {JOURNEY.map((label, i) => (
        <li key={label} className={i <= activeIndex ? "px-3 py-1.5 rounded-sm bg-gold-gradient text-[var(--ink)] font-semibold" : "px-3 py-1.5 rounded-sm border border-[var(--glass-border)] text-muted-foreground"}>
          {label}
        </li>
      ))}
    </ol>
  );
}

function ResultPanel({ result, answers, saving, saveError, onRestart }: { result: Recommendation; answers: AssessmentInput; saving: boolean; saveError: string | null; onRestart: () => void }) {
  const primary = productBySku(result.primary_program_sku);
  const cart = result.ranked_skus.map((sku) => productBySku(sku)).filter(Boolean);
  const crypto = cryptoEligible(result.subtotal_ngn_minor, "NGN", FALLBACK_ROUTE.cryptoThresholdMinor);

  return (
    <div className="mt-8 space-y-6">
      <div className="glass rounded-md p-6">
        <div className="text-xs tracking-[0.3em] uppercase text-gold">Health profile</div>
        <dl className="mt-4 grid sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
          {ASSESSMENT_QUESTIONS.map((q) => (
            <div key={q.key} className="flex justify-between gap-4 border-b border-[var(--glass-border)] pb-2">
              <dt className="text-muted-foreground">{q.label.replace(/^\d+ · /, "")}</dt>
              <dd className="text-foreground/90">{q.options.find((o) => o.value === answers[q.key])?.label ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="glass rounded-md p-8 border-2 border-[var(--gold)] shadow-gold">
        <div className="flex items-center justify-between">
          <div className="text-xs tracking-[0.3em] uppercase text-gold">Recommendation</div>
          <div className="text-xs text-muted-foreground">Confidence {Math.round(result.confidence_score * 100)}%</div>
        </div>
        <h2 className="font-display text-2xl mt-3">{primary?.title ?? result.primary_program_sku}</h2>
        <p className="text-sm text-muted-foreground mt-2">{primary?.description ?? "Your primary protocol."}</p>
        <div className="mt-6 grid sm:grid-cols-2 gap-3">
          {cart.map((p) => p && (
            saveError ? (
              <div key={p.sku} className="glass rounded-sm p-4 opacity-60" aria-disabled="true">
                <div className="text-xs tracking-widest uppercase text-gold">{p.category}</div>
                <div className="font-display mt-1">{p.title}</div>
                <div className="text-sm mt-2">{formatNGN(p.ngnMinor)}</div>
                <div className="text-xs text-muted-foreground mt-2">Checkout paused until profile saving is verified.</div>
              </div>
            ) : (
            <Link key={p.sku} to="/checkout" search={{ sku: p.sku }} className="glass rounded-sm p-4 hover:border-[var(--gold)] transition">
              <div className="text-xs tracking-widest uppercase text-gold">{p.category}</div>
              <div className="font-display mt-1">{p.title}</div>
              <div className="text-sm mt-2">{formatNGN(p.ngnMinor)}</div>
              <div className="text-xs text-muted-foreground mt-2">Continue to checkout →</div>
            </Link>
            )
          ))}
        </div>
        {crypto && (
          <div className="mt-5 text-xs text-gold tracking-widest uppercase">Apex threshold reached · crypto settlement available</div>
        )}
        <button type="button" onClick={onRestart} className="mt-6 text-sm text-muted-foreground hover:text-gold">Retake assessment</button>
      </div>
      {saving && <div className="text-xs text-muted-foreground text-center">Saving your intelligence profile…</div>}
      {saveError && <div role="alert" className="glass rounded-sm border border-amber-500/40 p-4 text-sm text-amber-200">{saveError} Checkout remains paused until the profile is securely saved.</div>}
    </div>
  );
}

function Question({ label, options, value, onChange }: { label: string; options: { v: string; l: string }[]; value: string | null; onChange: (value: string) => void }) {
  return (
    <div>
      <h2 className="font-display text-xl">{label}</h2>
      <div className="mt-5 grid gap-3">
        {options.map((o) => (
          <button key={o.v} type="button" onClick={() => onChange(o.v)} className={value === o.v ? "w-full text-left glass rounded-sm p-4 border-2 border-[var(--gold)]" : "w-full text-left glass rounded-sm p-4 hover:border-[var(--gold)] transition"}>
            <span className="text-sm">{o.l}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
