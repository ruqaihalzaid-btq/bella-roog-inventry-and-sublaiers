"use client";

import { useState } from "react";
import { newRecoveryCode } from "@/lib/recovery";
import { useStore } from "@/lib/store";
import { Dialog, Icon } from "./ui";
import { useT } from "@/lib/i18n";

const stay = () => {}; // the code is shown once, so the window only closes with its button

/** Shows a new recovery code once, until the person says they saved it. */
export function RecoveryNotice() {
  const tr = useT();
  const { auth } = useStore();
  const [copied, setCopied] = useState(false);
  if (!auth.recoveryCode) return null;
  return (
    <Dialog title={tr("Save your recovery code")} onClose={stay}>
      <p style={{ margin: 0 }}>{tr("If you forget your password, this code lets you set a new one yourself. Write it down or take a screenshot. It is shown only now.")}</p>
      <p className="ar" dir="auto" style={{ margin: 0 }}>{tr.other("If you forget your password, this code lets you set a new one yourself. Write it down or take a screenshot. It is shown only now.")}</p>
      <div className="recovery" dir="ltr">{auth.recoveryCode}</div>
      <p className="hint" style={{ margin: 0 }}>{tr("Keep it private: anyone with this code and your mobile number can open your account.")}</p>
      <div className="row2">
        <button
          type="button"
          className="btn ghost"
          onClick={() => navigator.clipboard?.writeText(auth.recoveryCode).then(() => setCopied(true)).catch(() => {})}
        >
          {copied ? tr("Copied") : tr("Copy")}
        </button>
        <button type="button" className="btn" onClick={() => { setCopied(false); auth.setRecoveryCode(""); }}>{tr("I saved it")}</button>
      </div>
    </Dialog>
  );
}

/** For someone signed in: get a new code (the old one stops working). Asks for the password again. */
export function RecoveryButton() {
  const tr = useT();
  const { auth } = useStore();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setPassword(""); setErr(""); };
  return (
    <>
      <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>{tr("Recovery code")}</button>
      {open && (
        <Dialog title={tr("New recovery code")} onClose={close}>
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
                setErr(x instanceof Error ? x.message : tr("Something went wrong"));
              } finally {
                setBusy(false);
              }
            }}
          >
            <p style={{ margin: 0 }}>{tr("Use it if you ever forget your password. If you have an old code, it stops working.")}</p>
            <label>
              <span className="label">{tr("Your password")}</span>
              <input className="fld" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            {err && <div className="err" role="alert">{tr(err)}</div>}
            <div className="row2">
              <button type="button" className="btn ghost" onClick={close}>{tr("Cancel")}</button>
              <button className="btn" disabled={busy}><Icon name="check" size={16} /> {tr("Get code")}</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
