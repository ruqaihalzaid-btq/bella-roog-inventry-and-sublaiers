"use client";

import { useState } from "react";
import { newRecoveryCode } from "@/lib/recovery";
import { useStore } from "@/lib/store";
import { Dialog, Icon } from "./ui";

const stay = () => {}; // the code is shown once, so the window only closes with its button

/** Shows a new recovery code once, until the person says they saved it. */
export function RecoveryNotice() {
  const { auth } = useStore();
  const [copied, setCopied] = useState(false);
  if (!auth.recoveryCode) return null;
  return (
    <Dialog title="Save your recovery code" onClose={stay}>
      <p style={{ margin: 0 }}>If you forget your password, this code lets you set a new one yourself. Write it down or take a screenshot. It is shown only now.</p>
      <p className="ar" dir="rtl" lang="ar" style={{ margin: 0 }}>إذا نسيتِ كلمة المرور، يتيح لك هذا الرمز تعيين كلمة جديدة بنفسك. اكتبيه أو التقطي صورة للشاشة، فلن يظهر مرة أخرى.</p>
      <div className="recovery" dir="ltr">{auth.recoveryCode}</div>
      <p className="hint" style={{ margin: 0 }}>Keep it private: anyone with this code and your mobile number can open your account. · لا تشاركيه مع أحد.</p>
      <div className="row2">
        <button
          type="button"
          className="btn ghost"
          onClick={() => navigator.clipboard?.writeText(auth.recoveryCode).then(() => setCopied(true)).catch(() => {})}
        >
          {copied ? "Copied · تم النسخ" : "Copy · نسخ"}
        </button>
        <button type="button" className="btn" onClick={() => { setCopied(false); auth.setRecoveryCode(""); }}>I saved it · حفظته</button>
      </div>
    </Dialog>
  );
}

/** For someone signed in: get a new code (the old one stops working). Asks for the password again. */
export function RecoveryButton() {
  const { auth } = useStore();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setPassword(""); setErr(""); };
  return (
    <>
      <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>Recovery code</button>
      {open && (
        <Dialog title="New recovery code" onClose={close}>
          <form
            style={{ display: "grid", gap: 12 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setErr("");
              try {
                const code = await newRecoveryCode(password);
                close();
                auth.setRecoveryCode(code);
              } catch (x) {
                setErr(x instanceof Error ? x.message : "Something went wrong");
              } finally {
                setBusy(false);
              }
            }}
          >
            <p style={{ margin: 0 }}>Use it if you ever forget your password. If you have an old code, it stops working.</p>
            <label>
              <span className="label">Your password · كلمة المرور</span>
              <input className="fld" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            {err && <div className="err" role="alert">{err}</div>}
            <div className="row2">
              <button type="button" className="btn ghost" onClick={close}>Cancel</button>
              <button className="btn" disabled={busy}><Icon name="check" size={16} /> Get code</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
