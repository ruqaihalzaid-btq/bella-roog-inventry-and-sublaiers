"use client";

import { useState } from "react";
import { UNITS, checkType, type Unit } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Dialog, Icon } from "./ui";

/** Metres, yards or spools. */
export function UnitPick({ value, onChange }: { value: Unit; onChange: (u: Unit) => void }) {
  return (
    <div role="group" aria-label="Stock counted in">
      <span className="label">Stock counted in</span>
      <div className="seg three">
        {UNITS.map((u) => (
          <button key={u.id} type="button" aria-pressed={value === u.id} onClick={() => onChange(u.id)}>{u.name}</button>
        ))}
      </div>
    </div>
  );
}

/** The admin's list of fabric types: add one, or delete one that no fabric uses. */
export function TypesDialog({ onClose, notify, onAdded }: { onClose: () => void; notify: (m: string) => void; onAdded?: (name: string) => void }) {
  const { all, d } = useStore();
  const [name, setName] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState("");
  const err = checkType(name, all.types);
  return (
    <Dialog title="Fabric types" onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (err) return;
          d({ type: "addType", name: name.trim(), nameAr: nameAr.trim() });
          onAdded?.(name.trim());
          notify(`${name.trim()} added to fabric types`);
          setName(""); setNameAr(""); setTried(false);
        }}
      >
        <div className="grid2">
          <label><span className="label">New type (English)</span><input className="fld" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} placeholder="Organza" maxLength={30} /></label>
          <label><span className="label">Arabic (optional)</span><input className="fld" dir="rtl" lang="ar" value={nameAr} onChange={(e) => setNameAr(e.target.value)} placeholder="أورجانزا" maxLength={30} /></label>
        </div>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <button className="btn"><Icon name="plus" size={16} /> Create type</button>
      </form>
      <ul className="types">
        {all.types.map((t) => {
          const used = all.fabrics.filter((f) => f.type === t.name).length;
          return (
            <li key={t.name}>
              <span><b>{t.name}</b> {t.nameAr && <span lang="ar">{t.nameAr}</span>}</span>
              {used > 0 ? (
                <span className="meta">Used by {used === 1 ? "1 fabric" : `${used} fabrics`}</span>
              ) : (
                <button
                  type="button"
                  className={sure === t.name ? "btn red sm" : "btn ghost sm"}
                  aria-label={sure === t.name ? `Tap again to delete ${t.name}` : `Delete ${t.name}`}
                  onClick={() => {
                    if (sure !== t.name) return setSure(t.name);
                    d({ type: "deleteType", name: t.name });
                    notify(`${t.name} deleted from fabric types`);
                    setSure("");
                  }}
                >
                  <Icon name="trash" size={15} /> {sure === t.name ? "Tap again" : "Delete"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="hint">A type that fabrics use can't be deleted (both branches count). Change those fabrics to another type first.</p>
      <button type="button" className="btn ghost" onClick={onClose}>Close</button>
    </Dialog>
  );
}
