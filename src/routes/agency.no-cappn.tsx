import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle, Sparkles, ArrowUpRight, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage = { role: "assistant" | "applicant"; content: string };
type Session = { applicantId: string; token: string; name: string };

export const Route = createFileRoute("/agency/no-cappn")({
  head: () => ({
    meta: [
      { title: "No Cappn | Creator Growth, Media & Agency Services" },
      { name: "description", content: "Talk with No Cappn ChatB2K about creator growth, media services, campaigns, agency solutions, sales and support." },
      { name: "theme-color", content: "#fff7f3" },
      { property: "og:title", content: "No Cappn — Creator Growth Studio" },
      { property: "og:site_name", content: "No Cappn" },
      { property: "og:url", content: "https://chatb2k.resofit.fit/agency/no-cappn" },
    ],
  }),
  component: NoCappnPublic,
});

function NoCappnPublic() {
  const [session, setSession] = useState<Session | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consentStore, setConsentStore] = useState(false);
  const [consentAI, setConsentAI] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [followupDue, setFollowupDue] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("no-cappn-concierge-session");
      if (saved) {
        const parsed = JSON.parse(saved) as Session;
        if (parsed.applicantId && parsed.token && parsed.name) setSession(parsed);
      }
    } catch { localStorage.removeItem("no-cappn-concierge-session"); }
  }, []);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void supabase.functions.invoke("chatb2k-orchestrator", {
      body: { action: "no_cappn_history", applicant_id: session.applicantId, applicant_token: session.token },
    }).then(({ data, error }) => {
      if (!active || error || !data?.ok || !Array.isArray(data.messages)) return;
      setMessages(data.messages as ChatMessage[]);
      setFollowupDue(typeof data.next_followup_at === "string" ? data.next_followup_at : null);
    });
    return () => { active = false; };
  }, [session?.applicantId, session?.token]);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("chatb2k-orchestrator", {
        body: { action: "no_cappn_start", display_name: name, email, phone, consent_to_store: consentStore, consent_to_ai: consentAI },
      });
      if (invokeError || !data?.ok) throw new Error(data?.message || data?.error || invokeError?.message || "Could not start onboarding.");
      const next = { applicantId: data.applicant.id, token: data.applicant_token, name: data.applicant.name };
      localStorage.setItem("no-cappn-concierge-session", JSON.stringify(next));
      setSession(next);
      setMessages([{ role: "assistant", content: data.reply }]);
      setFollowupDue(typeof data.next_followup_at === "string" ? data.next_followup_at : null);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start onboarding."); }
    finally { setBusy(false); }
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    if (!session || !message || busy) return;
    setBusy(true); setError(""); setDraft("");
    setMessages((current) => [...current, { role: "applicant", content: message }]);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("chatb2k-orchestrator", {
        body: { action: "no_cappn_message", applicant_id: session.applicantId, applicant_token: session.token, message },
      });
      if (invokeError || !data?.ok) throw new Error(data?.message || data?.error || invokeError?.message || "Message could not be sent.");
      setMessages((current) => [...current, { role: "assistant", content: data.reply }]);
      setFollowupDue(typeof data.next_followup_at === "string" ? data.next_followup_at : null);
    } catch (e) { setError(e instanceof Error ? e.message : "Message could not be sent."); }
    finally { setBusy(false); }
  }

  function reset() {
    localStorage.removeItem("no-cappn-concierge-session");
    setSession(null); setMessages([]); setDraft(""); setError(""); setFollowupDue(null);
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_85%_0%,rgba(220,180,164,.25),transparent_38%),linear-gradient(180deg,#fffdfb,#fff7f3_58%,#ffffff)] text-[#352925]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <a href="#top" className="text-sm font-extrabold tracking-[.22em]">NO CAPPN</a>
        <div className="flex items-center gap-3">
          <a href="/login?signup=1&redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="inline-flex min-h-10 items-center justify-center rounded-full bg-[linear-gradient(120deg,#d9b39e,#b8796f)] px-4 py-2 text-xs font-bold text-white">Agency Owner Registration</a>
          <span className="hidden rounded-full border border-[#d9b7a8] bg-white/80 px-4 py-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[#875f53] sm:inline-flex">Creator Growth Studio</span>
        </div>
      </header>
      <section id="top" className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1.02fr_.98fr] lg:items-center lg:py-16">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-[#e5c9bd] bg-white/80 px-4 py-2 text-[11px] font-bold uppercase tracking-[.15em] text-[#8c6155]"><Sparkles size={14}/> Creator growth · Media · Campaigns · Agency services</p>
          <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">Build your creator business. Grow your reach. Move forward.</h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[#76645e]">Explore creator growth, BIGO Live opportunities, media production, campaign services and agency solutions. ChatB2K can help you evaluate services, prepare a brief, discuss the right next step, and connect with support.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#concierge" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[linear-gradient(120deg,#d9b39e,#b8796f)] px-6 text-sm font-bold text-white shadow-lg shadow-[#bd8b7b]/20">Talk to No Cappn <ArrowUpRight size={16}/></a>
            <a href="/login?signup=1&redirect=%2Fagency%2Fno-cappn%2Fworkspace" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#d7b6a8] bg-white px-6 text-sm font-semibold text-[#765449]">Create Agency Owner account <ArrowUpRight size={15}/></a>
            <a href="https://slink.bigovideo.tv/YZXtkE?new_source=5" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#d7b6a8] bg-white px-6 text-sm font-semibold text-[#765449]">Official BIGO invite <ArrowUpRight size={15}/></a>
          </div>
          <div className="mt-8 flex items-start gap-3 text-sm leading-6 text-[#806e67]"><ShieldCheck className="mt-0.5 shrink-0 text-[#a66e61]" size={18}/><p>No income or recruitment outcome is guaranteed. BIGO account acceptance and host verification must be confirmed through BIGO or an authorized operator.</p></div>
        </div>

        <section id="concierge" className="overflow-hidden rounded-[2rem] border border-[#e4c9bd] bg-white shadow-[0_28px_90px_rgba(106,68,55,.13)]">
          <div className="bg-[linear-gradient(120deg,#fff0e8,#e9c6b7_55%,#c58d7f)] px-6 py-6 sm:px-7">
            <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-white/75 text-[#87584d]"><MessageCircle size={21}/></span><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#81594e]">Powered by ChatB2K</p><h2 className="text-xl font-semibold text-[#382923]">No Cappn Growth Partner</h2></div></div>
            <p className="mt-3 text-sm leading-6 text-[#674d44]">A commercial AI partner for creators, brands, agencies and clients — from discovery and service selection to sales enquiries, campaign briefs and customer support.</p>
          </div>
          <div className="space-y-5 p-5 sm:p-7">
            {!session ? (
              <form onSubmit={start} className="space-y-4">
                <div><label className="mb-1.5 block text-xs font-semibold">Your name</label><input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="How should we address you?" className="h-12 w-full rounded-xl border border-[#eadbd4] bg-[#fffdfc] px-4 text-sm outline-none focus:border-[#c58d7f]"/></div>
                <div className="grid gap-3 sm:grid-cols-2"><div><label className="mb-1.5 block text-xs font-semibold">Email (optional)</label><input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="h-12 w-full rounded-xl border border-[#eadbd4] bg-[#fffdfc] px-4 text-sm outline-none focus:border-[#c58d7f]"/></div><div><label className="mb-1.5 block text-xs font-semibold">Phone (optional)</label><input maxLength={32} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Include country code" className="h-12 w-full rounded-xl border border-[#eadbd4] bg-[#fffdfc] px-4 text-sm outline-none focus:border-[#c58d7f]"/></div></div>
                <label className="flex items-start gap-3 text-xs leading-5 text-[#76645e]"><input type="checkbox" checked={consentStore} onChange={e=>setConsentStore(e.target.checked)} className="mt-1 accent-[#b8796f]"/><span>I agree that No Cappn may store the details I submit to manage this onboarding enquiry.</span></label>
                <label className="flex items-start gap-3 text-xs leading-5 text-[#76645e]"><input type="checkbox" checked={consentAI} onChange={e=>setConsentAI(e.target.checked)} className="mt-1 accent-[#b8796f]"/><span>I agree to use of the ChatB2K AI concierge to respond to my onboarding questions. I can stop at any time.</span></label>
                <button disabled={busy || !consentStore || !consentAI} className="min-h-12 w-full rounded-full bg-[linear-gradient(120deg,#d9b39e,#b8796f)] px-6 text-sm font-bold text-white disabled:opacity-50">{busy ? "Starting…" : "Start private conversation"}</button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#8b6256]">Chat with No Cappn · {session.name}</p><button type="button" onClick={reset} className="text-xs text-[#98796e] underline">End session</button></div>
                {followupDue && Date.parse(followupDue) <= Date.now() ? <p className="rounded-xl border border-[#e8d1c7] bg-[#fff7f2] px-4 py-3 text-xs leading-5 text-[#765449]">Welcome back. Your No Cappn enquiry is still open — ChatB2K has saved the conversation, so you can continue where you left off.</p> : null}
                <div className="max-h-[360px] space-y-3 overflow-y-auto rounded-2xl bg-[#fff9f6] p-3">
                  {messages.map((m,i)=><div key={i} className={m.role==="applicant"?"ml-8 rounded-2xl rounded-br-md bg-[#ead1c5] px-4 py-3 text-sm text-[#49352f]":"mr-6 rounded-2xl rounded-bl-md border border-[#edddd5] bg-white px-4 py-3 text-sm leading-6 text-[#51413b]"}>{m.content}</div>)}
                  {busy && <p className="text-xs text-[#98796e]">ChatB2K is responding…</p>}
                </div>
                <form onSubmit={send} className="flex gap-2"><input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2000} placeholder="Ask about growth, services, campaigns or support…" className="h-12 min-w-0 flex-1 rounded-full border border-[#eadbd4] bg-white px-4 text-sm outline-none focus:border-[#c58d7f]"/><button disabled={busy || !draft.trim()} className="h-12 rounded-full bg-[#765449] px-5 text-sm font-semibold text-white disabled:opacity-50">Send</button></form>
              </div>
            )}
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</p>}
            <p className="text-[10px] leading-4 text-[#9a8982]">Your details and conversation are stored for this No Cappn enquiry only. External messages, payments and publishing are not triggered by this chat unless an authorized integration confirms the action.</p>
          </div>
        </section>
      </section>
      <a
        href="#concierge"
        aria-label="Open the No Cappn ChatB2K concierge"
        title="Chat with No Cappn"
        className="fixed bottom-5 right-5 z-50 inline-flex min-h-14 items-center gap-3 rounded-full border border-white/70 bg-[linear-gradient(120deg,#d9b39e,#b8796f)] px-5 py-3 text-sm font-bold text-white shadow-[0_12px_36px_rgba(117,75,62,.32)] transition duration-300 hover:-translate-y-1 hover:scale-105 hover:shadow-[0_18px_44px_rgba(117,75,62,.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9d6a5d] motion-safe:animate-bounce"
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/20"><MessageCircle size={19}/></span>
        <span className="leading-tight">ChatB2K <span className="block text-[10px] font-medium tracking-wide text-white/85">No Cappn concierge</span></span>
      </a>
      <footer className="border-t border-[#f0e0d9] px-5 py-7 text-center text-[10px] tracking-[.12em] text-[#a28d85]">NO CAPPN · CREATOR GROWTH STUDIO</footer>
    </main>
  );
}
