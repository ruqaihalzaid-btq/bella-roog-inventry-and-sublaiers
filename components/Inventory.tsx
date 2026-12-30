"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BRANCHES, checkFields, checkMoney, fmtMoney, fmtQty, statusOf, sumByUnit, unitFor, type Branch, type Fabric, type FabricDetails, type FabricType, type Unit } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Dialog, Icon, Price, StatusPill } from "./ui";
import { Barcode, PrintLabels } from "./Barcode";
import { cleanCode } from "@/lib/barcode";
import { fabricsCsv, saveCsv } from "@/lib/csv";
import { FabricPicButton, PhotoField } from "./FabricPhoto";
import { SupplierForm } from "./Suppliers";
import { TypesDialog, UnitPick } from "./Types";
import { PhotoReader } from "./PhotoReader";
import { fillForm, labelForm, readLabel } from "@/lib/photoText";

/** Sale price and supplier price fields, in the branch's currency. */
function PriceFields({ branch, price, cost, setPrice, setCost }: {
  branch: Branch; price: string; cost: string; setPrice: (v: string) => void; setCost: (v: string) => void;
}) {
  const cur = BRANCHES[branch].cur;
  return (
    <div className="grid2">
      <label>
        <span className="label"><Icon name="tag" size={13} /> Sale price ({cur} per unit)</span>
        <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.000" />
      </label>
      <label>
        <span className="label"><Icon name="tag" size={13} /> Supplier price ({cur} per unit)</span>
        <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.000" />
      </label>
    </div>
  );
}
const money = (v: string) => (v.trim() === "" ? 0 : Number(v));

