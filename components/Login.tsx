"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useStore } from "@/lib/store";
import { LOGO } from "./ui";
import { useT } from "@/lib/i18n";
import { normalPhone, phoneLogin } from "@/lib/phone";
import { weakPassword } from "@/lib/password";
import { firstRecoveryCode, resetWithCode } from "@/lib/recovery";

type Mode = "in" | "up" | "forgot";

const nice = (m: string) =>
  /invalid login credentials/i.test(m)
    ? "Wrong mobile number or password."
    : /already registered|already exists/i.test(m)
      ? "This mobile number already has an account. Sign in instead."
      : /email not confirmed/i.test(m)
        ? "Sign-in is not finished being set up: in Supabase, turn off \u201cConfirm email\u201d."
        : m;

function Frame({ children }: { children: React.ReactNode }) {
  const tr = useT();
  const { d } = useStore();
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="brand" style={{ display: "flex" }}>
          <img src={LOGO} alt="Bella Roog — reflect who you are" width={120} height={120} />
          <span>بيلا روج بوتيك</span>
        </div>
        {children}
        <button type="button" className="btn ghost sm" lang={tr.lang === "ar" ? "en" : "ar"} onClick={() => d({ type: "setLang", lang: tr.lang === "ar" ? "en" : "ar" })}>
          {tr.lang === "ar" ? "English" : "العربية"}
        </button>
      </div>
    </main>
  );
}

export function Login() {
  const tr = useT();
  const { auth } = useStore();
  const both = (en: string) => `${tr(en)} · ${tr.other(en)}`; // both languages, for someone who hasn't chosen yet
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<Mode>("in");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const digits = normalPhone(phone);
    if (!digits) return setMsg({ ok: false, text: tr("Enter a mobile number, for example 5123 4567 or +965 5123 4567.") });
    if (mode !== "in" && weakPassword(password, digits)) return setMsg({ ok: false, text: "That password is too easy to guess. Mix words and numbers, and don't use your mobile number." });
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: phoneLogin(digits), password });
        if (error) throw error;
        auth.setRecoveryCode(await firstRecoveryCode(password));
      } else if (mode === "forgot") {
        if (!(await resetWithCode(phoneLogin(digits), code, password))) {
          throw new Error("The mobile number and recovery code don't match. Check both and try again.");
        }
        const { error } = await supabase.auth.signInWithPassword({ email: phoneLogin(digits), password });
        if (error) throw error;
        auth.setRecoveryCode(await firstRecoveryCode(password)); // each code works once
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: phoneLogin(digits),
          password,
          options: { data: { name: name.trim(), phone: digits } },
        });
        if (error) throw error;
        if (!data.session) throw new Error("email not confirmed");
        auth.setRecoveryCode(await firstRecoveryCode(password));
      }
    } catch (err) {
      setMsg({ ok: false, text: nice(err instanceof Error ? err.message : tr("Something went wrong")) });
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, string> = { in: "Sign in", up: "Create account", forgot: "Forgot password" };
  const go = (m: Mode) => { setMode(m); setMsg(null); setPassword(""); setCode(""); };

  return (
    <Frame>
      <div>
        <h1 className="auth-h">{tr(titles[mode])}</h1>
        <div className="ar">{tr.other(titles[mode])}</div>
      </div>
      {mode === "forgot" && (
        <>
          <p style={{ margin: 0 }}>{tr("Set a new password with the recovery code you saved when you signed in.")}</p>
          <p className="ar" dir="auto" style={{ margin: 0 }}>{tr.other("Set a new password with the recovery code you saved when you signed in.")}</p>
        </>
      )}
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
          {mode === "up" && (
            <label>
              <span className="label">{both("Your name")}</span>
              <input className="fld" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={60} />
            </label>
          )}
          <label>
            <span className="label">{both("Mobile number")}</span>
            <input
              className="fld"
              type="tel"
              inputMode="tel"
              dir="ltr"
              placeholder="5123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoComplete="tel"
              required
            />
          </label>
          {mode === "forgot" && (
            <label>
              <span className="label">{both("Recovery code")}</span>
              <input className="fld" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} required />
            </label>
          )}
          <label>
            <span className="label">{both(mode === "forgot" ? "New password (at least 8 characters)" : mode === "up" ? "Password (at least 8 characters)" : "Password")}</span>
            <input
              className="fld"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              minLength={mode === "in" ? undefined : 8}
              required
            />
          </label>
          <button className="btn" style={{ minHeight: 50 }} disabled={busy}>
            {busy ? tr("Please wait…") : mode === "in" ? tr("Sign in") : mode === "forgot" ? tr("Set new password") : tr("Create account")}
          </button>
          {msg && (
            <div className={msg.ok ? "note" : "err"} role={msg.ok ? "status" : "alert"}>
              {tr(msg.text)}
            </div>
          )}
      </form>
      {mode === "forgot" && (
        <p className="hint" style={{ margin: 0 }}>{tr("No recovery code? Ask the admin to set a new password for you on the Team page.")}</p>
      )}
      <div className="auth-links">
        {mode !== "in" && <button type="button" onClick={() => go("in")}>{tr("Back to sign in")}</button>}
        {mode === "in" && <button type="button" onClick={() => go("up")}>{tr("New here? Create an account")}</button>}
        {mode === "in" && <button type="button" onClick={() => go("forgot")}>{tr("Forgot password?")}</button>}
      </div>
    </Frame>
  );
}

export function Waiting({ name, rejected }: { name: string; rejected?: boolean }) {
  const tr = useT();
  const { auth } = useStore();
  const text = rejected
    ? "The admin has not given this account access. If you think this is a mistake, speak to the admin."
    : "Your account is ready. The admin needs to give you access before you can record fabric. This page updates by itself once they do.";
  return (
    <Frame>
      <h1 className="auth-h">{tr("Hello, {0}", name)}</h1>
      <p style={{ margin: 0, color: "var(--muted)" }}>
        {tr(text)}
      </p>
      <p className="ar" dir="auto" style={{ margin: 0 }}>{tr.other(text)}</p>
      <button className="btn ghost" onClick={auth.signOut}>{tr("Sign out")}</button>
    </Frame>
  );
}

export function Loading() {
  const tr = useT();
  return (
    <Frame>
      <p style={{ margin: 0, textAlign: "center", color: "var(--muted)" }}>{tr("Loading…")}</p>
    </Frame>
  );
}
