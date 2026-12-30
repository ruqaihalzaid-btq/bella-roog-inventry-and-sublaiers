"use client";

import { useEffect, useState } from "react";
import { backupFiles, photoName, zip } from "@/lib/backup";
import { dayName, saveFile } from "@/lib/csv";
import { BRANCHES, type Branch } from "@/lib/data";
import { allTables, photoFile } from "@/lib/remote";
import { Icon } from "./ui";
import { useT } from "@/lib/i18n";

const KEY = "bella-roog-last-backup";
const DAY = 86_400_000;

/** One tap saves everything, photos too, in one file. For a sub-admin (`branch`) the database gives only what they may see. */
export default function Backup({ notify, branch }: { notify: (m: string) => void; branch: Branch | null }) {
  const tr = useT();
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
      setStep(tr("Collecting your data…"));
      const now = new Date();
      const tables = await allTables();
      const files = backupFiles(tables, now, branch ? BRANCHES[branch].name : "");
      const paths = tables.fabrics.map((f) => String(f.photo ?? "")).filter(Boolean);
      const missing: string[] = [];
      for (const [i, p] of paths.entries()) {
        setStep(tr("Saving photo {0} of {1}…", i + 1, paths.length));
        const data = await photoFile(p);
        if (data) files.push({ name: photoName(p), data });
        else missing.push(p);
      }
      const name = `bella-roog-backup-${branch ? `${BRANCHES[branch].name.toLowerCase()}-` : ""}${dayName(now)}.zip`;
      saveFile(name, zip(files, now));
      setDone(tr("{0}: fabrics {1} · suppliers {2} · sales {3} · photos {4}", name, tables.fabrics.length, tables.suppliers.length, tables.sales.length, paths.length - missing.length));
      if (missing.length) {
        setErr(tr("{0} of {1} photos could not be saved. Everything else is in the file. Try again for the photos.", missing.length, paths.length));
        return;
      }
      try { localStorage.setItem(KEY, String(now.getTime())); } catch {}
      setLast(now.getTime());
      notify(tr("Backup made. Check that it's in your downloads"));
    } catch (e) {
      const m = e instanceof Error ? e.message : tr("Something went wrong");
      setErr(tr("No backup was made: {0}", tr(/load failed|failed to fetch|network/i.test(m) ? tr("no internet connection. Try again.") : m)));
    } finally {
      setStep("");
    }
  };

  const days = last ? Math.floor((Date.now() - last) / DAY) : -1;
  const due = days < 0 || days >= 7;
  return (
    <section className="panel" aria-label={tr("Backup")} style={{ padding: 18, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 className="sec">{tr("Backup")}</h2>
        <span className={due ? "pill low" : "pill"}>{days < 0 ? tr("Not done on this device yet") : days === 0 ? tr("Done today") : tr("{0} days ago", days)}</span>
      </div>
      <p style={{ margin: 0 }}>{branch
        ? tr("Saves the {0} branch in one file: fabrics, photos, sale prices, orders, entries and staff, and all suppliers. Supplier prices and other people's sales are only in the admin's backup.", tr.branch(branch))
        : tr("Saves both branches in one file: fabrics, photos, suppliers, prices, sales, orders, entries and team. Do it once a week.")}</p>
      <button type="button" className="btn" disabled={!!step} onClick={run}>
        <Icon name="export" size={18} /> {step || tr("Back up everything")}
      </button>
      {done && <div className="note" role="status" style={{ overflowWrap: "anywhere" }}>{done}</div>}
      {err && <div className="err" role="alert">{err}</div>}
      <p className="hint" style={{ margin: 0 }}>{branch ? tr("Keep the file private: it has supplier contacts and phone numbers. Passwords are not in it.") : tr("Keep the file private: it has supplier prices and phone numbers. Passwords are not in it.")}</p>
    </section>
  );
}