/** `full` is the admin; a sub-admin sees their branch without supplier prices and changes only reorder level, supplier and photo. */
export default function Inventory({ notify, full }: { notify: (m: string) => void; full: boolean }) {
  const { s, all, branch } = useStore();
  const [types, setTypes] = useState<FabricType[]>([]);
  const [q, setQ] = useState("");
  const [dlg, setDlg] = useState<"add" | "record" | "types" | Fabric | null>(null);
  const [printing, setPrinting] = useState<Fabric[] | null>(null);

  const supplierName = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? "";
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return s.fabrics.filter(
      (f) =>
        (types.length === 0 || types.includes(f.type)) &&
        (!term ||
          `${f.name} ${f.colour} ${f.nameAr} ${f.colourAr} ${supplierName(f.supplierId)}`.toLowerCase().includes(term) ||
          (cleanCode(term).length >= 4 && f.barcode.includes(cleanCode(term)))),
    );
  }, [s.fabrics, s.suppliers, types, q]);

  const low = s.fabrics.filter((f) => f.qty < f.reorder);
  const openOrders = s.orders.filter((o) => o.status === "open");
  const toggle = (t: FabricType) => setTypes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]));

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">{BRANCHES[branch].flag} {BRANCHES[branch].name} branch · {BRANCHES[branch].cur}</div>
          <h1>Fabric inventory</h1>
          <div className="ar">مخزون الأقمشة</div>
        </div>
        <div className="acts">
          <button className="btn ghost" onClick={() => setPrinting(rows)} disabled={!rows.length}>
            <Icon name="print" size={18} /> Print labels{rows.length !== s.fabrics.length ? ` (${rows.length})` : ""}
          </button>
          {full && <button
            className="btn ghost"
            disabled={!all.fabrics.length}
            title="All fabrics in both branches, for Excel or Google Sheets"
            onClick={() => notify(`Saved ${all.fabrics.length} fabrics from both branches: ${saveCsv("fabrics", fabricsCsv(all.fabrics, all.suppliers))}`)}
          >
            <Icon name="export" size={18} /> Export file
          </button>}
          {full && <button className="btn ghost" onClick={() => setDlg("record")}>
            <Icon name="pen" size={18} /> Record entry
          </button>}
          {full && <button className="btn" onClick={() => setDlg("add")}>
            <Icon name="plus" size={18} /> Add fabric
          </button>}
        </div>
      </header>

      <section className="tiles" aria-label="Summary">
        <div className="tile">
          <span className="lbl">Fabrics tracked</span>
          <span className="big">{s.fabrics.length}</span>
          <span className="sub">{sumByUnit(s.fabrics) || "No stock yet"}</span>
        </div>
        <div className={low.length ? "tile warn" : "tile"}>
          <span className="lbl">Below reorder level</span>
          <span className="big">{low.length}</span>
          <span className="sub">{low.map((f) => `${f.colour} ${f.name.toLowerCase()}`).join(", ") || "All fabrics above reorder level"}</span>
        </div>
        <div className="tile">
          <span className="lbl">On order</span>
          <span className="big">{openOrders.length}</span>
          <span className="sub">{sumByUnit(openOrders.map((o) => ({ qty: o.qty, unit: s.fabrics.find((f) => f.id === o.fabricId)?.unit ?? "m" }))) || "Nothing"} on the way</span>
        </div>
        {full && <div className="tile dark">
          <span className="lbl">Stock value</span>
          <span className="big">{fmtMoney(s.fabrics.reduce((a, f) => a + f.cost * f.qty, 0), branch)}</span>
          <span className="sub">At supplier price · {fmtMoney(s.fabrics.reduce((a, f) => a + f.price * f.qty, 0), branch)} at sale price</span>
        </div>}
      </section>

      <section className="panel" aria-label="Fabrics">
        <div className="panel-h">
          <h2 className="sec">All fabrics</h2>
          <span className="eyebrow">
            Showing {rows.length} of {s.fabrics.length}
          </span>
        </div>
        <div className="tools">
          <div className="chips" role="group" aria-label="Filter by fabric type">
            <button className="chip" aria-pressed={types.length === 0} onClick={() => setTypes([])}>
              All
            </button>
            {s.types.map(({ name: t }) => (
              <button key={t} className="chip" aria-pressed={types.includes(t)} onClick={() => toggle(t)}>
                {t}
              </button>
            ))}
          </div>
          {full && <button className="btn ghost sm" onClick={() => setDlg("types")}>
            <Icon name="pen" size={15} /> Edit types
          </button>}
          <label className="search">
            <Icon name="search" size={18} />
            <span className="sr">Search fabrics, suppliers or barcode</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search or scan a barcode"
              onKeyDown={(e) => {
                // A scanner types the number and presses Enter: open that fabric.
                if (e.key !== "Enter") return;
                e.preventDefault(); // stop the same Enter from submitting the dialog that opens
                const hit = s.fabrics.find((f) => f.barcode === cleanCode(q));
                if (hit) { setQ(""); setTimeout(() => setDlg(hit), 0); }
                else if (cleanCode(q).length === 13) notify(`No fabric with barcode ${cleanCode(q)} in this branch`);
              }}
            />
          </label>
        </div>
        <table className="inv">
          <thead>
            <tr>
              <th>Fabric</th>
              <th>Type</th>
              <th className="num">In stock</th>
              <th>Price per unit</th>
              <th className="num">Reorder at</th>
              <th>Supplier</th>
              <th>Status</th>
              <th>
                <span className="sr">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const st = statusOf(f, s.orders);
              const pct = Math.min(100, Math.round((f.qty / (f.reorder * 2.5)) * 100));
              return (
                <tr key={f.id}>
                  <td className="f">
                    <div className="fname">
                      <FabricPicButton f={f} />
                      <div>
                        <b>
                          {f.name} · {f.colour}
                        </b>
                        <small>
                          {f.nameAr} {f.colourAr}
                        </small>
                        <small className="code"><Icon name="barcode" size={12} /> {f.barcode}</small>
                      </div>
                    </div>
                  </td>
                  <td data-l="Type">{f.type}</td>
                  <td className="num" data-l="In stock">
                    <b>
                      {fmtQty(f.qty)} {f.unit}
                    </b>
                    <div className="bar">
                      <i className={f.qty < f.reorder ? "low" : ""} style={{ width: `${pct}%` }} />
                    </div>
                  </td>
                  <td data-l="Price">
                    <div className="prices">
                      <Price kind="sale" text={`${fmtMoney(f.price, branch)} sale`} />
                      {full && <Price kind="supplier" text={`${fmtMoney(f.cost, branch)} supplier`} />}
                    </div>
                  </td>
                  <td className="num" data-l="Reorder at">
                    {f.reorder} {f.unit}
                  </td>
                  <td data-l="Supplier">{supplierName(f.supplierId)}</td>
                  <td data-l="Status">
                    <StatusPill s={st} />
                  </td>
                  <td data-l="">
                    <button className="btn ghost sm" onClick={() => setDlg(f)} aria-label={`Edit ${f.colour} ${f.name}`}>
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty">
            No fabrics match.{" "}
            <button className="btn ghost sm" onClick={() => { setTypes([]); setQ(""); }}>
              Clear filters
            </button>
          </div>
        )}
      </section>

      {dlg === "add" && <AddFabric onClose={() => setDlg(null)} notify={notify} />}
      {dlg === "types" && <TypesDialog onClose={() => setDlg(null)} notify={notify} />}
      {dlg === "record" && <RecordEntry onClose={() => setDlg(null)} notify={notify} />}
      {dlg && typeof dlg === "object" && !full && <ManageFabric f={dlg} onClose={() => setDlg(null)} notify={notify} onPrint={() => setPrinting([dlg])} />}
      {dlg && typeof dlg === "object" && full && <EditFabric f={dlg} onClose={() => setDlg(null)} notify={notify} onPrint={() => setPrinting([dlg])} />}
      {printing && <PrintLabels fabrics={printing} onDone={() => setPrinting(null)} />}
    </>
  );
}

