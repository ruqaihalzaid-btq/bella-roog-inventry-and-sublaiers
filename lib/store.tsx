"use client";

import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  FABRICS, PEOPLE, REQUEST_FIELDS, checkFields, seedEntries, seedOrders, seedRequests, unitFor,
  type Entry, type Fabric, type FabricFields, type FabricRequest, type Order, type Person,
} from "./data";
import { fetchAll, remote } from "./remote";
import { isShared, supabase } from "./supabase";

type State = {
  fabrics: Fabric[]; entries: Entry[]; requests: FabricRequest[]; orders: Order[]; people: Person[]; userId: string; lang: "en" | "ar";
};

export type Action =
  | { type: "load"; state: Partial<State> }
  | { type: "setUser"; userId: string }
  | { type: "setLang"; lang: "en" | "ar" }
  | { type: "saveEntry"; entry: Omit<Entry, "id" | "at" | "status">; approved?: boolean }
  | { type: "review"; id: string; ok: boolean }
  | { type: "addFabric"; fabric: Omit<Fabric, "id"> }
  | { type: "editFabric"; id: string; qty: number; reorder: number }
  | { type: "deleteFabric"; id: string }
  | { type: "createOrder"; fabricId: string; qty: number }
  | { type: "receiveOrder"; id: string }
  | { type: "setRole"; id: string; role: Person["role"] }
  | { type: "requestFabric"; kind: "add" | "edit"; fabricId: string | null; data: Partial<FabricFields>; by: string }
  | { type: "reviewRequest"; id: string; ok: boolean; supplierId?: string; reorder?: number }
  | { type: "reset" };

const uid = () => Math.random().toString(36).slice(2, 9);

function fresh(): State {
  const now = Date.now();
  return {
    fabrics: FABRICS, entries: seedEntries(now), requests: seedRequests(now), orders: seedOrders(now), people: PEOPLE, userId: "admin", lang: "en",
  };
}
const empty: State = { fabrics: [], entries: [], requests: [], orders: [], people: [], userId: "", lang: "en" };

function addQty(fabrics: Fabric[], id: string, delta: number): Fabric[] {
  return fabrics.map((f) => (f.id === id ? { ...f, qty: Math.max(0, Math.round((f.qty + delta) * 10) / 10) } : f));
}

// Local demo: every change happens in this browser only.
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "load":
      return { ...s, ...a.state };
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
    case "setRole":
      return { ...s, people: s.people.map((p) => (p.id === a.id ? { ...p, role: a.role } : p)) };
    case "requestFabric": {
      if (checkFields(a.data, a.kind)) return s;
      const r: FabricRequest = { id: uid(), kind: a.kind, fabricId: a.fabricId, data: a.data, by: a.by, at: Date.now(), status: "waiting" };
      return { ...s, requests: [r, ...s.requests] };
    }
    case "reviewRequest": {
      const r = s.requests.find((x) => x.id === a.id);
      if (!r || r.status !== "waiting") return s;
      const requests = s.requests.map((x) => (x.id === a.id ? { ...x, status: a.ok ? ("approved" as const) : ("rejected" as const) } : x));
      if (!a.ok) return { ...s, requests };
      if (r.kind === "add") {
        const d = r.data;
        const type = d.type ?? "Velvet";
        const fabric: Fabric = {
          id: uid(), name: (d.name ?? "").trim(), colour: (d.colour ?? "").trim(), nameAr: d.nameAr ?? "", colourAr: d.colourAr ?? "",
          type, hex: d.hex ?? "#cccccc", qty: Math.max(0, d.qty ?? 0), reorder: Math.max(0, a.reorder ?? 10), unit: unitFor(type),
          supplierId: a.supplierId ?? "s1",
        };
        return { ...s, requests, fabrics: [...s.fabrics, fabric] };
      }
      if (!s.fabrics.some((f) => f.id === r.fabricId)) return s;
      const fabrics = s.fabrics.map((f) => {
        if (f.id !== r.fabricId) return f;
        const next = { ...f };
        for (const k of REQUEST_FIELDS) if (r.data[k] !== undefined) (next as Record<string, unknown>)[k] = r.data[k];
        next.qty = Math.max(0, next.qty);
        next.unit = unitFor(next.type);
        return next;
      });
      return { ...s, requests, fabrics };
    }
    case "reset":
      return { ...fresh(), userId: s.userId, lang: s.lang };
  }
}

