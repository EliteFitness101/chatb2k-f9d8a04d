import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SiteShell } from "@/components/site/SiteShell";
import { SectionHeading } from "@/components/site/SectionHeading";

export const Route = createFileRoute("/login")({
  validateSearch: (s) => z.object({ redirect: z.string().optional(), signup: z.union([z.literal("1"), z.literal(1)]).optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Secure Account Access" },
      { name: "description", content: "Sign in or create an account to continue to your requested workspace." },
      { property: "og:title", content: "Secure Account Access" },
      { property: "og:description", content: "Secure sign-in and client onboarding for your requested workspace." },
      { property: "og:site_name", content: "No Cappn" },
      { name: "application-name", content: "No Cappn" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { redirect: rawRedirect, signup: signupIntent } = Route.useSearch();
  const redirect = rawRedirect && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : "/dashboard";
  const isNoCappn = redirect.startsWith("/agency/no-cappn") || redirect.startsWith("/admin/no-cappn") || redirect.startsWith("/demo/no-cappn");
  const isEnterprise = !isNoCappn && (redirect === "/admin" || redirect.startsWith("/admin/"));
  const product = isNoCappn
    ? { eyebrow: "No Cappn · Agency Access", signin: "Sign in to your agency workspace.", signup: "Create your No Cappn Agency Owner account.", description: "Create your No Cappn account and verify your email. Agency Owner access is provisioned after email verification. Account registration does not start the seven-day trial or charge your card.", reset: "Reset your No Cappn account password.", home: "Return to No Cappn" }
    : isEnterprise
      ? { eyebrow: "ResoFlex Enterprise", signin: "Operator sign in.", signup: "Request operator access.", description: "Secure access for authorized ResoFlex Enterprise operators.", reset: "Reset your ResoFlex operator password.", home: "Return to ResoFlex" }
      : { eyebrow: "ResoFit Membership", signin: "Welcome back.", signup: "Join the Sanctuary.", description: "Track XP, log weight, climb the leaderboard.", reset: "Reset your ResoFit account password.", home: "Back home" };
  const navigate = useNavigate();
  const { user } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "recover" | "update">(signupIntent === "1" || signupIntent === 1 ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNoCappn) return;
    const title = mode === "signup" ? "No Cappn — Agency Owner Registration" : "No Cappn — Agency Access";
    const description = mode === "signup"
      ? "Create a No Cappn Agency Owner account. Email verification is required. Registration does not start the seven-day trial."
      : "Secure sign-in for the No Cappn agency workspace.";
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:site_name"]')?.setAttribute("content", "No Cappn");
  }, [isNoCappn, mode]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("update");
        setPassword("");
        setConfirmPassword("");
        setErr(null);
        setNotice(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user && mode !== "update") navigate({ to: redirect });
  }, [user, mode, navigate, redirect]);

  function changeMode(next: typeof mode) {
    setMode(next);
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setErr(null);
    setNotice(null);
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setNotice(null);
    if ((mode === "signup" || mode === "update") && password.length < 8) {
      setErr("Use a password with at least 8 characters.");
      return;
    }
    if ((mode === "signup" || mode === "update") && password !== confirmPassword) {
      setErr("Passwords do not match. Check both fields and try again.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "recover") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/login?redirect=" + encodeURIComponent(redirect),
        });
        if (error) throw error;
        setNotice("If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder.");
      } else if (mode === "update") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setNotice("Password updated successfully.");
        setPassword("");
        setConfirmPassword("");
        setMode("signin");
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + redirect,
            data: { full_name: name },
          },
        });
        if (error) throw error;
        setNotice(isNoCappn
          ? "Account registration received. Check your inbox and verify your email. Registration does not start your seven-day trial or charge your card."
          : "Account request received. Check your email to confirm your account.");
        setPassword("");
        setConfirmPassword("");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setErr(null);
    setNotice(null);
    setBusy(true);
    try {
      // Keep production OAuth callbacks on ChatB2K's canonical domain. The
      // Vercel alias remains supported for direct visitors without sending
      // the OAuth provider through the retired Lovable auth gateway.
      const authOrigin =
        window.location.hostname === "chatb2k.vercel.app"
          ? "https://chatb2k.resofit.fit"
          : window.location.origin;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authOrigin + redirect,
        },
      });
      if (error) throw error;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Google sign-in failed. Please try again.");
      setBusy(false);
    }
  }

  const needsPassword = mode !== "recover";
  const needsConfirmation = mode === "signup" || mode === "update";
  const passwordLabel = mode === "update" ? "New password" : "Password";
  const title = mode === "recover" ? "Reset your password" : mode === "update" ? "Choose a new password" : mode === "signin" ? product.signin : product.signup;
  const description = mode === "recover" ? product.reset : mode === "update" ? "Set and confirm a new password for your account." : product.description;

  const formSection = (
      <section className="mx-auto max-w-md px-4 sm:px-6 pt-12 pb-20">
        <SectionHeading eyebrow={product.eyebrow} title={title} sub={description} />
        <div className="mt-8 glass rounded-md p-6 space-y-4">
          {mode === "signin" && !isNoCappn && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={busy}
                className="w-full px-4 py-3 rounded-sm border border-[var(--glass-border)] hover:bg-white/5 text-sm font-medium disabled:opacity-60"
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
                autoComplete="name"
                aria-label="Full name"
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
                autoComplete="email"
                aria-label="Email address"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 text-sm"
              />
            )}
            {needsPassword && (
              <div className="space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={needsConfirmation ? 8 : 6}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    aria-label={passwordLabel}
                    placeholder={mode === "signin" ? "Password" : "New password (at least 8 characters)"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 pr-12 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 px-4 text-muted-foreground hover:text-gold"
                  >
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                {needsConfirmation && (
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    aria-label="Confirm password"
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[var(--ink)] border border-[var(--glass-border)] rounded-sm px-4 py-3 text-sm"
                  />
                )}
                {needsConfirmation && <p className="text-xs text-muted-foreground">Use at least 8 characters and confirm the password before continuing.</p>}
              </div>
            )}
            {err && <div role="alert" aria-live="assertive" className="text-xs text-destructive">{err}</div>}
            {notice && <div role="status" aria-live="polite" className="text-xs text-muted-foreground">{notice}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-3 rounded-sm bg-gold-gradient text-[var(--ink)] font-semibold text-sm disabled:opacity-60"
            >
              {busy ? "Please wait…" : mode === "recover" ? "Send reset link" : mode === "update" ? "Update password" : mode === "signin" ? "Sign in" : isNoCappn ? "Create Agency Owner account" : isEnterprise ? "Request operator account" : "Create account"}
            </button>
          </form>
          {mode === "signin" && (
            <button type="button" onClick={() => changeMode("recover")} className="w-full text-xs text-muted-foreground hover:text-gold">
              Forgot password?
            </button>
          )}
          {(mode === "recover" || mode === "update") && (
            <button type="button" onClick={() => changeMode("signin")} className="w-full text-xs text-muted-foreground hover:text-gold">
              Back to sign in
            </button>
          )}
          {(mode === "signin" || mode === "signup") && (
            <button
              type="button"
              onClick={() => changeMode(mode === "signin" ? "signup" : "signin")}
              className="w-full text-xs text-muted-foreground hover:text-gold"
            >
              {mode === "signin"
                ? (isNoCappn ? "New to No Cappn? Create an Agency Owner account" : isEnterprise ? "Need operator access? Request an account" : "Need an account? Create one")
                : "Already registered? Sign in"}
            </button>
          )}
        </div>
        <div className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/" className="hover:text-gold">{product.home}</Link>
        </div>
      </section>
    );
    return isNoCappn ? (
      <main className="min-h-screen bg-[#080808] text-[#f4f0e7]">
        <header className="border-b border-white/10">
          <div className="mx-auto max-w-7xl px-5 py-5 flex items-center justify-between">
            <Link to="/" className="text-xs text-white/50 hover:text-white">No Cappn</Link>
            <div className="text-right">
              <div className="text-sm font-semibold tracking-[.22em]">NO CAPPN</div>
              <div className="text-[9px] tracking-[.32em] text-[#c9a76a]">AGENCY ACCESS</div>
            </div>
          </div>
        </header>
        {formSection}
      </main>
    ) : <SiteShell>{formSection}</SiteShell>;
}
