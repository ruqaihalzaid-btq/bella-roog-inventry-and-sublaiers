"use client";

import { useEffect, useRef, useState } from "react";
import { BRANCHES, UNITS, checkClient, checkMoney, fmtQty, lineTotal, receiptTotal, type Client, type ClientFields, type ClientReceipt, type ReceiptLine, type Unit } from "@/lib/data";
import { fillForm, readCard } from "@/lib/photoText";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { PhotoReader } from "./PhotoReader";
import { Dialog, Icon, LOGO } from "./ui";

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const day = (at: number) => new Date(at).toLocaleDateString("en-GB");

/** Merchant clients: businesses that buy fabric in bulk, and the receipts made for them. Admin only. */
export default function Clients({ notify }: { notify: (m: string) => void }) {
  const tr = useT();
  const { all, branch } = useStore();
  const [dlg, setDlg] = useState<{ at: "client"; x: Client | null } | { at: "bulk"; clientId: string } | null>(null);
  const [open, setOpen] = useState("");
  const [printing, setPrinting] = useState<ClientReceipt | null>(null);
  const receipts = all.receipts.filter((r) => r.branch === branch).sort((a, b) => b.number - a.number);
  const shown = all.receipts.find((r) => r.id === open);
  const B = BRANCHES[branch];

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">{B.flag} {tr("{0} branch", tr.branch(branch))} · {tr.cur(branch)}</div>
          <h1>{tr("Merchant clients")}</h1>
          <div className="ar">{tr.other("Merchant clients")}</div>
        </div>
        <div className="acts">
          <button className="btn ghost" onClick={() => setDlg({ at: "client", x: null })}><Icon name="plus" size={18} /> {tr("New client")}</button>
          <button className="btn" onClick={() => setDlg({ at: "bulk", clientId: "" })}><Icon name="orders" size={18} /> {tr("Bulk receipt")}</button>
        </div>
      </header>

      {all.clients.length === 0 && <div className="panel"><div className="empty">{tr("No clients yet. Add the first business that buys from you in bulk.")}</div></div>}
      <section className="cards" aria-label={tr("Merchant clients")}>
        {all.clients.map((x) => {
          const mine = receipts.filter((r) => r.clientId === x.id && !r.cancelled);
          const due = round3(mine.reduce((a, r) => a + r.total - r.paid, 0));
          return (
            <article className="card" key={x.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                <div>
                  <h3>{x.name}</h3>
                  <div className="place">{x.place}</div>
                </div>
                {due > 0 ? <span className="pill low">{tr("Left to pay")}</span> : mine.length > 0 && <span className="pill">{tr("All paid")}</span>}
              </div>
              <div className="contact">
                {x.contact && <b>{x.contact}</b>}
                {x.phone && <a href={`tel:${x.phone.replace(/[^+0-9]/g, "")}`} dir="ltr"><Icon name="phone" size={14} /> {x.phone}</a>}
                {x.email && <a href={`mailto:${x.email}`}><Icon name="mail" size={14} /> {x.email}</a>}
                {x.note && <span>{x.note}</span>}
              </div>
              <dl className="facts">
                <div><dt>{tr("Bought")}</dt><dd>{tr.money(round3(mine.reduce((a, r) => a + r.total, 0)), branch)}</dd></div>
                <div><dt>{tr("Left to pay")}</dt><dd>{tr.money(due, branch)}</dd></div>
              </dl>
              <div className="row2">
                <button className="btn ghost sm" onClick={() => setDlg({ at: "client", x })}><Icon name="pen" size={15} /> {tr("Edit")}</button>
                <button className="btn sm" onClick={() => setDlg({ at: "bulk", clientId: x.id })}>{tr("Bulk receipt")}</button>
              </div>
            </article>
          );
        })}
      </section>

      <section className="panel" aria-label={tr("Receipts")}>
        <div className="panel-h">
          <h2 className="sec">{B.flag} {tr("Receipts")}</h2>
          <span className="eyebrow">{receipts.length}</span>
        </div>
        {receipts.length === 0 && <div className="empty">{tr("Saved receipts show here.")}</div>}
        {receipts.map((r) => (
          <div className="list-row" key={r.id}>
            <span className="sale-ic" aria-hidden="true"><Icon name="orders" size={18} /></span>
            <div className="what">
              <b>{r.client} · {tr.money(r.total, r.branch)}</b>
              <span>{tr("Receipt {0}", r.number)} · <bdi>{day(r.at)}</bdi></span>
            </div>
            <ReceiptPill r={r} />
            <button className="btn ghost sm" onClick={() => setOpen(r.id)} aria-label={tr("Open receipt {0}", r.number)}>{tr("View")}</button>
          </div>
        ))}
      </section>

      {dlg?.at === "client" && <ClientForm x={dlg.x} notify={notify} onClose={() => setDlg(null)} />}
      {dlg?.at === "bulk" && <BulkForm clientId={dlg.clientId} notify={notify} onClose={() => setDlg(null)} onSaved={(id) => { setDlg(null); setOpen(id); }} />}
      {shown && !printing && <ReceiptView r={shown} notify={notify} onClose={() => setOpen("")} onPrint={() => setPrinting(shown)} />}
      {printing && <PrintReceipt r={printing} onDone={() => setPrinting(null)} />}
    </>
  );
}

