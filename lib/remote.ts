import { type Branch, type Entry, type Fabric, type FabricDetails, type FabricFields, type FabricRequest, type FabricType, type Order, type Person, type Client, type ClientFields, type ClientReceipt, type ReceiptLine, type Return, type Sale, type Supplier, type SupplierFields, type TypeRow } from "./data";
import type { Show, ShowFields, Task } from "./calendar";
import { TABLES, type Table, type Tables } from "./backup";
import { photoBlob } from "./photo";
import { phoneFromLogin, showPhone } from "./phone";
import { supabase } from "./supabase";

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const time = (v: unknown) => new Date(String(v)).getTime();

const branchOf = (v: unknown): Branch => (v === "bh" ? "bh" : "kw");
const toFabric = (r: Row, costs: Map<string, number>, photos: Map<string, string>): Fabric => ({
  photo: photos.get(String(r.photo ?? "")) ?? "",
  id: String(r.id), branch: branchOf(r.branch), barcode: String(r.barcode ?? ""), price: num(r.price), cost: costs.get(String(r.id)) ?? 0, name: String(r.name), colour: String(r.colour), nameAr: String(r.name_ar ?? ""), colourAr: String(r.colour_ar ?? ""),
  type: r.type as FabricType, hex: String(r.hex), qty: num(r.qty), reorder: num(r.reorder), unit: r.unit === "spools" || r.unit === "yd" ? r.unit : "m",
  supplierId: String(r.supplier_id),
});
const toEntry = (r: Row): Entry => ({
  id: String(r.id), kind: r.kind === "received" ? "received" : "used", fabricId: String(r.fabric_id), qty: num(r.qty),
  note: String(r.note ?? ""), by: String(r.by), at: time(r.at), status: r.status as Entry["status"],
});
const REQ_KEYS: Record<keyof FabricFields, string> = {
  name: "name", colour: "colour", nameAr: "name_ar", colourAr: "colour_ar", type: "type", hex: "hex", qty: "qty", unit: "unit",
};
function toDbData(d: Partial<FabricFields>) {
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(REQ_KEYS)) {
    const v = d[k as keyof FabricFields];
    if (v !== undefined) out[col] = v;
  }
  return out;
}
function fromDbData(d: Row): Partial<FabricFields> {
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(REQ_KEYS)) if (d[col] !== undefined && d[col] !== null) out[k] = k === "qty" ? num(d[col]) : String(d[col]);
  return out as Partial<FabricFields>;
}
const toRequest = (r: Row): FabricRequest => ({
  id: String(r.id), kind: r.kind === "add" ? "add" : "edit", fabricId: r.fabric_id ? String(r.fabric_id) : null,
  data: fromDbData((r.data ?? {}) as Row), by: String(r.by), at: time(r.at), status: r.status as FabricRequest["status"],
});
const toSale = (r: Row): Sale => ({
  id: String(r.id), kind: r.kind === "refund" || r.kind === "exchange" ? r.kind : "sale", branch: branchOf(r.branch), amount: num(r.amount), note: String(r.note ?? ""), by: String(r.by), at: time(r.at),
});
const toClient = (r: Row): Client => ({
  id: String(r.id), name: String(r.name), contact: String(r.contact ?? ""), phone: String(r.phone ?? ""), email: String(r.email ?? ""), place: String(r.place ?? ""), note: String(r.note ?? ""),
});
const toReceipt = (r: Row): ClientReceipt => ({
  id: String(r.id), number: num(r.number), branch: branchOf(r.branch), clientId: String(r.client_id), client: String(r.client), total: num(r.total), paid: num(r.paid),
  note: String(r.note ?? ""), by: String(r.by ?? ""), at: time(r.at), cancelled: r.cancelled === true,
  items: ((r.items ?? []) as Row[]).map((l): ReceiptLine => ({
    fabricId: l.fabric_id ? String(l.fabric_id) : null, name: String(l.name), nameAr: String(l.name_ar ?? ""), qty: num(l.qty), unit: (l.unit ?? "m") as ReceiptLine["unit"], price: num(l.price),
  })),
});
const toOrder = (r: Row): Order => ({
  id: String(r.id), fabricId: String(r.fabric_id), qty: num(r.qty), at: time(r.at), status: r.status === "received" ? "received" : "open",
});
const toSupplier = (r: Row): Supplier => ({
  id: String(r.id), name: String(r.name), place: String(r.place ?? ""), leadTime: String(r.lead_time ?? ""), minOrder: String(r.min_order ?? ""),
  contact: String(r.contact ?? ""), phone: String(r.phone ?? ""), email: String(r.email ?? ""),
});
const toPerson = (r: Row): Person => ({
  id: String(r.id), name: String(r.name || r.email || "Unnamed"), nameAr: String(r.name || r.email || ""),
  role: r.role as Person["role"], branch: branchOf(r.branch), contact: showPhone(String(r.phone ?? "")) || showPhone(phoneFromLogin(String(r.email ?? ""))) || String(r.email ?? ""),
});

