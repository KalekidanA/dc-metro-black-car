"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { tenant } from "@/config/tenant";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { assetPath } from "@/lib/asset";
import { Banner, btnPrimary, btnGhost, input, label } from "./ui";

export type DriverCtx = { supabase: SupabaseClient | null; session: Session | null; driverName: string; online: boolean };
type Tab = "trips" | "inspector" | "earnings";

type AuthState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "not_driver"; email: string }
  | { kind: "ready"; session: Session; driverName: string }
  | { kind: "offline" };

const TABS: { key: Tab; href: string; text: string }[] = [
  { key: "trips", href: "/driver", text: "Trips" },
  { key: "inspector", href: "/driver/inspector", text: "Inspector" },
  { key: "earnings", href: "/driver/earnings", text: "Earnings" },
];

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * Sign-in gate + header for /driver pages. Only users listed in the
 * `drivers` table get in (row-level security enforces the same on the data).
 * With `allowOffline`, the page still renders (with supabase = null) when the
 * phone is offline so the inspector can show its saved copy.
 */
export function DriverShell({
  tab,
  allowOffline = false,
  children,
}: {
  tab: Tab;
  allowOffline?: boolean;
  children: (ctx: DriverCtx) => ReactNode;
}) {
  const online = useOnline();
  const [auth, setAuth] = useState<AuthState>({ kind: "loading" });

  // Offline support: cache the driver pages and app files (public/driver-sw.js).
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(assetPath("/driver-sw.js"), { scope: assetPath("/driver/") }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getSupabase();
    let cancelled = false;

    async function resolve(session: Session | null) {
      if (cancelled) return;
      if (!session) {
        setAuth(navigator.onLine ? { kind: "signed_out" } : { kind: "offline" });
        return;
      }
      const { data, error } = await supabase.from("drivers").select("name").eq("user_id", session.user.id).maybeSingle();
      if (cancelled) return;
      if (error && !navigator.onLine) setAuth({ kind: "offline" });
      else if (!data) setAuth({ kind: "not_driver", email: session.user.email ?? "" });
      else setAuth({ kind: "ready", session, driverName: data.name });
    }

    supabase.auth
      .getSession()
      .then(({ data }) => resolve(data.session))
      .catch(() => setAuth({ kind: "offline" }));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer: Supabase recommends not awaiting other calls inside this callback.
      setTimeout(() => resolve(session), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const header = (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-black text-ivory print:hidden">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <div className="leading-tight">
          <p className="font-display text-base font-semibold">{tenant.businessName}</p>
          <p className="text-[10px] uppercase tracking-[0.2em] text-gold">Driver</p>
        </div>
        {auth.kind === "ready" && (
          <button
            type="button"
            onClick={() => getSupabase().auth.signOut()}
            className="rounded-md border border-white/20 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ivory/80"
          >
            Sign out
          </button>
        )}
      </div>
      {(auth.kind === "ready" || auth.kind === "offline") && (
        <nav className="mx-auto grid max-w-3xl grid-cols-3 border-t border-white/10" aria-label="Driver">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.key === tab ? "page" : undefined}
              className={`py-3 text-center text-xs font-semibold uppercase tracking-wide ${
                t.key === tab ? "bg-gold text-black" : "text-ivory/70"
              }`}
            >
              {t.text}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );

  let body: ReactNode;
  if (!supabaseConfigured) {
    body = (
      <Banner tone="warn">
        Driver tools aren&apos;t connected yet. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> as GitHub Actions secrets and redeploy (see docs/DRIVER_SETUP.md).
      </Banner>
    );
  } else if (auth.kind === "loading") {
    body = <p className="text-sm text-black/60">Loading…</p>;
  } else if (auth.kind === "signed_out") {
    body = <SignIn />;
  } else if (auth.kind === "not_driver") {
    body = (
      <div className="space-y-4">
        <Banner tone="error">
          {auth.email} is signed in but isn&apos;t set up as a driver. Add this account to the <code>drivers</code> table
          (docs/DRIVER_SETUP.md).
        </Banner>
        <button type="button" className={btnGhost} onClick={() => getSupabase().auth.signOut()}>
          Sign out
        </button>
      </div>
    );
  } else if (auth.kind === "offline") {
    body = allowOffline ? (
      children({ supabase: null, session: null, driverName: "", online: false })
    ) : (
      <Banner tone="warn">You&apos;re offline. The Inspector tab still shows the last saved trips.</Banner>
    );
  } else {
    body = children({ supabase: getSupabase(), session: auth.session, driverName: auth.driverName, online });
  }

  return (
    <div className="min-h-screen bg-ivory">
      {header}
      {!online && auth.kind === "ready" && (
        <div className="bg-gold px-4 py-1.5 text-center text-xs font-semibold text-black print:hidden">
          Offline — changes can&apos;t be saved until you reconnect.
        </div>
      )}
      <div className="mx-auto max-w-3xl px-4 py-5 pb-24">{body}</div>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "ok"; text: string } | null>(null);

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { error } = await getSupabase().auth.signInWithOtp({
      email: email.trim(),
      // Only existing accounts can sign in — no public sign-ups.
      options: { shouldCreateUser: false, emailRedirectTo: window.location.href.split("#")[0] },
    });
    setBusy(false);
    if (error) setMsg({ tone: "error", text: error.message });
    else {
      setStep("code");
      setMsg({ tone: "ok", text: "Check your email: enter the code, or tap the sign-in link on this phone." });
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { error } = await getSupabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setMsg({ tone: "error", text: error.message });
  }

  return (
    <div className="mx-auto max-w-sm space-y-5 pt-6">
      <h1 className="font-display text-2xl font-semibold">Driver sign-in</h1>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      {step === "email" ? (
        <form onSubmit={sendCode} className="space-y-4">
          <div>
            <label htmlFor="driver-email" className={label}>
              Email
            </label>
            <input
              id="driver-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`mt-1 ${input}`}
            />
          </div>
          <button type="submit" disabled={busy || !email} className={`${btnPrimary} w-full`}>
            {busy ? "Sending…" : "Email me a sign-in code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-4">
          <div>
            <label htmlFor="driver-code" className={label}>
              Code from the email
            </label>
            <input
              id="driver-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`mt-1 ${input} tracking-[0.3em]`}
            />
          </div>
          <button type="submit" disabled={busy || code.trim().length < 6} className={`${btnPrimary} w-full`}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button type="button" className={`${btnGhost} w-full`} onClick={() => setStep("email")}>
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}
