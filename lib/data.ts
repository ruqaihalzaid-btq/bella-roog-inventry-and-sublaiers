export type FabricType = "Velvet" | "Silk" | "Chiffon" | "Linen" | "Lining" | "Thread";
export const FABRIC_TYPES: FabricType[] = ["Velvet", "Silk", "Chiffon", "Linen", "Lining", "Thread"];

export type Fabric = {
  id: string;
  name: string;
  colour: string;
  nameAr: string;
  colourAr: string;
  type: FabricType;
  hex: string;
  qty: number;
  reorder: number;
  unit: "m" | "spools";
  supplierId: string;
};

export type Supplier = {
  id: string;
  name: string;
  place: string;
  leadTime: string;
  minOrder: string;
  contact: string;
};

export type Role = "admin" | "input" | "pending";
export type Person = { id: string; name: string; nameAr: string; role: Role; contact: string };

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

export const unitFor = (t: FabricType): Fabric["unit"] => (t === "Thread" ? "spools" : "m");

/** Check suggested fabric details; returns an error message or "". */
export function checkFields(d: Partial<FabricFields>, kind: "add" | "edit"): string {
  if (kind === "add" && (!d.name?.trim() || !d.colour?.trim())) return "Fabric and colour names are needed";
  if (d.name !== undefined && (!d.name.trim() || d.name.length > 60)) return "Fabric name must be 1 to 60 characters";
  if (d.colour !== undefined && (!d.colour.trim() || d.colour.length > 60)) return "Colour name must be 1 to 60 characters";
  if (d.type !== undefined && !FABRIC_TYPES.includes(d.type)) return "Choose a fabric type";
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
  { id: "s1", name: "[Velvet mill]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "[phone or email]" },
  { id: "s2", name: "[Silk house]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "[phone or email]" },
  { id: "s3", name: "[Linen weaver]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] m", contact: "[phone or email]" },
  { id: "s4", name: "[Trim supplier]", place: "[City, country]", leadTime: "[x] weeks", minOrder: "[x] spools", contact: "[phone or email]" },
];

export const FABRICS: Fabric[] = [
  { id: "f1", name: "Velvet", colour: "Pearl", nameAr: "مخمل", colourAr: "لؤلؤي", type: "Velvet", hex: "#f4ece0", qty: 42, reorder: 20, unit: "m", supplierId: "s1" },
  { id: "f2", name: "Velvet", colour: "Ruby", nameAr: "مخمل", colourAr: "ياقوتي", type: "Velvet", hex: "#9a3346", qty: 8, reorder: 20, unit: "m", supplierId: "s1" },
  { id: "f3", name: "Silk crepe", colour: "Emerald", nameAr: "كريب حرير", colourAr: "زمردي", type: "Silk", hex: "#2c6b5c", qty: 31, reorder: 15, unit: "m", supplierId: "s2" },
  { id: "f4", name: "Chiffon", colour: "Midnight", nameAr: "شيفون", colourAr: "كحلي", type: "Chiffon", hex: "#2a3466", qty: 0, reorder: 15, unit: "m", supplierId: "s2" },
  { id: "f5", name: "Linen blend", colour: "Rose sand", nameAr: "كتان", colourAr: "وردي رملي", type: "Linen", hex: "#c9a7a0", qty: 18, reorder: 15, unit: "m", supplierId: "s3" },
  { id: "f6", name: "Satin lining", colour: "Cream", nameAr: "بطانة ساتان", colourAr: "كريمي", type: "Lining", hex: "#f1e6d4", qty: 60, reorder: 25, unit: "m", supplierId: "s3" },
  { id: "f7", name: "Tatreez thread", colour: "Gold", nameAr: "خيط تطريز", colourAr: "ذهبي", type: "Thread", hex: "#d8b878", qty: 12, reorder: 10, unit: "spools", supplierId: "s4" },
];

export const PEOPLE: Person[] = [
  { id: "admin", name: "[Admin name]", nameAr: "[اسم المسؤول]", role: "admin", contact: "[email or phone]" },
  { id: "u1", name: "[User 1]", nameAr: "[المستخدم 1]", role: "input", contact: "[email or phone]" },
  { id: "u2", name: "[User 2]", nameAr: "[المستخدم 2]", role: "input", contact: "[email or phone]" },
  { id: "u3", name: "[User 3]", nameAr: "[المستخدم 3]", role: "input", contact: "[email or phone]" },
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
export function seedOrders(now: number): Order[] {
  return [{ id: "o1", fabricId: "f4", qty: 40, at: now - 72 * hour, status: "open" }];
}

export const PERMISSIONS: [string, boolean, boolean][] = [
  ["Record fabric used (admin approves)", true, true],
  ["Record fabric received (admin approves)", true, true],
  ["Suggest a new fabric (admin approves)", true, true],
  ["Suggest changes to a fabric (admin approves)", true, true],
  ["See fabric names and swatches", true, true],
  ["See stock left", true, true],
  ["See costs and stock value", true, false],
  ["Add, edit or delete fabrics directly", true, false],
  ["Set reorder levels and suppliers", true, false],
  ["Approve or reject entries", true, false],
  ["Manage suppliers and orders", true, false],
  ["Invite or remove users", true, false],
  ["Set a new password for someone", true, false],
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