function db() {
  if (!supabase) throw new Error("Shared database is not set up");
  return supabase;
}
function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// Photos are private: signed-in people get links that work for a day. Links are reused so photos don't reload.
const PHOTOS = "fabric-photos";
const DAY = 86_400;
const links = new Map<string, { url: string; until: number }>();
async function photoLinks(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const need = paths.filter((p) => (links.get(p)?.until ?? 0) < now);
  if (need.length) {
    // A photo that can't load must not stop the fabrics from loading.
    const { data } = await db().storage.from(PHOTOS).createSignedUrls(need, DAY).catch(() => ({ data: null }));
    for (const x of data ?? []) if (x.path && x.signedUrl) links.set(x.path, { url: x.signedUrl, until: now + (DAY - 3600) * 1000 });
  }
  return new Map(paths.flatMap((p) => { const l = links.get(p); return l ? [[p, l.url] as const] : []; }));
}
const photoPath = async (id: string) => String((check(await db().from("fabrics").select("photo").eq("id", id).single()) as Row).photo ?? "");
/** Saves a fabric's new photo ("" removes it), then deletes the old file. */
async function savePhoto(id: string, data: string) {
  const old = await photoPath(id);
  let path = "";
  if (data) {
    path = `${id}/${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}.jpg`;
    const { error } = await db().storage.from(PHOTOS).upload(path, photoBlob(data), { contentType: "image/jpeg", cacheControl: "31536000" });
    if (error) throw new Error(`The fabric was saved, but its photo was not: ${error.message}`);
  }
  check(await db().rpc("set_fabric_photo", { fabric: id, path }));
  if (old) await db().storage.from(PHOTOS).remove([old]);
}

