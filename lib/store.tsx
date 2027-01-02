"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  FABRICS, FABRIC_TYPES, PEOPLE, REQUEST_FIELDS, SUPPLIERS, checkFields, checkMoney, receiptTotal, checkSupplier, checkType, seedEntries, seedOrders, seedRequests, seedSales, unitFor,
  type Branch, type Entry, type Fabric, type FabricDetails, type FabricFields, type FabricRequest, type Order, type Person, type Client, type ClientFields, type ClientReceipt, type Return, type Sale, type Supplier, type SupplierFields, type TypeRow,
} from "./data";
import { fetchAll, remote } from "./remote";
import { barcode13, nextBarcode } from "./barcode";
import { isShared, supabase } from "./supabase";

type State = {
  fabrics: Fabric[]; entries: Entry[]; requests: FabricRequest[]; orders: Order[]; people: Person[]; sales: Sale[]; suppliers: Supplier[]; types: TypeRow[]; clients: Client[]; receipts: ClientReceipt[];
  userId: string; lang: "en" | "ar";
  /** The branch the admin is looking at. Input users always see their own branch. */
  branch: Branch;
};

export type Action =
  | { type: "load"; state: Partial<State> }
  | { type: "setUser"; userId: string }
  | { type: "setLang"; lang: "en" | "ar" }
  | { type: "saveEntry"; entry: Omit<Entry, "id" | "at" | "status">; approved?: boolean }
  | { type: "review"; id: string; ok: boolean }
  | { type: "addFabric"; fabric: NewFabric }
  | { type: "editFabric"; id: string; details: FabricDetails; qty: number; reorder: number; price: number; cost: number; /** A new photo, "" to remove it; left out when unchanged. */ photo?: string }
  /** What a sub-admin may change on a fabric. */
  | { type: "manageFabric"; id: string; reorder: number; supplierId: string; photo?: string }
  | { type: "deleteFabric"; id: string }
  | { type: "createOrder"; fabricId: string; qty: number }
  | { type: "receiveOrder"; id: string }
  | { type: "setRole"; id: string; role: Person["role"] }
  | { type: "requestFabric"; kind: "add" | "edit"; fabricId: string | null; data: Partial<FabricFields>; by: string }
  | { type: "reviewRequest"; id: string; ok: boolean; supplierId?: string; reorder?: number }
  | { type: "addSale"; sale: Omit<Sale, "id" | "at" | "kind"> }
  | { type: "addReturn"; ret: Return; approved: boolean }
  | { type: "deleteSale"; id: string }
  | { type: "addClient"; client: ClientFields }
  | { type: "editClient"; id: string; client: ClientFields }
  | { type: "deleteClient"; id: string }
  | { type: "addReceipt"; receipt: Omit<ClientReceipt, "id" | "number" | "client" | "total" | "at" | "cancelled"> }
  | { type: "payReceipt"; id: string; amount: number }
  | { type: "cancelReceipt"; id: string }
  | { type: "viewBranch"; branch: Branch }
  | { type: "setPersonBranch"; id: string; branch: Branch }
  | { type: "addSupplier"; supplier: SupplierFields }
  | { type: "editSupplier"; id: string; supplier: SupplierFields }
  | { type: "deleteSupplier"; id: string }
  | { type: "addType"; name: string; nameAr: string }
  | { type: "deleteType"; name: string }
  | { type: "reset" };

/** A fabric to add. `barcode` is the supplier's own, when there is one; otherwise it is given one. */
export type NewFabric = Omit<Fabric, "id" | "barcode"> & { barcode?: string };

const uid = () => Math.random().toString(36).slice(2, 9);

