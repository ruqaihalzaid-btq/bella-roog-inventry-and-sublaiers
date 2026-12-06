"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useStore } from "@/lib/store";
import { LOGO } from "./ui";
import { normalPhone, phoneLogin } from "@/lib/phone";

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
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const digits = normalPhone(phone);
    if (!digits) return setMsg({ ok: false, text: "Enter a mobile number, for example 5123 4567 or +965 5123 4567." });
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: phoneLogin(digits), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: phoneLogin(digits),
          password,
          options: { data: { name: name.trim(), phone: digits } },
        });
        if (error) throw error;
        if (!data.session) throw new Error("email not confirmed");
      }
    } catch (err) {
      setMsg({ ok: false, text: nice(err instanceof Error ? err.message : "Something went wrong") });
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, [string, string]> = {
    in: ["Sign in", "تسجيل الدخول"],
    up: ["Create account", "إنشاء حساب"],
    forgot: ["Forgot password", "نسيت كلمة المرور"],
  };
  const go = (m: Mode) => { setMode(m); setMsg(null); };

  return (
    <Frame>
      <div>
        <h1 className="auth-h">{titles[mode][0]}</h1>
        <div className="ar">{titles[mode][1]}</div>
      </div>
      {mode === "forgot" ? (
        <>
          <p style={{ margin: 0 }}>Ask the admin to set a new password for you on the Team page. Then sign in with it.</p>
          <p className="ar" dir="rtl" style={{ margin: 0 }}>اطلب من المسؤول تعيين كلمة مرور جديدة لك من صفحة الفريق، ثم سجّل الدخول بها.</p>
        </>
      ) : (
        <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
          {mode === "up" && (
            <label>
              <span className="label">Your name · الاسم</span>
              <input className="fld" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={60} />
            </label>
          )}
          <label>
            <span className="label">Mobile number · رقم الهاتف</span>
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
          <label>
            <span className="label">Password · كلمة المرور{mode === "up" ? " (at least 8 characters)" : ""}</span>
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
          <button className="btn" style={{ minHeight: 50 }} disabled={busy}>
            {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
          </button>
          {msg && (
            <div className={msg.ok ? "note" : "err"} role={msg.ok ? "status" : "alert"}>
              {msg.text}
            </div>
          )}
        </form>
      )}
      <div className="auth-links">
        {mode !== "in" && <button type="button" onClick={() => go("in")}>Back to sign in</button>}
        {mode === "in" && <button type="button" onClick={() => go("up")}>New here? Create an account</button>}
        {mode === "in" && <button type="button" onClick={() => go("forgot")}>Forgot password?</button>}
      </div>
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
      <p className="ar" dir="rtl" style={{ margin: 0 }}>حسابك جاهز. بانتظار موافقة المسؤول.</p>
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