/** The database sends at most 1000 rows at a time, so this asks again until all are here. */
async function everyRow(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const PAGE = 1000;
  const rows: Row[] = [];
  for (;;) {
    const part = (check(await page(rows.length, rows.length + PAGE - 1)) ?? []) as Row[];
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}

export async function fetchAll() {
  const c = db();
  // Sales from the last two months: enough for today, this month and last month.
  const since = new Date();
  since.setMonth(since.getMonth() - 1, 1);
  since.setHours(0, 0, 0, 0);
  const [f, e, o, p, r, x, k, u, y, cl, re] = await Promise.all([
    c.from("fabrics").select("*").order("created_at"),
    c.from("entries").select("*").order("at", { ascending: false }).limit(200),
    c.from("orders").select("*").order("at", { ascending: false }).limit(100),
    c.from("profiles").select("*").order("created_at"),
    c.from("fabric_requests").select("*").order("at", { ascending: false }).limit(200),
    everyRow((from, to) => c.from("sales").select("*").gte("at", since.toISOString()).order("at", { ascending: false }).order("id").range(from, to)),
    c.from("fabric_costs").select("*"), // empty unless you are the admin
    c.from("suppliers").select("*").order("created_at").order("id"), // admin only too
    c.from("fabric_types").select("*").order("created_at").order("position"),
    c.from("clients").select("*").order("created_at").order("id"), // empty unless you are the admin
    everyRow((from, to) => c.from("client_receipts").select("*").order("number", { ascending: false }).range(from, to)),
  ]);
  const costs = new Map((check(k) ?? []).map((row: Row) => [String(row.fabric_id), num(row.cost)]));
  const photos = await photoLinks((check(f) ?? []).map((row: Row) => String(row.photo ?? "")).filter(Boolean));
  return {
    types: (check(y) ?? []).map((row: Row): TypeRow => ({ name: String(row.name), nameAr: String(row.name_ar ?? "") })),
    suppliers: (check(u) ?? []).map(toSupplier),
    clients: (check(cl) ?? []).map(toClient),
    receipts: re.map(toReceipt),
    sales: x.map(toSale),
    fabrics: (check(f) ?? []).map((row: Row) => toFabric(row, costs, photos)),
    entries: (check(e) ?? []).map(toEntry),
    orders: (check(o) ?? []).map(toOrder),
    people: (check(p) ?? []).map(toPerson),
    requests: (check(r) ?? []).map(toRequest),
  };
}

/** Everything in the database, for a backup. */
export async function allTables(): Promise<Tables> {
  const KEYS: Partial<Record<Table, string>> = { fabric_costs: "fabric_id", fabric_types: "name" };
  const all = await Promise.all(TABLES.map(async (t) => [t, await everyRow((from, to) => db().from(t).select("*").order(KEYS[t] ?? "id").range(from, to))] as const));
  return Object.fromEntries(all) as Tables;
}
/** A photo's file, or null if it can't be read. */
export async function photoFile(path: string): Promise<Uint8Array | null> {
  const { data } = await db().storage.from(PHOTOS).download(path);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

export const remote = {
  addEntry: async (kind: Entry["kind"], fabricId: string, qty: number, note: string) =>
    check(await db().from("entries").insert({ kind, fabric_id: fabricId, qty, note })),
  adminEntry: async (kind: Entry["kind"], fabricId: string, qty: number) =>
    check(await db().rpc("admin_entry", { entry_kind: kind, fabric: fabricId, amount: qty })),
  review: async (id: string, ok: boolean) => check(await db().rpc("review_entry", { entry_id: id, ok })),
  // The database issues the barcode, unless the supplier's own is given.
  addFabric: async (f: Omit<Fabric, "id" | "barcode"> & { barcode?: string }) => {
    const row = check(
      await db().from("fabrics").insert({
        branch: f.branch, name: f.name, colour: f.colour, name_ar: f.nameAr, colour_ar: f.colourAr, type: f.type, hex: f.hex,
        qty: f.qty, reorder: f.reorder, unit: f.unit, supplier_id: f.supplierId, price: f.price,
        ...(f.barcode ? { barcode: f.barcode } : {}),
      }).select("id").single(),
    ) as Row;
    if (f.cost > 0) check(await db().from("fabric_costs").upsert({ fabric_id: row.id, cost: f.cost }));
    if (f.photo) await savePhoto(String(row.id), f.photo);
  },
  editFabric: async (id: string, x: FabricDetails, qty: number, reorder: number, price: number, cost: number, photo?: string) => {
    check(await db().from("fabrics").update({
      name: x.name, colour: x.colour, name_ar: x.nameAr, colour_ar: x.colourAr, type: x.type, hex: x.hex, unit: x.unit, supplier_id: x.supplierId,
      qty, reorder, price,
    }).eq("id", id));
    check(await db().from("fabric_costs").upsert({ fabric_id: id, cost }));
    if (photo !== undefined) await savePhoto(id, photo);
  },
  addSale: async (branch: Branch, amount: number, note: string) => check(await db().from("sales").insert({ branch, amount, note })),
  addReturn: async (x: Return) => check(await db().rpc("record_return", {
    what: x.kind, shop: x.branch, money: x.amount, remark: x.note,
    back_fabric: x.back?.fabricId ?? null, back_qty: x.back?.qty ?? null, new_fabric: x.next?.fabricId ?? null, new_qty: x.next?.qty ?? null,
  })),
  addClient: async (x: ClientFields) => check(await db().from("clients").insert(x)),
  editClient: async (id: string, x: ClientFields) => check(await db().from("clients").update(x).eq("id", id)),
  deleteClient: async (id: string) => check(await db().from("clients").delete().eq("id", id)),
  addReceipt: async (x: { branch: Branch; clientId: string; items: ReceiptLine[]; paid: number; note: string }) => check(await db().rpc("record_receipt", {
    shop: x.branch, buyer: x.clientId, paid_now: x.paid, remark: x.note,
    lines: x.items.map((l) => ({ fabric_id: l.fabricId, name: l.name, unit: l.unit, qty: l.qty, price: l.price })),
  })),
  payReceipt: async (id: string, amount: number) => check(await db().rpc("pay_receipt", { receipt: id, money: amount })),
  cancelReceipt: async (id: string) => check(await db().rpc("cancel_receipt", { receipt: id })),
  deleteSale: async (id: string) => check(await db().from("sales").delete().eq("id", id)),
  setPersonBranch: async (id: string, branch: Branch) => check(await db().from("profiles").update({ branch }).eq("id", id)),
  manageFabric: async (id: string, reorder: number, supplierId: string, photo?: string) => {
    check(await db().rpc("manage_fabric", { fabric: id, reorder_level: reorder, supplier: supplierId }));
    if (photo !== undefined) await savePhoto(id, photo);
  },
  deleteFabric: async (id: string) => {
    const old = await photoPath(id);
    check(await db().from("fabrics").delete().eq("id", id));
    if (old) await db().storage.from(PHOTOS).remove([old]);
  },
  createOrder: async (fabricId: string, qty: number) => check(await db().from("orders").insert({ fabric_id: fabricId, qty })),
  receiveOrder: async (id: string) => check(await db().rpc("receive_order", { order_id: id })),
  requestFabric: async (kind: "add" | "edit", fabricId: string | null, data: Partial<FabricFields>) =>
    check(await db().from("fabric_requests").insert({ kind, fabric_id: fabricId, data: toDbData(data) })),
  reviewRequest: async (id: string, ok: boolean, supplierId?: string, reorder?: number) =>
    check(await db().rpc("review_request", { request_id: id, ok, supplier: supplierId ?? null, reorder_level: reorder ?? null })),
  addType: async (name: string, nameAr: string) => check(await db().from("fabric_types").insert({ name, name_ar: nameAr })),
  deleteType: async (name: string) => check(await db().from("fabric_types").delete().eq("name", name)),
  saveSupplier: async (id: string | null, x: SupplierFields) => {
    const row = {
      name: x.name, place: x.place, lead_time: x.leadTime, min_order: x.minOrder, contact: x.contact, phone: x.phone, email: x.email,
    };
    check(id ? await db().from("suppliers").update(row).eq("id", id) : await db().from("suppliers").insert(row));
  },
  deleteSupplier: async (id: string) => {
    const { error } = await db().from("suppliers").delete().eq("id", id);
    if (error) throw new Error(error.code === "23503" ? "This supplier still has fabrics in one of the branches" : error.message);
  },
  setPassword: async (id: string, password: string) => check(await db().rpc("set_password", { person: id, new_password: password })),
  setRole: async (id: string, role: Person["role"]) => check(await db().from("profiles").update({ role }).eq("id", id)),
};

const toShow = (r: Row): Show => ({
  id: String(r.id), name: String(r.name), starts: String(r.starts), ends: String(r.ends),
  place: String(r.place ?? ""), booth: String(r.booth ?? ""), staff: String(r.staff ?? ""), notes: String(r.notes ?? ""),
});
const toTask = (r: Row): Task => ({ id: String(r.id), showId: String(r.exhibition_id), text: String(r.text), done: r.done === true, by: String(r.by ?? "") });

export async function fetchCalendar() {
  const [x, t] = await Promise.all([
    everyRow((from, to) => db().from("exhibitions").select("*").order("starts").order("id").range(from, to)),
    everyRow((from, to) => db().from("exhibition_tasks").select("*").order("created_at").order("id").range(from, to)),
  ]);
  return { shows: x.map(toShow), tasks: t.map(toTask) };
}
/** The rules can refuse a change without an error, so ask which row changed. */
const changed = (res: { data: unknown[] | null; error: { message: string } | null }) => {
  if (!check(res)?.length) throw new Error("Nothing was changed");
};
export const calendar = {
  save: async (id: string | null, x: ShowFields) => {
    const row = { name: x.name.trim(), starts: x.starts, ends: x.ends, place: x.place.trim(), booth: x.booth.trim(), staff: x.staff.trim(), notes: x.notes.trim() };
    changed(id ? await db().from("exhibitions").update(row).eq("id", id).select("id") : await db().from("exhibitions").insert(row).select("id"));
  },
  remove: async (id: string) => changed(await db().from("exhibitions").delete().eq("id", id).select("id")),
  addTask: async (showId: string, text: string) => changed(await db().from("exhibition_tasks").insert({ exhibition_id: showId, text }).select("id")),
  tick: async (id: string, done: boolean) => changed(await db().from("exhibition_tasks").update({ done }).eq("id", id).select("id")),
  deleteTask: async (id: string) => changed(await db().from("exhibition_tasks").delete().eq("id", id).select("id")),
};