const stay = () => {}; // another form is open on top

function AddFabric({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const { s, d, branch } = useStore();
  const lastPhoto = useRef<ReturnType<typeof labelForm>>({});
  const blank = { name: "", colour: "", type: s.types[0]?.name ?? "", unit: unitFor(s.types[0]?.name ?? "") as Unit, hex: "#c9a7a0", qty: "0", reorder: "10", supplierId: s.suppliers[0]?.id ?? "", nameAr: "", colourAr: "", price: "", cost: "", photo: "" };
  const [f, setF] = useState(blank);
  const [typesOpen, setTypesOpen] = useState(false);
  const [newSupplier, setNewSupplier] = useState(false);
  // A supplier added from here is chosen as soon as it is saved.
  const added = useRef<{ name: string; before: Set<string> } | null>(null);
  useEffect(() => {
    const a = added.current;
    const hit = a && s.suppliers.find((x) => x.name === a.name && !a.before.has(x.id));
    if (!hit) return;
    added.current = null;
    setF((o) => ({ ...o, supplierId: hit.id }));
  }, [s.suppliers]);
  const priceErr = checkMoney(money(f.price), true) || checkMoney(money(f.cost), true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const err = !f.name.trim() ? "Enter the fabric name in English"
    : !f.colour.trim() ? "Enter the colour in English"
    : !s.types.some((t) => t.name === f.type) ? "Choose a fabric type"
    : !f.supplierId ? "Add a supplier first, with the New supplier button"
    : !(Number(f.qty) >= 0) ? "Stock must be 0 or more"
    : !(Number(f.reorder) >= 0) ? "Reorder level must be 0 or more"
    : priceErr;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <>
    <Dialog title={`Add fabric · ${BRANCHES[branch].flag} ${BRANCHES[branch].name}`} onClose={newSupplier || typesOpen ? stay : onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setTried(true);
          if (err || busy) return;
          setBusy(true);
          const saved = await d({
            type: "addFabric",
            fabric: {
              name: f.name.trim(), colour: f.colour.trim(), nameAr: f.nameAr.trim(), colourAr: f.colourAr.trim(), type: f.type, hex: f.hex,
              qty: Number(f.qty), reorder: Number(f.reorder), unit: f.unit, supplierId: f.supplierId,
              branch, price: money(f.price), cost: money(f.cost), photo: f.photo,
            },
          });
          setBusy(false);
          if (!saved) return; // the form stays open, nothing typed is lost
          notify(`${f.colour} ${f.name} added`);
          onClose();
        }}
      >
        <PhotoReader
          what="Read fabric label"
          hint="Take a photo of the label or invoice line. It fills in the type, name, colour and metres or yards."
          onLines={(lines) => {
            const r = readLabel(lines, s.types);
            const last = lastPhoto.current;
            const found = labelForm(r);
            lastPhoto.current = found;
            setF((o) => fillForm(o, blank, last, found));
            return [r.type && "type", r.name && "name", r.colour && "colour", r.qty !== undefined && "stock"].filter((x): x is string => !!x);
          }}
          missing={(found) => (found.length && !found.includes("type") ? "The type wasn't on the label: choose it below." : "")}
        />
        <PhotoField value={f.photo} onChange={(photo) => setF((o) => ({ ...o, photo }))} />
        <label><span className="label">Fabric name (English)</span><input className="fld" value={f.name} onChange={set("name")} placeholder="Velvet" required /></label>
        <div className="grid2">
          <label><span className="label">Colour (English)</span><input className="fld" value={f.colour} onChange={set("colour")} placeholder="Ruby" required /></label>
          <label><span className="label">Swatch</span><input className="fld" type="color" value={f.hex} onChange={set("hex")} style={{ padding: 4 }} /></label>
        </div>
        <div className="grid2">
          <label><span className="label">Fabric name (Arabic, optional)</span><input className="fld" dir="rtl" lang="ar" value={f.nameAr} onChange={set("nameAr")} maxLength={60} /></label>
          <label><span className="label">Colour (Arabic, optional)</span><input className="fld" dir="rtl" lang="ar" value={f.colourAr} onChange={set("colourAr")} maxLength={60} /></label>
        </div>
        <div className="grid2">
          <label><span className="label">Type</span>
            <select className="fld" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, unit: unitFor(f.type) === f.unit ? unitFor(e.target.value) : f.unit })}>{s.types.map((t) => <option key={t.name}>{t.name}</option>)}</select>
          </label>
          <label><span className="label">Supplier</span>
            <select className="fld" value={f.supplierId} onChange={set("supplierId")}>{s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setNewSupplier(true)}>
          <Icon name="plus" size={16} /> New supplier (name, telephone, address)
        </button>
        <button type="button" className="btn ghost sm" onClick={() => setTypesOpen(true)}>
          <Icon name="pen" size={15} /> Create or delete types
        </button>
        <UnitPick value={f.unit} onChange={(unit) => setF({ ...f, unit })} />
        <div className="grid2">
          <label><span className="label">In stock ({f.unit})</span><input className="fld" type="number" min="0" step="0.5" inputMode="decimal" value={f.qty} onChange={set("qty")} /></label>
          <label><span className="label">Reorder at</span><input className="fld" type="number" min="0" step="1" inputMode="numeric" value={f.reorder} onChange={set("reorder")} /></label>
        </div>
        <PriceFields branch={branch} price={f.price} cost={f.cost} setPrice={(v) => setF({ ...f, price: v })} setCost={(v) => setF({ ...f, cost: v })} />
        <div className="row2 save-row">
          {tried && err && <div className="err" role="alert">{err}</div>}
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? "Saving…" : "Add fabric"}</button>
        </div>
      </form>
    </Dialog>
    {typesOpen && <TypesDialog onClose={() => setTypesOpen(false)} notify={notify} onAdded={(type) => setF((o) => ({ ...o, type }))} />}
    {newSupplier && (
      <SupplierForm
        x={null}
        notify={notify}
        onClose={() => setNewSupplier(false)}
        onAdded={(name) => { added.current = { name, before: new Set(s.suppliers.map((x) => x.id)) }; }}
      />
    )}
    </>
  );
}

