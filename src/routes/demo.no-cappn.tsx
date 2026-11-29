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
  { id: "noble-terra-20261020", title: "Noble_terra · 30-second highlight", creator: "Noble_terra", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "18.53 MB", source: "BIGO LIVE · room 6968419311726404006", campaign: "Creator highlight review", rights: "HOLD · origin / commercial rights unverified", quality: "Dropbox archive verified", captured: "20 Oct 2026 · 17:22 UTC", rawDuration: "49.97 sec", rawSize: "38.77 MB", video: "https://www.dropbox.com/scl/fi/35f0pkz58w2qf89uti4s9/Noble_terra-20261020T172205Z-30s.mp4?rlkey=bm00t7dsikkt219dnrg0gufvw&raw=1", cover: "https://www.dropbox.com/scl/fi/hdcqe33veoome2p51mkb5/Noble_terra-20261020T172205Z-cover.jpg?rlkey=y8ircpg84gm0u46fklxkkjkbu&raw=1", raw: "https://www.dropbox.com/scl/fi/k347mcsusgb0lvgs873fk/Noble_terra-20261020T172205Z-raw.mp4?rlkey=6ah14ummfrfdajo9sta97mz3y&dl=0" },
  { id: "noble-terra-20261019", title: "Noble_terra · 30-second cut", creator: "Noble_terra", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "14.09 MB", source: "BIGO LIVE · archived processed derivative", campaign: "Client-requested short-form cut", rights: "HOLD · rights not cleared", quality: "Dropbox archive verified", captured: "19 Oct 2026 · 14:02 UTC", rawDuration: "Not linked", rawSize: "—", video: "https://www.dropbox.com/scl/fi/zpwekrurhv649igh7cnwe/Noble_terra-20261019T140208Z-30s.mp4?rlkey=6ksjsqq7r11gq9ssph2z00f4j&raw=1", cover: "https://www.dropbox.com/scl/fi/8i1zj1rfnlgim9tj6nwtz/Noble_terra-20261019T140208Z-cover.jpg?rlkey=rsrs572gfdiuz6ask8fx0fcjn&raw=1", raw: "" },
  { id: "attested-1089571036-20261024", title: "Resonance Fitness · 30-second campaign cut", creator: "BIGO host 1089571036", format: "MP4 · H.264 · 1080×1920 · 30 FPS", duration: "00:30", size: "Dropbox archive verified", source: "BIGO LIVE · room 7552357808548872395", campaign: "Live Stream Workout Highlights", rights: "USER ATTESTED · per-host attestation recorded 13 Oct 2026; independent verification not represented", quality: "Archive verified · technical QA passed", captured: "24 Oct 2026 · 23:43 UTC", rawDuration: "57.07 sec", rawSize: "Dropbox archive · size not recorded", rightsCleared: true, publishedEvidence: "Historical receipts: YouTube via Buffer · 31 Oct 2026 · post 6ae62640ab019b9087168fcb; Telegram fan-out · 28 Oct 2026 · posts 174, 176, 182 and 175", video: "https://dl.dropboxusercontent.com/scl/fi/k01q7x86inw77n1a34is9/1089571036-20261024T234323Z-30s.mp4?rlkey=hcm9sucmzov7kevw3jubgwh2c&dl=1", cover: "https://dl.dropboxusercontent.com/scl/fi/w3pjtcclyk330id4gykn1/1089571036-20261024T234323Z-cover.jpg?rlkey=0wwuhy3p0qogou546ogd05piy&dl=1", raw: "https://dl.dropboxusercontent.com/scl/fi/8z9ggp6rjmadq8vt5ldf4/1089571036-20261024T234323Z.mp4?rlkey=2htbydt2wehmqfgvugm18cp0j&dl=1" },
];

type EventItem = { label: string; detail: string; time: string };
const initialEvents: EventItem[] = [
  { label: "Attested campaign asset loaded", detail: "BIGO host 1089571036 · capture 2026-10-24 23:43 UTC · archived raw capture, processed 30-second cut and matching cover.", time: "Archive evidence" },
  { label: "Historical publication receipts", detail: "YouTube via Buffer · 31 Oct 2026; Telegram fan-out posts 174, 176, 182 and 175 · 28 Oct 2026. These are historical receipts, not a claim of current live publishing.", time: "Receipt evidence" },
];

