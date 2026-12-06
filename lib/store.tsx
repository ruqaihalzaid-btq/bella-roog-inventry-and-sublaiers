"use client";

import { createContext, useContext, useEffect, useReducer, useRef, type ReactNode } from "react";
import { FABRICS, seedEntries, seedOrders, type Entry, type Fabric, type Order } from "./data";

type State = { fabrics: Fabric[]; entries: Entry[]; orders: Order[]; userId: string; lang: "en" | "ar" };

type Action =
  | { type: "load"; state: State }
  | { type: "setUser"; userId: string }
  | { type: "setLang"; lang: "en" | "ar" }
  | { type: "saveEntry"; entry: Omit<Entry, "id" | "at" | "status">; approved?: boolean }
  | { type: "review"; id: string; ok: boolean }
  | { type: "addFabric"; fabric: Omit<Fabric, "id"> }
  | { type: "editFabric"; id: string; qty: number; reorder: number }
  | { type: "deleteFabric"; id: string }
  | { type: "createOrder"; fabricId: string; qty: number }
  | { type: "receiveOrder"; id: string }
  | { type: "reset" };

const uid = () => Math.random().toString(36).slice(2, 9);

function fresh(): State {
  const now = Date.now();
  return { fabrics: FABRICS, entries: seedEntries(now), orders: seedOrders(now), userId: "admin", lang: "en" };
}

function addQty(fabrics: Fabric[], id: string, delta: number): Fabric[] {
  return fabrics.map((f) => (f.id === id ? { ...f, qty: Math.max(0, Math.round((f.qty + delta) * 10) / 10) } : f));
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "load":
      return a.state;
    case "setUser":
      return { ...s, userId: a.userId };
    case "setLang":
      return { ...s, lang: a.lang };
    case "saveEntry": {
      const e: Entry = { ...a.entry, id: uid(), at: Date.now(), status: a.approved ? "approved" : "waiting" };
      const fabrics = a.approved ? addQty(s.fabrics, e.fabricId, e.kind === "used" ? -e.qty : e.qty) : s.fabrics;
      return { ...s, fabrics, entries: [e, ...s.entries] };
    }
    case "review": {
      const e = s.entries.find((x) => x.id === a.id);
      if (!e || e.status !== "waiting") return s;
      const entries = s.entries.map((x) => (x.id === a.id ? { ...x, status: a.ok ? ("approved" as const) : ("rejected" as const) } : x));
      const fabrics = a.ok ? addQty(s.fabrics, e.fabricId, e.kind === "used" ? -e.qty : e.qty) : s.fabrics;
      return { ...s, entries, fabrics };
    }
    case "addFabric":
      return { ...s, fabrics: [...s.fabrics, { ...a.fabric, id: uid() }] };
    case "editFabric":
      return { ...s, fabrics: s.fabrics.map((f) => (f.id === a.id ? { ...f, qty: a.qty, reorder: a.reorder } : f)) };
    case "deleteFabric":
      return { ...s, fabrics: s.fabrics.filter((f) => f.id !== a.id) };
    case "createOrder":
      return { ...s, orders: [{ id: uid(), fabricId: a.fabricId, qty: a.qty, at: Date.now(), status: "open" }, ...s.orders] };
    case "receiveOrder": {
      const o = s.orders.find((x) => x.id === a.id);
      if (!o || o.status !== "open") return s;
      return {
        ...s,
        orders: s.orders.map((x) => (x.id === a.id ? { ...x, status: "received" as const } : x)),
        fabrics: addQty(s.fabrics, o.fabricId, o.qty),
      };
    }
    case "reset":
      return { ...fresh(), userId: s.userId, lang: s.lang };
  }
}

const KEY = "bella-roog-inventory-v1";
const Ctx = createContext<{ s: State; d: (a: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, d] = useReducer(reducer, undefined, fresh);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) d({ type: "load", state: { ...fresh(), ...JSON.parse(raw) } });
    } catch {}
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }, [s]);

  return <Ctx.Provider value={{ s, d }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useStore must be inside StoreProvider");
  return c;
}