function EditFabric({ f, onClose, notify, onPrint }: { f: Fabric; onClose: () => void; notify: (m: string) => void; onPrint: () => void }) {
  const { s, d } = useStore();
  const [x, setX] = useState<FabricDetails>({
    name: f.name, colour: f.colour, nameAr: f.nameAr, colourAr: f.colourAr, type: f.type, hex: f.hex, unit: f.unit, supplierId: f.supplierId,
  });
  const [typesOpen, setTypesOpen] = useState(false);
  const set = (k: keyof FabricDetails) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value });
  const details: FabricDetails = { ...x, name: x.name.trim(), colour: x.colour.trim(), nameAr: x.nameAr.trim(), colourAr: x.colourAr.trim() };
  const [qty, setQty] = useState(String(f.qty));
  const [reorder, setReorder] = useState(String(f.reorder));
  const [price, setPrice] = useState(f.price ? String(f.price) : "");
  const [cost, setCost] = useState(f.cost ? String(f.cost) : "");
  const [photo, setPhoto] = useState(f.photo);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const priceErr = checkMoney(money(price), true) || checkMoney(money(cost), true);
  const err = checkFields(details, "add") || (s.types.some((t) => t.name === x.type) ? "" : "Choose a fabric type") || priceErr;
  return (
    <>
    <Dialog title={`${f.colour} ${f.name.toLowerCase()}`} onClose={typesOpen ? stay : onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (err || busy) return;
          setBusy(true);
          const saved = await d({ type: "editFabric", id: f.id, details, qty: Math.max(0, Number(qty)), reorder: Math.max(0, Number(reorder)), price: money(price), cost: money(cost), photo: photo === f.photo ? undefined : photo });
          setBusy(false);
          if (!saved) return;
          notify("Fabric updated");
          onClose();
        }}
      >
        <div className="grid2">
          <label><span className="label">Fabric name (English)</span><input className="fld" dir="ltr" value={x.name} onChange={set("name")} maxLength={60} /></label>
          <label><span className="label">Fabric name (Arabic)</span><input className="fld" dir="rtl" lang="ar" value={x.nameAr} onChange={set("nameAr")} maxLength={60} /></label>
        </div>
        <div className="grid2">
          <label><span className="label">Colour (English)</span><input className="fld" dir="ltr" value={x.colour} onChange={set("colour")} maxLength={60} /></label>
          <label><span className="label">Colour (Arabic)</span><input className="fld" dir="rtl" lang="ar" value={x.colourAr} onChange={set("colourAr")} maxLength={60} /></label>
        </div>
        <div className="grid2">
          <label><span className="label">Type</span>
            <select className="fld" value={x.type} onChange={set("type")}>{s.types.map((t) => <option key={t.name}>{t.name}</option>)}</select>
          </label>
          <label><span className="label">Swatch</span><input className="fld" type="color" value={x.hex} onChange={set("hex")} style={{ padding: 4 }} /></label>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setTypesOpen(true)}>
          <Icon name="pen" size={15} /> Create or delete types
        </button>
        <label><span className="label">Supplier</span>
          <select className="fld" value={x.supplierId} onChange={set("supplierId")}>{s.suppliers.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
        </label>
        <UnitPick value={x.unit} onChange={(unit) => setX({ ...x, unit })} />
        {x.unit !== f.unit && <p className="hint" role="status">The numbers don't change by themselves. Check the stock, reorder level and prices for the new unit (1 yard = 0.914 metres).</p>}
        <div className="grid2">
          <label><span className="label">In stock ({x.unit})</span><input className="fld" type="number" min="0" step="0.5" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
          <label><span className="label">Reorder at</span><input className="fld" type="number" min="0" step="1" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} /></label>
        </div>
        <PhotoField value={photo} onChange={setPhoto} />
        <div className="barcode-box">
          <Barcode code={f.barcode} height={70} />
          <button type="button" className="btn ghost sm" onClick={onPrint}>
            <Icon name="print" size={16} /> Print label
          </button>
        </div>
        <PriceFields branch={f.branch} price={price} cost={cost} setPrice={setPrice} setCost={setCost} />
        <div className="row2 save-row">
          {err && <div className="err" role="alert">{err}</div>}
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={!!err || busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
        <button
          type="button"
          className={sure ? "btn red" : "btn ghost"}
          onClick={() => {
            if (!sure) return setSure(true);
            d({ type: "deleteFabric", id: f.id });
            notify("Fabric deleted");
            onClose();
          }}
        >
          {sure ? "Tap again to delete this fabric" : "Delete fabric"}
        </button>
      </form>
    </Dialog>
    {typesOpen && <TypesDialog onClose={() => setTypesOpen(false)} notify={notify} onAdded={(type) => setX((o) => ({ ...o, type }))} />}
    </>
  );
}

