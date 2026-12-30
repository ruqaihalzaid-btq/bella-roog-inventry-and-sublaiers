"use client";

import { useEffect, useState } from "react";
import { backupFiles, photoName, zip } from "@/lib/backup";
import { dayName, saveFile } from "@/lib/csv";
import { BRANCHES, type Branch } from "@/lib/data";
import { allTables, photoFile } from "@/lib/remote";
import { Icon } from "./ui";

const KEY = "bella-roog-last-backup";
const DAY = 86_400_000;

/** One tap saves everything, photos too, in one file. For a sub-admin (`branch`) the database gives only what they may see. */
export default function Backup({ notify, branch }: { notify: (m: string) => void; branch: Branch | null }) {
  const [last, setLast] = useState(0);
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => {
    try { setLast(Number(localStorage.getItem(KEY)) || 0); } catch {}
  }, []);

  const run = async () => {
    setErr("");
    setDone("");
    try {
      setStep("Collecting your data…");
      const now = new Date();
      const tables = await allTables();
      const files = backupFiles(tables, now, branch ? BRANCHES[branch].name : "");
      const paths = tables.fabrics.map((f) => String(f.photo ?? "")).filter(Boolean);
      const missing: string[] = [];
      for (const [i, p] of paths.entries()) {
        setStep(`Saving photo ${i + 1} of ${paths.length}…`);
        const data = await photoFile(p);
        if (data) files.push({ name: photoName(p), data });
        else missing.push(p);
      }
      const name = `bella-roog-backup-${branch ? `${BRANCHES[branch].name.toLowerCase()}-` : ""}${dayName(now)}.zip`;
      saveFile(name, zip(files, now));
      const count = `fabrics ${tables.fabrics.length} · suppliers ${tables.suppliers.length} · sales ${tables.sales.length} · photos ${paths.length - missing.length}`;
      setDone(`${name}: ${count}`);
      if (missing.length) {
        setErr(`${missing.length} of ${paths.length} photos could not be saved. Everything else is in the file. Try again for the photos.`);
        return;
      }
      try { localStorage.setItem(KEY, String(now.getTime())); } catch {}
      setLast(now.getTime());
      notify("Backup made. Check that it's in your downloads");
    } catch (e) {
      const m = e instanceof Error ? e.message : "Something went wrong";
      setErr(`No backup was made: ${/load failed|failed to fetch|network/i.test(m) ? "no internet connection. Try again." : m}`);
    } finally {
      setStep("");
    }
  };

  const days = last ? Math.floor((Date.now() - last) / DAY) : -1;
  const due = days < 0 || days >= 7;
  return (
    <section className="panel" aria-label="Backup" style={{ padding: 18, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 className="sec">Backup · نسخة احتياطية</h2>
        <span className={due ? "pill low" : "pill"}>{days < 0 ? "Not done on this device yet" : days === 0 ? "Done today" : `${days} day${days === 1 ? "" : "s"} ago`}</span>
      </div>
      <p style={{ margin: 0 }}>{branch
        ? `Saves the ${BRANCHES[branch].name} branch in one file: fabrics, photos, sale prices, orders, entries and staff, and all suppliers. Supplier prices and other people's sales are only in the admin's backup.`
        : "Saves both branches in one file: fabrics, photos, suppliers, prices, sales, orders, entries and team. Do it once a week."}</p>
      <button type="button" className="btn" disabled={!!step} onClick={run}>
        <Icon name="export" size={18} /> {step || "Back up everything"}
      </button>
      {done && <div className="note" role="status" style={{ overflowWrap: "anywhere" }}>{done}</div>}
      {err && <div className="err" role="alert">{err}</div>}
      <p className="hint" style={{ margin: 0 }}>Keep the file private: it has {branch ? "supplier contacts" : "supplier prices"} and phone numbers. Passwords are not in it.</p>
    </section>
  );
}
