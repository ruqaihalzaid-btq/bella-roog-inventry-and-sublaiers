"use client";

import { useEffect, useState } from "react";
import { BRANCHES, BRANCH_IDS, checkMoney, fmtMoney, fmtWhen, type Branch, type Sale } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Dialog, Icon } from "./ui";

const startOfDay = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
const startOfMonth = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const sum = (xs: Sale[]) => Math.round(xs.reduce((a, x) => a + x.amount, 0) * 1000) / 1000;

export default function Sales({ notify }: { notify: (m: string) => void }) {
  const { all, branch, d } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState("");
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const today = startOfDay(now);
  const month = startOfMonth(now);
  const lastMonth = startOfMonth(month - 1);
  const totals = (b: Branch) => {
    const xs = all.sales.filter((x) => x.branch === b);
    return {
      today: sum(xs.filter((x) => x.at >= today)),
      month: sum(xs.filter((x) => x.at >= month)),
      last: sum(xs.filter((x) => x.at >= lastMonth && x.at < month)),
      count: xs.filter((x) => x.at >= today).length,
    };
  };
  const list = all.sales.filter((x) => x.branch === branch).sort((a, b) => b.at - a.at).slice(0, 30);
  const who = (id: string) => all.people.find((p) => p.id === id)?.name ?? "Removed user";
  const B = BRANCHES[branch];

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">Both branches</div>
          <h1>Sales</h1>
          <div className="ar">المبيعات</div>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Record sale · {B.flag} {B.cur}
        </button>
      </header>

      <section className="tiles two" aria-label="Sales totals">
        {BRANCH_IDS.map((b) => {
          const t = totals(b);
          return (
            <div key={b} className={b === branch ? "tile dark" : "tile"}>
              <span className="lbl">{BRANCHES[b].flag} {BRANCHES[b].name} · today</span>
              <span className="big">{fmtMoney(t.today, b)}</span>
              <span className="sub">
                {t.count} {t.count === 1 ? "sale" : "sales"} today · this month {fmtMoney(t.month, b)} · last month {fmtMoney(t.last, b)}
              </span>
            </div>
          );
        })}
      </section>
      <p className="hint">Kuwait is counted in KD and Bahrain in BD. The two are never added together.</p>

      <section className="panel" aria-label={`${B.name} sales`}>
        <div className="panel-h">
          <h2 className="sec">{B.flag} {B.name} sales</h2>
          <span className="eyebrow">Latest {list.length}</span>
        </div>
        {list.length === 0 && <div className="empty">No sales recorded in {B.name} yet.</div>}
        {list.map((x) => (
          <div className="list-row" key={x.id}>
            <span className="sale-ic" aria-hidden="true"><Icon name="sales" size={18} /></span>
            <div className="what">
              <b>{fmtMoney(x.amount, x.branch)}</b>
              <span>
                {who(x.by)} · {fmtWhen(x.at, now)}
                {x.note ? ` · ${x.note}` : ""}
              </span>
            </div>
            <button
              className={removing === x.id ? "btn red sm" : "btn ghost sm"}
              onClick={() => {
                if (removing !== x.id) return setRemoving(x.id);
                d({ type: "deleteSale", id: x.id });
                setRemoving("");
                notify("Sale removed");
              }}
            >
              {removing === x.id ? "Tap again to remove" : "Remove"}
            </button>
          </div>
        ))}
      </section>

      {adding && <AddSale onClose={() => setAdding(false)} notify={notify} />}
    </>
  );
}

function AddSale({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const { d, branch, all } = useStore();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const n = Number(amount);
  const err = amount.trim() === "" ? "Enter an amount above 0" : checkMoney(n);
  const B = BRANCHES[branch];
  return (
    <Dialog title={`Record sale · ${B.flag} ${B.name}`} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (err) return;
          d({ type: "addSale", sale: { branch, amount: n, note: note.trim(), by: all.userId } });
          notify(`${fmtMoney(n, branch)} sale recorded in ${B.name}`);
          onClose();
        }}
      >
        <label>
          <span className="label">Amount ({B.cur})</span>
          <div className="money">
            <span>{B.cur}</span>
            <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.000" />
          </div>
        </label>
        <label>
          <span className="label">Note (optional)</span>
          <input className="fld" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Invoice number or customer" maxLength={120} />
        </label>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn">Save sale</button>
        </div>
      </form>
    </Dialog>
  );
}
