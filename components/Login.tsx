"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useStore } from "@/lib/store";
import { LOGO } from "./ui";

type Mode = "in" | "up" | "forgot";

const here = () => window.location.href.split("#")[0];

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="brand" style={{ display: "flex" }}>
          <img src={LOGO} alt="Bella Roog — reflect who you are" width={120} height={120} />
          <span>بيلا روج بوتيك</span>
        </div>
        {children}
      </div>
    </main>
  );
}

export function Login() {
  const [mode, setMode] = useState<Mode>("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { name: name.trim() }, emailRedirectTo: here() },
        });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: "Account created. Check your email for the confirmation link, then sign in." });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: here() });
        if (error) throw error;
        setMsg({ ok: true, text: "If that email has an account, a reset link is on its way." });
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, [string, string]> = {
    in: ["Sign in", "تسجيل الدخول"],
    up: ["Create account", "إنشاء حساب"],
    forgot: ["Reset password", "إعادة تعيين كلمة المرور"],
  };

  return (
    <Frame>
      <div>
        <h1 className="auth-h">{titles[mode][0]}</h1>
        <div className="ar">{titles[mode][1]}</div>
      </div>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        {mode === "up" && (
          <label>
            <span className="label">Your name</span>
            <input className="fld" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={60} />
          </label>
        )}
        <label>
          <span className="label">Email</span>
          <input className="fld" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        {mode !== "forgot" && (
          <label>
            <span className="label">Password{mode === "up" ? " (at least 8 characters)" : ""}</span>
            <input
              className="fld"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "up" ? "new-password" : "current-password"}
              minLength={mode === "up" ? 8 : undefined}
              required
            />
          </label>
        )}
        <button className="btn" style={{ minHeight: 50 }} disabled={busy}>
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send reset link"}
        </button>
        {msg && (
          <div className={msg.ok ? "note" : "err"} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </div>
        )}
      </form>
      <div className="auth-links">
        {mode !== "in" && <button type="button" onClick={() => { setMode("in"); setMsg(null); }}>Back to sign in</button>}
        {mode === "in" && <button type="button" onClick={() => { setMode("up"); setMsg(null); }}>New here? Create an account</button>}
        {mode === "in" && <button type="button" onClick={() => { setMode("forgot"); setMsg(null); }}>Forgot password?</button>}
      </div>
    </Frame>
  );
}

export function NewPassword() {
  const { auth } = useStore();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Frame>
      <h1 className="auth-h">Choose a new password</h1>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!supabase) return;
          setBusy(true);
          const { error } = await supabase.auth.updateUser({ password });
          setBusy(false);
          if (error) return setErr(error.message);
          auth.doneRecovering();
        }}
      >
        <label>
          <span className="label">New password (at least 8 characters)</span>
          <input className="fld" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        <button className="btn" style={{ minHeight: 50 }} disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        {err && <div className="err" role="alert">{err}</div>}
      </form>
    </Frame>
  );
}

export function Waiting({ name }: { name: string }) {
  const { auth } = useStore();
  return (
    <Frame>
      <h1 className="auth-h">Hello, {name}</h1>
      <p style={{ margin: 0, color: "var(--muted)" }}>
        Your account is ready. The admin needs to give you access before you can record fabric. This page updates by itself once they do.
      </p>
      <p className="ar" style={{ margin: 0 }}>حسابك جاهز. بانتظار موافقة المسؤول.</p>
      <button className="btn ghost" onClick={auth.signOut}>Sign out</button>
    </Frame>
  );
}

export function Loading() {
  return (
    <Frame>
      <p style={{ margin: 0, textAlign: "center", color: "var(--muted)" }}>Loading…</p>
    </Frame>
  );
}
