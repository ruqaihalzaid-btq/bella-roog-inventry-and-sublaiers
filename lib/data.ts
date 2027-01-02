import { makeBarcode } from "./barcode";

/** Fabric types are a list the admin can add to and delete from. These are the starting ones. */
export type FabricType = string;
export type TypeRow = { name: string; nameAr: string };
export const FABRIC_TYPES: TypeRow[] = [
  { name: "Velvet", nameAr: "مخمل" }, { name: "Silk", nameAr: "حرير" }, { name: "Chiffon", nameAr: "شيفون" }, { name: "Linen", nameAr: "كتان" },
  { name: "Cotton", nameAr: "قطن" }, { name: "Satin", nameAr: "ساتان" }, { name: "Crepe", nameAr: "كريب" }, { name: "Lace", nameAr: "دانتيل" },
  { name: "Lining", nameAr: "بطانة" }, { name: "Thread", nameAr: "خيوط" },
];
/** Check a new type's name; returns an error message or "". */
export function checkType(name: string, types: TypeRow[]): string {
  const n = name.trim();
  if (!n) return "Enter the type's name in English";
  if (n.length > 30) return "The name must be 30 characters or fewer";
  if (types.some((t) => t.name.toLowerCase() === n.toLowerCase())) return "That type is already in the list";
  return "";
}

/** What stock is counted in. */
export type Unit = "m" | "yd" | "spools";
export const UNITS: { id: Unit; name: string; one: string }[] = [
  { id: "m", name: "Metres (m)", one: "m" }, { id: "yd", name: "Yards (yd)", one: "yd" }, { id: "spools", name: "Spools", one: "spool" },
];
/** "m", "yd" or "spool", for "per …". */
export const perUnit = (u: Unit) => UNITS.find((x) => x.id === u)?.one ?? "m";
/** "159 m · 20 yd · 12 spools": totals of different units are never added together. */
export function sumByUnit(list: { qty: number; unit: Unit }[], names?: Record<Unit, string>): string {
  return UNITS.map((u) => [list.filter((x) => x.unit === u.id).reduce((a, x) => a + x.qty, 0), u.id] as const)
    .filter(([n]) => n > 0).map(([n, u]) => `${fmtQty(Math.round(n * 10) / 10)} ${names?.[u] ?? u}`).join(" · ");
}

/** Sales branches. Each has its own stock and currency (both currencies use 3 decimals). */
export type Branch = "kw" | "bh";
export const BRANCHES: Record<Branch, { name: string; nameAr: string; flag: string; cur: string; curAr: string }> = {
  kw: { name: "Kuwait", nameAr: "الكويت", flag: "🇰🇼", cur: "KD", curAr: "د.ك" },
  bh: { name: "Bahrain", nameAr: "البحرين", flag: "🇧🇭", cur: "BD", curAr: "د.ب" },
};
export const BRANCH_IDS: Branch[] = ["kw", "bh"];

/** "KD 12.500" (or "12.500 د.ك" in Arabic). */
export function fmtMoney(n: number, b: Branch, lang: "en" | "ar" = "en"): string {
  const v = (Math.round(n * 1000) / 1000).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return lang === "ar" ? `${n < 0 ? "\u200e" : ""}${v} ${BRANCHES[b].curAr}` : `${BRANCHES[b].cur} ${v}`;
}

/** Checks a money amount typed in a form; returns an error message or "". */
export function checkMoney(n: number, allowZero = false): string {
  if (!Number.isFinite(n) || (allowZero ? n < 0 : n <= 0)) return allowZero ? "Price must be 0 or more" : "Enter an amount above 0";
  if (n > 1_000_000) return "That amount is too large";
  if (Math.abs(n * 1000 - Math.round(n * 1000)) > 1e-6) return "Use at most 3 decimals (fils)";
  return "";
}

