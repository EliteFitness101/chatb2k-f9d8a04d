import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/hooks/use-auth";
import { SiteShell } from "@/components/site/SiteShell";
import { SectionHeading } from "@/components/site/SectionHeading";
import { pageMeta } from "@/lib/site-meta";

export const Route = createFileRoute("/login")({
  validateSearch: (s) => z.object({ redirect: z.string().optional() }).parse(s),
  head: () => ({ meta: pageMeta({ title: "Sign in", description: "Access your ResoFlex dashboard." }) }),
  component: LoginPage,
});

function LoginPage() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "recover" | "update">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("update");
        setErr(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user && mode !== "update") navigate({ to: redirect ?? "/dashboard" });
  }, [user, mode, navigate, redirect]);

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (mode === "recover") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/login",
        });
        if (error) throw error;
        setErr("If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder.");
      } else if (mode === "update") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setErr("Password updated. You can now continue to your dashboard.");
        setMode("signin");
        setPassword("");
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/dashboard",
            data: { full_name: name },
          },
        });
        if (error) throw error;
        setErr("Check your email to confirm your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Auth failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setErr(null);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + (redirect ?? "/dashboard"),
    });
    if (result.error) setErr(result.error.message ?? "Google sign-in failed");
  }

  const title = mode === "recover" ? "Reset your password" : mode === "update" ? "Choose a new password" : mode === "signin" ? "Welcome back." : "Join the Sanctuary.";
  const description = mode === "recover" ? "We'll email you a secure password-reset link." : mode === "update" ? "Set a new password for your ResoFit account." : "Track XP, log weight, climb the leaderboard.";

  return (
    <SiteShell>
      <section className="mx-auto max-w-md px-4 sm:px-6 pt-12 pb-20">
        <SectionHeading eyebrow="Membership" title={title} sub={description} />
        <div className="mt-8 glass rounded-md p-6 space-y-4">
          {mode === "signin" && (
            <>
              <button
                onClick={handleGoogle}
                className="w-full px-4 py-3 rounded-sm border border-[var(--glass-border)] hover:bg-white/5 text-sm font-medium"
              >
                Continue with Google
              </button>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-[var(--glass-border)]" />
                or
                <div className="h-px flex-1 bg-[var(--glass-border)]" />
              </div>
            </>
          )}
          <form onSubmit={handleEmail} className="space-y-3">
            {mode === "signup" && (
              <input
                type="text"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 text-sm"
              />
            )}
            {mode !== "update" && (
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 text-sm"
              />
            )}
            {mode !== "recover" && (
              <input
                type="password"
                required
                minLength={6}
                placeholder={mode === "update" ? "New password (at least 6 characters)" : "Password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 text-sm"
              />
            )}
            {err && <div role="status" className="text-xs text-destructive">{err}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-3 rounded-sm bg-gold-gradient text-[var(--ink)] font-semibold text-sm disabled:opacity-60"
            >
              {busy ? "…" : mode === "recover" ? "Send reset link" : mode === "update" ? "Update password" : mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>
          {mode === "signin" && (
            <button onClick={() => { setMode("recover"); setErr(null); }} className="w-full text-xs text-muted-foreground hover:text-gold">
              Forgot password?
            </button>
          )}
          {(mode === "recover" || mode === "update") && (
            <button onClick={() => { setMode("signin"); setErr(null); }} className="w-full text-xs text-muted-foreground hover:text-gold">
              Back to sign in
            </button>
          )}
          {(mode === "signin" || mode === "signup") && (
            <button
              onClick={() => { setMode((m) => (m === "signin" ? "signup" : "signin")); setErr(null); }}
              className="w-full text-xs text-muted-foreground hover:text-gold"
            >
              {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
            </button>
          )}
        </div>
        <div className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/" className="hover:text-gold">← Back home</Link>
        </div>
      </section>
    </SiteShell>
  );
}