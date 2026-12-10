import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Video } from "lucide-react";

export const Route = createFileRoute("/demo/no-cappn")({
  head: () => ({
    meta: [
      { title: "No Cappn — Creator Growth Studio | ResoFit" },
      { name: "description", content: "Turn BIGO livestream highlights into branded short-form content and grow your creator agency." },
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

function NoCappnClientDemo() {
  const featured = assets[0];
  return (
    <main className="min-h-screen bg-[#070707] text-[#f4f0e7]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/" className="text-xs text-white/60 hover:text-white">ResoFit</a>
          <div className="text-right">
            <div className="text-sm font-semibold tracking-[.2em]">NO CAPPN</div>
            <div className="text-[9px] tracking-[.3em] text-[#c9a76a]">CREATOR GROWTH STUDIO</div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pt-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#c9a76a]/30 bg-black shadow-[0_35px_120px_rgba(0,0,0,.65)]">
          <video className="absolute inset-0 h-full w-full object-cover opacity-40" autoPlay muted loop playsInline preload="metadata" poster={featured.cover} src={featured.video} aria-label="BIGO livestream highlight" />
          <div className="relative grid min-h-[360px] items-end gap-8 p-6 md:min-h-[480px] md:grid-cols-[1fr_auto] md:p-10">
            <div className="max-w-2xl">
              <span className="inline-flex rounded-full border border-[#d9bd83]/45 bg-black/50 px-3 py-1 text-[10px] uppercase tracking-[.25em] text-[#e2c990]">BIGO creator growth</span>
              <h1 className="mt-5 font-serif text-4xl leading-tight md:text-6xl">Your best live moments.<br/><span className="text-[#e2c990]">Built for a bigger audience.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/75">No Cappn turns livestream highlights into branded short-form content and gives your agency one place to manage campaigns, creator reviews and growth operations.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="/agency/no-cappn" className="inline-flex items-center gap-2 rounded-full bg-[#d2b477] px-6 py-3 text-xs font-semibold text-[#17130d]">Start agency onboarding <ArrowRight size={14}/></a>
                <a href="https://t.me/ChatB2K_bot" target="_blank" rel="noreferrer" className="rounded-full border border-white/25 px-6 py-3 text-xs font-semibold text-white">Open ChatB2K</a>
              </div>
            </div>
            <div className="max-w-xs rounded-2xl border border-white/20 bg-black/65 p-4 backdrop-blur-md">
              <div className="text-[9px] uppercase tracking-[.22em] text-[#e2c990]">Featured highlight</div>
              <div className="mt-2 text-sm font-medium">{featured.creator} · {featured.duration}</div>
              <div className="mt-1 text-xs text-white/55">{featured.duration} highlight</div>
              <a className="mt-4 inline-block text-xs text-[#e2c990] underline" href={featured.video} target="_blank" rel="noreferrer">Watch highlight</a>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[.25em] text-[#d9bd83]"><Video size={14}/> Content library</div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="font-serif text-3xl md:text-4xl">Real creator highlights</h2><p className="mt-2 max-w-2xl text-sm text-white/50">Browse creator highlights and campaign content.</p></div>
          <a href="/agency/no-cappn" className="text-xs text-[#e2c990] underline">Open agency workspace</a>
        </div>
        <div className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {assets.map((asset) => (
            <article key={asset.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]">
              <a href={asset.video} target="_blank" rel="noreferrer" aria-label={"Watch " + asset.title}>
                <img src={asset.cover} alt={asset.title} className="aspect-[9/16] w-full object-cover"/>
              </a>
              <div className="p-4">
                
                <h3 className="mt-2 text-sm font-semibold">{asset.title}</h3>
                <p className="mt-1 text-xs text-white/45">{asset.creator} · {asset.duration}</p>
                <a href={asset.video} target="_blank" rel="noreferrer" className="mt-4 inline-flex text-xs text-[#e2c990] underline">Watch video</a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[.025]">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 py-12 md:grid-cols-4">
          {[
            ["01","Capture","Turn livestream moments into reusable highlights."],
            ["02","Create","Prepare vertical edits, captions and branded content."],
            ["03","Review","Keep content review and approval in your agency workflow."],
            ["04","Grow","Coordinate publishing and host recruitment across your channels."]
          ].map(([number,title,description]) => (
            <div key={number} className="rounded-xl border border-white/10 bg-black/30 p-5">
              <div className="font-serif text-2xl text-[#dfc58f]">{number}</div>
              <h3 className="mt-3 text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-xs leading-5 text-white/50">{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-[#0b0b0b]">
        <div className="mx-auto max-w-7xl px-5 py-14">
          <p className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">Agency operating system</p>
          <h2 className="mt-3 max-w-2xl font-serif text-3xl md:text-4xl">A managed workflow, not just a video editor.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/50">Keep content, creator permissions, approvals and publishing evidence in one accountable workspace.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Publishing control","Prepare and coordinate TikTok, YouTube and Telegram campaigns. Publishing remains subject to connected-channel verification and operator approval."],
              ["Telegram approvals","Review eligible highlights and record approval decisions before a campaign can proceed. Live bot delivery must be verified for each workspace."],
              ["Host recruitment","Register agencies, verify host assignments, review applications and track campaign enquiries in the agency workflow."],
              ["Performance ledger","Review managed publishing receipts, scheduled items, failures and attributed engagement where provider data is available."]
            ].map(([title,description]) => (
              <article key={title} className="rounded-xl border border-white/10 bg-white/[.025] p-5">
                <h3 className="text-sm font-semibold text-[#e2c990]">{title}</h3>
                <p className="mt-3 text-xs leading-6 text-white/50">{description}</p>
              </article>
            ))}
          </div>
          <p className="mt-6 text-[11px] leading-5 text-white/35">No Cappn does not guarantee gifts, follower growth, recruitment conversions or platform reach. Channel access, rights clearance and approval are checked before publishing. Autonomous DM handling and paid subscription activation are not represented as enabled features.</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14 text-center">
        <p className="text-[10px] uppercase tracking-[.25em] text-[#c9a76a]">No Cappn · ChatB2K · ResoFit</p>
        <h2 className="mt-3 font-serif text-3xl md:text-5xl">Build your agency’s next growth phase.</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/50">Set up your agency, add your BIGO creators and connect your publishing channels.</p>
        <a href="/agency/no-cappn" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#d2b477] px-7 py-3 text-xs font-semibold text-[#17130d]">Begin onboarding <ArrowRight size={14}/></a>
      </section>
      <footer className="border-t border-white/10 px-5 py-7 text-center text-[10px] text-white/35">ResoFit · No Cappn</footer>
    </main>
  );
}