// Shared database: send the change, then reload what this person may see.
async function runRemote(a: Action) {
  switch (a.type) {
    case "saveEntry":
      return a.approved
        ? remote.adminEntry(a.entry.kind, a.entry.fabricId, a.entry.qty)
        : remote.addEntry(a.entry.kind, a.entry.fabricId, a.entry.qty, a.entry.note);
    case "review":
      return remote.review(a.id, a.ok);
    case "addFabric":
      return remote.addFabric(a.fabric);
    case "editFabric":
      return remote.editFabric(a.id, a.qty, a.reorder);
    case "deleteFabric":
      return remote.deleteFabric(a.id);
    case "createOrder":
      return remote.createOrder(a.fabricId, a.qty);
    case "receiveOrder":
      return remote.receiveOrder(a.id);
    case "setRole":
      return remote.setRole(a.id, a.role);
    case "requestFabric": {
      const err = checkFields(a.data, a.kind);
      if (err) throw new Error(err);
      return remote.requestFabric(a.kind, a.fabricId, a.data);
    }
    case "reviewRequest":
      return remote.reviewRequest(a.id, a.ok, a.supplierId, a.reorder);
  }
}

type Auth = {
  shared: boolean;
  ready: boolean;
  session: Session | null;
  recovering: boolean;
  signOut: () => Promise<void>;
  doneRecovering: () => void;
};

type Ctx = { s: State; d: (a: Action) => void; auth: Auth; error: string; clearError: () => void; loaded: boolean };
const C = createContext<Ctx | null>(null);
const KEY = "bella-roog-inventory-v2";
const LANG_KEY = "bella-roog-lang";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, dispatch] = useReducer(reducer, undefined, () => (isShared ? empty : fresh()));
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!isShared);
  const [loaded, setLoaded] = useState(!isShared);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");
  const localLoaded = useRef(false);
  const userId = session?.user.id ?? "";

  // Local demo: restore and save this browser's data.
  useEffect(() => {
    if (isShared) {
      try {
        const lang = localStorage.getItem(LANG_KEY);
        if (lang === "ar" || lang === "en") dispatch({ type: "setLang", lang });
      } catch {}
      return;
    }
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) dispatch({ type: "load", state: { ...fresh(), ...JSON.parse(raw), people: PEOPLE } });
    } catch {}
    localLoaded.current = true;
  }, []);
  useEffect(() => {
    try {
      if (isShared) localStorage.setItem(LANG_KEY, s.lang);
      else if (localLoaded.current) localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }, [s]);

  // Shared: follow the signed-in session.
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) return;
    try {
      const data = await fetchAll();
      dispatch({ type: "load", state: { ...data, userId } });
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load data");
    }
  }, [userId]);

  // Shared: load data and listen for changes from other phones.
  useEffect(() => {
    if (!supabase || !userId) {
      if (isShared) {
        dispatch({ type: "load", state: { ...empty, lang: s.lang } });
        setLoaded(false);
      }
      return;
    }
    refresh();
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(t);
      t = setTimeout(refresh, 300);
    };
    const ch = supabase
      .channel("bella-roog-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "fabrics" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "entries" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "fabric_requests" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, later)
      .subscribe();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", onFocus);
      supabase?.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, refresh]);

  const d = useCallback(
    (a: Action) => {
      if (!isShared || a.type === "setLang" || a.type === "load") return dispatch(a);
      if (a.type === "setUser" || a.type === "reset") return;
      runRemote(a)
        .then(refresh)
        .catch((e) => {
          setError(e instanceof Error ? e.message : "Something went wrong");
          refresh();
        });
    },
    [refresh],
  );

  const auth: Auth = {
    shared: isShared,
    ready,
    session,
    recovering,
    signOut: async () => {
      await supabase?.auth.signOut();
    },
    doneRecovering: () => setRecovering(false),
  };

  return (
    <C.Provider value={{ s, d, auth, error, clearError: () => setError(""), loaded }}>{children}</C.Provider>
  );
}

export function useStore() {
  const c = useContext(C);
  if (!c) throw new Error("useStore must be inside StoreProvider");
  return c;
}