function fresh(): State {
  const now = Date.now();
  return {
    fabrics: FABRICS, entries: seedEntries(now), requests: seedRequests(now), orders: seedOrders(now), people: PEOPLE, sales: seedSales(now), suppliers: SUPPLIERS, types: FABRIC_TYPES, clients: [], receipts: [],
    userId: "admin", lang: "en", branch: "kw",
  };
}
const empty: State = { fabrics: [], entries: [], requests: [], orders: [], people: [], sales: [], suppliers: [], types: [], clients: [], receipts: [], userId: "", lang: "en", branch: "kw" };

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
    case "addFabric": {
      const own = barcode13(a.fabric.barcode ?? "");
      const free = own && !s.fabrics.some((f) => f.branch === a.fabric.branch && f.barcode === own);
      return { ...s, fabrics: [...s.fabrics, { ...a.fabric, id: uid(), barcode: free ? own : nextBarcode(a.fabric.branch, s.fabrics.map((f) => f.barcode)) }] };
    }
    case "editFabric":
      if (checkFields(a.details, "add")) return s;
      return { ...s, fabrics: s.fabrics.map((f) => (f.id === a.id ? { ...f, ...a.details, qty: a.qty, reorder: a.reorder, price: a.price, cost: a.cost, photo: a.photo ?? f.photo } : f)) };
    case "manageFabric":
      return { ...s, fabrics: s.fabrics.map((f) => (f.id === a.id ? { ...f, reorder: a.reorder, supplierId: a.supplierId, photo: a.photo ?? f.photo } : f)) };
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
        const branch = s.people.find((p) => p.id === r.by)?.branch ?? "kw";
        const fabric: Fabric = {
          id: uid(), branch, barcode: nextBarcode(branch, s.fabrics.map((f) => f.barcode)), price: 0, cost: 0, photo: "", name: (d.name ?? "").trim(), colour: (d.colour ?? "").trim(), nameAr: d.nameAr ?? "", colourAr: d.colourAr ?? "",
          type, hex: d.hex ?? "#cccccc", qty: Math.max(0, d.qty ?? 0), reorder: Math.max(0, a.reorder ?? 10), unit: d.unit ?? unitFor(type),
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
        return next;
      });
      return { ...s, requests, fabrics };
    }
    case "addSale":
      if (checkMoney(a.sale.amount)) return s;
      return { ...s, sales: [{ ...a.sale, kind: "sale", amount: Math.round(a.sale.amount * 1000) / 1000, id: uid(), at: Date.now() }, ...s.sales] };
    case "addReturn": {
      const { back, next, ...sale } = a.ret;
      const now = Date.now();
      const word = sale.kind === "refund" ? "Refund" : "Exchange";
      const entry = (kind: Entry["kind"], x: { fabricId: string; qty: number }): Entry =>
        ({ id: uid(), kind, ...x, note: sale.note ? `${word} · ${sale.note}` : word, by: sale.by, at: now, status: a.approved ? "approved" : "waiting" });
      const entries = [...(back ? [entry("received", back)] : []), ...(next ? [entry("used", next)] : [])];
      const fabrics = a.approved ? entries.reduce((fs, e) => addQty(fs, e.fabricId, e.kind === "used" ? -e.qty : e.qty), s.fabrics) : s.fabrics;
      return { ...s, fabrics, entries: [...entries, ...s.entries], sales: [{ ...sale, amount: Math.round(sale.amount * 1000) / 1000, id: uid(), at: now }, ...s.sales] };
    }
    case "deleteSale":
      return { ...s, sales: s.sales.filter((x) => x.id !== a.id) };
    case "addClient":
      return { ...s, clients: [...s.clients, { ...a.client, id: uid() }] };
    case "editClient":
      return { ...s, clients: s.clients.map((x) => (x.id === a.id ? { ...a.client, id: x.id } : x)) };
    case "deleteClient":
      return s.receipts.some((r) => r.clientId === a.id) ? s : { ...s, clients: s.clients.filter((x) => x.id !== a.id) };
    case "addReceipt": {
      const now = Date.now();
      const number = Math.max(1000, ...s.receipts.map((r) => r.number)) + 1;
      const r: ClientReceipt = { ...a.receipt, id: uid(), number, client: s.clients.find((x) => x.id === a.receipt.clientId)?.name ?? "", total: receiptTotal(a.receipt.items), at: now, cancelled: false };
      const note = `Receipt ${number} · ${r.client}`;
      const mine = r.items.filter((l) => l.fabricId);
      return {
        ...s,
        receipts: [r, ...s.receipts],
        fabrics: mine.reduce((fs, l) => addQty(fs, l.fabricId!, -l.qty), s.fabrics),
        entries: [...mine.map((l): Entry => ({ id: uid(), kind: "used", fabricId: l.fabricId!, qty: l.qty, note, by: r.by, at: now, status: "approved" })), ...s.entries],
        sales: [{ id: `receipt-${r.id}`, kind: "sale", branch: r.branch, amount: r.total, note, by: r.by, at: now }, ...s.sales],
      };
    }
    case "payReceipt":
      return { ...s, receipts: s.receipts.map((r) => (r.id === a.id ? { ...r, paid: Math.min(r.total, Math.round((r.paid + a.amount) * 1000) / 1000) } : r)) };
    case "cancelReceipt": {
      const r = s.receipts.find((x) => x.id === a.id);
      if (!r || r.cancelled) return s;
      return {
        ...s,
        receipts: s.receipts.map((x) => (x.id === a.id ? { ...x, cancelled: true } : x)),
        fabrics: r.items.reduce((fs, l) => (l.fabricId ? addQty(fs, l.fabricId, l.qty) : fs), s.fabrics),
        sales: s.sales.filter((x) => x.id !== `receipt-${r.id}`),
      };
    }
    case "viewBranch":
      return { ...s, branch: a.branch };
    case "setPersonBranch":
      return { ...s, people: s.people.map((p) => (p.id === a.id ? { ...p, branch: a.branch } : p)) };
    case "addSupplier":
      if (checkSupplier(a.supplier)) return s;
      return { ...s, suppliers: [...s.suppliers, { ...a.supplier, id: uid() }] };
    case "editSupplier":
      if (checkSupplier(a.supplier)) return s;
      return { ...s, suppliers: s.suppliers.map((x) => (x.id === a.id ? { ...a.supplier, id: x.id } : x)) };
    case "deleteSupplier":
      if (s.fabrics.some((f) => f.supplierId === a.id)) return s;
      return { ...s, suppliers: s.suppliers.filter((x) => x.id !== a.id) };
    case "addType":
      if (checkType(a.name, s.types)) return s;
      return { ...s, types: [...s.types, { name: a.name, nameAr: a.nameAr }] };
    case "deleteType":
      if (s.fabrics.some((f) => f.type === a.name)) return s;
      return { ...s, types: s.types.filter((t) => t.name !== a.name) };
    case "reset":
      return { ...fresh(), userId: s.userId, lang: s.lang, branch: s.branch };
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
    case "editFabric": {
      const err = checkFields(a.details, "add");
      if (err) throw new Error(err);
      return remote.editFabric(a.id, a.details, a.qty, a.reorder, a.price, a.cost, a.photo);
    }
    case "manageFabric":
      return remote.manageFabric(a.id, a.reorder, a.supplierId, a.photo);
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
    case "addSale": {
      const err = checkMoney(a.sale.amount);
      if (err) throw new Error(err);
      return remote.addSale(a.sale.branch, a.sale.amount, a.sale.note);
    }
    case "addReturn":
      return remote.addReturn(a.ret);
    case "addClient":
      return remote.addClient(a.client);
    case "editClient":
      return remote.editClient(a.id, a.client);
    case "deleteClient":
      return remote.deleteClient(a.id);
    case "addReceipt":
      return remote.addReceipt(a.receipt);
    case "payReceipt":
      return remote.payReceipt(a.id, a.amount);
    case "cancelReceipt":
      return remote.cancelReceipt(a.id);
    case "deleteSale":
      return remote.deleteSale(a.id);
    case "setPersonBranch":
      return remote.setPersonBranch(a.id, a.branch);
    case "addSupplier":
    case "editSupplier": {
      const err = checkSupplier(a.supplier);
      if (err) throw new Error(err);
      return remote.saveSupplier(a.type === "editSupplier" ? a.id : null, a.supplier);
    }
    case "addType":
      return remote.addType(a.name, a.nameAr);
    case "deleteType":
      return remote.deleteType(a.name);
    case "deleteSupplier":
      return remote.deleteSupplier(a.id);
  }
}

