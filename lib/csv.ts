import type { Branch, Fabric, Supplier } from "./data";

const perUnit = (u: Fabric["unit"]) => (u === "spools" ? "spool" : u);

// Files that open in Excel, Numbers and Google Sheets, and that another app can import.
// One row per fabric or supplier; `id` never changes, and `supplier_id` links the two files.

const BRANCH: Record<Branch, { code: string; name: string; currency: string }> = {
  kw: { code: "KW", name: "Kuwait", currency: "KWD" },
  bh: { code: "BH", name: "Bahrain", currency: "BHD" },
};

function cell(v: string | number): string {
  let t = String(v);
  // Spreadsheets run text that starts like a formula, so mark it as plain text (phone numbers are safe).
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(t) && !/^\+?[\d ()-]+$/.test(t)) t = "'" + t;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
// The mark at the start makes Excel show Arabic correctly.
export const toCsv = (rows: (string | number)[][]) => "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export function fabricsCsv(fabrics: Fabric[], suppliers: Supplier[]): string {
  const names = new Map(suppliers.map((s) => [s.id, s.name]));
  const rows = [...fabrics].sort((a, b) => b.branch.localeCompare(a.branch)); // Kuwait first
  return toCsv([
    ["id", "barcode", "branch", "branch_name", "fabric", "colour", "fabric_ar", "colour_ar", "type", "swatch", "stock", "unit", "reorder_at",
      "currency", "sale_price_per_unit", "supplier_price_per_unit", "supplier_id", "supplier", "has_photo"],
    ...rows.map((f) => {
      const b = BRANCH[f.branch];
      return [f.id, f.barcode, b.code, b.name, f.name, f.colour, f.nameAr, f.colourAr, f.type, f.hex, f.qty, perUnit(f.unit), f.reorder,
        b.currency, f.price.toFixed(3), f.cost.toFixed(3), f.supplierId, names.get(f.supplierId) ?? "", f.photo ? "yes" : "no"];
    }),
  ]);
}

export function suppliersCsv(suppliers: Supplier[]): string {
  return toCsv([
    ["id", "supplier", "contact_person", "phone", "email", "place", "lead_time", "minimum_order"],
    ...suppliers.map((s) => [s.id, s.name, s.contact, s.phone, s.email, s.place, s.leadTime, s.minOrder]),
  ]);
}

/** Saves the text as a file named like "bella-roog-fabrics-2026-12-29.csv"; returns the name. */
export function saveCsv(what: string, text: string): string {
  const name = `bella-roog-${what}-${dayName(new Date())}.csv`;
  saveFile(name, new Blob([text], { type: "text/csv;charset=utf-8" }));
  return name;
}

/** "2026-12-30" on this device's calendar. */
export const dayName = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/** Saves a file to this device's downloads. */
export function saveFile(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