function ReceiptPill({ r }: { r: ClientReceipt }) {
  const tr = useT();
  if (r.cancelled) return <span className="pill rejected">{tr("Cancelled")}</span>;
  return r.paid >= r.total ? <span className="pill">{tr("Paid")}</span> : <span className="pill low">{tr("{0} left", tr.money(round3(r.total - r.paid), r.branch))}</span>;
}

const BLANK: ClientFields = { name: "", contact: "", phone: "", email: "", place: "", note: "" };
function ClientForm({ x, onClose, notify, onAdded }: { x: Client | null; onClose: () => void; notify: (m: string) => void; onAdded?: (name: string) => void }) {
  const tr = useT();
  const { all, d } = useStore();
  const [f, setF] = useState<ClientFields>(x ? { name: x.name, contact: x.contact, phone: x.phone, email: x.email, place: x.place, note: x.note } : BLANK);
  const last = useRef<Partial<ClientFields>>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const err = checkClient(f);
  const used = !!x && all.receipts.some((r) => r.clientId === x.id);
  const set = (k: keyof ClientFields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog title={x ? tr("Edit client") : tr("New client")} onClose={onClose}>
      <form style={{ display: "grid", gap: 12 }} noValidate onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        if (err || busy) return;
        const client = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as ClientFields;
        setBusy(true);
        if (!x) onAdded?.(client.name);
        const ok = await d(x ? { type: "editClient", id: x.id, client } : { type: "addClient", client });
        setBusy(false);
        if (!ok) return;
        notify(tr("{0} saved", client.name));
        onClose();
      }}>
        <PhotoReader
          lang={tr.lang}
          what={tr("Read business card")}
          hint={tr("Take a photo of the client's card. It fills in the contact details.")}
          onLines={(lines) => {
            const r = readCard(lines);
            const before = last.current;
            last.current = r;
            setF((o) => fillForm(o, BLANK, before, r));
            return [r.name && tr("name"), r.contact && tr("contact person"), r.phone && tr("phone"), r.email && tr("email"), r.place && tr("address")].filter((v): v is string => !!v);
          }}
        />
        <label><span className="label">{tr("Business name")}</span><input className="fld" dir="auto" value={f.name} onChange={set("name")} maxLength={80} /></label>
        <label><span className="label">{tr("Contact person (optional)")}</span><input className="fld" dir="auto" value={f.contact} onChange={set("contact")} maxLength={80} /></label>
        <div className="grid2">
          <label><span className="label">{tr("Telephone number")}</span><input className="fld" type="tel" dir="ltr" value={f.phone} onChange={set("phone")} placeholder="+965" maxLength={40} /></label>
          <label><span className="label">{tr("Email")}</span><input className="fld" type="email" dir="ltr" value={f.email} onChange={set("email")} maxLength={120} /></label>
        </div>
        <label><span className="label">{tr("Address")}</span><input className="fld" dir="auto" value={f.place} onChange={set("place")} placeholder={tr("Street, area, city, country")} maxLength={120} /></label>
        <label><span className="label">{tr("Note (optional)")}</span><input className="fld" dir="auto" value={f.note} onChange={set("note")} placeholder={tr("Commercial registration, agreed prices…")} maxLength={200} /></label>
        <div className="row2 save-row">
          {tried && err && <div className="err" role="alert">{tr(err)}</div>}
          <button type="button" className="btn ghost" onClick={onClose}>{tr("Cancel")}</button>
          <button className="btn" disabled={busy}>{busy ? tr("Saving…") : tr("Save client")}</button>
        </div>
        {x && (used ? <p className="hint">{tr("This client has receipts, so it can't be removed.")}</p> : (
          <button type="button" className={sure ? "btn red" : "btn ghost"} onClick={async () => {
            if (!sure) return setSure(true);
            if (await d({ type: "deleteClient", id: x.id })) { notify(tr("Client removed")); onClose(); }
          }}>{sure ? tr("Tap again to remove") : tr("Remove client")}</button>
        ))}
      </form>
    </Dialog>
  );
}

