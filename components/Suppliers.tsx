"use client";

import { useRef, useState } from "react";
import { checkSupplier, fmtQty, statusOf, type Supplier, type SupplierFields } from "@/lib/data";
import { saveCsv, suppliersCsv } from "@/lib/csv";
import { fillForm, readCard } from "@/lib/photoText";
import { useStore } from "@/lib/store";
import { PhotoReader } from "./PhotoReader";
import { Dialog, Icon, Swatch } from "./ui";

export default function Suppliers({ notify }: { notify: (m: string) => void }) {
  const { s, d } = useStore();
  const [shown, setShown] = useState<string | null>(null);
  const [dlg, setDlg] = useState<"add" | Supplier | null>(null);

  // Fabrics under their reorder level with no open order yet.
  const needs = s.fabrics.filter((f) => f.qty < f.reorder && !s.orders.some((o) => o.fabricId === f.id && o.status === "open"));
  const [pickId, setPickId] = useState<string>("");
  const pick = needs.find((f) => f.id === pickId) ?? needs[0];
  const [qty, setQty] = useState("40");
  const sup = pick ? s.suppliers.find((x) => x.id === pick.supplierId) : undefined;

  const order = (fabricId: string, n: number) => {
    const f = s.fabrics.find((x) => x.id === fabricId);
    if (!f || !(n > 0)) return;
    d({ type: "createOrder", fabricId, qty: n });
    notify(`Order created: ${fmtQty(n)} ${f.unit} of ${f.colour} ${f.name.toLowerCase()}`);
  };

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">Workroom sourcing</div>
          <h1>Suppliers</h1>
          <div className="ar">الموردون</div>
        </div>
        <div className="acts">
          <button
            className="btn ghost"
            disabled={!s.suppliers.length}
            title="All suppliers and their contacts, for Excel or Google Sheets"
            onClick={() => notify(`Saved ${s.suppliers.length} suppliers: ${saveCsv("suppliers", suppliersCsv(s.suppliers))}`)}
          >
            <Icon name="export" size={18} /> Export file
          </button>
          <button className="btn" onClick={() => setDlg("add")}>
            <Icon name="plus" size={18} /> Add supplier
          </button>
        </div>
      </header>

      <div className="sup-grid">
        <section className="cards" aria-label="Suppliers">
          {s.suppliers.map((x) => {
            const fabrics = s.fabrics.filter((f) => f.supplierId === x.id);
            const open = s.orders.filter((o) => o.status === "open" && fabrics.some((f) => f.id === o.fabricId)).length;
            const lowOne = fabrics.find((f) => statusOf(f, s.orders) === "low" || statusOf(f, s.orders) === "out");
            return (
              <article className="card" key={x.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                  <div>
                    <h3>{x.name}</h3>
                    <div className="place">{x.place}</div>
                  </div>
                  {lowOne ? (
                    <span className="pill low">Needs reorder</span>
                  ) : open ? (
                    <span className="pill dark">{open} order open</span>
                  ) : (
                    <span className="pill">All stocked</span>
                  )}
                </div>
                <div className="tags">
                  {fabrics.map((f) => (
                    <span className="tag" key={f.id}>
                      <Swatch hex={f.hex} small />
                      {f.colour} {f.name.toLowerCase()}
                    </span>
                  ))}
                </div>
                <dl className="facts">
                  <div><dt>Lead time</dt><dd>{x.leadTime || "—"}</dd></div>
                  <div><dt>Min. order</dt><dd>{x.minOrder || "—"}</dd></div>
                </dl>
                {shown === x.id && (
                  <div className="contact">
                    {x.contact && <b>{x.contact}</b>}
                    {x.phone && <a href={`tel:${x.phone.replace(/[^+0-9]/g, "")}`} dir="ltr"><Icon name="phone" size={14} /> {x.phone}</a>}
                    {x.email && <a href={`mailto:${x.email}`}><Icon name="mail" size={14} /> {x.email}</a>}
                    {!x.contact && !x.phone && !x.email && <span>No contact saved yet.</span>}
                    <button className="btn ghost sm" onClick={() => setDlg(x)}>
                      <Icon name={x.phone || x.email ? "pen" : "camera"} size={15} /> {x.phone || x.email ? "Edit supplier" : "Add contact"}
                    </button>
                  </div>
                )}
                <div className="row2">
                  <button className="btn ghost sm" aria-expanded={shown === x.id} onClick={() => setShown(shown === x.id ? null : x.id)}>
                    <Icon name="phone" size={16} /> Contact
                  </button>
                  <button
                    className="btn sm"
                    disabled={!lowOne}
                    onClick={() => lowOne && order(lowOne.id, lowOne.reorder * 2)}
                    title={lowOne ? "" : "Nothing below reorder level"}
                  >
                    Reorder
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {pick ? (
          <aside className="alert" aria-label="Reorder needed">
            <span className="eyebrow" style={{ color: "#f4dede" }}>Needs reorder</span>
            <h2>
              {pick.colour} {pick.name.toLowerCase()} is running low
            </h2>
            <p>
              {fmtQty(pick.qty)} {pick.unit} left against a reorder level of {pick.reorder} {pick.unit}.
            </p>
            {needs.length > 1 && (
              <select value={pick.id} onChange={(e) => setPickId(e.target.value)} aria-label="Fabric to reorder">
                {needs.map((f) => (
                  <option key={f.id} value={f.id}>{f.colour} {f.name.toLowerCase()}</option>
                ))}
              </select>
            )}
            <div className="box">
              <div><span>Supplier</span><b>{sup?.name}</b></div>
              <div>
                <label htmlFor="po-qty">Quantity ({pick.unit})</label>
                <input id="po-qty" type="number" min="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div><span>Expected</span><b>{sup?.leadTime}</b></div>
              <div><span>Estimated cost</span><b>KWD [total]</b></div>
            </div>
            <button className="btn light" disabled={!(Number(qty) > 0)} onClick={() => order(pick.id, Number(qty))}>
              Create purchase order
            </button>
          </aside>
        ) : (
          <aside className="alert calm" aria-label="Reorders">
            <h2>Nothing to reorder</h2>
            <p>Every fabric is above its reorder level or already on order.</p>
            <a className="btn light" href="#orders">See orders</a>
          </aside>
        )}
      </div>
      {dlg && <SupplierForm key={dlg === "add" ? "add" : dlg.id} x={dlg === "add" ? null : dlg} onClose={() => setDlg(null)} notify={notify} />}
    </>
  );
}

const BLANK: SupplierFields = { name: "", place: "", leadTime: "", minOrder: "", contact: "", phone: "", email: "" };
// Sample values like "[City, country]" start out as empty fields.
const real = (v: string) => (/^\[/.test(v) ? "" : v);

export function SupplierForm({ x, onClose, notify, onAdded }: {
  x: Supplier | null; onClose: () => void; notify: (m: string) => void;
  /** Called with the name of a supplier that was just added. */
  onAdded?: (name: string) => void;
}) {
  const { all, d } = useStore();
  const [f, setF] = useState<SupplierFields>(
    x ? { name: x.name, place: real(x.place), leadTime: real(x.leadTime), minOrder: real(x.minOrder), contact: x.contact, phone: x.phone, email: x.email } : BLANK,
  );
  const lastPhoto = useRef<Partial<SupplierFields>>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const inUse = x ? all.fabrics.filter((y) => y.supplierId === x.id).length : 0;
  const err = checkSupplier(f);
  const set = (k: keyof SupplierFields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog title={x ? "Edit supplier" : "Add supplier"} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setTried(true);
          if (err || busy) return;
          const supplier = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as SupplierFields;
          setBusy(true);
          if (!x) onAdded?.(supplier.name);
          const saved = await d(x ? { type: "editSupplier", id: x.id, supplier } : { type: "addSupplier", supplier });
          setBusy(false);
          if (!saved) return; // the form stays open, nothing typed is lost
          notify(x ? "Supplier updated" : `${supplier.name} added`);
          onClose();
        }}
      >
        <PhotoReader
          what="Read business card"
          hint="Take a photo of the supplier's card or invoice header. It fills in the contact details."
          onLines={(lines) => {
            const r = readCard(lines);
            const last = lastPhoto.current;
            lastPhoto.current = r;
            setF((o) => fillForm(o, BLANK, last, r));
            return [r.name && "name", r.contact && "contact person", r.phone && "phone", r.email && "email", r.place && "address"].filter((v): v is string => !!v);
          }}
        />
        <label><span className="label">Supplier name</span><input className="fld" dir="auto" value={f.name} onChange={set("name")} maxLength={80} /></label>
        <label><span className="label">Contact person (optional)</span><input className="fld" dir="auto" value={f.contact} onChange={set("contact")} maxLength={80} /></label>
        <div className="grid2">
          <label><span className="label">Telephone number</span><input className="fld" type="tel" dir="ltr" value={f.phone} onChange={set("phone")} placeholder="+965" maxLength={40} /></label>
          <label><span className="label">Email</span><input className="fld" type="email" dir="ltr" value={f.email} onChange={set("email")} maxLength={120} /></label>
        </div>
        <label><span className="label">Address</span><input className="fld" dir="auto" value={f.place} onChange={set("place")} placeholder="Street, area, city, country" maxLength={120} /></label>
        <div className="grid2">
          <label><span className="label">Lead time</span><input className="fld" value={f.leadTime} onChange={set("leadTime")} placeholder="3 weeks" maxLength={60} /></label>
          <label><span className="label">Minimum order</span><input className="fld" value={f.minOrder} onChange={set("minOrder")} placeholder="50 m" maxLength={60} /></label>
        </div>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <div className="row2 save-row">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? "Saving…" : x ? "Save" : "Add supplier"}</button>
        </div>
        {x && (inUse > 0 ? (
          <p className="hint">To remove this supplier, first remove its {inUse === 1 ? "fabric" : `${inUse} fabrics`} (both branches count).</p>
        ) : (
          <button
            type="button"
            className={sure ? "btn red" : "btn ghost"}
            onClick={() => {
              if (!sure) return setSure(true);
              d({ type: "deleteSupplier", id: x.id });
              notify("Supplier removed");
              onClose();
            }}
          >
            {sure ? "Tap again to remove this supplier" : "Remove supplier"}
          </button>
        ))}
      </form>
    </Dialog>
  );
}