type Auth = {
  shared: boolean;
  ready: boolean;
  session: Session | null;
  signOut: () => Promise<void>;
  /** A recovery code to show once, or "". */
  recoveryCode: string;
  setRecoveryCode: (code: string) => void;
};

type Ctx = {
  /** What this person sees now: fabrics (and their orders) of the current branch only. */
  s: State;
  /** Everything loaded, all branches (for the admin's queue and sales totals). */
  all: State;
  /** The branch being shown: the admin's choice, or the input user's own branch. */
  branch: Branch;
  /** Makes a change. Resolves to true once it is saved, false if it was not (the reason is in `error`). */
  d: (a: Action) => Promise<boolean>; auth: Auth; error: string; clearError: () => void; loaded: boolean;
};
const C = createContext<Ctx | null>(null);
const KEY = "bella-roog-inventory-v3";
const LANG_KEY = "bella-roog-lang";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, dispatch] = useReducer(reducer, undefined, () => (isShared ? empty : fresh()));
  const [session, setSession] = useState<Session | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [ready, setReady] = useState(!isShared);
  const [loaded, setLoaded] = useState(!isShared);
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
      if (raw) {
        const saved = { ...fresh(), ...JSON.parse(raw) } as State;
        // Demo data saved before barcodes existed: give each fabric one.
        const fabrics: Fabric[] = [];
        for (const f of saved.fabrics) {
          fabrics.push(f.barcode ? { ...f, photo: f.photo ?? "" } : { ...f, photo: f.photo ?? "", barcode: nextBarcode(f.branch, [...saved.fabrics, ...fabrics].map((x) => x.barcode ?? "")) });
        }
        dispatch({ type: "load", state: { ...saved, fabrics } });
      }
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
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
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
        // Everything but the language: this runs before the remembered language is in place.
        const { lang: _, ...blank } = empty;
        dispatch({ type: "load", state: blank });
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
      .on("postgres_changes", { event: "*", schema: "public", table: "sales" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "fabric_costs" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "suppliers" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "fabric_types" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_receipts" }, later)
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
    async (a: Action): Promise<boolean> => {
      if (!isShared || a.type === "setLang" || a.type === "load" || a.type === "viewBranch") {
        dispatch(a);
        return true;
      }
      if (a.type === "setUser" || a.type === "reset") return true;
      try {
        await runRemote(a);
      } catch (e) {
        const m = e instanceof Error ? e.message : "Something went wrong";
        setError(/load failed|failed to fetch|network/i.test(m) ? "Not saved: no internet connection. Try again." : `Not saved: ${m}`);
        refresh();
        return false;
      }
      await refresh();
      return true;
    },
    [refresh],
  );

  const me = s.people.find((p) => p.id === s.userId);
  const branch: Branch = me?.role === "admin" ? s.branch : me?.branch ?? "kw";
  const view = useMemo(() => {
    const fabrics = s.fabrics.filter((f) => f.branch === branch);
    const ids = new Set(fabrics.map((f) => f.id));
    return { ...s, fabrics, orders: s.orders.filter((o) => ids.has(o.fabricId)) };
  }, [s, branch]);

  const clearError = useCallback(() => setError(""), []);
  const auth: Auth = {
    shared: isShared,
    ready,
    session,
    signOut: async () => {
      setRecoveryCode("");
      await supabase?.auth.signOut();
    },
    recoveryCode,
    setRecoveryCode,
  };

  return (
    <C.Provider value={{ s: view, all: s, branch, d, auth, error, clearError, loaded }}>{children}</C.Provider>
  );
}

export function useStore() {
  const c = useContext(C);
  if (!c) throw new Error("useStore must be inside StoreProvider");
  return c;
}