/** The sub-admin's version of Edit. */
function ManageFabric({ f, onClose, notify, onPrint }: { f: Fabric; onClose: () => void; notify: (m: string) => void; onPrint: () => void }) {
  const { s, d } = useStore();
  const [reorder, setReorder] = useState(String(f.reorder));
  const [supplierId, setSupplierId] = useState(f.supplierId);
  const [photo, setPhoto] = useState(f.photo);
  const [busy, setBusy] = useState(false);
  const err = reorder.trim() !== "" && Number(reorder) >= 0 ? "" : "Reorder level must be 0 or more";
  return (
    <Dialog title={`${f.colour} ${f.name.toLowerCase()}`} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (err || busy) return;
          setBusy(true);
          const saved = await d({ type: "manageFabric", id: f.id, reorder: Number(reorder), supplierId, photo: photo === f.photo ? undefined : photo });
          setBusy(false);
          if (!saved) return;
          notify("Fabric updated");
          onClose();
        }}
      >
        <PhotoField value={photo} onChange={setPhoto} />
        <label><span className="label">Reorder at ({f.unit})</span><input className="fld" type="number" min="0" step="1" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} /></label>
        <label><span className="label">Supplier</span>
          <select className="fld" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{s.suppliers.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
        </label>
        <div className="barcode-box">
          <Barcode code={f.barcode} height={70} />
          <button type="button" className="btn ghost sm" onClick={onPrint}><Icon name="print" size={16} /> Print label</button>
        </div>
        <p className="hint">Names, stock and prices are changed by the admin. To suggest a change, use New entry, then Edit fabric.</p>
        <div className="row2 save-row">
          {err && <div className="err" role="alert">{err}</div>}
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={!!err || busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}

function RecordEntry({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const { s, d } = useStore();
  const [kind, setKind] = useState<"used" | "received">("used");
  const [fabricId, setFabricId] = useState(s.fabrics[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const f = s.fabrics.find((x) => x.id === fabricId);
  const n = Number(qty);
  const ok = f && n > 0;
  return (
    <Dialog title="Record entry" onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          // Admin entries are approved straight away.
          d({ type: "saveEntry", entry: { kind, fabricId, qty: n, note: "", by: "admin" }, approved: true });
          notify(kind === "used" ? `${fmtQty(n)} ${f!.unit} taken off ${f!.colour}` : `${fmtQty(n)} ${f!.unit} added to ${f!.colour}`);
          onClose();
        }}
      >
        <div className="seg" role="group" aria-label="What happened">
          <button type="button" aria-pressed={kind === "used"} onClick={() => setKind("used")}>Fabric used</button>
          <button type="button" aria-pressed={kind === "received"} onClick={() => setKind("received")}>Fabric received</button>
        </div>
        <label><span className="label">Fabric</span>
          <select className="fld" value={fabricId} onChange={(e) => setFabricId(e.target.value)}>
            {s.fabrics.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.colour} ({fmtQty(x.qty)} {x.unit} left)</option>)}
          </select>
        </label>
        <label><span className="label">How much ({f?.unit ?? "m"})</span>
          <input className="fld" type="number" min="0" step="0.5" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="e.g. 2.5" />
        </label>
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={!ok}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
