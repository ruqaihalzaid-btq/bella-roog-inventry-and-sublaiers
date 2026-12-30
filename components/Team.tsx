"use client";

import { useEffect, useState } from "react";
import { BRANCHES, BRANCH_IDS, FIELD_LABELS, PERMISSIONS, fmtQty, fmtWhen, type FabricFields, type FabricRequest, type Person } from "@/lib/data";
import { useStore } from "@/lib/store";
import Backup from "./Backup";
import { remote } from "@/lib/remote";
import { Dialog, Icon, Swatch } from "./ui";

/** For the admin, and for a sub-admin (their branch: entries, staff passwords and backup). */
export default function Team({ notify, me }: { notify: (m: string) => void; me: Person }) {
  const isAdmin = me.role === "admin";
  const [changing, setChanging] = useState("");
  const { all: s, d, auth } = useStore();
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [sure, setSure] = useState(false);
  const [approving, setApproving] = useState<FabricRequest | null>(null);
  const [pwFor, setPwFor] = useState("");
  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const savePassword = async (id: string, name: string) => {
    if (pw.length < 8) return setPwErr("At least 8 characters");
    setPwBusy(true);
    try {
      await remote.setPassword(id, pw);
      setPwFor("");
      setPw("");
      setPwErr("");
      notify(`New password saved for ${name}. Tell them in person or by phone.`);
    } catch (e) {
      setPwErr(e instanceof Error ? e.message : "Could not save the password");
    } finally {
      setPwBusy(false);
    }
  };
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const admins = new Set(s.people.filter((p) => p.role === "admin").map((p) => p.id));
  // A sub-admin checks other people's entries only, and no suggestions.
  const fromUsers = s.entries.filter((e) => !admins.has(e.by) && (isAdmin || e.by !== me.id));
  const reqs = isAdmin ? s.requests.filter((r) => !admins.has(r.by)) : [];
  // Entries and fabric requests share one queue, oldest waiting first.
  type Item = { at: number; id: string; kind: "entry" | "request"; status: string };
  const items: Item[] = [
    ...fromUsers.map((e) => ({ at: e.at, id: e.id, kind: "entry" as const, status: e.status })),
    ...reqs.map((r) => ({ at: r.at, id: r.id, kind: "request" as const, status: r.status })),
  ];
  const waiting = items.filter((x) => x.status === "waiting").sort((a, b) => a.at - b.at);
  const reviewed = items.filter((x) => x.status !== "waiting").sort((a, b) => b.at - a.at).slice(0, 6);
  const lastSeen = (id: string) => {
    const at = Math.max(0, ...s.entries.filter((x) => x.by === id).map((x) => x.at), ...s.requests.filter((x) => x.by === id).map((x) => x.at));
    return at ? `Last entry ${fmtWhen(at, now).toLowerCase()}` : "No entries yet";
  };
  const newPeople = isAdmin ? s.people.filter((p) => p.role === "pending") : [];
  // People who can work here first; anyone without access last.
  const team = s.people.filter((p) => p.role !== "pending").sort((a, b) => Number(a.role === "rejected") - Number(b.role === "rejected"));
  const toCheck = newPeople.length + waiting.length;
  const branchPick = (p: Person) => (
    <div className="chips" role="group" aria-label={`Branch for ${p.name}`}>
      {BRANCH_IDS.map((b) => (
        <button
          key={b}
          className="chip"
          aria-pressed={p.branch === b}
          onClick={async () => {
            if (p.branch !== b && (await d({ type: "setPersonBranch", id: p.id, branch: b }))) notify(`${p.name} now works in ${BRANCHES[b].name}`);
          }}
        >
          {BRANCHES[b].flag} {BRANCHES[b].name}
        </button>
      ))}
    </div>
  );
  const personRow = (p: Person) => (
    <div className="list-row" key={p.id}>
      <span className="av small" aria-hidden="true">{(p.name[0] ?? "?").toUpperCase()}</span>
      <div className="what">
        <b>{p.name}</b>
        <span dir="ltr" style={{ textAlign: "start" }}>{p.contact || "No mobile number"}</span>
      </div>
      <span className="pill dark">New user</span>
      {branchPick(p)}
      <div className="acts">
        <button className="btn ghost sm" aria-label={`Reject ${p.name}`} onClick={async () => { if (await d({ type: "setRole", id: p.id, role: "rejected" })) notify(`${p.name} was rejected and can't see anything`); }}>
          Reject
        </button>
        <button className="btn sm" aria-label={`Approve ${p.name}`} onClick={async () => { if (await d({ type: "setRole", id: p.id, role: "input" })) notify(`${p.name} approved for ${BRANCHES[p.branch].name}`); }}>
          Approve
        </button>
      </div>
    </div>
  );
  const row = (it: Item) => (it.kind === "entry" ? entryRow(it.id) : requestRow(it.id));

  const show = (k: keyof FabricFields, v: unknown, unit: string) =>
    k === "qty" ? `${fmtQty(Number(v))} ${unit}` : k === "hex" ? String(v).toUpperCase() : String(v || "—");

  const requestRow = (id: string) => {
    const r = s.requests.find((x) => x.id === id)!;
    const f = r.fabricId ? s.fabrics.find((x) => x.id === r.fabricId) : undefined;
    const who = s.people.find((p) => p.id === r.by);
    const gone = r.kind === "edit" && !f;
    const unit = r.data.unit ?? f?.unit ?? "m";
    const changes = (Object.keys(r.data) as (keyof FabricFields)[]);
    return (
      <div className="list-row" key={id}>
        <Swatch hex={r.data.hex ?? f?.hex ?? "#ccc"} small />
        <div className="what">
          <b>
            {r.kind === "add"
              ? `New fabric: ${r.data.name} · ${r.data.colour} — ${fmtQty(r.data.qty ?? 0)} ${unit}`
              : gone
                ? "Change to a removed fabric"
                : `Change to ${f!.name} · ${f!.colour}`}
          </b>
          <span>
            {who ? `${BRANCHES[f?.branch ?? who.branch].flag} ` : ""}{who?.name} · {fmtWhen(r.at, now)}
            {r.kind === "add" && r.data.type ? ` · ${r.data.type}` : ""}
            {r.kind === "add" && (r.data.nameAr || r.data.colourAr) ? ` · ${r.data.nameAr ?? ""} ${r.data.colourAr ?? ""}` : ""}
          </span>
          {r.kind === "edit" && f && (
            <div className="diff">
              {changes.map((k) => (
                <span key={k}>
                  {FIELD_LABELS[k]}:{" "}
                  {r.status === "waiting" && (
                    <>
                      <s>{show(k, f[k], f.unit)}</s> →{" "}
                    </>
                  )}
                  <b>{show(k, r.data[k], unit)}</b>
                </span>
              ))}
            </div>
          )}
        </div>
        <span className="pill">{r.kind === "add" ? "New fabric" : "Change"}</span>
        {r.status === "waiting" ? (
          <div className="acts">
            <button className="btn ghost sm" onClick={async () => { if (await d({ type: "reviewRequest", id: r.id, ok: false })) notify("Request rejected"); }}>
              Reject
            </button>
            <button
              className="btn sm"
              disabled={gone}
              onClick={async () => {
                if (r.kind === "add") return setApproving(r);
                if (await d({ type: "reviewRequest", id: r.id, ok: true })) notify("Approved, fabric updated");
              }}
            >
              Approve
            </button>
          </div>
        ) : (
          <span className={`pill ${r.status === "rejected" ? "rejected" : ""}`}>{r.status === "approved" ? "Approved" : "Rejected"}</span>
        )}
      </div>
    );
  };

  const entryRow = (id: string) => {
    const e = s.entries.find((x) => x.id === id)!;
    const f = s.fabrics.find((x) => x.id === e.fabricId);
    const who = s.people.find((p) => p.id === e.by);
    return (
      <div className="list-row" key={id}>
        <Swatch hex={f?.hex ?? "#ccc"} small />
        <div className="what">
          <b>
            {f ? `${f.name} · ${f.colour}` : "Removed fabric"} — {fmtQty(e.qty)} {f?.unit ?? "m"}
          </b>
          <span>
            {f ? `${BRANCHES[f.branch].flag} ` : ""}{who?.name} · {fmtWhen(e.at, now)}
            {e.note ? ` · ${e.note}` : ""}
          </span>
        </div>
        <span className={e.kind === "received" ? "pill dark" : "pill"}>{e.kind === "used" ? "Used" : "Received"}</span>
        {e.status === "waiting" ? (
          <div className="acts">
            <button className="btn ghost sm" onClick={async () => { if (await d({ type: "review", id: e.id, ok: false })) notify("Entry rejected"); }}>
              Reject
            </button>
            <button className="btn sm" disabled={!f} onClick={async () => { if (await d({ type: "review", id: e.id, ok: true })) notify("Approved, stock updated"); }}>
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
          <div className="eyebrow">{isAdmin ? "Admin settings" : `Sub-admin · ${BRANCHES[me.branch].flag} ${BRANCHES[me.branch].name}`}</div>
          <h1>Team &amp; access</h1>
          <div className="ar">الفريق والصلاحيات</div>
        </div>
        {isAdmin && <button className="btn" onClick={() => (auth.shared ? setInviting(!inviting) : notify("In the demo the seats are fixed. Connect the shared database to invite people."))}>
          <Icon name="plus" size={18} /> Invite user
        </button>}
      </header>

      <section className="panel" aria-label="Waiting for your approval">
        <div className="panel-h">
          <h2 className="sec">Waiting for your approval</h2>
          <span className="eyebrow">{toCheck ? `${toCheck} waiting` : "All checked"}</span>
        </div>
        {newPeople.map(personRow)}
        {waiting.map(row)}
        {toCheck === 0 && (
          <div className="empty">{isAdmin ? "Nothing waiting. New users, and the entries, fabrics and changes your staff send, show up here to approve or reject." : "Nothing waiting. Fabric used and received by your branch's staff shows up here to approve or reject. The admin checks your own entries."}</div>
        )}
        {reviewed.length > 0 && (
          <>
            <div className="panel-h" style={{ borderTop: "1px solid var(--line)" }}>
              <span className="eyebrow">Recently checked</span>
            </div>
            {reviewed.map(row)}
          </>
        )}
      </section>

      {inviting && (
        <section className="panel" aria-label="Invite someone" style={{ padding: 18, display: "grid", gap: 10 }}>
          <h2 className="sec">Invite someone</h2>
          <p style={{ margin: 0 }}>
            Send them this link. They tap <b>Create an account</b> and sign up with their mobile number, then they show up under <b>Waiting for your approval</b>. Choose their branch and tap <b>Approve</b>.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <code style={{ background: "var(--bg)", padding: "10px 12px", borderRadius: 12, flex: "1 1 240px" }}>{typeof window === "undefined" ? "" : window.location.href.split("#")[0]}</code>
            <button
              className="btn ghost sm"
              onClick={() =>
                navigator.clipboard
                  .writeText(window.location.href.split("#")[0])
                  .then(() => notify("Link copied"))
                  .catch(() => notify("Copy the link above by hand"))
              }
            >
              Copy link
            </button>
          </div>
        </section>
      )}

      {auth.shared && <Backup notify={notify} branch={isAdmin ? null : me.branch} />}

      <section className="people" aria-label="People">
        {team.map((p, i) => (
          <article key={p.id} className={p.role === "admin" ? "person admin" : "person"}>
            <div className="top">
              <span className="av">{p.role === "admin" ? "A" : auth.shared ? (p.name[0] ?? "?").toUpperCase() : i}</span>
              <div>
                <b>{p.name}</b>
                <div className="meta">{p.contact}</div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className={p.role === "rejected" ? "pill rejected" : "pill"}>{p.role === "admin" ? "Admin" : p.role === "sub" ? "Sub-admin" : p.role === "input" ? "Input only" : "No access"}</span>
              <span className="meta">{p.role === "admin" ? "Owner" : lastSeen(p.id)}</span>
            </div>
            <div className="meta">
              {p.role === "admin"
                ? "Full access to both branches: stock, prices, sales, suppliers, orders and team."
                : p.role === "sub"
                  ? `Manages ${BRANCHES[p.branch].name}: everything an input user does, plus approving entries, suppliers, orders, reorder levels, photos, staff passwords and backup.`
                : p.role === "input"
                  ? `Works in ${BRANCHES[p.branch].name}: records sales in ${BRANCHES[p.branch].cur}, fabric used and received, suggests new fabrics and changes, and sees ${BRANCHES[p.branch].name} stock.`
                  : "Can't see or record anything until you give access."}
            </div>
            {isAdmin && p.role !== "admin" && branchPick(p)}
            {isAdmin && (p.role === "input" || p.role === "sub") && (
              <button
                className={changing === p.id ? "btn red sm" : "btn ghost sm"}
                onClick={async () => {
                  if (changing !== p.id) return setChanging(p.id);
                  setChanging("");
                  const role = p.role === "sub" ? "input" : "sub";
                  if (await d({ type: "setRole", id: p.id, role })) notify(role === "sub" ? `${p.name} is now sub-admin for ${BRANCHES[p.branch].name}` : `${p.name} is an input user again`);
                }}
              >
                {changing === p.id
                  ? p.role === "sub" ? "Tap again to change to input user" : `Tap again: sub-admin for ${BRANCHES[p.branch].name}`
                  : p.role === "sub" ? "Change to input user" : "Make sub-admin"}
              </button>
            )}
            {isAdmin && p.role === "rejected" && (
              <button className="btn sm" onClick={async () => { if (await d({ type: "setRole", id: p.id, role: "input" })) notify(`${p.name} can now record fabric`); }}>
                Give access
              </button>
            )}
            {auth.shared && isAdmin && (p.role === "input" || p.role === "sub") && (
              <button
                className={removing === p.id ? "btn red sm" : "btn ghost sm"}
                onClick={async () => {
                  if (removing !== p.id) return setRemoving(p.id);
                  setRemoving("");
                  if (await d({ type: "setRole", id: p.id, role: "rejected" })) notify(`${p.name} no longer has access`);
                }}
              >
                {removing === p.id ? "Tap again to remove access" : "Remove access"}
              </button>
            )}
            {auth.shared && (isAdmin ? p.role !== "admin" : p.role === "input") && pwFor !== p.id && (
              <button className="btn ghost sm" onClick={() => { setPwFor(p.id); setPw(""); setPwErr(""); }}>
                Set new password
              </button>
            )}
            {auth.shared && pwFor === p.id && (
              <form
                style={{ display: "grid", gap: 8 }}
                onSubmit={(e) => { e.preventDefault(); savePassword(p.id, p.name); }}
              >
                <label>
                  <span className="label">New password for {p.name} (at least 8 characters)</span>
                  <input className="fld" type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required />
                </label>
                {pwErr && <div className="err" role="alert">{pwErr}</div>}
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn sm" disabled={pwBusy}>{pwBusy ? "Saving…" : "Save password"}</button>
                  <button type="button" className="btn ghost sm" onClick={() => setPwFor("")}>Cancel</button>
                </div>
              </form>
            )}
          </article>
        ))}
      </section>

      <section className="panel" aria-label="What each role can do">
        <div className="panel-h">
          <h2 className="sec">What each role can do</h2>
          <span className="eyebrow">Sub-admins: in their own branch only</span>
        </div>
        <table className="perm">
          <thead>
            <tr>
              <th>Action</th>
              <th className="c">Admin</th>
              <th className="c">Sub-admin</th>
              <th className="c">Input user</th>
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map(([label, a, sa, u]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="c"><span className={a ? "yes" : "no"}>{a ? "Yes" : "No"}</span></td>
                <td className="c"><span className={sa ? "yes" : "no"}>{sa ? "Yes" : "No"}</span></td>
                <td className="c"><span className={u ? "yes" : "no"}>{u ? "Yes" : "No"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {!auth.shared && <div>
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
      </div>}
      {approving && (
        <ApproveNew
          r={approving}
          onClose={() => setApproving(null)}
          onApprove={(supplierId, reorder) => {
            d({ type: "reviewRequest", id: approving.id, ok: true, supplierId, reorder });
            notify(`${approving.data.colour} ${approving.data.name?.toLowerCase()} added to inventory`);
            setApproving(null);
          }}
        />
      )}
    </>
  );
}

function ApproveNew({ r, onClose, onApprove }: { r: FabricRequest; onClose: () => void; onApprove: (supplierId: string, reorder: number) => void }) {
  const { all } = useStore();
  const [supplierId, setSupplierId] = useState(all.suppliers[0]?.id ?? "");
  const [reorder, setReorder] = useState("10");
  const ok = Number(reorder) >= 0 && reorder.trim() !== "" && supplierId !== "";
  return (
    <Dialog title={`Add ${r.data.colour} ${r.data.name?.toLowerCase()}`} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onApprove(supplierId, Number(reorder));
        }}
      >
        <div role="group" aria-label="Supplier">
          <span className="label">Supplier</span>
          <div className="chips wrap">
            {all.suppliers.length === 0 && <span className="hint">Add a supplier on the Suppliers page first.</span>}
            {all.suppliers.map((x) => (
              <button key={x.id} type="button" className="chip" aria-pressed={supplierId === x.id} onClick={() => setSupplierId(x.id)}>
                {x.name}
              </button>
            ))}
          </div>
        </div>
        <label>
          <span className="label">Reorder when stock falls below ({r.data.unit ?? "m"})</span>
          <input className="fld" type="number" min="0" step="1" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} />
        </label>
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={!ok}>Approve and add</button>
        </div>
      </form>
    </Dialog>
  );
}
