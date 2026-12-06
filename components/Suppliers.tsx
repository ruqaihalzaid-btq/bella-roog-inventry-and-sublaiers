"use client";

import { useState } from "react";
import { SUPPLIERS, fmtQty, statusOf } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon, Swatch } from "./ui";

export default function Suppliers({ notify }: { notify: (m: string) => void }) {
  const { s, d } = useStore();
  const [shown, setShown] = useState<string | null>(null);

  // Fabrics under their reorder level with no open order yet.
  const needs = s.fabrics.filter((f) => f.qty < f.reorder && !s.orders.some((o) => o.fabricId === f.id && o.status === "open"));
  const [pickId, setPickId] = useState<string>("");
  const pick = needs.find((f) => f.id === pickId) ?? needs[0];
  const [qty, setQty] = useState("40");
  const sup = pick ? SUPPLIERS.find((x) => x.id === pick.supplierId) : undefined;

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
      </header>

      <div className="sup-grid">
        <section className="cards" aria-label="Suppliers">
          {SUPPLIERS.map((x) => {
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
                  <div><dt>Lead time</dt><dd>{x.leadTime}</dd></div>
                  <div><dt>Min. order</dt><dd>{x.minOrder}</dd></div>
                </dl>
                {shown === x.id && <div className="place">Contact: {x.contact}</div>}
                <div className="row2">
                  <button className="btn ghost sm" onClick={() => setShown(shown === x.id ? null : x.id)}>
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
    </>
  );
}
