"use client";

import { useCallback, useEffect, useState } from "react";
import { StoreProvider, useStore } from "@/lib/store";
import { Icon, LOGO, Toast } from "./ui";
import Inventory from "./Inventory";
import Suppliers from "./Suppliers";
import Orders from "./Orders";
import Team from "./Team";
import Entry from "./Entry";
import { Loading, Login, NewPassword, Waiting } from "./Login";

const VIEWS = ["inventory", "suppliers", "orders", "team"] as const;
type View = (typeof VIEWS)[number];
const LABELS: Record<View, string> = { inventory: "Inventory", suppliers: "Suppliers", orders: "Orders", team: "Team" };

function readHash(): View {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS as readonly string[]).includes(h) ? (h as View) : "inventory";
}

function Shell() {
  const { s, d, auth, error, clearError, loaded } = useStore();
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

  if (auth.shared) {
    if (!auth.ready) return <Loading />;
    if (auth.recovering && auth.session) return <NewPassword />;
    if (!auth.session) return <Login />;
    if (!loaded) return <Loading />;
  }

  const me = s.people.find((p) => p.id === s.userId);
  if (auth.shared && (!me || me.role === "pending")) {
    return <Waiting name={me?.name ?? auth.session?.user.email ?? ""} />;
  }
  if (!me) return <Loading />;

  const isAdmin = me.role === "admin";
  const waiting = s.entries.filter((e) => e.status === "waiting").length + s.requests.filter((r) => r.status === "waiting").length;
  const openOrders = s.orders.filter((o) => o.status === "open").length;
  const pendingPeople = s.people.filter((p) => p.role === "pending").length;

  const who = auth.shared ? (
    <div className="me">
      <span>
        <b>{me.name}</b> · {isAdmin ? "Admin" : "Input only"}
      </span>
      <button className="btn ghost sm" onClick={auth.signOut}>
        Sign out
      </button>
    </div>
  ) : (
    <div className="who" role="group" aria-label="Signed in as">
      <span>Demo · signed in as</span>
      <div className="whos">
        {s.people.map((p) => (
          <button key={p.id} type="button" aria-pressed={s.userId === p.id} onClick={() => d({ type: "setUser", userId: p.id })} title={p.name}>
            {p.role === "admin" ? "Admin" : p.name.replace(/[[\]]/g, "")}
          </button>
        ))}
      </div>
    </div>
  );

  const teamCount = waiting + pendingPeople;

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
                {v === "team" && teamCount > 0 && <span className="count" aria-label={`${teamCount} things to check`}>{teamCount}</span>}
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
      {error ? <Toast msg={error} onDone={clearError} bad /> : toast && <Toast msg={toast} onDone={clear} />}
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
