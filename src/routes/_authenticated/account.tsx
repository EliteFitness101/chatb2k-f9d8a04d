import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({ meta: [{ title: "Account & Email Settings — No Cappn" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const nextEmail = email.trim().toLowerCase();
    if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (nextEmail === (user?.email ?? "").toLowerCase()) {
      setError("That is already the email address on this account.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser(
        { email: nextEmail },
        { emailRedirectTo: window.location.origin + "/account" },
      );
      if (updateError) throw updateError;
      setNotice("Email change requested. Follow the confirmation instructions sent by your email provider. Your account and agency access remain attached to the same user identity.");
      setEmail("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Email change could not be requested. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fff8f5] px-4 py-10 text-[#211a18] sm:px-6">
      <section className="mx-auto max-w-xl rounded-3xl border border-[#e8d7d0] bg-white p-6 shadow-xl sm:p-9">
        <Link to="/agency/no-cappn/workspace" className="text-xs font-semibold text-[#986b60] hover:underline">← Back to No Cappn workspace</Link>
        <p className="mt-8 text-[10px] uppercase tracking-[.28em] text-[#a56e5d]">Secure account settings</p>
        <h1 className="mt-2 text-3xl font-semibold">Login email</h1>
        <p className="mt-3 text-sm leading-6 text-[#665653]">Your login email can change without creating a new account. Your user identity, agency membership, applicant records and conversation history remain linked to the same account.</p>
        <div className="mt-7 rounded-2xl bg-[#fbf3ef] p-4">
          <p className="text-[10px] uppercase tracking-wider text-[#8c716a]">Current login email</p>
          <p className="mt-1 break-all text-sm font-semibold">{user?.email ?? "Loading account…"}</p>
        </div>
        <form onSubmit={requestEmailChange} className="mt-6 space-y-3">
          <label htmlFor="new-account-email" className="block text-xs font-semibold">New personal or work email</label>
          <input id="new-account-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" className="w-full rounded-xl border border-[#dfcbc3] bg-white px-4 py-3 text-sm outline-none focus:border-[#b98776]" />
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          {notice && <p role="status" className="rounded-xl bg-[#eff8f0] p-3 text-xs leading-5 text-[#315c3a]">{notice}</p>}
          <button type="submit" disabled={busy || !user} className="w-full rounded-full bg-[#b77e6b] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Requesting…" : "Request verified email change"}</button>
        </form>
        <p className="mt-5 text-xs leading-5 text-[#806f6a]">For security, the new address must be confirmed before it becomes your login email. Do not share passwords or confirmation links. ResoFit CEO oversight uses a separate account and is not transferred by changing your email.</p>
      </section>
    </main>
  );
}
