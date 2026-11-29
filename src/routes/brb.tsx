import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

export const Route = createFileRoute("/brb")({ component: BRBLivePage });

type Level = "easy" | "standard" | "challenge";
const blocks = [
  { name: "Squats", easy: "Chair-assisted or shallow squats", standard: "Controlled bodyweight squats", challenge: "3-second tempo squats", seconds: 40 },
  { name: "Reverse lunge", easy: "Supported step-back taps", standard: "Alternating reverse lunges", challenge: "Reverse lunge with knee drive", seconds: 40 },
  { name: "Glute bridge", easy: "Basic glute bridge", standard: "Bridge with 2-second squeeze", challenge: "Alternating single-leg bridge", seconds: 40 },
  { name: "Push", easy: "Wall push-ups", standard: "Incline or floor push-ups", challenge: "Slow controlled push-ups", seconds: 40 },
  { name: "Bird dog", easy: "Reach one limb at a time", standard: "Opposite arm and leg reach", challenge: "Bird dog with 2-second hold", seconds: 40 },
  { name: "Quiet cardio", easy: "Gentle march", standard: "March with active arms", challenge: "Fast march with knee drive", seconds: 40 },
];
function BRBLivePage() {
  const [level, setLevel] = useState<Level>("standard");
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(600);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(false);
  const [votes, setVotes] = useState({ squat: 0, bridge: 0, plank: 0 });
  useEffect(() => {
    if (!running || remaining <= 0) return;
    const timer = window.setInterval(() => setRemaining((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [running, remaining]);
  useEffect(() => { if (remaining === 0) { setRunning(false); setDone(true); } }, [remaining]);
  const current = blocks[index % blocks.length];
  const movement = current[level];
  const clock = useMemo(() => `${Math.floor(remaining / 60).toString().padStart(2, "0")}:${(remaining % 60).toString().padStart(2, "0")}`, [remaining]);
  const advance = () => setIndex((v) => (v + 1) % blocks.length);
  const reset = () => { setRunning(false); setRemaining(600); setIndex(0); setDone(false); };
  return <main className="min-h-screen bg-[#090909] text-white px-4 py-10 sm:px-8">
    <div className="mx-auto max-w-3xl">
      <p className="text-xs tracking-[.35em] text-amber-300 uppercase">ResoFit · BRB Live</p>
      <h1 className="mt-3 text-4xl sm:text-6xl font-semibold">Be Right Back.<br/><span className="text-amber-300">Move With Me.</span></h1>
      <p className="mt-4 max-w-2xl text-white/65">A quiet, equipment-free movement break for the stream. Choose your level, move at your pace, then return to the conversation.</p>
      <section className="mt-8 rounded-3xl border border-white/10 bg-white/[.04] p-5 sm:p-7">
        <div className="text-xs tracking-widest text-amber-300">CHOOSE YOUR LEVEL</div>
        <div className="mt-3 grid grid-cols-3 gap-2">{(["easy","standard","challenge"] as Level[]).map((v) => <button key={v} onClick={() => setLevel(v)} className={`rounded-xl border px-2 py-3 text-sm capitalize ${level===v?"border-amber-300 bg-amber-300/15 text-amber-200":"border-white/15 text-white/70"}`}>{v}</button>)}</div>
        <div className="mt-8 flex items-center justify-between"><div><div className="text-xs text-white/50">CURRENT MOVEMENT</div><h2 className="mt-1 text-2xl font-semibold">{done ? "BRB Complete" : current.name}</h2></div><div className="font-mono text-4xl text-amber-300">{clock}</div></div>
        <p className="mt-3 text-lg text-white/80">{done ? "Take a breath. Welcome back to the stream." : movement}</p>
        <div className="mt-6 flex flex-wrap gap-3"><button onClick={() => setRunning((v)=>!v)} disabled={done} className="rounded-xl bg-amber-300 px-6 py-3 font-semibold text-black disabled:opacity-40">{running?"Pause session":"Start / Resume"}</button><button onClick={advance} className="rounded-xl border border-white/20 px-5 py-3">Next movement</button><button onClick={reset} className="rounded-xl border border-white/20 px-5 py-3">Reset</button></div>
      </section>
      <section className="mt-5 rounded-3xl border border-white/10 bg-white/[.03] p-5 sm:p-7">
        <div className="text-xs tracking-widest text-amber-300">CHAT VOTE · PICK THE BONUS</div>
        <p className="mt-2 text-white/60 text-sm">Vote for the movement the crew should do next.</p>
        <div className="mt-4 grid grid-cols-3 gap-2">{(["squat","bridge","plank"] as const).map((v)=><button key={v} onClick={()=>setVotes(s=>({...s,[v]:s[v]+1}))} className="rounded-xl border border-white/15 p-3 capitalize">{v}<span className="block mt-1 text-amber-300 text-xl">{votes[v]}</span></button>)}</div>
        <p className="mt-5 text-sm text-white/65">🔥 Drop a fire emoji if you’re still moving. Type DONE when you finish. Participation counts—not physical performance.</p>
      </section>
      <section className="mt-5 rounded-3xl border border-white/10 p-5 text-sm text-white/60"><strong className="text-white">Safety:</strong> Move at your own level. Switch levels, slow down or stop at any time. Keep the area clear and use only stable support. Stop if you feel pain, dizziness or anything unusual. No jumping or equipment required.</section>
      <p className="mt-6 text-center text-xs tracking-widest text-white/40">ANNOUNCE → CHOOSE → COUNTDOWN → MOVE → INTERACT → SCORE → RETURN</p>
    </div>
  </main>;
}
