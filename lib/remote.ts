import type { Entry, Fabric, FabricType, Order, Person } from "./data";
import { supabase } from "./supabase";

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const time = (v: unknown) => new Date(String(v)).getTime();

const toFabric = (r: Row): Fabric => ({
  id: String(r.id), name: String(r.name), colour: String(r.colour), nameAr: String(r.name_ar ?? ""), colourAr: String(r.colour_ar ?? ""),
  type: r.type as FabricType, hex: String(r.hex), qty: num(r.qty), reorder: num(r.reorder), unit: r.unit === "spools" ? "spools" : "m",
  supplierId: String(r.supplier_id),
});
const toEntry = (r: Row): Entry => ({
  id: String(r.id), kind: r.kind === "received" ? "received" : "used", fabricId: String(r.fabric_id), qty: num(r.qty),
  note: String(r.note ?? ""), by: String(r.by), at: time(r.at), status: r.status as Entry["status"],
});
const toOrder = (r: Row): Order => ({
  id: String(r.id), fabricId: String(r.fabric_id), qty: num(r.qty), at: time(r.at), status: r.status === "received" ? "received" : "open",
});
const toPerson = (r: Row): Person => ({
  id: String(r.id), name: String(r.name || r.email || "Unnamed"), nameAr: String(r.name || r.email || ""),
  role: r.role as Person["role"], contact: String(r.email ?? ""),
});

function db() {
  if (!supabase) throw new Error("Shared database is not set up");
  return supabase;
}
function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function fetchAll() {
  const c = db();
  const [f, e, o, p] = await Promise.all([
    c.from("fabrics").select("*").order("created_at"),
    c.from("entries").select("*").order("at", { ascending: false }).limit(200),
    c.from("orders").select("*").order("at", { ascending: false }).limit(100),
    c.from("profiles").select("*").order("created_at"),
  ]);
  return {
    fabrics: (check(f) ?? []).map(toFabric),
    entries: (check(e) ?? []).map(toEntry),
    orders: (check(o) ?? []).map(toOrder),
    people: (check(p) ?? []).map(toPerson),
  };
}

export const remote = {
  addEntry: async (kind: Entry["kind"], fabricId: string, qty: number, note: string) =>
    check(await db().from("entries").insert({ kind, fabric_id: fabricId, qty, note })),
  adminEntry: async (kind: Entry["kind"], fabricId: string, qty: number) =>
    check(await db().rpc("admin_entry", { entry_kind: kind, fabric: fabricId, amount: qty })),
  review: async (id: string, ok: boolean) => check(await db().rpc("review_entry", { entry_id: id, ok })),
  addFabric: async (f: Omit<Fabric, "id">) =>
    check(
      await db().from("fabrics").insert({
        name: f.name, colour: f.colour, name_ar: f.nameAr, colour_ar: f.colourAr, type: f.type, hex: f.hex,
        qty: f.qty, reorder: f.reorder, unit: f.unit, supplier_id: f.supplierId,
      }),
    ),
  editFabric: async (id: string, qty: number, reorder: number) => check(await db().from("fabrics").update({ qty, reorder }).eq("id", id)),
  deleteFabric: async (id: string) => check(await db().from("fabrics").delete().eq("id", id)),
  createOrder: async (fabricId: string, qty: number) => check(await db().from("orders").insert({ fabric_id: fabricId, qty })),
  receiveOrder: async (id: string) => check(await db().rpc("receive_order", { order_id: id })),
  setRole: async (id: string, role: Person["role"]) => check(await db().from("profiles").update({ role }).eq("id", id)),
};
