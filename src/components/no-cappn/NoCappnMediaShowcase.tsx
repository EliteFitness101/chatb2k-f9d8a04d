import { useEffect, useRef, useState } from "react";

const NO_CAPPN_MEDIA = [
  {
    title: "The No Cappn Experience",
    eyebrow: "Brand film",
    copy: "LIVE. CONNECT. GET NOTICED.",
    src: "https://ab2ttlkn9no0tuoa.public.blob.vercel-storage.com/elite/hero/No_Cappn_brand_reveal_video_639cf68f.mp4",
  },
  {
    title: "Your Moment Starts Here",
    eyebrow: "Creator spotlight",
    copy: "YOUR VOICE DESERVES AN AUDIENCE.",
    src: "https://ab2ttlkn9no0tuoa.public.blob.vercel-storage.com/elite/hero/Creator_preparing_for_profession%E2%80%A6_704187c3.mp4",
  },
  {
    title: "New Hosts. New Energy.",
    eyebrow: "Host recruitment",
    copy: "BRING YOUR TALENT. STEP INTO THE SPOTLIGHT.",
    src: "https://ab2ttlkn9no0tuoa.public.blob.vercel-storage.com/elite/hero/Creators_preparing_for_host_recr%E2%80%A6_b3e32d85.mp4",
  },
  {
    title: "A Community That Connects",
    eyebrow: "Live community",
    copy: "CONNECT. ENGAGE. GO LIVE.",
    src: "https://ab2ttlkn9no0tuoa.public.blob.vercel-storage.com/elite/hero/Hosts_interacting_in_live_community_fd320eea.mp4",
  },
  {
    title: "Your Live Session Invitation",
    eyebrow: "Session invitation",
    copy: "YOU'RE INVITED TO THE NO CAPPN EXPERIENCE.",
    src: "https://ab2ttlkn9no0tuoa.public.blob.vercel-storage.com/elite/hero/Live_session_invitation_animation_e438b3b5.mp4",
  },
] as const;