export type Fabric = {
  id: string;
  branch: Branch;
  name: string;
  colour: string;
  nameAr: string;
  colourAr: string;
  type: FabricType;
  hex: string;
  qty: number;
  reorder: number;
  unit: Unit;
  supplierId: string;
  /** Sale price per metre or spool, in the branch's currency. */
  price: number;
  /** Supplier price per metre or spool, in the branch's currency. Admin only. */
  cost: number;
  /** EAN-13 barcode, issued once and never changed. */
  barcode: string;
  /** Address of the fabric's photo, or "" when there is none. */
  photo: string;
};

/**
 * Money taken or given back. A refund's amount is below 0. An exchange's is what the customer paid
 * on top (above 0), was given back (below 0), or 0. So adding them all up is always right.
 */
export type SaleKind = "sale" | "refund" | "exchange";
/** A refund or exchange, with the fabric that came back and the fabric taken instead, if any. */
export type Return = {
  kind: "refund" | "exchange"; branch: Branch; amount: number; note: string; by: string;
  back: { fabricId: string; qty: number } | null; next: { fabricId: string; qty: number } | null;
};
export type Sale = { id: string; kind: SaleKind; branch: Branch; amount: number; note: string; by: string; at: number };

export type Supplier = {
  id: string;
  name: string;
  place: string;
  leadTime: string;
  minOrder: string;
  /** The person to ask for. */
  contact: string;
  phone: string;
  email: string;
};
export type SupplierFields = Omit<Supplier, "id">;

/** Check supplier details; returns an error message or "". */
export function checkSupplier(x: SupplierFields): string {
  if (!x.name.trim()) return "Enter the supplier's name";
  if (x.phone.trim() && x.phone.replace(/[^0-9٠-٩]/g, "").length < 7) return "That phone number is too short";
  if (x.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email.trim())) return "That email doesn't look right";
  return "";
}

/** A merchant client: a business that buys fabric in bulk. */
export type Client = { id: string; name: string; contact: string; phone: string; email: string; place: string; note: string };
export type ClientFields = Omit<Client, "id">;
export function checkClient(x: ClientFields): string {
  if (!x.name.trim()) return "Enter the business name";
  return checkSupplier({ ...x, leadTime: "", minOrder: "" });
}
/** One material on a client's receipt, as it was when the receipt was made. */
export type ReceiptLine = { fabricId: string | null; name: string; nameAr: string; qty: number; unit: Unit; /** For one metre, yard or spool. */ price: number };
export type ClientReceipt = {
  id: string; number: number; branch: Branch; clientId: string; /** The client's name when it was made. */ client: string;
  items: ReceiptLine[]; total: number; paid: number; note: string; by: string; at: number; cancelled: boolean;
};
export const lineTotal = (l: Pick<ReceiptLine, "qty" | "price">) => Math.round((l.qty * l.price + Number.EPSILON) * 1000) / 1000;
export const receiptTotal = (ls: Pick<ReceiptLine, "qty" | "price">[]) => Math.round(ls.reduce((a, l) => a + lineTotal(l), 0) * 1000) / 1000;

/** pending: signed up and waiting for the admin. rejected: the admin said no, or took access away. */
/** sub: a sub-admin. Does what an input user does, and also manages their own branch. */
export type Role = "admin" | "sub" | "input" | "pending" | "rejected";
export type Person = { id: string; name: string; nameAr: string; role: Role; contact: string; branch: Branch };

export type Entry = {
  id: string;
  kind: "used" | "received";
  fabricId: string;
  qty: number;
  note: string;
  by: string;
  at: number;
  status: "waiting" | "approved" | "rejected";
};

/** Fabric details an input user may suggest. Reorder level and supplier stay with the admin. */
export type FabricFields = Pick<Fabric, "name" | "colour" | "nameAr" | "colourAr" | "type" | "hex" | "qty" | "unit">;
/** Names and details the admin can change on a fabric. */
export type FabricDetails = Pick<Fabric, "name" | "colour" | "nameAr" | "colourAr" | "type" | "hex" | "unit" | "supplierId">;
export const REQUEST_FIELDS: (keyof FabricFields)[] = ["name", "colour", "nameAr", "colourAr", "type", "hex", "qty", "unit"];

