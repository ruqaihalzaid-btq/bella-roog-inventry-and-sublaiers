import { toCsv } from "./csv.ts";

/** Every table in a backup, in the order they must be put back. Passwords and recovery codes are never included. */
export const TABLES = ["profiles", "suppliers", "fabric_types", "fabrics", "fabric_costs", "entries", "orders", "fabric_requests", "sales", "clients", "client_receipts", "exhibitions", "exhibition_tasks"] as const;
export type Table = (typeof TABLES)[number];
type Row = Record<string, unknown>;
export type Tables = Record<Table, Row[]>;
export type File = { name: string; data: Uint8Array };

const text = (name: string, t: string): File => ({ name, data: new TextEncoder().encode(t) });
const s = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "number" ? v : String(v));

/** The files in a backup: one exact copy for restoring, and tables that open in Excel. */
export function backupFiles(t: Tables, at: Date, branch = ""): File[] {
  const people = new Map(t.profiles.map((p) => [p.id, s(p.name)]));
  const suppliers = new Map(t.suppliers.map((x) => [x.id, s(x.name)]));
  const costs = new Map(t.fabric_costs.map((c) => [c.fabric_id, s(c.cost)]));
  const fabrics = new Map(t.fabrics.map((f) => [f.id, f]));
  const fabric = (id: unknown) => { const f = fabrics.get(id); return f ? `${f.name} · ${f.colour}` : ""; };
  const unit = (id: unknown) => s(fabrics.get(id)?.unit);
  const cur = (b: unknown) => (b === "bh" ? "BHD" : "KWD");
  const place = (b: unknown) => (b === "bh" ? "Bahrain" : "Kuwait");
  return [
    text("READ ME.txt", [
      branch ? `Bella Roog fabric website: ${branch} branch backup, made by a sub-admin` : "Bella Roog fabric website: full backup",
      ...(branch ? ["Not in it: supplier prices, other people's sales, and the other branch. Only the admin's backup has everything."] : []),
      `Made: ${at.toISOString()}`,
      "",
      "The .csv files open in Excel, Numbers or Google Sheets.",
      "The photos folder has the fabric photos. photo_file in fabrics.csv says which is which.",
      "backup.json is the exact copy used to put everything back. Don't change it.",
      "",
      "Keep this file private: it has supplier prices, contacts and staff phone numbers.",
      "Passwords and recovery codes are not in it.",
      "",
    ].join("\r\n")),
    text("backup.json", JSON.stringify({ app: "bella-roog-fabric-stock", version: 1, scope: branch || "everything", at: at.toISOString(), tables: t })),
    text("fabrics.csv", toCsv([
      ["id", "barcode", "branch", "fabric", "colour", "fabric_ar", "colour_ar", "type", "stock", "unit", "reorder_at", "currency", "sale_price", "supplier_price", "supplier", "photo_file"],
      ...t.fabrics.map((f) => [s(f.id), s(f.barcode), place(f.branch), s(f.name), s(f.colour), s(f.name_ar), s(f.colour_ar), s(f.type), s(f.qty), s(f.unit), s(f.reorder),
        cur(f.branch), s(f.price), costs.get(f.id) ?? "", suppliers.get(f.supplier_id) ?? "", f.photo ? photoName(String(f.photo)) : ""]),
    ])),
    text("suppliers.csv", toCsv([
      ["id", "supplier", "contact_person", "phone", "email", "address", "lead_time", "minimum_order"],
      ...t.suppliers.map((x) => [s(x.id), s(x.name), s(x.contact), s(x.phone), s(x.email), s(x.place), s(x.lead_time), s(x.min_order)]),
    ])),
    text("sales.csv", toCsv([
      ["date", "branch", "sale_refund_or_exchange", "currency", "amount", "note", "recorded_by"],
      ...t.sales.map((x) => [s(x.at), place(x.branch), s(x.kind) || "sale", cur(x.branch), s(x.amount), s(x.note), people.get(x.by) ?? ""]),
    ])),
    text("clients.csv", toCsv([
      ["id", "client", "contact_person", "phone", "email", "address", "note"],
      ...t.clients.map((x) => [s(x.id), s(x.name), s(x.contact), s(x.phone), s(x.email), s(x.place), s(x.note)]),
    ])),
    text("client_receipts.csv", toCsv([
      ["receipt", "date", "branch", "client", "material", "quantity", "unit", "currency", "price", "receipt_total", "receipt_paid", "cancelled"],
      ...t.client_receipts.flatMap((x) => (x.items as Row[]).map((l) => [s(x.number), s(x.at), place(x.branch), s(x.client), s(l.name), s(l.qty), s(l.unit), cur(x.branch), s(l.price), s(x.total), s(x.paid), x.cancelled ? "yes" : ""])),
    ])),
    text("entries.csv", toCsv([
      ["date", "used_or_received", "fabric", "amount", "unit", "note", "recorded_by", "status"],
      ...t.entries.map((x) => [s(x.at), s(x.kind), fabric(x.fabric_id), s(x.qty), unit(x.fabric_id), s(x.note), people.get(x.by) ?? "", s(x.status)]),
    ])),
    text("orders.csv", toCsv([
      ["date", "fabric", "amount", "unit", "status"],
      ...t.orders.map((x) => [s(x.at), fabric(x.fabric_id), s(x.qty), unit(x.fabric_id), s(x.status)]),
    ])),
    text("exhibitions.csv", toCsv([
      ["first_day", "last_day", "exhibition", "place", "booth", "staff", "notes", "tasks_left"],
      ...t.exhibitions.map((x) => [s(x.starts), s(x.ends), s(x.name), s(x.place), s(x.booth), s(x.staff), s(x.notes),
        t.exhibition_tasks.filter((k) => k.exhibition_id === x.id && !k.done).map((k) => s(k.text)).join("; ")]),
    ])),
    text("team.csv", toCsv([
      ["name", "phone", "role", "branch"],
      ...t.profiles.map((p) => [s(p.name), p.phone ? `+${p.phone}` : "", s(p.role), place(p.branch)]),
    ])),
  ];
}

/** "photos/<fabric id>.jpg": the same name always means the same fabric. */
export const photoName = (path: string) => `photos/${path.split("/")[0]}.jpg`;

let table: Uint32Array | null = null;
function crc32(d: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const b of d) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Puts the files in one .zip (photos are already small, so nothing is squeezed further). */
export function zip(files: File[], at: Date): Blob {
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
  const date = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  const head = (name: Uint8Array, d: Uint8Array, crc: number, central: boolean) => {
    const h = new Uint8Array((central ? 46 : 30) + name.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
    const o = central ? 6 : 4;
    if (central) v.setUint16(4, 20, true);
    v.setUint16(o, 20, true);
    v.setUint16(o + 2, 0x0800, true); // names are UTF-8
    v.setUint16(o + 6, time, true);
    v.setUint16(o + 8, date, true);
    v.setUint32(o + 10, crc, true);
    v.setUint32(o + 14, d.length, true);
    v.setUint32(o + 18, d.length, true);
    v.setUint16(o + 22, name.length, true);
    if (central) v.setUint32(42, offset, true);
    h.set(name, central ? 46 : 30);
    return h;
  };
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const crc = crc32(f.data);
    index.push(head(name, f.data, crc, true));
    const h = head(name, f.data, crc, false);
    parts.push(h, f.data);
    offset += h.length + f.data.length;
  }
  const size = index.reduce((a, x) => a + x.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end] as BlobPart[], { type: "application/zip" });
}
