"use client";

import { useEffect, useState } from "react";
import { SUPPLIERS, fmtQty, fmtWhen } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Swatch } from "./ui";

export default function Orders({ notify }: { notify: (m: string) => void }) {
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
    const sup = SUPPLIERS.find((x) => x.id === f?.supplierId);
    return (
      <div className="list-row">
        <Swatch hex={f?.hex ?? "#ccc"} small />
        <div className="what">
          <b>
            {f ? `${f.name} · ${f.colour}` : "Removed fabric"} — {fmtQty(o.qty)} {f?.unit ?? "m"}
          </b>
          <span>
            {sup?.name} · ordered {fmtWhen(o.at, now).toLowerCase()}
          </span>
        </div>
        {o.status === "open" ? (
          <button
            className="btn sm"
            disabled={!f}
            onClick={() => {
              d({ type: "receiveOrder", id: o.id });
              notify(`${fmtQty(o.qty)} ${f?.unit} added to ${f?.colour}`);
            }}
          >
            Mark received
          </button>
        ) : (
          <span className="pill">Received</span>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="head">
        <div>
          <div className="eyebrow">Purchasing</div>
          <h1>Orders</h1>
          <div className="ar">الطلبات</div>
        </div>
        <a className="btn" href="#suppliers">New order</a>
      </header>
      <section className="panel" aria-label="Open orders">
        <div className="panel-h">
          <h2 className="sec">Open</h2>
          <span className="eyebrow">{open.length} waiting for delivery</span>
        </div>
        {open.length ? open.map((o) => <Row key={o.id} id={o.id} />) : <div className="empty">No open orders.</div>}
      </section>
      {done.length > 0 && (
        <section className="panel" aria-label="Received orders">
          <div className="panel-h">
            <h2 className="sec">Received</h2>
          </div>
          {done.map((o) => <Row key={o.id} id={o.id} />)}
        </section>
      )}
    </>
  );
}