type Row = { key: number; fabricId: string; name: string; unit: Unit; qty: string; price: string };
let keys = 0;
const newRow = (): Row => ({ key: ++keys, fabricId: "", name: "", unit: "m", qty: "", price: "" });

function BulkForm({ clientId: first, onClose, onSaved, notify }: { clientId: string; onClose: () => void; onSaved: (id: string) => void; notify: (m: string) => void }) {
  const tr = useT();
  const { s, all, d, branch } = useStore();
  const cur = tr.cur(branch);
  const [clientId, setClientId] = useState(first || (all.clients.length === 1 ? all.clients[0].id : ""));
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [paid, setPaid] = useState<string | null>(null); // null: everything is paid now
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [adding, setAdding] = useState(false);
  // A client added from here is chosen as soon as it is saved.
  const added = useRef<{ name: string; before: Set<string> } | null>(null);
  useEffect(() => {
    const a = added.current;
    const hit = a && all.clients.find((x) => x.name === a.name && !a.before.has(x.id));
    if (hit) { added.current = null; setClientId(hit.id); }
  }, [all.clients]);
  // Once the new receipt has arrived, it is opened.
  const before = useRef<Set<string> | null>(null);
  useEffect(() => {
    const r = before.current && all.receipts.find((x) => !before.current!.has(x.id) && x.clientId === clientId);
    if (r && !busy) { before.current = null; onSaved(r.id); }
  }, [all.receipts, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const fabric = (id: string) => s.fabrics.find((x) => x.id === id);
  const set = (key: number, part: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const lines: ReceiptLine[] = rows.map((r) => {
    const f = fabric(r.fabricId);
    return { fabricId: f?.id ?? null, name: f ? `${f.name} · ${f.colour}` : r.name.trim(), nameAr: f ? `${f.nameAr || f.name} · ${f.colourAr || f.colour}` : "", qty: Number(r.qty), unit: f?.unit ?? r.unit, price: Number(r.price) };
  });
  const error = (r: Row, i: number): string => {
    const f = fabric(r.fabricId);
    if (!f && !r.name.trim()) return tr("Choose a fabric, or type the material");
    if (!(Number(r.qty) > 0)) return tr("Enter how much");
    if (f) {
      const wanted = rows.filter((x) => x.fabricId === f.id).reduce((a, x) => a + (Number(x.qty) || 0), 0);
      if (wanted > f.qty) return tr("Only {0} in stock", `${fmtQty(f.qty)} ${tr.unit(f.unit)}`);
    }
    return r.price.trim() === "" ? tr("Enter the price") : tr(checkMoney(lines[i].price));
  };
  const wrong = rows.filter((r, i) => error(r, i)).length;
  const total = receiptTotal(lines.filter((l) => l.qty > 0 && l.price > 0));
  const paidNow = paid === null ? total : Number(paid || 0);
  const paidErr = paid === null ? "" : checkMoney(paidNow, true) || (paidNow > total ? "That is more than the total" : "");
  const problem = !clientId ? tr("Choose the client") : wrong ? tr("Materials to correct: {0}", wrong) : paidErr ? tr(paidErr) : "";
  const started = rows.some((r) => r.fabricId || r.name || r.qty || r.price);

  return (
    <>
      <Dialog title={tr("Bulk receipt · {0}", `${BRANCHES[branch].flag} ${tr.branch(branch)}`)} onClose={adding ? () => {} : onClose}>
        <form style={{ display: "grid", gap: 12 }} noValidate onSubmit={async (e) => {
          e.preventDefault();
          setTried(true);
          setLeaving(false);
          if (busy) return;
          if (problem) { setTimeout(() => document.querySelector(".item:has(> .err)")?.scrollIntoView({ block: "start" }), 50); return; }
          setBusy(true);
          before.current = new Set(all.receipts.map((x) => x.id));
          const ok = await d({ type: "addReceipt", receipt: { branch, clientId, items: lines, paid: paidNow, note: note.trim(), by: all.userId } });
          if (!ok) before.current = null;
          setBusy(false);
          if (ok) notify(tr("Receipt saved"));
        }}>
          <label><span className="label">{tr("Client")}</span>
            <select className="fld" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">{tr("Choose the client")}</option>
              {all.clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> {tr("New client")}</button>
          {rows.map((r, i) => {
            const f = fabric(r.fabricId);
            const e = error(r, i);
            const unit = tr.unit(f?.unit ?? r.unit);
            return (
              <fieldset className="item" key={r.key}>
                <legend>{tr("Material {0}", i + 1)}</legend>
                {tried && e && <div className="err" role="alert">{e}</div>}
                <label><span className="label">{tr("Fabric")}</span>
                  <select className="fld" value={r.fabricId} onChange={(ev) => {
                    const y = fabric(ev.target.value);
                    set(r.key, { fabricId: ev.target.value, price: y && y.price > 0 ? String(y.price) : r.price });
                  }}>
                    <option value="">{tr("Not in the inventory: type it")}</option>
                    {s.fabrics.map((y) => <option key={y.id} value={y.id}>{tr("{0} ({1} left)", tr.fab(y), `${fmtQty(y.qty)} ${tr.unit(y.unit)}`)}</option>)}
                  </select>
                </label>
                {!f && (
                  <>
                    <label><span className="label">{tr("Material and colour")}</span><input className="fld" dir="auto" value={r.name} maxLength={120} onChange={(ev) => set(r.key, { name: ev.target.value })} /></label>
                    <div className="seg three" role="group" aria-label={tr("Stock counted in")}>
                      {UNITS.map((u) => <button key={u.id} type="button" aria-pressed={r.unit === u.id} onClick={() => set(r.key, { unit: u.id })}>{tr(u.name)}</button>)}
                    </div>
                  </>
                )}
                <div className="grid2">
                  <label><span className="label">{tr("How much ({0})", unit)}</span><input className="fld" type="number" min="0" step="any" inputMode="decimal" value={r.qty} onChange={(ev) => set(r.key, { qty: ev.target.value })} /></label>
                  <label><span className="label">{tr("Bulk price ({0} per {1})", cur, unit)}</span><input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={r.price} onChange={(ev) => set(r.key, { price: ev.target.value })} placeholder="0.000" /></label>
                </div>
                {lines[i].qty > 0 && lines[i].price > 0 && <p className="hint">{tr("Amount: {0}", tr.money(lineTotal(lines[i]), branch))}</p>}
                {rows.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Icon name="trash" size={15} /> {tr("Remove")}</button>}
              </fieldset>
            );
          })}
          <button type="button" className="btn ghost sm" onClick={() => setRows([...rows, newRow()])}><Icon name="plus" size={16} /> {tr("Add another material")}</button>
          <div className="note" role="status"><b>{tr("Total: {0}", tr.money(total, branch))}</b></div>
          <div className="seg" role="group" aria-label={tr("Payment")}>
            <button type="button" aria-pressed={paid === null} onClick={() => setPaid(null)}>{tr("All paid")}</button>
            <button type="button" aria-pressed={paid !== null} onClick={() => setPaid(paid ?? "")}>{tr("Pays later")}</button>
          </div>
          {paid !== null && <label><span className="label">{tr("Paid now ({0}), 0 if nothing", cur)}</span><input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0.000" /></label>}
          <label><span className="label">{tr("Note on the receipt (optional)")}</span><input className="fld" dir="auto" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
          <p className="hint">{tr("Saving takes the fabric off your stock and adds the total to your sales.")}</p>
          <div className="row2 save-row">
            {tried && problem ? <div className="err" role="alert">{tr("Not saved yet. {0}", problem)}</div> : started && <div className="unsaved">{leaving ? tr("This receipt is not saved. Tap Leave to close anyway.") : tr("Not saved yet. When everything is right, tap Save receipt.")}</div>}
            <button type="button" className={leaving ? "btn red" : "btn ghost"} onClick={() => (started && !leaving ? setLeaving(true) : onClose())}>{leaving ? tr("Leave") : tr("Cancel")}</button>
            <button className="btn" disabled={busy}>{busy ? tr("Saving…") : tr("Save receipt")}</button>
          </div>
        </form>
      </Dialog>
      {adding && <ClientForm x={null} notify={notify} onClose={() => setAdding(false)} onAdded={(name) => { added.current = { name, before: new Set(all.clients.map((x) => x.id)) }; }} />}
    </>
  );
}

/** The receipt itself, on screen and on paper. */
function Paper({ r }: { r: ClientReceipt }) {
  const tr = useT();
  const { all } = useStore();
  const c = all.clients.find((x) => x.id === r.clientId);
  const m = (n: number) => tr.money(round3(n), r.branch);
  return (
    <div className="paper">
      <div className="paper-top">
        <img src={LOGO} alt="Bella Roog" width={72} height={72} />
        <div><b>{tr("Receipt {0}", r.number)}</b><span><bdi>{day(r.at)}</bdi> · {tr("{0} branch", tr.branch(r.branch))}</span></div>
      </div>
      {r.cancelled && <div className="err">{tr("Cancelled")}</div>}
      <div className="paper-who"><b>{r.client}</b>{c?.contact && <span>{c.contact}</span>}{c?.phone && <span><bdi dir="ltr">{c.phone}</bdi></span>}{c?.place && <span>{c.place}</span>}</div>
      <table>
        <thead><tr><th>{tr("Material")}</th><th>{tr("Quantity")}</th><th>{tr("Price")}</th><th>{tr("Amount")}</th></tr></thead>
        <tbody>{r.items.map((l, i) => (
          <tr key={i}><td>{(tr.lang === "ar" && l.nameAr) || l.name}</td><td>{l.qty} {tr.unit(l.unit)}</td><td>{l.price.toFixed(3)}</td><td>{lineTotal(l).toFixed(3)}</td></tr>
        ))}</tbody>
      </table>
      <dl>
        <div><dt>{tr("Total")}</dt><dd><b>{m(r.total)}</b></dd></div>
        <div><dt>{tr("Paid")}</dt><dd>{m(r.paid)}</dd></div>
        {r.paid < r.total && <div><dt>{tr("Left to pay")}</dt><dd><b>{m(r.total - r.paid)}</b></dd></div>}
      </dl>
      {r.note && <p>{r.note}</p>}
    </div>
  );
}

function ReceiptView({ r, onClose, onPrint, notify }: { r: ClientReceipt; onClose: () => void; onPrint: () => void; notify: (m: string) => void }) {
  const tr = useT();
  const { d } = useStore();
  const due = round3(r.total - r.paid);
  const [amount, setAmount] = useState("");
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = amount.trim() === "" ? due : Number(amount);
  const err = checkMoney(n) || (n > due ? "That is more than what is left to pay" : "");
  return (
    <Dialog title={tr("Receipt {0}", r.number)} onClose={onClose}>
      <Paper r={r} />
      {!r.cancelled && due > 0 && (
        <form style={{ display: "grid", gap: 8 }} noValidate onSubmit={async (e) => {
          e.preventDefault();
          setTried(true);
          if (err || busy) return;
          setBusy(true);
          if (await d({ type: "payReceipt", id: r.id, amount: n })) { notify(tr("Payment of {0} saved", tr.money(n, r.branch))); setAmount(""); setTried(false); }
          setBusy(false);
        }}>
          <label><span className="label">{tr("Payment received ({0})", tr.cur(r.branch))}</span><input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={due.toFixed(3)} /></label>
          {tried && err && <div className="err" role="alert">{tr(err)}</div>}
          <button className="btn ghost" disabled={busy}>{tr("Save payment")}</button>
        </form>
      )}
      <div className="row2">
        <button type="button" className="btn ghost" onClick={onClose}>{tr("Close")}</button>
        <button type="button" className="btn" onClick={onPrint}><Icon name="print" size={16} /> {tr("Print")}</button>
      </div>
      {!r.cancelled && (
        <button type="button" disabled={busy} className={sure ? "btn red sm" : "btn ghost sm"} onClick={async () => {
          if (!sure) return setSure(true);
          setBusy(true);
          if (await d({ type: "cancelReceipt", id: r.id })) notify(tr("Receipt cancelled. The fabric is back in stock."));
          setBusy(false);
          setSure(false);
        }}>{sure ? tr("Tap again to cancel it: the stock comes back and the sale is removed") : tr("Cancel this receipt")}</button>
      )}
    </Dialog>
  );
}

function PrintReceipt({ r, onDone }: { r: ClientReceipt; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    document.body.classList.add("printing");
    const end = () => { document.body.classList.remove("printing"); done.current(); };
    window.addEventListener("afterprint", end);
    const t = setTimeout(() => window.print(), 250);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", end); document.body.classList.remove("printing"); };
  }, []);
  return <div className="labels one" aria-hidden="true"><Paper r={r} /></div>;
}
