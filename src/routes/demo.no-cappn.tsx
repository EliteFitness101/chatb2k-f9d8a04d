import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Clapperboard, Film, LockKeyhole, Play, ShieldCheck, Sparkles } from "lucide-react";

export const Route = createFileRoute("/demo/no-cappn")({
  head: () => ({
    meta: [
      { title: "No Cappn — Creator Growth Studio" },
      { name: "description", content: "Explore a sample No Cappn creator-growth workflow using fictional demonstration content." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NoCappnClientDemo,
});

const samples = [
  {
    id: "sample-01",
    creator: "Sample Host A",
    title: "The unexpected live-room moment",
    duration: "00:23",
    format: "Vertical short · 1080 × 1920",
    caption: "A standout moment from a fictional livestream. Cut for a fast opening, clear story beat and mobile-first viewing.",
    tags: ["BIGO LIVE", "Creator story", "Vertical edit"],
    status: "Sample edit ready",
    gradient: "from-[#5b321d] via-[#b77c43] to-[#17100c]",
    mark: "01",
  },
  {
    id: "sample-02",
    creator: "Sample Host B",
    title: "Community energy highlight",
    duration: "00:18",
    format: "Vertical short · 1080 × 1920",
    caption: "A fictional audience-engagement moment with a concise hook, subtitle-safe framing and a creator-led call to action.",
    tags: ["Community", "Engagement", "Subtitles"],
    status: "Sample review pending",
    gradient: "from-[#152f3b] via-[#397b80] to-[#101519]",
    mark: "02",
  },
  {
    id: "sample-03",
    creator: "Sample Host C",
    title: "Creator introduction",
    duration: "00:30",
    format: "Vertical short · 1080 × 1920",
    caption: "A fictional host introduction designed for discovery and recruitment campaign testing.",
    tags: ["Recruitment", "Creator profile", "Campaign"],
    status: "Sample QA queued",
    gradient: "from-[#3b2948] via-[#8b658d] to-[#17101c]",
    mark: "03",
  },
];

const stages = [
  { number: "01", title: "Capture", description: "Receive client-authorized livestream footage and record its source." },
  { number: "02", title: "Create", description: "Prepare vertical edits, subtitles, hooks and branded creative." },
  { number: "03", title: "Review", description: "Check rights, technical quality and client approval before release." },
  { number: "04", title: "Grow", description: "Plan channel-specific content and recruitment campaigns after authorization." },
];

function NoCappnClientDemo() {
  const [selectedId, setSelectedId] = useState(samples[0].id);
  const [reviewed, setReviewed] = useState<string[]>([]);
  const selected = samples.find((sample) => sample.id === selectedId) ?? samples[0];
  const isReviewed = reviewed.includes(selected.id);

  function markPreviewReviewed() {
    setReviewed((current) => current.includes(selected.id) ? current : [...current, selected.id]);
  }

  return (
    <main className="min-h-screen bg-[#080808] text-[#f4f0e7]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/agency/no-cappn" className="text-xs text-white/55 transition hover:text-white">No Cappn</a>
          <div className="text-right">
            <div className="text-sm font-semibold tracking-[.22em]">NO CAPPN</div>
            <div className="text-[9px] tracking-[.32em] text-[#c9a76a]">CREATOR GROWTH STUDIO</div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pt-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#c9a76a]/30 bg-[radial-gradient(ellipse_at_75%_10%,rgba(201,167,106,.22),transparent_42%),linear-gradient(135deg,#17120e,#080808_65%)] shadow-[0_35px_120px_rgba(0,0,0,.65)]">
          <div className="grid min-h-[390px] items-end gap-8 p-6 md:min-h-[470px] md:grid-cols-[1fr_auto] md:p-10">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#d9bd83]/45 bg-black/40 px-3 py-1 text-[10px] uppercase tracking-[.24em] text-[#e2c990]"><Sparkles size={12}/> Sample client walkthrough</span>
              <h1 className="mt-5 font-serif text-4xl leading-tight md:text-6xl">Your best live moments.<br/><span className="text-[#e2c990]">Built for a bigger audience.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/70">No Cappn brings creator content, campaign planning and review workflows into one operating space for agencies and growing creator teams.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="/agency/no-cappn" className="inline-flex items-center gap-2 rounded-full bg-[#d2b477] px-6 py-3 text-xs font-semibold text-[#17130d]">Explore agency onboarding <ArrowRight size={14}/></a>
                <a href="#workflow" className="rounded-full border border-white/25 px-6 py-3 text-xs font-semibold text-white">See the workflow</a>
              </div>
            </div>
            <div className="max-w-xs rounded-2xl border border-white/15 bg-black/55 p-4 backdrop-blur-md">
              <div className="flex items-center gap-2 text-[9px] uppercase tracking-[.22em] text-[#e2c990]"><ShieldCheck size={13}/> Demo data boundary</div>
              <div className="mt-3 text-sm font-medium">Fictional sample workspace</div>
              <p className="mt-2 text-xs leading-5 text-white/55">No real creator footage, client records, connected accounts or publishing actions are used in this walkthrough.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[.25em] text-[#d9bd83]"><Film size={14}/> Sample content library</div>
            <h2 className="mt-3 font-serif text-3xl md:text-4xl">A preview of the creative workflow</h2>
            <p className="mt-2 max-w-2xl text-sm text-white/50">Select a fictional creator sample to inspect its edit brief and local review state.</p>
          </div>
          <span className="rounded-full border border-white/15 px-3 py-1.5 text-[10px] uppercase tracking-[.18em] text-white/55">Illustrative content · not production media</span>
        </div>

        <div className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {samples.map((sample) => (
            <button key={sample.id} type="button" onClick={() => setSelectedId(sample.id)} aria-pressed={selectedId === sample.id} className={`overflow-hidden rounded-2xl border text-left transition ${selectedId === sample.id ? "border-[#c9a76a]/70 bg-white/[.07]" : "border-white/10 bg-white/[.025] hover:border-white/25"}`}>
              <div className={`relative flex aspect-[9/12] items-center justify-center overflow-hidden bg-gradient-to-br ${sample.gradient}`}>
                <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(circle at 30% 25%, white 0, transparent 35%), linear-gradient(145deg, transparent 40%, rgba(0,0,0,.8))" }} />
                <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-black/25 backdrop-blur-sm"><Play size={22} fill="currentColor"/></div>
                <span className="absolute left-4 top-4 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[9px] uppercase tracking-[.2em]">Sample {sample.mark}</span>
                <span className="absolute bottom-4 right-4 rounded-md bg-black/60 px-2 py-1 text-[10px] tabular-nums">{sample.duration}</span>
              </div>
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-[.2em] text-[#d9bd83]">{sample.creator}</p>
                <h3 className="mt-2 text-sm font-semibold">{sample.title}</h3>
                <p className="mt-2 text-xs text-white/45">{sample.status}</p>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-5 rounded-2xl border border-[#c9a76a]/25 bg-white/[.035] p-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[.2em] text-[#d9bd83]"><Clapperboard size={13}/> Selected sample · {selected.creator}</div>
            <h3 className="mt-2 text-lg font-semibold">{selected.title}</h3>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-white/55">{selected.caption}</p>
            <div className="mt-3 flex flex-wrap gap-2">{selected.tags.map((tag) => <span key={tag} className="rounded-full border border-white/10 px-3 py-1 text-[10px] text-white/55">{tag}</span>)}</div>
            <p className="mt-3 text-[10px] text-white/35">{selected.format} · {selected.status}</p>
          </div>
          <div className="min-w-[210px] rounded-xl border border-white/10 bg-black/35 p-4">
            <p className="text-[9px] uppercase tracking-[.2em] text-white/40">Local preview review</p>
            <p className="mt-2 flex items-center gap-2 text-sm">{isReviewed ? <CheckCircle2 size={15} className="text-[#d9bd83]"/> : <LockKeyhole size={15} className="text-white/45"/>}{isReviewed ? "Marked reviewed in this demo" : "Awaiting your preview review"}</p>
            <button type="button" onClick={markPreviewReviewed} disabled={isReviewed} className="mt-4 w-full rounded-full border border-[#c9a76a]/45 px-4 py-2 text-xs font-semibold text-[#e2c990] transition hover:bg-[#c9a76a]/10 disabled:opacity-45">{isReviewed ? "Preview reviewed" : "Mark sample reviewed"}</button>
            <p className="mt-2 text-[9px] leading-4 text-white/35">This changes only the page’s temporary display state. It is not a client approval or publishing action.</p>
          </div>
        </div>
      </section>

      <section id="workflow" className="border-y border-white/10 bg-white/[.025]">
        <div className="mx-auto max-w-7xl px-5 py-12">
          <div className="max-w-2xl"><p className="text-[10px] uppercase tracking-[.3em] text-[#c9a76a]">Operating workflow</p><h2 className="mt-3 font-serif text-3xl md:text-4xl">From livestream to growth campaign.</h2><p className="mt-3 text-sm leading-6 text-white/50">Each stage is gated by source authorization, content rights, quality review and the client’s release instructions.</p></div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stages.map((stage) => <article key={stage.number} className="rounded-xl border border-white/10 bg-black/30 p-5"><div className="font-serif text-2xl text-[#dfc58f]">{stage.number}</div><h3 className="mt-3 text-sm font-semibold">{stage.title}</h3><p className="mt-2 text-xs leading-5 text-white/50">{stage.description}</p></article>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14">
        <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
          <div><p className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">No Cappn · ChatB2K platform</p><h2 className="mt-3 font-serif text-3xl md:text-5xl">Build your agency’s next growth phase.</h2><p className="mt-4 max-w-xl text-sm leading-6 text-white/50">Explore the agency workspace and discuss the right operating scope for your creator team.</p></div>
          <a href="/agency/no-cappn" className="inline-flex w-fit items-center gap-2 rounded-full bg-[#d2b477] px-7 py-3 text-xs font-semibold text-[#17130d]">Explore agency workspace <ArrowRight size={14}/></a>
        </div>
      </section>
      <footer className="border-t border-white/10 px-5 py-7 text-center text-[10px] text-white/35">No Cappn · Platform intelligence by ChatB2K · Fictional demonstration content only</footer>
    </main>
  );
}
