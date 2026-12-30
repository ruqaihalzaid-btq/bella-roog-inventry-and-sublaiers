"use client";

import { useEffect, useState } from "react";
import { fmtQty, fmtWhen } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Swatch } from "./ui";
import { useT } from "@/lib/i18n";

export default function Orders({ notify }: { notify: (m: string) => void }) {
  const tr = useT();
  const { s, d } = useStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const open = s.orders.filter((o) => o.status === "open");
  const done = s.orders.filter((o) => o.status === "received");

  const Row = ({ id }: { id: string }) => {
    const o = s.orders.find((x) => x.id === id)!;
    const f = s.fabrics.find((x) => x.id === o.fabricId);
    const sup = s.suppliers.find((x) => x.id === f?.supplierId);
    return (
      <div className="list-row">
        <Swatch hex={f?.hex ?? "#ccc"} small />
        <div className="what">
          <b>
            {f ? tr.fab(f) : tr("Removed fabric")} — {fmtQty(o.qty)} {tr.unit(f?.unit ?? "m")}
          </b>
          <span>
            {sup?.name} · {tr("ordered {0}", tr.when(o.at, now).toLowerCase())}
          </span>
        </div>
        {o.status === "open" ? (
          <button
            className="btn sm"
            disabled={!f}
            onClick={() => {
              d({ type: "receiveOrder", id: o.id });
              notify(tr("{0} added to {1}", `${fmtQty(o.qty)} ${tr.unit(f?.unit ?? "m")}`, f ? tr.short(f) : ""));
            }}
          >
            {tr("Mark received")}
          </button>
        ) : (
          <span className="pill">{tr("Received")}</span>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">{tr("Purchasing")}</div>
          <h1>{tr("Orders")}</h1>
          <div className="ar">{tr.other("Orders")}</div>
        </div>
        <a className="btn" href="#suppliers">{tr("New order")}</a>
      </header>
      <section className="panel" aria-label={tr("Open orders")}>
        <div className="panel-h">
          <h2 className="sec">{tr("Open")}</h2>
          <span className="eyebrow">{tr("{0} waiting for delivery", open.length)}</span>
        </div>
        {open.length ? open.map((o) => <Row key={o.id} id={o.id} />) : <div className="empty">{tr("No open orders.")}</div>}
      </section>
      {done.length > 0 && (
        <section className="panel" aria-label={tr("Received orders")}>
          <div className="panel-h">
            <h2 className="sec">{tr("Received")}</h2>
          </div>
          {done.map((o) => <Row key={o.id} id={o.id} />)}
        </section>
      )}
    </>
  );
}
