"use client";

import { useEffect, useRef, useState } from "react";
import { BRANCHES, checkMoney, unitFor, type Fabric, type Unit } from "@/lib/data";
import { barcode13, cleanCode, isOwnCode } from "@/lib/barcode";
import { readReceipt, type ReceiptItem } from "@/lib/receipt";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { PhotoReader } from "./PhotoReader";
import { SupplierForm } from "./Suppliers";
import { UnitPick } from "./Types";
import { Dialog, Icon } from "./ui";

type Row = {
  key: number; barcode: string; name: string; nameAr: string; colour: string; colourAr: string; hex: string; type: string;
  unit: Unit; qty: string; cost: string; price: string;
  /** Metres or yards was not printed on the receipt. */
  askUnit: boolean;
  misfit: boolean;
};
let keys = 0;
const toRow = (x: ReceiptItem): Row => ({
  key: ++keys, barcode: x.barcode ?? "", name: x.name ?? "", nameAr: x.nameAr ?? "", colour: x.colour ?? "", colourAr: x.colourAr ?? "", hex: x.hex ?? "#c9a7a0",
  type: x.type ?? "", unit: x.unit ?? unitFor(x.type ?? ""), qty: x.qty === undefined ? "" : String(x.qty), cost: x.price === undefined ? "" : String(x.price), price: "",
  askUnit: !x.unit && x.type !== "Thread", misfit: !!x.misfit,
});
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Reads a supplier's receipt from a photo and adds its fabrics, after the admin has checked them. */
export function ReceiptDialog({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const tr = useT();
  const { s, d, branch } = useStore();
  const cur = tr.cur(branch);
  const [rows, setRows] = useState<Row[]>([]);
  const [receipt, setReceipt] = useState<{ total?: number; currency?: string }>({});
  const [supplierId, setSupplierId] = useState(s.suppliers[0]?.id ?? "");
  const [newSupplier, setNewSupplier] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // A supplier added from here is chosen as soon as it is saved.
  const added = useRef<{ name: string; before: Set<string> } | null>(null);
  useEffect(() => {
    const a = added.current;
    const hit = a && s.suppliers.find((x) => x.name === a.name && !a.before.has(x.id));
    if (!hit) return;
    added.current = null;
    setSupplierId(hit.id);
  }, [s.suppliers]);

  /** The fabric that already has this barcode: the receipt then adds to its stock. */
  const known = (r: Row): Fabric | undefined => {
    const code = barcode13(r.barcode);
    return code ? s.fabrics.find((f) => f.barcode === code) : undefined;
  };
  const codeError = (r: Row): string => {
    if (!cleanCode(r.barcode)) return "";
    const code = barcode13(r.barcode);
    if (!code) return tr("A digit in this barcode is wrong. Check it against the receipt, or clear it.");
    if (rows.some((x) => x.key < r.key && barcode13(x.barcode) === code)) return tr("Two items have this barcode. Keep it on one and clear the other.");
    if (isOwnCode(code) && !known(r)) return tr("This number is kept for the website's own barcodes. Clear it to get a new one.");
    return "";
  };
  const error = (r: Row): string => {
    const bad = codeError(r);
    if (bad) return bad;
    if (!(Number(r.qty) > 0)) return tr("Enter how much you bought");
    const f = known(r);
    if (f) return f.unit === r.unit ? "" : tr("This fabric's stock is counted in {0}. Choose the same here.", tr.unit(f.unit));
    if (!s.types.some((t) => t.name === r.type)) return tr("Choose a fabric type");
    if (!r.colour.trim()) return tr("Enter the colour in English");
    return tr(checkMoney(Number(r.cost || 0), true) || checkMoney(Number(r.price || 0), true));
  };
  const needsSupplier = rows.some((r) => !known(r)) && !supplierId;
  const wrong = rows.filter((r) => error(r)).length;
  const sum = round3(rows.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.cost) || 0), 0));
  const set = (key: number, part: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...part } : r)));

  const save = async () => {
    setTried(true);
    setLeaving(false);
    if (busy || !rows.length) return;
    if (wrong || needsSupplier) {
      // The line by the buttons says it isn't saved; go to the first thing that needs something.
      setTimeout(() => document.querySelector(needsSupplier ? ".dialog select" : ".item:has(> .err)")?.scrollIntoView({ block: "start" }), 50);
      return;
    }
    setBusy(true);
    let n = 0;
    for (const r of rows) {
      const f = known(r);
      const ok = f
        ? await d({ type: "saveEntry", entry: { kind: "received", fabricId: f.id, qty: Number(r.qty), note: "", by: "admin" }, approved: true })
        : await d({
          type: "addFabric",
          fabric: {
            name: r.name.trim() || r.type, // no description: the type is its name
             colour: r.colour.trim(), nameAr: r.nameAr.trim(), colourAr: r.colourAr.trim(), type: r.type, hex: r.hex, qty: Number(r.qty), reorder: 10,
            unit: r.unit, supplierId, branch, price: Number(r.price || 0), cost: Number(r.cost || 0), photo: "", barcode: barcode13(r.barcode) || undefined,
          },
        });
      if (!ok) break; // what is left stays here; what was saved is gone from the list, so it can't be added twice
      n++;
      setRows((rs) => rs.filter((x) => x.key !== r.key));
    }
    setBusy(false);
    if (n < rows.length) return;
    notify(tr("Saved {0} items from the receipt", n));
    onClose();
  };

  return (
    <>
    <Dialog title={tr("Vendor receipt · {0}", `${BRANCHES[branch].flag} ${tr.branch(branch)}`)} onClose={newSupplier ? () => {} : onClose}>
      <form style={{ display: "grid", gap: 12 }} noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <PhotoReader
          rows
          lang={tr.lang}
          what={tr("Take a photo of the receipt")}
          hint={tr("It fills in each fabric's barcode, description, colour, metres or yards, and price. You check everything before it is saved.")}
          onLines={(lines) => {
            const r = readReceipt(lines, s.types);
            setReceipt({ total: r.total, currency: r.currency });
            setRows(r.items.length ? r.items.map(toRow) : [{ ...toRow({}), askUnit: false }]); // nothing read: an empty item to type into, beside the photo
            setTried(false);
            return r.items.length ? [tr("fabrics on the receipt: {0}", r.items.length)] : [];
          }}
        />
        {rows.length === 0 && <p className="hint">{tr("No photo? Add the items by hand with the button below.")}</p>}
        {receipt.currency && receipt.currency !== BRANCHES[branch].cur && rows.length > 0 && (
          <div className="err" role="alert">{tr("The receipt is in {0}. Change the prices to {1} before saving.", receipt.currency, cur)}</div>
        )}
        {rows.length > 0 && (
          <>
            <label><span className="label">{tr("Supplier")}</span>
              <select className="fld" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
            <button type="button" className="btn ghost sm" onClick={() => setNewSupplier(true)}>
              <Icon name="plus" size={16} /> {tr("New supplier (name, telephone, address)")}
            </button>
          </>
        )}
        {rows.map((r, i) => {
          const f = known(r);
          const e = error(r);
          const unit = tr.unit(r.unit);
          return (
            <fieldset key={r.key} className="item">
              <legend>{tr("Item {0}", i + 1)}</legend>
              {tried && e && <div className="err" role="alert">{e}</div>}
              {f ? (
                <div className="note" role="status">{tr("Already in your inventory: {0}. This adds to its stock.", tr.fab(f))}</div>
              ) : (
                <>
                  <label><span className="label">{tr("Fabric type")}</span>
                    <select className="fld" value={r.type} onChange={(ev) => set(r.key, { type: ev.target.value })}>
                      <option value="">{tr("Choose a type")}</option>
                      {s.types.map((t) => <option key={t.name} value={t.name}>{tr.type(t.name)}</option>)}
                    </select>
                  </label>
                  <div className="grid2">
                    <label><span className="label">{tr("Colour (English)")}</span><input className="fld" value={r.colour} maxLength={60} onChange={(ev) => set(r.key, { colour: ev.target.value })} /></label>
                    <label><span className="label">{tr("Swatch")}</span><input className="fld" type="color" value={r.hex} onChange={(ev) => set(r.key, { hex: ev.target.value })} style={{ padding: 4 }} /></label>
                  </div>
                </>
              )}
              <UnitPick value={r.unit} onChange={(u) => set(r.key, { unit: u, askUnit: false })} />
              {r.askUnit && <p className="hint">{tr("The receipt doesn't say metres or yards. Check this one.")}</p>}
              <label><span className="label">{tr("How much ({0})", unit)}</span><input className="fld" type="number" min="0" step="any" inputMode="decimal" value={r.qty} onChange={(ev) => set(r.key, { qty: ev.target.value })} /></label>
              {!f && (
                <div className="grid2">
                  <label><span className="label"><Icon name="tag" size={13} /> {tr("Supplier price ({0} per {1})", cur, unit)}</span><input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={r.cost} onChange={(ev) => set(r.key, { cost: ev.target.value })} placeholder="0.000" /></label>
                  <label><span className="label"><Icon name="tag" size={13} /> {tr("Sale price ({0} per {1})", cur, unit)}</span><input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={r.price} onChange={(ev) => set(r.key, { price: ev.target.value })} placeholder="0.000" /></label>
                </div>
              )}
              <label><span className="label"><Icon name="barcode" size={13} /> {tr("Barcode")}</span>
                <input className="fld" dir="ltr" inputMode="numeric" value={r.barcode} maxLength={20} onChange={(ev) => set(r.key, { barcode: ev.target.value })} placeholder={tr("Empty: the website makes one")} aria-invalid={!!codeError(r)} />
              </label>
              {codeError(r) && !tried && <div className="err" role="alert">{codeError(r)}</div>}
              {!f && (
                <>
                  <label><span className="label">{tr("Description (English)")}</span><input className="fld" value={r.name} maxLength={60} onChange={(ev) => set(r.key, { name: ev.target.value })} placeholder={r.type} /></label>
                  <div className="grid2">
                    <label><span className="label">{tr("Fabric name (Arabic, optional)")}</span><input className="fld" dir="rtl" lang="ar" value={r.nameAr} maxLength={60} onChange={(ev) => set(r.key, { nameAr: ev.target.value })} /></label>
                    <label><span className="label">{tr("Colour (Arabic, optional)")}</span><input className="fld" dir="rtl" lang="ar" value={r.colourAr} maxLength={60} onChange={(ev) => set(r.key, { colourAr: ev.target.value })} /></label>
                  </div>
                </>
              )}
              {r.misfit && !(Number(r.cost) > 0) && <div className="err" role="alert">{tr("The numbers on this line don't add up, so one was misread. Check how much and the price against the receipt.")}</div>}
              <button type="button" className="btn ghost sm" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Icon name="trash" size={15} /> {tr("Leave this item out")}</button>
            </fieldset>
          );
        })}
        {rows.length > 0 && (
          <div className={receipt.total === undefined || Math.abs(sum - receipt.total) < 0.01 ? "note" : "err"} role="status">
            {receipt.total === undefined ? tr("These items add up to {0}.", tr.money(sum, branch))
              : Math.abs(sum - receipt.total) < 0.01 ? tr("These items add up to {0}, the same as the receipt.", tr.money(sum, branch))
                : tr("These items add up to {0}, but the receipt says {1}. Check for a missing item, a tax or a discount.", tr.money(sum, branch), tr.money(receipt.total, branch))}
          </div>
        )}
        <button type="button" className="btn ghost sm" onClick={() => setRows([...rows, { ...toRow({}), askUnit: false }])}><Icon name="plus" size={16} /> {tr("Add an item by hand")}</button>
        <div className="row2 save-row">
          {tried && (wrong > 0 || needsSupplier) && (
            <div className="err" role="alert">{needsSupplier ? tr("Not saved yet. Add a supplier first.") : tr("Not saved yet. Items to correct: {0}", wrong)}</div>
          )}
          {rows.length > 0 && !(tried && (wrong > 0 || needsSupplier)) && <div className="unsaved">{leaving ? tr("These items are not saved. Tap Leave to close anyway.") : tr("Not saved yet. When everything is right, tap Save items.")}</div>}
          <button type="button" className={leaving ? "btn red" : "btn ghost"} onClick={() => (rows.length && !leaving ? setLeaving(true) : onClose())}>{leaving ? tr("Leave") : tr("Cancel")}</button>
          <button className="btn" disabled={busy || !rows.length}>{busy ? tr("Saving…") : tr("Save items ({0})", rows.length)}</button>
        </div>
      </form>
    </Dialog>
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
