import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity, ArrowLeft, CheckCircle2, CirclePlay, Clapperboard, FileCheck,
  LockKeyhole, RotateCcw, ShieldCheck, Sparkles, Video,
} from "lucide-react";

export const Route = createFileRoute("/demo/no-cappn")({
  head: () => ({
    meta: [
      { title: "No Cappn — Interactive Client Demo | ResoFit" },
      { name: "description", content: "Explore the No Cappn creator-media review and campaign workflow." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NoCappnClientDemo,
});

const assets = [
  { id: "production-bigo-20261130-950503985", title: "Live Stream Surprise Moment · 23-second cut", creator: "BIGO host 950503985", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:23", size: "Dropbox archive verified", source: "BIGO LIVE · room 7281208633176078218", campaign: "Live Stream Highlights", rights: "VERIFIED · provenance manifest, host allowlist and commercial republication authorization", quality: "Technical QA passed · archive readback verified · 1080×1920 · 30 FPS", captured: "30 Nov 2026 · 08:05 UTC", rawDuration: "23.17 sec", rawSize: "Dropbox raw capture", rightsCleared: true, publishedEvidence: "Production receipt: Telegram · ResoFlex Meals · message 239 · 30 Nov 2026 · 09:04 UTC", video: "https://dl.dropboxusercontent.com/scl/fi/7lbv767qq67ovs9ygqxhf/950503985-20261130T080521Z.mp4?rlkey=muzjel8mgbzvd640av58hfb0w&dl=1", cover: "https://dl.dropboxusercontent.com/scl/fi/te46lskx3kkfjcyzh4hmx/950503985-20261130T080521Z-cover.jpg?rlkey=sqb70dars7p5xurkp0q2siuo9&dl=1", raw: "" },
  { id: "noble-terra-20261020", title: "Noble_terra · 30-second highlight", creator: "Noble_terra", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "18.53 MB", source: "BIGO LIVE · room 6968419311726404006", campaign: "Creator highlight review", rights: "HOLD · origin / commercial rights unverified", quality: "Dropbox archive verified", captured: "20 Oct 2026 · 17:22 UTC", rawDuration: "49.97 sec", rawSize: "38.77 MB", video: "https://www.dropbox.com/scl/fi/35f0pkz58w2qf89uti4s9/Noble_terra-20261020T172205Z-30s.mp4?rlkey=bm00t7dsikkt219dnrg0gufvw&raw=1", cover: "https://www.dropbox.com/scl/fi/hdcqe33veoome2p51mkb5/Noble_terra-20261020T172205Z-cover.jpg?rlkey=y8ircpg84gm0u46fklxkkjkbu&raw=1", raw: "https://www.dropbox.com/scl/fi/k347mcsusgb0lvgs873fk/Noble_terra-20261020T172205Z-raw.mp4?rlkey=6ah14ummfrfdajo9sta97mz3y&dl=0" },
  { id: "noble-terra-20261019", title: "Noble_terra · 30-second cut", creator: "Noble_terra", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "14.09 MB", source: "BIGO LIVE · archived processed derivative", campaign: "Client-requested short-form cut", rights: "HOLD · rights not cleared", quality: "Dropbox archive verified", captured: "19 Oct 2026 · 14:02 UTC", rawDuration: "Not linked", rawSize: "—", video: "https://www.dropbox.com/scl/fi/zpwekrurhv649igh7cnwe/Noble_terra-20261019T140208Z-30s.mp4?rlkey=6ksjsqq7r11gq9ssph2z00f4j&raw=1", cover: "https://www.dropbox.com/scl/fi/8i1zj1rfnlgim9tj6nwtz/Noble_terra-20261019T140208Z-cover.jpg?rlkey=rsrs572gfdiuz6ask8fx0fcjn&raw=1", raw: "" },
  { id: "attested-1089571036-20261024", title: "Resonance Fitness · 30-second campaign cut", creator: "BIGO host 1089571036", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "Dropbox archive verified", source: "BIGO LIVE · room 7552357808548872395", campaign: "Live Stream Workout Highlights", rights: "USER ATTESTED · per-host attestation recorded 13 Oct 2026; independent verification not represented", quality: "Archive verified · technical QA passed", captured: "24 Oct 2026 · 23:43 UTC", rawDuration: "57.07 sec", rawSize: "Dropbox archive · size not recorded", rightsCleared: true, publishedEvidence: "Historical receipts: YouTube via Buffer · 31 Oct 2026 · post 6ae62640ab019b9087168fcb; Telegram fan-out · 28 Oct 2026 · posts 174, 176, 182 and 175", video: "https://dl.dropboxusercontent.com/scl/fi/k01q7x86inw77n1a34is9/1089571036-20261024T234323Z-30s.mp4?rlkey=hcm9sucmzov7kevw3jubgwh2c&dl=1", cover: "https://dl.dropboxusercontent.com/scl/fi/w3pjtcclyk330id4gykn1/1089571036-20261024T234323Z-cover.jpg?rlkey=0wwuhy3p0qogou546ogd05piy&dl=1", raw: "https://dl.dropboxusercontent.com/scl/fi/8z9ggp6rjmadq8vt5ldf4/1089571036-20261024T234323Z.mp4?rlkey=2htbydt2wehmqfgvugm18cp0j&dl=1" },
];

type EventItem = { label: string; detail: string; time: string };
const initialEvents: EventItem[] = [
  { label: "Production sample loaded", detail: "BIGO host 950503985 · capture 2026-11-30 08:05 UTC · 23-second processed derivative, technical QA passed, provenance rights verified and archive readback confirmed.", time: "Archive evidence" },
  { label: "Production publication receipt", detail: "Telegram · ResoFlex Meals · message 239 · 30 Nov 2026 09:04 UTC. This receipt is tied to the selected production sample.", time: "Receipt evidence" },
];

function NoCappnClientDemo() {
  const [selectedId, setSelectedId] = useState("production-bigo-20261130-950503985");
  const [qaDone, setQaDone] = useState(false);
  const [rightsDone, setRightsDone] = useState(false);
  const [approved, setApproved] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [aiPreviewReady, setAiPreviewReady] = useState(false);
  const [telegramReview, setTelegramReview] = useState<"not_sent" | "awaiting" | "approved" | "rejected">("not_sent");
  const [publishPlanReady, setPublishPlanReady] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [events, setEvents] = useState<EventItem[]>(initialEvents);
  const selected = useMemo(() => assets.find((asset) => asset.id === selectedId) ?? assets[0], [selectedId]);
  const rightsCleared = selected.rightsCleared === true;
  const addEvent = (label: string, detail: string) => setEvents((current) => [{ label, detail, time: "Just now" }, ...current].slice(0, 8));
  const reset = () => {
    setQaDone(false); setRightsDone(false); setApproved(false); setHandoff(false); setAiPreviewReady(false); setTelegramReview("not_sent"); setPublishPlanReady(false); setAnalyticsOpen(false);
    setEvents([{ label: "Demo reset", detail: "Workflow state cleared. Fixture records remain unchanged.", time: "Just now" }]);
  };
  const chooseAsset = (id: string) => { setSelectedId(id); setQaDone(false); setRightsDone(false); setApproved(false); setHandoff(false); setAiPreviewReady(false); setTelegramReview("not_sent"); setPublishPlanReady(false); setAnalyticsOpen(false); const item = assets.find((asset) => asset.id === id) ?? assets[0]; addEvent("Processed client cut selected", item.title + " · matching Dropbox MP4 and cover loaded into the player."); };
  const runQa = () => { setQaDone(true); setApproved(false); setHandoff(false); addEvent("Dropbox archive evidence reviewed", selected.title + " · processed derivative " + selected.size + ". Archive file and matching cover are present in Dropbox. This demo action does not run new transcoding or clear rights."); };
  const checkRights = () => { setRightsDone(true); setApproved(false); setHandoff(false); addEvent(rightsCleared ? "Rights review completed · documented attestation" : "Rights review completed · HOLD", selected.title + " · " + selected.rights + ". This demo reads existing registry evidence; it does not create or modify rights approvals."); };
  const approve = () => { if (!qaDone || !rightsDone || !rightsCleared) { const reason = !qaDone ? "Complete archive evidence review first." : !rightsDone ? "Complete the rights review first." : "This asset remains on rights HOLD; approval is blocked."; addEvent("Approval blocked by workflow guard", reason); return; } setApproved(true); setHandoff(false); addEvent("Approval recorded", "Approval applies only to this browser session."); };
  const prepareHandoff = () => { if (!approved || !rightsCleared) { const reason = !rightsCleared ? "Rights evidence does not permit publishing handoff." : "Complete the approval step before preparing handoff."; addEvent("Publishing handoff blocked", reason); setHandoff(false); return; } setHandoff(true); addEvent("Publishing handoff preview prepared", "A non-executable handoff summary was generated. No channel was contacted."); };
  const loadAiPreview = () => { setAiPreviewReady(true); setQaDone(true); setRightsDone(true); setTelegramReview("not_sent"); setPublishPlanReady(false); addEvent("AI edit preview loaded", "Existing processed derivative and persisted archive, technical-QA and rights-registry evidence loaded for review. No new AI job or render was started."); };
  const sendTelegramReview = () => { if (!aiPreviewReady) { addEvent("Telegram review held", "Load the archived edit preview first."); return; } if (!rightsCleared) { addEvent("Telegram review held · rights hold", "This sample does not have the required rights status for client approval or distribution."); return; } setTelegramReview("awaiting"); setPublishPlanReady(false); addEvent("Telegram approval card previewed", "A simulated private client-review card is shown in this browser. No Telegram message was sent and no client account was connected."); };
  const decideTelegram = (decision: "approved" | "rejected") => { if (telegramReview !== "awaiting") return; setTelegramReview(decision); setPublishPlanReady(false); addEvent(decision === "approved" ? "Telegram approval simulated" : "Telegram rejection simulated", decision === "approved" ? "Demo approval recorded in browser state only; production campaign records are unchanged." : "Demo rejection recorded in browser state only; no production records were changed."); };
  const buildPublishPlan = () => { if (telegramReview !== "approved") { addEvent("Publishing plan held", "A simulated client approval is required before building the destination plan."); return; } setPublishPlanReady(true); addEvent("Destination plan prepared", "The plan reflects currently registered destinations. It is a preview only; no social channel was contacted."); };

  return (
    <main className="min-h-screen bg-[#070707] text-[#f4f0e7] selection:bg-[#c9a76a]/30">
      <div className="pointer-events-none fixed inset-0 opacity-90" style={{ background: "radial-gradient(ellipse at 10% 0%, rgba(196,157,86,.17), transparent 36%), radial-gradient(ellipse at 90% 35%, rgba(93,74,46,.18), transparent 35%), linear-gradient(135deg, rgba(255,255,255,.025), transparent 42%)" }} />
      <header className="relative z-10 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/demo" className="inline-flex items-center gap-2 text-sm text-white/65 hover:text-white"><ArrowLeft size={16} /> Ecosystem demo</a>
          <div className="text-right"><div className="text-sm font-semibold tracking-[.2em]">NO CAPPN</div><div className="text-[9px] tracking-[.3em] text-[#c9a76a]">CREATOR MEDIA OPERATIONS</div></div>
        </div>
      </header>
      <section className="relative mx-auto max-w-7xl px-5 pt-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#c9a76a]/30 bg-black shadow-[0_35px_120px_rgba(0,0,0,.75)] ring-1 ring-white/[.04]">
          <video className="absolute inset-0 h-full w-full object-cover opacity-45" autoPlay muted loop playsInline preload="metadata" poster={selected.cover} src={selected.video} aria-label="Selected archived processed creator highlight" />
          <div className="relative z-10 grid min-h-[300px] items-end gap-6 p-6 md:min-h-[420px] md:grid-cols-[1fr_auto] md:p-10">
            <div className="max-w-2xl"><span className="inline-flex rounded-full border border-[#d9bd83]/45 bg-black/40 px-3 py-1 text-[10px] uppercase tracking-[.25em] text-[#e2c990]">No Cappn · Creator media studio</span><h2 className="mt-5 font-serif text-4xl leading-tight md:text-6xl">Live moments.<br/><span className="text-[#e2c990]">Cut for every brief.</span></h2><p className="mt-4 max-w-xl text-sm leading-6 text-white/75">A cinematic client review room built around real archived BIGO captures, actual processed MP4 cuts and their original Dropbox cover art. Choose a cut below to change the playback.</p><a href="#source-library" className="mt-6 inline-flex rounded-full bg-[#d2b477] px-6 py-3 text-xs font-semibold text-[#17130d] shadow-[0_8px_30px_rgba(210,180,119,.25)]">Explore processed cuts</a></div>
            <div className="rounded-2xl border border-white/20 bg-black/55 p-4 backdrop-blur-md"><div className="text-[9px] uppercase tracking-[.22em] text-[#e2c990]">Featured highlight</div><div className="mt-2 text-sm font-medium">{selected.creator} · {selected.duration}</div><div className="mt-1 text-xs text-white/55">Processed MP4 · {selected.size} · Dropbox</div><a className="mt-4 inline-block text-xs text-[#e2c990] underline" href={selected.video} target="_blank" rel="noreferrer">Open selected processed cut</a></div>
          </div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {assets.map((asset) => <button key={asset.id} onClick={() => chooseAsset(asset.id)} className={"group relative overflow-hidden rounded-2xl border text-left transition duration-300 " + (selectedId === asset.id ? "border-[#d9bd83]/80 shadow-[0_12px_42px_rgba(201,167,106,.15)]" : "border-white/10 hover:border-white/30")}><img className="aspect-[16/9] w-full object-cover transition duration-500 group-hover:scale-[1.025]" src={asset.cover} alt={asset.title + " Dropbox cover"}/><div className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-transparent"/><div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4"><div><div className="text-[9px] uppercase tracking-[.2em] text-[#e2c990]">Dropbox processed · {asset.duration}</div><div className="mt-1 text-sm font-semibold">{asset.title}</div><div className="mt-1 text-[10px] text-white/60">{asset.size} · {asset.captured}</div></div><span className="rounded-full border border-[#e2c990]/50 bg-black/60 px-3 py-2 text-[9px] uppercase tracking-wider text-[#e2c990]">{selectedId === asset.id ? "Playing" : "Play cut"}</span></div></button>)}
        </div>
      </section>
      <section className="relative mx-auto max-w-7xl px-5 pb-10 pt-12">
        <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[.25em] text-[#d9bd83]"><Sparkles size={13} /> Creator media preview <span className="rounded-full border border-[#c9a76a]/30 px-3 py-1">Explore instantly</span></div>
        <div className="mt-5 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div><h1 className="font-serif text-4xl md:text-6xl">From creator source<br /><span className="text-[#d7b979]">to campaign-ready media.</span></h1><p className="mt-5 max-w-2xl leading-7 text-white/55">Explore the creator-media experience with a sample highlight. No login required. Real archived campaign media, transparent rights status and interactive review controls.</p></div>
          <div className="flex gap-3"><button onClick={reset} className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-3 text-xs text-white/70 hover:border-white/30"><RotateCcw size={14}/> Reset demo</button><a href="https://wa.me/2348132255842?text=Hello%20ResoFit%2C%20I%27d%20like%20a%20No%20Cappn%20demo." target="_blank" rel="noreferrer" className="rounded-full bg-[#d2b477] px-5 py-3 text-xs font-semibold text-[#17130d]">Book a walkthrough</a></div>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[["04","Archived sample assets"],["01","Production QA + rights verified"],["01","User-attested archive"],["02","Rights hold · not publishable"]].map(([value,label]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-4"><div className="font-serif text-2xl text-[#dfc58f]">{value}</div><div className="mt-1 text-[10px] uppercase tracking-[.18em] text-white/40">{label}</div></div>)}
        </div>
      </section>
      <section id="source-library" className="relative mx-auto grid max-w-7xl gap-6 px-5 pb-20 xl:grid-cols-[.8fr_1.2fr]">
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[.12] bg-gradient-to-br from-white/[.07] to-white/[.015] p-5 shadow-[0_18px_60px_rgba(0,0,0,.28)]">
            <div className="flex items-center justify-between"><div><div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">01 / Source library</div><h2 className="mt-2 font-serif text-2xl">Select a sample asset</h2></div><Video className="text-[#d9bd83]" /></div>
            <div className="mt-5 space-y-2">{assets.map((asset) => <button key={asset.id} onClick={() => chooseAsset(asset.id)} className={"w-full rounded-xl border p-4 text-left transition " + (selectedId === asset.id ? "border-[#c9a76a]/70 bg-[#c9a76a]/10" : "border-white/10 bg-black/20 hover:border-white/25")}><div className="flex items-start justify-between gap-3"><div><div className="text-sm font-medium">{asset.title}</div><div className="mt-1 text-xs text-white/45">{asset.creator} · {asset.duration} · {asset.size}</div></div><span className="rounded-full border border-white/10 px-2 py-1 text-[9px] text-white/40">{selectedId === asset.id ? "SELECTED" : asset.rightsCleared ? "USER ATTESTED" : "RIGHTS HOLD"}</span></div></button>)}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#111214] p-5">
            <div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">02 / Asset details</div><h3 className="mt-2 font-serif text-2xl">{selected.title}</h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">{[["Creator",selected.creator],["Format",selected.format],["Source",selected.source],["Campaign",selected.campaign],["Duration",selected.duration],["Derivative size",selected.size],["Rights status",selected.rights],["Publication evidence",selected.publishedEvidence || "No publication receipt · rights hold"],["Raw capture", selected.rawDuration + " · " + selected.rawSize],["Captured at", selected.captured]].map(([k,v])=><div key={k} className="rounded-lg bg-white/[.035] p-3"><div className="text-white/35">{k}</div><div className="mt-1 text-white/80">{v}</div></div>)}</div>
            <div className="mt-4 flex flex-wrap gap-2"><a className="rounded-full border border-[#c9a76a]/50 bg-[#c9a76a]/10 px-4 py-2 text-[11px] text-[#e2c990]" href={selected.video} target="_blank" rel="noreferrer">Open processed MP4</a>{selected.raw && <a className="rounded-full border border-white/15 px-4 py-2 text-[11px] text-white/65" href={selected.raw} target="_blank" rel="noreferrer">Open raw capture</a>}<a className="rounded-full border border-white/15 px-4 py-2 text-[11px] text-white/65" href={selected.cover} target="_blank" rel="noreferrer">Open matching cover</a><span className="rounded-full border border-white/10 px-4 py-2 text-[11px] text-white/45">Registry and archive evidence</span></div>
            <div className="mt-4 overflow-hidden rounded-2xl border border-[#c9a76a]/35 bg-[radial-gradient(ellipse_at_center,_#28231a_0%,_#050505_72%)] p-3 shadow-[0_24px_80px_rgba(0,0,0,.65)]"><div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1"><div><div className="text-[9px] uppercase tracking-[.22em] text-[#e2c990]">Client output · live preview selection</div><div className="mt-1 text-xs text-white/55">{selected.title} · {selected.size}</div></div><span className="rounded-full border border-[#c9a76a]/35 px-3 py-1 text-[9px] text-[#e2c990]">Dropbox archive</span></div><div className="mb-3 grid grid-cols-2 gap-2">{assets.map((asset) => <button key={asset.id} onClick={() => chooseAsset(asset.id)} className={"rounded-xl border px-3 py-3 text-left text-[10px] transition " + (selectedId === asset.id ? "border-[#d9bd83] bg-[#d9bd83]/10 text-[#f0d8a3]" : "border-white/10 bg-white/[.03] text-white/55 hover:border-white/30")}>{selectedId === asset.id ? "● NOW PREVIEWING" : "▶ PREVIEW CUT"}<div className="mt-1 text-xs font-medium">{asset.captured}</div></button>)}</div><div className="mx-auto flex w-full justify-center"><video key={selected.id} className="aspect-[9/16] h-auto max-h-[78svh] w-full max-w-[430px] rounded-xl bg-black object-contain shadow-2xl" controls playsInline preload="metadata" controlsList="nodownload" poster={selected.cover} src={selected.video}></video></div><div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"><div><div className="text-xs text-white/75">{selected.creator} · {selected.duration} processed cut</div><div className="text-[10px] text-white/35">{selected.quality} · {selected.format}</div></div><a className="shrink-0 text-[10px] text-[#e2c990] underline" href={selected.video} target="_blank" rel="noreferrer">Open selected in Dropbox</a></div></div>
          </div>
        </div>
        <div className="space-y-5">
          <div className="rounded-[1.7rem] border border-[#c9a76a]/30 bg-gradient-to-br from-[#211d15] via-[#121212] to-[#090909] p-6 shadow-[0_28px_90px_rgba(0,0,0,.5)] md:p-8">
            <div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">03 / Review and approval</div><h2 className="mt-2 font-serif text-3xl">Move the asset through the workflow.</h2><p className="mt-3 text-sm leading-6 text-white/50">Controls in this walkthrough update browser-session demo state only; they do not run production QA, write approval records, or contact publishing channels. Complete the review steps to see how the rights hold blocks release.</p>
            <div className="mt-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><Activity className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Archive evidence check</div><div className="text-xs text-white/40">Review archived metadata and recorded file details</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (qaDone ? "text-emerald-300" : "text-white/35")}>{qaDone ? "Passed" : "Not run"}</span><button onClick={runQa} className="rounded-full border border-[#c9a76a]/40 px-4 py-2 text-xs text-[#e2c990]">Review archive evidence</button></div></div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><FileCheck className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Usage rights review</div><div className="text-xs text-white/40">Registry evidence · host / allowlist / commercial-use status</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (rightsDone ? (rightsCleared ? "text-emerald-300" : "text-amber-300") : "text-white/35")}>{rightsDone ? (rightsCleared ? "USER ATTESTED" : "HOLD · rights unverified") : "Not reviewed"}</span><button onClick={checkRights} className="rounded-full border border-[#c9a76a]/40 px-4 py-2 text-xs text-[#e2c990]">Review rights</button></div></div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><ShieldCheck className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Campaign approval</div><div className="text-xs text-white/40">Usage documentation</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (approved ? "text-emerald-300" : "text-white/35")}>{approved ? "Demo step complete" : rightsDone ? "Review required" : "Awaiting review"}</span><button onClick={approve} aria-label="Attempt campaign approval; workflow guards explain any blocker" className="rounded-full bg-[#d2b477] px-4 py-2 text-xs font-semibold text-[#17130d] disabled:cursor-not-allowed disabled:opacity-35">Approve sample</button></div></div>
            </div>
            <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-2 text-[10px] uppercase tracking-[.2em] text-[#d9bd83]"><LockKeyhole size={13}/> 04 / Publishing handoff</div><p className="mt-2 text-xs leading-5 text-white/45">The publishing step follows campaign approval. This product preview does not send or publish content to external channels.</p><button onClick={prepareHandoff} aria-label="Attempt publishing handoff; workflow guards explain any blocker" className="mt-4 w-full rounded-full border border-[#c9a76a]/50 px-5 py-3 text-sm text-[#e2c990] disabled:cursor-not-allowed disabled:opacity-35">Prepare publishing handoff preview</button>
              {handoff && <div className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[.06] p-4"><div className="flex items-center gap-2 text-sm font-medium text-emerald-200"><CheckCircle2 size={16}/> Handoff preview ready</div><div className="mt-2 text-xs leading-5 text-white/55">Asset: {selected.title}<br/>Campaign: {selected.campaign}<br/>Approval: Demo session only<br/>Destination: Not selected · no post created</div></div>}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[.12] bg-gradient-to-br from-[#191919] to-[#0b0b0b] p-6 shadow-[0_20px_70px_rgba(0,0,0,.35)]">
            <div className="flex items-center justify-between"><div><div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">05 / Evidence trail</div><h3 className="mt-2 font-serif text-2xl">Activity log</h3></div><Clapperboard className="text-[#d9bd83]" /></div>
            <div className="mt-5 space-y-3">{events.map((event,index)=><div key={index} className="flex gap-3 border-l border-[#c9a76a]/35 pl-4"><div className="min-w-0 flex-1"><div className="text-sm font-medium">{event.label}</div><div className="mt-1 text-xs leading-5 text-white/45">{event.detail}</div></div><span className="shrink-0 text-[9px] text-white/30">{event.time}</span></div>)}</div>
          </div>
        </div>
      </section>
      <section id="client-demo-run" className="relative mx-auto max-w-7xl px-5 pb-16">
        <div className="rounded-[1.8rem] border border-[#c9a76a]/35 bg-gradient-to-br from-[#1d1a14] via-[#101010] to-[#080808] p-6 shadow-[0_28px_90px_rgba(0,0,0,.45)] md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><div className="text-[10px] uppercase tracking-[.25em] text-[#d9bd83]">Guided client walkthrough</div><h2 className="mt-2 font-serif text-3xl md:text-4xl">Run the No Cappn demo.</h2><p className="mt-3 max-w-3xl text-sm leading-6 text-white/55">A repeatable, no-login demonstration using the archived sample above. The review and approval interactions below are simulated in this browser; they do not alter production records or publish externally.</p></div>
            <span className="rounded-full border border-emerald-300/30 bg-emerald-300/[.07] px-3 py-2 text-[9px] uppercase tracking-[.18em] text-emerald-200">Client demo mode · isolated</span>
          </div>
          <div className="mt-6 grid gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-black/30 p-4"><div className="text-[9px] uppercase tracking-[.2em] text-[#d9bd83]">01 · Archived output</div><div className="mt-2 text-sm font-semibold">AI edit preview</div><p className="mt-2 min-h-[54px] text-xs leading-5 text-white/45">Load the existing vertical cut and its recorded campaign metadata.</p><button onClick={loadAiPreview} className="mt-4 w-full rounded-full border border-[#c9a76a]/50 px-4 py-2.5 text-xs text-[#e2c990]">{aiPreviewReady ? "Preview loaded" : "Load edit preview"}</button></div>
            <div className="rounded-xl border border-white/10 bg-black/30 p-4"><div className="text-[9px] uppercase tracking-[.2em] text-[#d9bd83]">02 · Client review</div><div className="mt-2 text-sm font-semibold">Telegram approval card</div><p className="mt-2 min-h-[54px] text-xs leading-5 text-white/45">Preview a private review card with approve and reject decisions.</p><button onClick={sendTelegramReview} className="mt-4 w-full rounded-full border border-[#c9a76a]/50 px-4 py-2.5 text-xs text-[#e2c990]">Prepare review card</button></div>
            <div className="rounded-xl border border-white/10 bg-black/30 p-4"><div className="text-[9px] uppercase tracking-[.2em] text-[#d9bd83]">03 · Decision</div><div className="mt-2 text-sm font-semibold">Approve or reject</div><p className="mt-2 min-h-[54px] text-xs leading-5 text-white/45">Show how a client decision gates the publishing handoff.</p><div className="mt-4 grid grid-cols-2 gap-2"><button disabled={telegramReview !== "awaiting"} onClick={() => decideTelegram("approved")} className="rounded-full bg-[#d2b477] px-3 py-2.5 text-[11px] font-semibold text-[#17130d] disabled:opacity-30">Approve</button><button disabled={telegramReview !== "awaiting"} onClick={() => decideTelegram("rejected")} className="rounded-full border border-rose-300/35 px-3 py-2.5 text-[11px] text-rose-200 disabled:opacity-30">Reject</button></div></div>
            <div className="rounded-xl border border-white/10 bg-black/30 p-4"><div className="text-[9px] uppercase tracking-[.2em] text-[#d9bd83]">04 · Distribution</div><div className="mt-2 text-sm font-semibold">Destination plan</div><p className="mt-2 min-h-[54px] text-xs leading-5 text-white/45">Build a preview from currently registered publishing destinations.</p><button onClick={buildPublishPlan} className="mt-4 w-full rounded-full border border-[#c9a76a]/50 px-4 py-2.5 text-xs text-[#e2c990]">Build publish plan</button></div>
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_.9fr]">
            <div className="rounded-xl border border-white/10 bg-black/35 p-5">
              <div className="flex items-center justify-between gap-3"><div className="text-[10px] uppercase tracking-[.2em] text-[#d9bd83]">Telegram · private review preview</div><span className={"rounded-full px-3 py-1 text-[9px] uppercase tracking-wider " + (telegramReview === "approved" ? "bg-emerald-300/10 text-emerald-200" : telegramReview === "rejected" ? "bg-rose-300/10 text-rose-200" : telegramReview === "awaiting" ? "bg-amber-300/10 text-amber-100" : "bg-white/5 text-white/45")}>{telegramReview === "not_sent" ? "Not prepared" : telegramReview}</span></div>
              <div className="mt-4 rounded-xl border border-sky-300/15 bg-[#101923] p-4">
                <div className="text-xs font-semibold text-white">ResoFit · No Cappn Review</div><div className="mt-1 text-[10px] text-white/40">Sample campaign · {selected.creator}</div>
                <div className="mt-3 flex gap-3"><img src={selected.cover} alt="Selected campaign cover" className="h-20 w-14 rounded-lg object-cover"/><div className="min-w-0"><div className="text-xs font-medium text-white/90">{selected.title}</div><div className="mt-1 text-[10px] leading-4 text-white/45">30-second vertical edit · caption and tags prepared for review. Rights: {selected.rightsCleared ? "user-attested; client confirmation required" : "hold — rights not cleared"}.</div></div></div>
                <div className="mt-3 rounded-lg bg-black/25 p-3 text-[11px] leading-5 text-white/65">“A moment from the live stream, shaped into a short-form campaign cut. Review the clip, confirm usage rights and approve the destinations before release.”<div className="mt-2 text-[#8db8e8]">#CreatorHighlights #LiveMoments #ResoFit</div></div>
                {telegramReview === "awaiting" && <div className="mt-3 text-[10px] text-amber-100/80">Waiting for a demo decision. Choose Approve or Reject above.</div>}
                {telegramReview === "approved" && <div className="mt-3 text-[10px] text-emerald-200">Approved in demo session. Production approval ledger unchanged.</div>}
                {telegramReview === "rejected" && <div className="mt-3 text-[10px] text-rose-200">Rejected in demo session. No publishing handoff is permitted.</div>}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/35 p-5">
              <div className="text-[10px] uppercase tracking-[.2em] text-[#d9bd83]">Distribution and reporting preview</div>
              {publishPlanReady && telegramReview === "approved" ? <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-emerald-300/20 bg-emerald-300/[.05] p-3"><div className="text-xs font-semibold text-emerald-100">Approval gate passed · demo only</div><div className="mt-1 text-[10px] text-white/45">A destination plan has been assembled. No external post was created.</div></div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-white/[.04] p-3"><div className="font-semibold">TikTok</div><div className="mt-1 text-[10px] text-emerald-200">Registered · resoflex2</div></div>
                  <div className="rounded-lg bg-white/[.04] p-3"><div className="font-semibold">YouTube</div><div className="mt-1 text-[10px] text-emerald-200">Registered · Resonance Fitness</div></div>
                  <div className="rounded-lg bg-white/[.04] p-3"><div className="font-semibold">Telegram</div><div className="mt-1 text-[10px] text-emerald-200">5 active destinations</div></div>
                  <div className="rounded-lg bg-white/[.04] p-3"><div className="font-semibold">Instagram / Facebook</div><div className="mt-1 text-[10px] text-amber-100">Not verified in active registry</div></div>
                </div>
                <button onClick={() => setAnalyticsOpen((v) => !v)} className="w-full rounded-full border border-[#c9a76a]/40 px-4 py-2.5 text-xs text-[#e2c990]">{analyticsOpen ? "Hide" : "Show"} reporting snapshot</button>
                {analyticsOpen && <div className="rounded-lg bg-white/[.04] p-3 text-[10px] leading-5 text-white/55"><div className="font-semibold text-white/80">ResoFit ecosystem-wide history · not this client campaign</div>1,148 published content-log records · 2,238 successful social delivery attempts. Campaign-specific reach, views, engagement and enquiries are not available in this sample run.</div>}
              </div> : <div className="mt-4 rounded-lg border border-white/10 bg-white/[.025] p-4 text-xs leading-6 text-white/45">Complete the simulated Telegram approval, then build the publishing plan. The preview uses the active destination registry: TikTok, YouTube and five Telegram destinations. Instagram and Facebook are not currently verified in that registry.</div>}
              <div className="mt-4 text-[10px] leading-5 text-white/35">Production safeguards remain authoritative: rights evidence, verified host allowlist, asset QA, destination eligibility, idempotency and publisher rate-limit controls. This demo does not bypass or modify those controls.</div>
            </div>
          </div>
        </div>
      </section>
      <section id="workflow-evidence" className="relative mx-auto max-w-7xl px-5 pb-16">
        <div className="rounded-[1.7rem] border border-[#c9a76a]/30 bg-gradient-to-br from-[#19160f] via-[#101010] to-[#080808] p-6 md:p-8">
          <div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">Client acceptance · evidence matrix</div>
          <h2 className="mt-2 font-serif text-3xl md:text-4xl">What is running, what is evidenced, and what remains to connect.</h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/55">This is an evidence-led product walkthrough. Historical artifacts are linked directly. A stage is not marked live merely because a screen or workflow definition exists.</p>
          <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {[
              ["01 · BIGO capture","PRODUCTION CAPTURE VERIFIED","A production capture from host 950503985 was recorded 30 Nov 2026 08:05 UTC. Raw source and processed output are archived with readback evidence. This page replays the sample; it does not start a new capture."],
              ["02 · AI processing","PROCESSED OUTPUT VERIFIED","The 23.17-second 1080×1920 derivative has technical QA passed, verified rights, approved origin review and no recorded publish blockers. The demo loads this existing output; it does not launch a new AI job."],
              ["03 · Telegram review","MASTER WEBHOOK LIVE · MANAGED-BOT PERMISSION DISABLED","The production master webhook is registered, accepts managed_bot updates, and has processed recent Telegram messages and callbacks with HTTP 200. The signed client-onboarding endpoint is deployed. Live health verification at 3 Dec 2026 02:16 UTC reports ChatB2K_bot managed-bot creation permission is disabled. No client provisioning request or new child bot is persisted. Enable Bot Management Mode for @ChatB2K_bot in @BotFather before client registration. This sample campaign approval interaction remains a browser-only simulation and does not write a live campaign decision."],
              ["04 · Social publishing","PRODUCTION ROUTES ACTIVE","The approved Buffer route and ecosystem publisher are active. Registered destinations include TikTok, YouTube and five Telegram channels. Instagram and Facebook are not verified in the active destination registry. This page never dispatches a post."],
              ["05 · Safety checks","PRODUCTION GUARDRAILS","Capture and publisher code enforce verified-host allowlisting, rights and commercial-use evidence, technical QA, destination eligibility, duplicate/idempotency checks and rate-limit holds. The guided demo does not bypass these controls."],
              ["06 · Analytics & leads","ECOSYSTEM REPORTING · CAMPAIGN VIEW SEPARATE","Production publishing and delivery records exist across the ecosystem. This sample does not claim client-specific reach, engagement or enquiry attribution; those require a campaign-linked reporting view."]
            ].map(([title,status,detail]) => <div key={title} className="rounded-xl border border-white/10 bg-black/30 p-4">
              <div className="text-xs font-semibold text-[#e2c990]">{title}</div>
              <div className="mt-2 text-[9px] font-semibold tracking-[.18em] text-white/55">{status}</div>
              <p className="mt-2 text-xs leading-5 text-white/55">{detail}</p>
            </div>)}
          </div>
          <div className="mt-7 grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
            <div className="rounded-xl border border-white/10 bg-black/25 p-5">
              <div className="text-[10px] uppercase tracking-[.22em] text-[#c9a76a]">Independent destination evidence</div>
              <div className="mt-4 flex flex-wrap gap-3 text-xs">
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/resoflexmeals/239" target="_blank" rel="noreferrer">Telegram · latest production receipt · 30 Nov</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/resoflexmeals/233" target="_blank" rel="noreferrer">Telegram · ResoFlex Meals · archive</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/resonancefitness/219" target="_blank" rel="noreferrer">Telegram · Resonance Fitness</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/resonanceelite/227" target="_blank" rel="noreferrer">Telegram · Resonance Elite</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/naijafit/229" target="_blank" rel="noreferrer">Telegram · NaijaFit</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://t.me/elitefitnessgroup/224" target="_blank" rel="noreferrer">Telegram · Elite Fitness Group</a>
                <a className="rounded-full border border-white/15 px-4 py-2 text-[#e2c990] underline" href="https://www.tiktok.com/@resoflex2/video/7698854897608903944" target="_blank" rel="noreferrer">TikTok · historical post</a>
              </div>
              <p className="mt-4 text-[11px] leading-5 text-white/35">These links are historical destination examples, not a claim that a new post was published during this demonstration.</p>
            </div>
            <div className="rounded-xl border border-[#c9a76a]/25 bg-[#c9a76a]/[.045] p-5">
              <div className="text-[10px] uppercase tracking-[.22em] text-[#c9a76a]">Commercial proposal · transparent scope</div>
              <h3 className="mt-2 font-serif text-2xl">No invented fees.</h3>
              <p className="mt-3 text-xs leading-5 text-white/55">A binding one-time setup and monthly quote requires confirmed capture volume, AI minutes, storage/egress, publishing destinations, support SLA and client-owned account arrangements. Those quantities and third-party plan selections have not been approved, so exact prices are not represented as verified.</p>
              <ul className="mt-4 space-y-2 text-xs text-white/60">
                <li>• Setup: onboarding, workflow configuration, testing and handover.</li>
                <li>• Monthly: monitoring, maintenance, support and agreed usage allowance.</li>
                <li>• Third parties: AI, media storage/transfer and Buffer/platform subscriptions, itemized separately.</li>
                <li>• Ownership: client-specific deliverables, media and exportable records; provider-owned ResoFit core remains licensed infrastructure unless separately assigned by contract.</li>
              </ul>
            </div>
          </div>
          <div className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/[.04] p-4 text-xs leading-5 text-amber-100/70">
            Client-safe statement: this demo shows a verified production capture and processed output from 30 Nov 2026, plus its Telegram delivery receipt. The guided approval/rejection interaction is a browser-only simulation, not a live client approval callback. TikTok and YouTube have registered production routes and historical receipts; Instagram and Facebook are not currently verified in the active destination registry. No client credentials are requested, and no external post is triggered from this page.
          </div>
        </div>
      </section>
      <footer className="relative border-t border-white/10 px-5 py-8 text-center"><div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">ResoFit · No Cappn</div><p className="mt-2 text-[10px] text-white/35">Sample media preview · external channel publishing is not triggered from this page</p><p className="mt-2 text-[10px] text-white/25">Campaign release follows documented usage-rights review and approval.</p></footer>
    </main>
  );
}