function NoCappnClientDemo() {
  const [selectedId, setSelectedId] = useState("attested-1089571036-20261024");
  const [qaDone, setQaDone] = useState(false);
  const [rightsDone, setRightsDone] = useState(false);
  const [approved, setApproved] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [events, setEvents] = useState<EventItem[]>(initialEvents);
  const selected = useMemo(() => assets.find((asset) => asset.id === selectedId) ?? assets[0], [selectedId]);
  const rightsCleared = selected.rightsCleared === true;
  const addEvent = (label: string, detail: string) => setEvents((current) => [{ label, detail, time: "Just now" }, ...current].slice(0, 8));
  const reset = () => {
    setQaDone(false); setRightsDone(false); setApproved(false); setHandoff(false);
    setEvents([{ label: "Demo reset", detail: "Workflow state cleared. Fixture records remain unchanged.", time: "Just now" }]);
  };
  const chooseAsset = (id: string) => { setSelectedId(id); setQaDone(false); setRightsDone(false); setApproved(false); setHandoff(false); const item = assets.find((asset) => asset.id === id) ?? assets[0]; addEvent("Processed client cut selected", item.title + " · matching Dropbox MP4 and cover loaded into the player."); };
  const runQa = () => { setQaDone(true); setApproved(false); setHandoff(false); addEvent("Dropbox archive evidence reviewed", selected.title + " · processed derivative " + selected.size + ". Archive file and matching cover are present in Dropbox. This demo action does not run new transcoding or clear rights."); };
  const checkRights = () => { setRightsDone(true); setApproved(false); setHandoff(false); addEvent(rightsCleared ? "Rights review completed · documented attestation" : "Rights review completed · HOLD", selected.title + " · " + selected.rights + ". This demo reads existing registry evidence; it does not create or modify rights approvals."); };
  const approve = () => { if (!qaDone || !rightsDone || !rightsCleared) return; setApproved(true); setHandoff(false); addEvent("Approval recorded", "Approval applies only to this browser session."); };
  const prepareHandoff = () => { if (!approved || !rightsCleared) return; setHandoff(true); addEvent("Publishing handoff preview prepared", "A non-executable handoff summary was generated. No channel was contacted."); };

  return (
    <main className="min-h-screen bg-[#08090b] text-[#f4f0e7]">
      <div className="pointer-events-none fixed inset-0 opacity-70" style={{ background: "radial-gradient(ellipse at 10% 0%, rgba(196,157,86,.17), transparent 36%), radial-gradient(ellipse at 90% 35%, rgba(93,74,46,.13), transparent 35%)" }} />
      <header className="relative z-10 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/demo" className="inline-flex items-center gap-2 text-sm text-white/65 hover:text-white"><ArrowLeft size={16} /> Ecosystem demo</a>
          <div className="text-right"><div className="text-sm font-semibold tracking-[.2em]">NO CAPPN</div><div className="text-[9px] tracking-[.3em] text-[#c9a76a]">CREATOR MEDIA OPERATIONS</div></div>
        </div>
      </header>
      <section className="relative mx-auto max-w-7xl px-5 pt-8">
        <div className="relative overflow-hidden rounded-3xl border border-[#c9a76a]/25 bg-black shadow-2xl">
          <video className="absolute inset-0 h-full w-full object-cover opacity-35" autoPlay muted loop playsInline preload="metadata" poster={selected.cover} src={selected.video} aria-label="Selected archived processed creator highlight" />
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
          <div><h1 className="font-serif text-4xl md:text-6xl">From creator source<br /><span className="text-[#d7b979]">to campaign-ready media.</span></h1><p className="mt-5 max-w-2xl leading-7 text-white/55">Explore the creator-media experience with a sample highlight. No login is needed to watch this demo.</p></div>
          <div className="flex gap-3"><button onClick={reset} className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-3 text-xs text-white/70 hover:border-white/30"><RotateCcw size={14}/> Reset demo</button><a href="https://wa.me/2348132255842?text=Hello%20ResoFit%2C%20I%27d%20like%20a%20No%20Cappn%20demo." target="_blank" rel="noreferrer" className="rounded-full bg-[#d2b477] px-5 py-3 text-xs font-semibold text-[#17130d]">Book a walkthrough</a></div>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[["03","Archived sample assets"],["01","Historical QA-passed asset"],["01","User-attested asset"],[approved ? "READY" : "PENDING","Demo approval state"]].map(([value,label]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-4"><div className="font-serif text-2xl text-[#dfc58f]">{value}</div><div className="mt-1 text-[10px] uppercase tracking-[.18em] text-white/40">{label}</div></div>)}
        </div>
      </section>
      <section id="source-library" className="relative mx-auto grid max-w-7xl gap-6 px-5 pb-20 xl:grid-cols-[.8fr_1.2fr]">
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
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
          <div className="rounded-2xl border border-[#c9a76a]/25 bg-[#141311]/90 p-6 md:p-8">
            <div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">03 / Review and approval</div><h2 className="mt-2 font-serif text-3xl">Move the asset through the workflow.</h2><p className="mt-3 text-sm leading-6 text-white/50">Controls in this walkthrough update browser-session demo state only; they do not run production QA, write approval records, or contact publishing channels. Complete the review steps to see how the rights hold blocks release.</p>
            <div className="mt-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><Activity className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Archive evidence check</div><div className="text-xs text-white/40">Review archived metadata and recorded file details</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (qaDone ? "text-emerald-300" : "text-white/35")}>{qaDone ? "Passed" : "Not run"}</span><button onClick={runQa} className="rounded-full border border-[#c9a76a]/40 px-4 py-2 text-xs text-[#e2c990]">Review archive evidence</button></div></div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><FileCheck className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Usage rights review</div><div className="text-xs text-white/40">Registry evidence · host / allowlist / commercial-use status</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (rightsDone ? (rightsCleared ? "text-emerald-300" : "text-amber-300") : "text-white/35")}>{rightsDone ? (rightsCleared ? "CLEARED · attested" : "HOLD · rights unverified") : "Not reviewed"}</span><button onClick={checkRights} className="rounded-full border border-[#c9a76a]/40 px-4 py-2 text-xs text-[#e2c990]">Review rights</button></div></div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-3"><ShieldCheck className="text-[#d9bd83]" /><div><div className="text-sm font-medium">Campaign approval</div><div className="text-xs text-white/40">Usage documentation</div></div></div><div className="flex items-center gap-3"><span className={"text-[9px] uppercase " + (approved ? "text-emerald-300" : "text-white/35")}>{approved ? "Demo step complete" : rightsDone ? "Review required" : "Awaiting review"}</span><button disabled={!qaDone || !rightsDone || !rightsCleared} onClick={approve} className="rounded-full bg-[#d2b477] px-4 py-2 text-xs font-semibold text-[#17130d] disabled:cursor-not-allowed disabled:opacity-35">Approve sample</button></div></div>
            </div>
            <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-2 text-[10px] uppercase tracking-[.2em] text-[#d9bd83]"><LockKeyhole size={13}/> 04 / Publishing handoff</div><p className="mt-2 text-xs leading-5 text-white/45">The publishing step follows campaign approval. This product preview does not send or publish content to external channels.</p><button disabled={!approved || !rightsCleared} onClick={prepareHandoff} className="mt-4 w-full rounded-full border border-[#c9a76a]/50 px-5 py-3 text-sm text-[#e2c990] disabled:cursor-not-allowed disabled:opacity-35">Prepare publishing handoff preview</button>
              {handoff && <div className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[.06] p-4"><div className="flex items-center gap-2 text-sm font-medium text-emerald-200"><CheckCircle2 size={16}/> Handoff preview ready</div><div className="mt-2 text-xs leading-5 text-white/55">Asset: {selected.title}<br/>Campaign: {selected.campaign}<br/>Approval: Demo session only<br/>Destination: Not selected · no post created</div></div>}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#111214] p-6">
            <div className="flex items-center justify-between"><div><div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">05 / Evidence trail</div><h3 className="mt-2 font-serif text-2xl">Activity log</h3></div><Clapperboard className="text-[#d9bd83]" /></div>
            <div className="mt-5 space-y-3">{events.map((event,index)=><div key={index} className="flex gap-3 border-l border-[#c9a76a]/35 pl-4"><div className="min-w-0 flex-1"><div className="text-sm font-medium">{event.label}</div><div className="mt-1 text-xs leading-5 text-white/45">{event.detail}</div></div><span className="shrink-0 text-[9px] text-white/30">{event.time}</span></div>)}</div>
          </div>
        </div>
      </section>
      <footer className="relative border-t border-white/10 px-5 py-8 text-center"><div className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">ResoFit · No Cappn</div><p className="mt-2 text-[10px] text-white/35">Sample media preview · external channel publishing is not triggered from this page</p><p className="mt-2 text-[10px] text-white/25">Campaign release follows documented usage-rights review and approval.</p></footer>
    </main>
  );
}
