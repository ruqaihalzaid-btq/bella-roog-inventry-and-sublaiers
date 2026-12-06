"use client";

import { useEffect, useState } from "react";
import { PEOPLE, PERMISSIONS, fmtQty, fmtWhen } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon, Swatch } from "./ui";

export default function Team({ notify }: { notify: (m: string) => void }) {
  const { s, d } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [sure, setSure] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const fromUsers = s.entries.filter((e) => e.by !== "admin");
  const waiting = fromUsers.filter((e) => e.status === "waiting");
  const reviewed = fromUsers.filter((e) => e.status !== "waiting").slice(0, 6);
  const lastSeen = (id: string) => {
    const e = s.entries.find((x) => x.by === id);
    return e ? `Last entry ${fmtWhen(e.at, now).toLowerCase()}` : "No entries yet";
  };

  const EntryRow = ({ id }: { id: string }) => {
    const e = s.entries.find((x) => x.id === id)!;
    const f = s.fabrics.find((x) => x.id === e.fabricId);
    const who = PEOPLE.find((p) => p.id === e.by);
    return (
      <div className="list-row">
        <Swatch hex={f?.hex ?? "#ccc"} small />
        <div className="what">
          <b>
            {f ? `${f.name} · ${f.colour}` : "Removed fabric"} — {fmtQty(e.qty)} {f?.unit ?? "m"}
          </b>
          <span>
            {who?.name} · {fmtWhen(e.at, now)}
            {e.note ? ` · ${e.note}` : ""}
          </span>
        </div>
        <span className={e.kind === "received" ? "pill dark" : "pill"}>{e.kind === "used" ? "Used" : "Received"}</span>
        {e.status === "waiting" ? (
          <div className="acts">
            <button className="btn ghost sm" onClick={() => { d({ type: "review", id: e.id, ok: false }); notify("Entry rejected"); }}>
              Reject
            </button>
            <button className="btn sm" disabled={!f} onClick={() => { d({ type: "review", id: e.id, ok: true }); notify("Approved, stock updated"); }}>
              Approve
            </button>
          </div>
        ) : (
          <span className={`pill ${e.status === "rejected" ? "rejected" : ""}`}>{e.status === "approved" ? "Approved" : "Rejected"}</span>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">Admin settings</div>
          <h1>Team &amp; access</h1>
          <div className="ar">الفريق والصلاحيات</div>
        </div>
        <button className="btn" onClick={() => notify("Invites need a sign-in system. This demo has fixed seats.")}>
          <Icon name="plus" size={18} /> Invite user
        </button>
      </header>

      <section className="panel" aria-label="Entries to review">
        <div className="panel-h">
          <h2 className="sec">Entries to check</h2>
          <span className="eyebrow">{waiting.length ? `${waiting.length} waiting` : "All checked"}</span>
        </div>
        {waiting.length ? waiting.map((e) => <EntryRow key={e.id} id={e.id} />) : <div className="empty">Nothing waiting. New entries from input users show up here.</div>}
        {reviewed.length > 0 && (
          <>
            <div className="panel-h" style={{ borderTop: "1px solid var(--line)" }}>
              <span className="eyebrow">Recently checked</span>
            </div>
            {reviewed.map((e) => <EntryRow key={e.id} id={e.id} />)}
          </>
        )}
      </section>

      <section className="people" aria-label="People">
        {PEOPLE.map((p, i) => (
          <article key={p.id} className={p.role === "admin" ? "person admin" : "person"}>
            <div className="top">
              <span className="av">{p.role === "admin" ? "A" : i}</span>
              <div>
                <b>{p.name}</b>
                <div className="meta">{p.contact}</div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="pill">{p.role === "admin" ? "Admin" : "Input only"}</span>
              <span className="meta">{p.role === "admin" ? "Owner" : lastSeen(p.id)}</span>
            </div>
            <div className="meta">
              {p.role === "admin" ? "Full access: stock, costs, suppliers, orders and team." : "Records fabric used and received, and sees stock left."}
            </div>
          </article>
        ))}
      </section>

      <section className="panel" aria-label="What each role can do">
        <div className="panel-h">
          <h2 className="sec">What each role can do</h2>
        </div>
        <table className="perm">
          <thead>
            <tr>
              <th>Action</th>
              <th className="c">Admin</th>
              <th className="c">Input user</th>
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map(([label, a, u]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="c"><span className={a ? "yes" : "no"}>{a ? "Yes" : "No"}</span></td>
                <td className="c"><span className={u ? "yes" : "no"}>{u ? "Yes" : "No"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div>
        <button
          className={sure ? "btn red sm" : "btn ghost sm"}
          onClick={() => {
            if (!sure) return setSure(true);
            d({ type: "reset" });
            setSure(false);
            notify("Sample data restored");
          }}
        >
          {sure ? "Tap again to reset all stock and entries" : "Reset sample data"}
        </button>
      </div>
    </>
  );
}
