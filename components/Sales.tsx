"use client";

import { useEffect, useState } from "react";
import { BRANCHES, BRANCH_IDS, checkMoney, fmtMoney, fmtWhen, type Branch, type Sale } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Dialog, Icon } from "./ui";
import { ReturnForm, noteText, saleTitle } from "./Return";
import { useT } from "@/lib/i18n";

const startOfDay = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
const startOfMonth = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const sum = (xs: Sale[]) => Math.round(xs.reduce((a, x) => a + x.amount, 0) * 1000) / 1000;

export default function Sales({ notify }: { notify: (m: string) => void }) {
  const tr = useT();
  const { all, branch, d } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [returning, setReturning] = useState(false);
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
      count: xs.filter((x) => x.at >= today && (x.kind ?? "sale") === "sale").length,
    };
  };
  const list = all.sales.filter((x) => x.branch === branch).sort((a, b) => b.at - a.at).slice(0, 30);
  const who = (id: string) => all.people.find((p) => p.id === id)?.name ?? tr("Removed user");
  const B = BRANCHES[branch];

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">{tr("Both branches")}</div>
          <h1>{tr("Sales")}</h1>
          <div className="ar">{tr.other("Sales")}</div>
        </div>
        <div className="acts">
          <button className="btn ghost" onClick={() => setReturning(true)}>
            <Icon name="swap" size={18} /> {tr("Refund or exchange")}
          </button>
          <button className="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> {tr("Record sale")} · {B.flag} {tr.cur(branch)}
          </button>
        </div>
      </header>

      <section className="tiles two" aria-label={tr("Sales totals")}>
        {BRANCH_IDS.map((b) => {
          const t = totals(b);
          return (
            <div key={b} className={b === branch ? "tile dark" : "tile"}>
              <span className="lbl">{BRANCHES[b].flag} {tr("{0} · today", tr.branch(b))}</span>
              <span className="big">{tr.money(t.today, b)}</span>
              <span className="sub">
                {tr("Sales today: {0} · this month {1} · last month {2}", t.count, tr.money(t.month, b), tr.money(t.last, b))}
              </span>
            </div>
          );
        })}
      </section>
      <p className="hint">{tr("Kuwait is counted in KD and Bahrain in BD. The two are never added together.")}</p>

      <section className="panel" aria-label={tr("{0} sales", tr.branch(branch))}>
        <div className="panel-h">
          <h2 className="sec">{B.flag} {tr("{0} sales", tr.branch(branch))}</h2>
          <span className="eyebrow">{tr("Latest {0}", list.length)}</span>
        </div>
        {list.length === 0 && <div className="empty">{tr("No sales recorded in {0} yet.", tr.branch(branch))}</div>}
        {list.map((x) => (
          <div className="list-row" key={x.id}>
            <span className="sale-ic" aria-hidden="true"><Icon name={(x.kind ?? "sale") === "sale" ? "sales" : "swap"} size={18} /></span>
            <div className="what">
              <b>{saleTitle(tr, x)}</b>
              <span>
                {who(x.by)} · {tr.when(x.at, now)}
                {x.note ? ` · ${noteText(tr, x.note)}` : ""}
              </span>
            </div>
            <button
              className={removing === x.id ? "btn red sm" : "btn ghost sm"}
              onClick={() => {
                if (removing !== x.id) return setRemoving(x.id);
                d({ type: "deleteSale", id: x.id });
                setRemoving("");
                notify((x.kind ?? "sale") === "sale" ? tr("Sale removed") : tr("Removed. The fabric stock stays as it is."));
              }}
            >
              {removing === x.id ? tr("Tap again to remove") : tr("Remove")}
            </button>
          </div>
        ))}
      </section>

      {returning && (
        <Dialog title={tr("Refund or exchange · {0}", `${B.flag} ${tr.branch(branch)}`)} onClose={() => setReturning(false)}>
          <ReturnForm branch={branch} by={all.userId} approved notify={notify} onDone={() => setReturning(false)} onCancel={() => setReturning(false)} />
        </Dialog>
      )}
      {adding && <AddSale onClose={() => setAdding(false)} notify={notify} />}
    </>
  );
}

function AddSale({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const tr = useT();
  const { d, branch, all } = useStore();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const n = Number(amount);
  const err = amount.trim() === "" ? tr("Enter an amount above 0") : checkMoney(n);
  const B = BRANCHES[branch];
  return (
    <Dialog title={tr("Record sale · {0}", `${B.flag} ${tr.branch(branch)}`)} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (err) return;
          d({ type: "addSale", sale: { branch, amount: n, note: note.trim(), by: all.userId } });
          notify(tr("{0} sale recorded in {1}", tr.money(n, branch), tr.branch(branch)));
          onClose();
        }}
      >
        <label>
          <span className="label">{tr("Amount ({0})", tr.cur(branch))}</span>
          <div className="money">
            <span>{tr.cur(branch)}</span>
            <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.000" />
          </div>
        </label>
        <label>
          <span className="label">{tr("Note (optional)")}</span>
          <input className="fld" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Invoice number or customer")} maxLength={120} />
        </label>
        {tried && err && <div className="err" role="alert">{tr(err)}</div>}
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onClose}>{tr("Cancel")}</button>
          <button className="btn">{tr("Save sale")}</button>
        </div>
      </form>
    </Dialog>
  );
}
