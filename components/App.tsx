"use client";

import { useCallback, useEffect, useState } from "react";
import { PEOPLE } from "@/lib/data";
import { StoreProvider, useStore } from "@/lib/store";
import { Icon, LOGO, Toast } from "./ui";
import Inventory from "./Inventory";
import Suppliers from "./Suppliers";
import Orders from "./Orders";
import Team from "./Team";
import Entry from "./Entry";

const VIEWS = ["inventory", "suppliers", "orders", "team"] as const;
type View = (typeof VIEWS)[number];
const LABELS: Record<View, string> = { inventory: "Inventory", suppliers: "Suppliers", orders: "Orders", team: "Team" };

function readHash(): View {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS as readonly string[]).includes(h) ? (h as View) : "inventory";
}

function Shell() {
  const { s, d } = useStore();
  const [view, setView] = useState<View>("inventory");
  const [toast, setToast] = useState("");
  const notify = useCallback((m: string) => setToast(m), []);
  const clear = useCallback(() => setToast(""), []);

  useEffect(() => {
    const on = () => setView(readHash());
    on();
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, s.userId]);

  const me = PEOPLE.find((p) => p.id === s.userId) ?? PEOPLE[0];
  const isAdmin = me.role === "admin";
  const waiting = s.entries.filter((e) => e.status === "waiting").length;
  const openOrders = s.orders.filter((o) => o.status === "open").length;

  const who = (
    <div className="who" role="group" aria-label="Signed in as">
      <span>Signed in as</span>
      <div className="whos">
        {PEOPLE.map((p) => (
          <button key={p.id} type="button" aria-pressed={s.userId === p.id} onClick={() => d({ type: "setUser", userId: p.id })} title={p.name}>
            {p.role === "admin" ? "Admin" : p.name.replace(/[\[\]]/g, "")}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="shell">
      {isAdmin && (
        <nav className="nav" aria-label="Main">
          <div className="brand">
            <img src={LOGO} alt="Bella Roog — reflect who you are" width={140} height={140} />
            <span>بيلا روج بوتيك</span>
          </div>
          <div className="links">
            {VIEWS.map((v) => (
              <a key={v} href={`#${v}`} aria-current={view === v ? "page" : undefined}>
                <Icon name={v} />
                {LABELS[v]}
                {v === "team" && waiting > 0 && <span className="count" aria-label={`${waiting} entries to review`}>{waiting}</span>}
                {v === "orders" && openOrders > 0 && <span className="count" aria-label={`${openOrders} open orders`}>{openOrders}</span>}
              </a>
            ))}
          </div>
        </nav>
      )}
      <main className="main" style={isAdmin ? undefined : { maxWidth: "none" }}>
        <div className="topbar">
          <div className="mlogo" style={isAdmin ? undefined : { display: "flex" }}>
            <img src={LOGO} alt="Bella Roog" width={48} height={48} />
            <span>بيلا روج بوتيك</span>
          </div>
          {who}
        </div>
        {!isAdmin ? (
          <Entry me={me} notify={notify} />
        ) : view === "inventory" ? (
          <Inventory notify={notify} />
        ) : view === "suppliers" ? (
          <Suppliers notify={notify} />
        ) : view === "orders" ? (
          <Orders notify={notify} />
        ) : (
          <Team notify={notify} />
        )}
      </main>
      {toast && <Toast msg={toast} onDone={clear} />}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
