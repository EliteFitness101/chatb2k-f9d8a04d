import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, ExternalLink, Film, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/demo/no-cappn")({
  head: () => ({
    meta: [
      { title: "No Cappn — Verified Creator Operations | ResoFit" },
      { name: "description", content: "Real BIGO capture archives, ChatB2K quality checks and historical Telegram and Buffer publishing receipts." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NoCappnClientDemo,
});

const assets = [
  {
    id: "950503985-20261130T080521Z",
    creator: "GR@CY. T 🥰",
    host: "950503985",
    title: "Live Stream Surprise Moment",
    captured: "30 Nov 2026 · 08:05:21 UTC",
    duration: "23.17 sec",
    format: "1080 × 1920 · H.264 · 30 FPS · audio",
    source: "BIGO LIVE · room 7281208633176078218",
    archive: "Dropbox metadata and content-hash read-back verified",
    qa: "ChatB2K / Gemini QA approved · 30 Nov 2026",
    video: "https://dl.dropboxusercontent.com/scl/fi/7lbv767qq67ovs9ygqxhf/950503985-20261130T080521Z.mp4?rlkey=muzjel8mgbzvd640av58hfb0w&dl=1",
    cover: "https://dl.dropboxusercontent.com/scl/fi/te46lskx3kkfjcyzh4hmx/950503985-20261130T080521Z-cover.jpg?rlkey=sqb70dars7p5xurkp0q2siuo9&dl=1",
    receipts: [{ channel: "Telegram · @resoflexmeals", detail: "Published · message 239 · 30 Nov 2026, 09:04:06 UTC" }],
    path: "/ResoFit/BIGO/hosts/950503985/",
  },
  {
    id: "1125487533-20261206T160314Z",
    creator: "BIGO Host",
    host: "1125487533",
    title: "BIGO Live Highlight",
    captured: "6 Dec 2026 · 16:03:14 UTC",
    duration: "25.60 sec",
    format: "1080 × 1920 · H.264 · 30 FPS · audio",
    source: "BIGO LIVE · host 1125487533",
    archive: "Dropbox API metadata and content-hash read-back verified",
    qa: "ChatB2K / Gemini QA approved · 6 Dec 2026",
    video: "https://dl.dropboxusercontent.com/scl/fi/ot1rrpgy0k2j1dk88ixgp/1125487533-20261206T160314Z.mp4?rlkey=72qqsv2exl7efnx2ol6c5nt4v&dl=1",
    cover: "https://dl.dropboxusercontent.com/scl/fi/kcattyz0viqzqss7bqu1b/1125487533-20261206T160314Z-cover.jpg?rlkey=fimr9vl3gowjwhkoh81xfe3qn&dl=1",
    receipts: [
      { channel: "TikTok · Buffer", detail: "Published · post 6b1591700b3f568c37bd1b0e · 6 Dec 2026, 16:48:23 UTC" },
      { channel: "YouTube · Buffer", detail: "Published · post 6b1591d61c3199c0f2b0bfab · 6 Dec 2026, 16:48:23 UTC" },
    ],
    path: "/ResoFit/BIGO/hosts/1125487533/",
  },
  {
    id: "1089571036-20261024T234323Z",
    creator: "Ivanna 💋",
    host: "1089571036",
    title: "Live Stream Workout Highlights",
    captured: "24 Oct 2026 · 23:43:23 UTC",
    duration: "57.07 sec source · 30 sec processed cut",
    format: "1080 × 1920 · H.264 · 30 FPS · audio",
    source: "BIGO LIVE · room 7552357808548872395",
    archive: "Dropbox archive verified · raw, processed derivative and cover",
    qa: "ChatB2K / Gemini QA approved · 24 Oct 2026",
    video: "https://dl.dropboxusercontent.com/scl/fi/k01q7x86inw77n1a34is9/1089571036-20261024T234323Z-30s.mp4?rlkey=hcm9sucmzov7kevw3jubgwh2c&dl=1",
    cover: "https://dl.dropboxusercontent.com/scl/fi/w3pjtcclyk330id4gykn1/1089571036-20261024T234323Z-cover.jpg?rlkey=0wwuhy3p0qogou546ogd05piy&dl=1",
    receipts: [{ channel: "YouTube · Buffer", detail: "Published · post 6ae62640ab019b9087168fcb · 31 Oct 2026, 18:47:03 UTC" }],
    path: "/ResoFit/BIGO/hosts/1089571036/",
  },
];

const stages = [
  ["01", "Capture", "BIGO source identity, timestamp, original media and asset fingerprint."],
  ["02", "Archive", "Dropbox media, cover, metadata and archive read-back evidence."],
  ["03", "QA & prepare", "ChatB2K / Gemini quality checks and technical review."],
  ["04", "Distribute", "Historical Telegram and Buffer receipts with provider post references."],
];

function NoCappnClientDemo() {
  const mediaGridRef = useRef<HTMLDivElement>(null);
  const [soundStatus, setSoundStatus] = useState<"pending" | "active" | "tap">("pending");

  useEffect(() => {
    const grid = mediaGridRef.current;
    if (!grid) return;

    const videos = Array.from(grid.querySelectorAll<HTMLVideoElement>("video"));
    videos.forEach((video) => {
      video.loop = true;
      video.muted = true;
      video.volume = 0.33;
      void video.play().catch(() => {
        // Muted autoplay can still be restricted by browser or device settings.
      });
    });

    let soundActivated = false;
    const activateSound = async () => {
      if (soundActivated || videos.length === 0) return;
      const target = videos
        .map((video) => {
          const rect = video.getBoundingClientRect();
          const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
          const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
          return { video, visibleArea: visibleWidth * visibleHeight };
        })
        .sort((a, b) => b.visibleArea - a.visibleArea)[0].video;

      target.volume = 0.33;
      target.muted = false;
      try {
        await target.play();
        soundActivated = true;
        setSoundStatus("active");
      } catch {
        target.muted = true;
        setSoundStatus("tap");
      }
    };

    const onScroll = () => {
      void activateSound();
      window.removeEventListener("scroll", onScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const timer = window.setTimeout(() => void activateSound(), 3000);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const enableSoundByTap = async () => {
    const videos = Array.from(mediaGridRef.current?.querySelectorAll<HTMLVideoElement>("video") ?? []);
    const target = videos
      .map((video) => {
        const rect = video.getBoundingClientRect();
        const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
        const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
        return { video, visibleArea: visibleWidth * visibleHeight };
      })
      .sort((a, b) => b.visibleArea - a.visibleArea)[0]?.video;
    if (!target) return;
    videos.forEach((video) => {
      if (video !== target) video.muted = true;
    });
    target.volume = 0.33;
    target.muted = false;
    try {
      await target.play();
      setSoundStatus("active");
    } catch {
      target.muted = true;
      setSoundStatus("tap");
    }
  };

  return (
    <main className="min-h-screen bg-[#070707] text-[#f4f0e7]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/" className="text-xs text-white/60 hover:text-white">ResoFit</a>
          <div className="text-right"><div className="text-sm font-semibold tracking-[.2em]">NO CAPPN</div><div className="text-[9px] tracking-[.3em] text-[#c9a76a]">CREATOR GROWTH STUDIO</div></div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pt-8">
        <div className="rounded-[2rem] border border-[#c9a76a]/30 bg-[radial-gradient(ellipse_at_75%_10%,rgba(201,167,106,.18),transparent_42%),linear-gradient(135deg,#17120e,#080808_65%)] p-6 shadow-[0_35px_120px_rgba(0,0,0,.65)] md:p-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#d9bd83]/45 bg-black/40 px-3 py-1 text-[10px] uppercase tracking-[.24em] text-[#e2c990]"><BadgeCheck size={12}/> Verified production evidence</span>
          <h1 className="mt-5 font-serif text-4xl leading-tight md:text-6xl">Real livestreams.<br/><span className="text-[#e2c990]">Real media. Real receipts.</span></h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/70">Actual BIGO captures archived in ResoFit Dropbox, processed through the ChatB2K content workflow and matched to recorded Telegram or Buffer publication receipts.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="/agency/no-cappn" className="inline-flex items-center gap-2 rounded-full bg-[#d2b477] px-6 py-3 text-xs font-semibold text-[#17130d]">Open agency workspace <ArrowRight size={14}/></a>
            <a href="#evidence" className="rounded-full border border-white/25 px-6 py-3 text-xs font-semibold text-white">View verified assets</a>
          </div>
          <div className="mt-8 max-w-xl rounded-xl border border-white/15 bg-black/45 p-4">
            <div className="flex items-center gap-2 text-[9px] uppercase tracking-[.22em] text-[#e2c990]"><ShieldCheck size={13}/> Evidence boundary</div>
            <p className="mt-2 text-xs leading-5 text-white/55">These are historical ResoFit production records, not fabricated samples. This showcase does not create client records, approve new content or trigger publishing.</p>
          </div>
        </div>
      </section>

      <section id="evidence" className="mx-auto max-w-7xl px-5 py-14">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[.25em] text-[#d9bd83]"><Film size={14}/> Verified media library</div>
        <h2 className="mt-3 font-serif text-3xl md:text-4xl">Captured, archived and processed</h2>
        <p className="mt-2 max-w-2xl text-sm text-white/50">Every item is tied to its source host, Dropbox archive, technical review and available publication receipt.</p>
        {soundStatus === "tap" && (
          <button type="button" onClick={enableSoundByTap} className="mt-5 rounded-full border border-[#d9bd83]/50 bg-[#d2b477] px-5 py-2.5 text-xs font-semibold text-[#17130d]">
            Enable sound · 33%
          </button>
        )}
        <p className="mt-3 text-[10px] text-white/35" aria-live="polite">
          {soundStatus === "active" ? "Sound active · 33% volume" : "Videos loop muted; sound is attempted after scroll or 3 seconds."}
        </p>
        <div ref={mediaGridRef} className="mt-7 grid gap-6 lg:grid-cols-3">
          {assets.map((asset) => (
            <article key={asset.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]">
              <div className="relative bg-black">
                <video className="aspect-[9/14] w-full object-cover" autoPlay loop muted controls playsInline preload="metadata" poster={asset.cover} src={asset.video}>Your browser does not support embedded video.</video>
                <span className="absolute left-3 top-3 rounded-full border border-[#d9bd83]/50 bg-black/75 px-3 py-1 text-[9px] uppercase tracking-[.18em] text-[#e2c990]">Dropbox source media</span>
              </div>
              <div className="p-5">
                <p className="text-[10px] uppercase tracking-[.2em] text-[#d9bd83]">{asset.creator} · {asset.host}</p>
                <h3 className="mt-2 text-base font-semibold">{asset.title}</h3>
                <p className="mt-2 text-xs text-white/50">{asset.captured} · {asset.duration}</p>
                <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs leading-5 text-white/65">
                  <p><span className="text-white/35">Source:</span> {asset.source}</p>
                  <p><span className="text-white/35">Format:</span> {asset.format}</p>
                  <p className="flex items-start gap-2"><BadgeCheck size={14} className="mt-0.5 shrink-0 text-[#d9bd83]"/>{asset.archive}</p>
                  <p className="flex items-start gap-2"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#d9bd83]"/>{asset.qa}</p>
                </div>
                <div className="mt-4 rounded-xl border border-[#c9a76a]/20 bg-black/35 p-3">
                  <p className="text-[9px] uppercase tracking-[.2em] text-[#d9bd83]">Recorded distribution receipts</p>
                  <div className="mt-2 space-y-3">{asset.receipts.map((receipt) => <div key={receipt.channel}><p className="text-xs font-semibold text-white/85">{receipt.channel}</p><p className="mt-1 text-[11px] leading-4 text-white/50">{receipt.detail}</p></div>)}</div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <a href={asset.video} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#e2c990] underline">Open source <ExternalLink size={11}/></a>
                </div>
                <p className="mt-3 break-all text-[9px] leading-4 text-white/30">Dropbox: {asset.path}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[.025]">
        <div className="mx-auto max-w-7xl px-5 py-12">
          <p className="text-[10px] uppercase tracking-[.3em] text-[#c9a76a]">Verified operating chain</p>
          <h2 className="mt-3 font-serif text-3xl md:text-4xl">From BIGO capture to distribution receipt.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/50">The evidence above demonstrates completed historical stages. Current agency ownership, client assignments and new campaign operations remain separately permission-gated.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stages.map(([number,title,description]) => <article key={number} className="rounded-xl border border-white/10 bg-black/30 p-5"><div className="font-serif text-2xl text-[#dfc58f]">{number}</div><h3 className="mt-3 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-5 text-white/50">{description}</p></article>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14">
        <p className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">No Cappn · ChatB2K · ResoFit</p>
        <h2 className="mt-3 font-serif text-3xl md:text-5xl">Bring your agency into the workflow.</h2>
        <p className="mt-4 max-w-xl text-sm leading-6 text-white/50">Open the agency workspace to review onboarding and operating scope. New client assets and approvals remain under explicit authorization.</p>
        <a href="/agency/no-cappn" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#d2b477] px-7 py-3 text-xs font-semibold text-[#17130d]">Open agency workspace <ArrowRight size={14}/></a>
      </section>
      <footer className="border-t border-white/10 px-5 py-7 text-center text-[10px] text-white/35">ResoFit · No Cappn · Historical production evidence</footer>
    </main>
  );
}