export function NoCappnMediaShowcase({ publicView = false }: { publicView?: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    const videos = videoRefs.current.filter((video): video is HTMLVideoElement => Boolean(video));
    if (!track || !videos.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const video = entry.target as HTMLVideoElement;
          const index = Number(video.dataset.mediaIndex);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            setActiveIndex(index);
            void video.play().catch(() => undefined);
          } else {
            video.pause();
          }
        });
      },
      { root: track, threshold: [0, 0.55, 0.8] },
    );

    videos.forEach((video) => observer.observe(video));
    return () => {
      observer.disconnect();
      videos.forEach((video) => video.pause());
    };
  }, []);

  useEffect(() => {
    videoRefs.current.forEach((video, index) => {
      if (!video) return;
      video.volume = 0.33;
      video.muted = !soundEnabled || index !== activeIndex;
    });
  }, [activeIndex, soundEnabled]);

  function toggleSound() {
    const video = videoRefs.current[activeIndex];
    if (!video) return;
    if (soundEnabled) {
      video.muted = true;
      setSoundEnabled(false);
      return;
    }
    video.volume = 0.33;
    video.muted = false;
    setSoundEnabled(true);
    void video.play().catch(() => undefined);
  }

  function moveCarousel(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth * 0.82, behavior: "smooth" });
  }

  return (
    <section
      id="no-cappn-media"
      aria-labelledby="no-cappn-media-title"
      className="relative overflow-hidden rounded-[2rem] border border-gold/25 bg-[radial-gradient(ellipse_at_80%_0%,rgba(205,166,93,0.15),transparent_42%),linear-gradient(145deg,rgba(18,18,20,0.98),rgba(5,5,7,0.98))] p-5 shadow-[0_24px_75px_rgba(0,0,0,0.32)] sm:p-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-gold">No Cappn · Live sessions</p>
          <h2 id="no-cappn-media-title" className="mt-3 font-display text-3xl text-gold-gradient sm:text-4xl">
            The spotlight is yours.
          </h2>
          <p className="mt-3 text-sm leading-6 text-white/60">
            Discover the No Cappn live experience and invite new creators to explore host opportunities.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => moveCarousel(-1)} aria-label="Previous No Cappn video" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:border-gold/50 hover:text-gold">←</button>
          <button type="button" onClick={() => moveCarousel(1)} aria-label="Next No Cappn video" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:border-gold/50 hover:text-gold">→</button>
          <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} className="rounded-full border border-gold/35 bg-gold/10 px-4 py-2.5 text-[11px] font-semibold text-gold transition hover:bg-gold/20">
            {soundEnabled ? "Mute audio" : "Enable sound · 33%"}
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 [scrollbar-width:thin] [scrollbar-color:rgba(212,175,55,.4)_transparent]"
        aria-label="No Cappn promotional video carousel"
      >
        {NO_CAPPN_MEDIA.map((item, index) => (
          <article key={item.src} className="w-[82%] min-w-[82%] snap-center overflow-hidden rounded-[1.5rem] border border-gold/20 bg-black/65 shadow-[0_18px_45px_rgba(0,0,0,0.38)] sm:w-[46%] sm:min-w-[46%] lg:w-[31%] lg:min-w-[31%]">
            <div className="relative aspect-[9/14] overflow-hidden bg-[radial-gradient(ellipse_at_50%_20%,rgba(205,166,93,.22),transparent_50%),#080808]">
              <video
                ref={(node) => { videoRefs.current[index] = node; }}
                data-media-index={index}
                src={item.src}
                autoPlay
                muted
                loop
                playsInline
                preload={index === 0 ? "auto" : "metadata"}
                onTimeUpdate={(event) => {
                  const video = event.currentTarget;
                  if (video.currentTime >= 10) {
                    video.currentTime = 0;
                    if (!video.paused) void video.play().catch(() => undefined);
                  }
                }}
                className="absolute inset-0 h-full w-full object-cover"
                aria-label={item.title}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/20" />
              <span className="absolute left-4 top-4 rounded-full border border-gold/35 bg-black/65 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-gold backdrop-blur">{item.eyebrow}</span>
              <div className="absolute inset-x-4 bottom-5">
                <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-gold/90">{String(index + 1).padStart(2, "0")} / 05</p>
                <h3 className="mt-2 font-display text-2xl leading-tight text-white">{item.title}</h3>
                <p className="mt-2 text-[10px] font-semibold leading-5 tracking-[0.12em] text-white/75">{item.copy}</p>
              </div>
            </div>
            {publicView && (
              <a href="https://t.me/ChatB2K_bot" target="_blank" rel="noreferrer" aria-label={`Discuss ${item.title} with No Cappn`} className="flex min-h-11 items-center justify-between border-t border-white/10 px-4 text-[10px] font-semibold uppercase tracking-[.16em] text-[#e2c990] transition hover:bg-white/[.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#e2c990]">
                Discuss this feature <span aria-hidden="true">↗</span>
              </a>
            )}
          </article>
        ))}
      </div>

      <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-gold/20 bg-black/35 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-gold">New host invitations</p>
          <p className="mt-2 text-sm font-semibold text-white">Bring your personality. Build your live presence.</p>
          <p className="mt-1 text-xs leading-5 text-white/50">Explore creator recruitment, campaign planning and live-session opportunities with No Cappn.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {publicView ? (
            <>
              <a href="https://t.me/ChatB2K_bot" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-full bg-gold px-5 py-2.5 text-xs font-semibold text-black transition hover:brightness-110">Talk to No Cappn ↗</a>
              <a href="#services" className="inline-flex items-center justify-center rounded-full border border-white/20 px-5 py-2.5 text-xs font-medium text-white/75 transition hover:border-gold/40 hover:text-gold">Explore services</a>
            </>
          ) : (
            <>
              <a href="#campaign-builder" className="inline-flex items-center justify-center rounded-full bg-gold px-5 py-2.5 text-xs font-semibold text-black transition hover:brightness-110">Explore host campaigns ↗</a>
              <a href="#campaigns" className="inline-flex items-center justify-center rounded-full border border-white/20 px-5 py-2.5 text-xs font-medium text-white/75 transition hover:border-gold/40 hover:text-gold">Session invitations</a>
            </>
          )}
        </div>
      </div>
      <p className="mt-3 text-[10px] leading-5 text-white/35">
        Promotional media only. This carousel is not a live broadcast or a published event schedule. Actual host invitations and session details are managed separately.
      </p>
    </section>
  );
}