/** A suggested new fabric, or suggested changes to one, waiting for the admin. */
export type FabricRequest = {
  id: string;
  kind: "add" | "edit";
  fabricId: string | null;
  data: Partial<FabricFields>;
  by: string;
  at: number;
  status: "waiting" | "approved" | "rejected";
};

/** The usual unit for a type, until someone picks another. */
export const unitFor = (t: FabricType): Fabric["unit"] => (t === "Thread" ? "spools" : "m");

/** Check suggested fabric details; returns an error message or "". */
export function checkFields(d: Partial<FabricFields>, kind: "add" | "edit"): string {
  if (kind === "add" && (!d.name?.trim() || !d.colour?.trim())) return "Fabric and colour names are needed";
  if (d.name !== undefined && (!d.name.trim() || d.name.length > 60)) return "Fabric name must be 1 to 60 characters";
  if (d.colour !== undefined && (!d.colour.trim() || d.colour.length > 60)) return "Colour name must be 1 to 60 characters";
  if (d.type !== undefined && (!d.type.trim() || d.type.length > 30)) return "Choose a fabric type";
  if (d.unit !== undefined && !UNITS.some((u) => u.id === d.unit)) return "Choose metres, yards or spools";
  if (d.hex !== undefined && !/^#[0-9a-fA-F]{6}$/.test(d.hex)) return "Choose a swatch colour";
  if (d.qty !== undefined && !(Number.isFinite(d.qty) && d.qty >= 0)) return "Stock must be 0 or more";
  if (kind === "edit" && Object.keys(d).length === 0) return "Change at least one detail first";
  return "";
}

/** Only the fields that differ from the fabric as it is now. */
export function changedFields(f: Fabric, next: FabricFields): Partial<FabricFields> {
  const out: Partial<FabricFields> = {};
  for (const k of REQUEST_FIELDS) {
    const a = f[k];
    const b = next[k];
    if (typeof b === "string" ? b.trim() !== String(a) : b !== a) (out as Record<string, unknown>)[k] = typeof b === "string" ? b.trim() : b;
  }
  return out;
}

export const FIELD_LABELS: Record<keyof FabricFields, string> = {
  name: "Fabric", colour: "Colour", nameAr: "Arabic fabric name", colourAr: "Arabic colour name", type: "Type", hex: "Swatch", qty: "Stock", unit: "Unit",
};

export type Order = {
  id: string;
  fabricId: string;
  qty: number;
  at: number;
  status: "open" | "received";
};

export const SUPPLIERS: Supplier[] = [
  { id: "s1", name: "[Velvet mill]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "", phone: "", email: "" },
  { id: "s2", name: "[Silk house]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "", phone: "", email: "" },
  { id: "s3", name: "[Linen weaver]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "", phone: "", email: "" },
  { id: "s4", name: "[Trim supplier]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] spools", contact: "", phone: "", email: "" },
];

// Sample prices are placeholders: replace them with real ones.
export const FABRICS: Fabric[] = [
  { id: "f1", branch: "kw", name: "Velvet", colour: "Pearl", nameAr: "مخمل", colourAr: "لؤلؤي", type: "Velvet", hex: "#f4ece0", qty: 42, reorder: 20, unit: "m", supplierId: "s1", price: 9.5, cost: 4.75, barcode: makeBarcode("kw", 1), photo: "" },
  { id: "f2", branch: "kw", name: "Velvet", colour: "Ruby", nameAr: "مخمل", colourAr: "ياقوتي", type: "Velvet", hex: "#9a3346", qty: 8, reorder: 20, unit: "m", supplierId: "s1", price: 9.5, cost: 4.75, barcode: makeBarcode("kw", 2), photo: "" },
  { id: "f3", branch: "kw", name: "Silk crepe", colour: "Emerald", nameAr: "كريب حرير", colourAr: "زمردي", type: "Silk", hex: "#2c6b5c", qty: 31, reorder: 15, unit: "m", supplierId: "s2", price: 14, cost: 7.25, barcode: makeBarcode("kw", 3), photo: "" },
  { id: "f4", branch: "kw", name: "Chiffon", colour: "Midnight", nameAr: "شيفون", colourAr: "كحلي", type: "Chiffon", hex: "#2a3466", qty: 0, reorder: 15, unit: "m", supplierId: "s2", price: 6, cost: 2.5, barcode: makeBarcode("kw", 4), photo: "" },
  { id: "f5", branch: "kw", name: "Linen blend", colour: "Rose sand", nameAr: "كتان", colourAr: "وردي رملي", type: "Linen", hex: "#c9a7a0", qty: 18, reorder: 15, unit: "m", supplierId: "s3", price: 7.5, cost: 3.5, barcode: makeBarcode("kw", 5), photo: "" },
  { id: "f6", branch: "kw", name: "Satin lining", colour: "Cream", nameAr: "بطانة ساتان", colourAr: "كريمي", type: "Lining", hex: "#f1e6d4", qty: 60, reorder: 25, unit: "m", supplierId: "s3", price: 3, cost: 1.25, barcode: makeBarcode("kw", 6), photo: "" },
  { id: "f7", branch: "kw", name: "Tatreez thread", colour: "Gold", nameAr: "خيط تطريز", colourAr: "ذهبي", type: "Thread", hex: "#d8b878", qty: 12, reorder: 10, unit: "spools", supplierId: "s4", price: 2.5, cost: 1, barcode: makeBarcode("kw", 7), photo: "" },
  { id: "f8", branch: "bh", name: "Velvet", colour: "Pearl", nameAr: "مخمل", colourAr: "لؤلؤي", type: "Velvet", hex: "#f4ece0", qty: 24, reorder: 15, unit: "m", supplierId: "s1", price: 11.5, cost: 5.75, barcode: makeBarcode("bh", 1), photo: "" },
  { id: "f9", branch: "bh", name: "Silk crepe", colour: "Emerald", nameAr: "كريب حرير", colourAr: "زمردي", type: "Silk", hex: "#2c6b5c", qty: 9, reorder: 12, unit: "m", supplierId: "s2", price: 17, cost: 8.75, barcode: makeBarcode("bh", 2), photo: "" },
  { id: "f10", branch: "bh", name: "Satin lining", colour: "Cream", nameAr: "بطانة ساتان", colourAr: "كريمي", type: "Lining", hex: "#f1e6d4", qty: 35, reorder: 20, unit: "m", supplierId: "s3", price: 3.75, cost: 1.5, barcode: makeBarcode("bh", 3), photo: "" },
  { id: "f11", branch: "bh", name: "Tatreez thread", colour: "Gold", nameAr: "خيط تطريز", colourAr: "ذهبي", type: "Thread", hex: "#d8b878", qty: 6, reorder: 8, unit: "spools", supplierId: "s4", price: 3, cost: 1.25, barcode: makeBarcode("bh", 4), photo: "" },
];

export const PEOPLE: Person[] = [
  { id: "admin", name: "[Admin name]", nameAr: "[اسم المسؤول]", role: "admin", contact: "[email or phone]", branch: "kw" },
  { id: "u1", name: "[User 1]", nameAr: "[المستخدم 1]", role: "input", contact: "[email or phone]", branch: "kw" },
  { id: "u2", name: "[User 2]", nameAr: "[المستخدم 2]", role: "input", contact: "[email or phone]", branch: "kw" },
  { id: "u3", name: "[User 3]", nameAr: "[المستخدم 3]", role: "input", contact: "[email or phone]", branch: "bh" },
];

const hour = 3600_000;
export function seedEntries(now: number): Entry[] {
  return [
    { id: "e1", kind: "used", fabricId: "f2", qty: 3, note: "", by: "u1", at: now - 2 * hour, status: "waiting" },
    { id: "e2", kind: "received", fabricId: "f6", qty: 20, note: "", by: "u2", at: now - 26 * hour, status: "approved" },
    { id: "e3", kind: "used", fabricId: "f7", qty: 2, note: "", by: "u1", at: now - 30 * hour, status: "approved" },
  ];
}
export function seedRequests(now: number): FabricRequest[] {
  return [
    {
      id: "r1", kind: "add", fabricId: null, by: "u2", at: now - 3 * hour, status: "waiting",
      data: { name: "Organza", colour: "Blush", nameAr: "أورجانزا", colourAr: "وردي فاتح", type: "Silk", hex: "#e9c3c0", qty: 25, unit: "m" },
    },
  ];
}
export function seedSales(now: number): Sale[] {
  return [
    { id: "x1", kind: "sale", branch: "kw", amount: 45.25, note: "Invoice 1042", by: "u1", at: now - 1 * hour },
    { id: "x2", kind: "sale", branch: "kw", amount: 120, note: "", by: "u2", at: now - 5 * hour },
    { id: "x3", kind: "sale", branch: "bh", amount: 38.5, note: "Invoice B-201", by: "u3", at: now - 2 * hour },
    { id: "x4", kind: "sale", branch: "kw", amount: 76.5, note: "", by: "u1", at: now - 28 * hour },
    { id: "x5", kind: "sale", branch: "bh", amount: 64, note: "", by: "u3", at: now - 30 * hour },
  ];
}
export function seedOrders(now: number): Order[] {
  return [{ id: "o1", fabricId: "f4", qty: 40, at: now - 72 * hour, status: "open" }];
}

/** What each role can do: admin, sub-admin (in their own branch), input user. */
export const PERMISSIONS: [string, boolean, boolean, boolean][] = [
  ["Record sales in their own branch (KD or BD)", true, true, true],
  ["Record refunds and exchanges (stock changes once approved)", true, true, true],
  ["See sale prices", true, true, true],
  ["See supplier prices, stock value and sales totals", true, false, false],
  ["Switch between Kuwait and Bahrain", true, false, false],
  ["Remove a sale or move someone to another branch", true, false, false],
  ["Record fabric used (admin approves)", true, true, true],
  ["Record fabric received (admin approves)", true, true, true],
  ["Suggest a new fabric (admin approves)", true, true, true],
  ["Suggest changes to a fabric (admin approves)", true, true, true],
  ["See fabric names, swatches and photos", true, true, true],
  ["Add or change fabric photos", true, true, false],
  ["See stock left (own branch only)", true, true, true],
  ["Add, edit or delete fabrics directly", true, false, false],
  ["Create and delete fabric types", true, false, false],
  ["Set reorder levels and suppliers", true, true, false],
  ["Approve or reject entries", true, true, false],
  ["Manage suppliers, their contacts and orders", true, true, false],
  ["Merchant clients and bulk receipts", true, false, false],
  ["Invite, approve, reject or remove users", true, false, false],
  ["Set a new password for someone", true, true, false],
  ["Back up everything", true, true, false],
  ["Make someone a sub-admin, or change them back", true, false, false],
];

export type Status = "ok" | "low" | "out" | "order";
export function statusOf(f: Fabric, orders: Order[]): Status {
  const onOrder = orders.some((o) => o.fabricId === f.id && o.status === "open");
  if (f.qty <= 0) return onOrder ? "order" : "out";
  if (f.qty < f.reorder) return onOrder ? "order" : "low";
  return "ok";
}

export const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export function fmtWhen(at: number, now: number, lang: "en" | "ar" = "en"): string {
  const mins = Math.round((now - at) / 60000);
  if (lang === "ar") {
    if (mins < 1) return "الآن";
    if (mins < 60) return `قبل ${mins} دقيقة`;
    const h = Math.round(mins / 60);
    if (h < 24) return `قبل ${h} ساعة`;
    return `قبل ${Math.round(h / 24)} يوم`;
  }
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}
