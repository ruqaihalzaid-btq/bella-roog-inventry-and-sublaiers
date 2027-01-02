"use client";

import { useRef, useState } from "react";
import { checkMoney, fmtQty, type Branch, type Fabric, type Sale } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Tr = ReturnType<typeof useT>;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** What a sale, refund or exchange is called in a list. */
export function saleTitle(tr: Tr, x: Sale): string {
  const money = tr.money(Math.abs(x.amount), x.branch);
  if (x.kind === "refund") return tr("Refund · {0}", money);
  if (x.kind !== "exchange") return money;
  return x.amount > 0 ? tr("Exchange · customer paid {0}", money) : x.amount < 0 ? tr("Exchange · gave back {0}", money) : tr("Exchange · same price");
}
/** Stock entries made by a refund or exchange start with that word, in English. */
export const noteText = (tr: Tr, note: string) =>
  note.replace(/^Refund(?= · |$)/, tr("Refund")).replace(/^Exchange(?= · |$)/, tr("Exchange")).replace(/^Receipt (\d+)(?= · |$)/, (_, n) => tr("Receipt {0}", n));

type Way = "pays" | "same" | "back";

/** A customer brings something back: for money (refund) or for something else (exchange). */
export function ReturnForm({ branch, by, approved, notify, onDone, onCancel }: {
  branch: Branch;
  by: string;
  /** The admin's stock changes count straight away; other people's wait for approval. */
  approved: boolean;
  notify: (m: string) => void;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const tr = useT();
  const { s, d } = useStore();
  const blank = { backId: "", backQty: "", nextId: "", nextQty: "", note: "" };
  const [kind, setKind] = useState<"refund" | "exchange">("refund");
  const [f, setF] = useState(blank);
  // The amount is worked out from the sale prices until someone types their own.
  const [typed, setTyped] = useState<{ way: Way; amount: string } | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const back = s.fabrics.find((x) => x.id === f.backId);
  const next = kind === "exchange" ? s.fabrics.find((x) => x.id === f.nextId) : undefined;
  const [backQty, nextQty] = [Number(f.backQty), Number(f.nextQty)];
  const worth = (x: Fabric | undefined, n: number) => (x && x.price > 0 && n > 0 ? round3(x.price * n) : null);
  const [backWorth, nextWorth] = [worth(back, backQty), worth(next, nextQty)];
  const gap = backWorth !== null && nextWorth !== null ? round3(nextWorth - backWorth) : null;
  const auto: { way: Way; amount: string } = kind === "refund"
    ? { way: "back", amount: backWorth === null ? "" : String(backWorth) }
    : gap === null ? { way: "same", amount: "" } : { way: gap > 0 ? "pays" : gap < 0 ? "back" : "same", amount: gap ? String(Math.abs(gap)) : "" };
  const { way, amount } = typed ?? auto;
  const needsMoney = kind === "refund" || way !== "same";
  const n = needsMoney ? Number(amount) : 0;
  const cur = tr.cur(branch);

  const inStock = next ? next.qty + (approved && back?.id === next.id && backQty > 0 ? backQty : 0) : 0;
  const err = (back && !(backQty > 0)) || (next && !(nextQty > 0)) ? tr("Enter how much fabric")
    : next && nextQty > inStock ? tr("Only {0} in stock", `${fmtQty(inStock)} ${tr.unit(next.unit)}`)
    : kind === "exchange" && !(back && next) && !f.note.trim() ? tr("Choose both fabrics, or write in the note what was exchanged")
    : needsMoney && amount.trim() === "" ? tr("Enter an amount above 0")
    : needsMoney ? tr(checkMoney(n)) : "";

  const fabricField = (id: "backId" | "nextId", qty: "backQty" | "nextQty", title: string, x: Fabric | undefined) => (
    <>
      <label><span className="label">{title}</span>
        <select className="fld" value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value })}>
          <option value="">{tr("Not one of the fabrics")}</option>
          {s.fabrics.map((y) => <option key={y.id} value={y.id}>{tr("{0} ({1} left)", tr.fab(y), `${fmtQty(y.qty)} ${tr.unit(y.unit)}`)}</option>)}
        </select>
      </label>
      {x && (
        <label><span className="label">{tr("How much ({0})", tr.unit(x.unit))}</span>
          <input className="fld" type="number" min="0" step="any" inputMode="decimal" value={f[qty]} onChange={(e) => setF({ ...f, [qty]: e.target.value })} placeholder={tr("e.g. 2.5")} />
        </label>
      )}
    </>
  );

  return (
    <form
      style={{ display: "grid", gap: 14 }}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        if (err || sending.current) return;
        sending.current = true;
        setBusy(true);
        const ok = await d({
          type: "addReturn",
          approved,
          ret: {
            kind, branch, by, note: f.note.trim(), amount: way === "pays" ? n : -n || 0,
            back: back ? { fabricId: back.id, qty: backQty } : null, next: next ? { fabricId: next.id, qty: nextQty } : null,
          },
        });
        sending.current = false;
        setBusy(false);
        if (!ok) return; // the form stays open, nothing typed is lost
        const saved = kind === "refund" ? tr("Refund of {0} saved", tr.money(n, branch)) : tr("Exchange saved");
        notify(!approved && (back || next) ? tr("{0}. The stock changes once it's approved.", saved) : saved);
        setF(blank); setTyped(null); setTried(false);
        onDone?.();
      }}
    >
      <div className="seg" role="group" aria-label={tr("Refund or exchange")}>
        <button type="button" aria-pressed={kind === "refund"} onClick={() => { setKind("refund"); setTyped(null); }}>{tr("Refund")}</button>
        <button type="button" aria-pressed={kind === "exchange"} onClick={() => { setKind("exchange"); setTyped(null); }}>{tr("Exchange")}</button>
      </div>
      {fabricField("backId", "backQty", tr("What came back"), back)}
      {kind === "exchange" && fabricField("nextId", "nextQty", tr("What the customer takes instead"), next)}
      {kind === "exchange" && (
        <div role="group" aria-label={tr("Price difference")}>
          <span className="label">{tr("Price difference")}</span>
          <div className="seg three small">
            {([["pays", tr("Customer pays")], ["same", tr("Same price")], ["back", tr("We give back")]] as [Way, string][]).map(([k, text]) => (
              <button key={k} type="button" aria-pressed={way === k} onClick={() => setTyped({ way: k, amount: k === "same" ? "" : amount })}>{text}</button>
            ))}
          </div>
        </div>
      )}
      {needsMoney && (
        <label>
          <span className="label">{kind === "refund" ? tr("Money given back ({0})", cur) : tr("Amount ({0})", cur)}</span>
          <div className="money" dir="ltr">
            <span>{cur}</span>
            <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={amount} onChange={(e) => setTyped({ way, amount: e.target.value })} placeholder="0.000" />
          </div>
        </label>
      )}
      {!typed && amount !== "" && <p className="hint">{tr("Worked out from the sale prices. Change it if the customer paid something else.")}</p>}
      <label>
        <span className="label">{tr("Note (optional)")}</span>
        <input className="fld" dir="auto" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={tr("Invoice number or customer")} maxLength={120} />
      </label>
      <p className="hint">{approved
        ? tr("What came back is added to the stock, and what the customer takes is taken off.")
        : tr("The money counts straight away. The stock changes once it's approved.")}</p>
      {tried && err && <div className="err" role="alert">{err}</div>}
      <div className={onCancel ? "row2" : undefined}>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>{tr("Cancel")}</button>}
        <button className="btn" style={onCancel ? undefined : { width: "100%", minHeight: 52, fontSize: 15 }} disabled={busy}>
          {busy ? tr("Saving…") : kind === "refund" ? tr("Save refund") : tr("Save exchange")}
        </button>
      </div>
    </form>
  );
}
