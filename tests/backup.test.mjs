// Checks the backup file: a real .zip that opens, with nothing missing and no passwords.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupFiles, photoName, zip } from "../lib/backup.ts";

const id = "00000000-0000-4000-8000-000000000001";
const T = {
  profiles: [{ id: "p1", name: "Sara", phone: "96551234567", role: "input", branch: "bh" }],
  suppliers: [{ id: "s1", name: "Al Noor, Textiles", contact: "", phone: "+965 5000 1234", email: "", place: "", lead_time: "", min_order: "" }],
  fabric_types: [{ name: "Silk", name_ar: "حرير" }],
  fabrics: [{ id, name: "=Organza", colour: "Blush", name_ar: "أورجانزا", colour_ar: "", type: "Silk", hex: "#ffffff", qty: 30, reorder: 5, unit: "yd", supplier_id: "s1", branch: "bh", price: 8.5, barcode: "2200000000019", photo: `${id}/abc123abc.jpg` }],
  fabric_costs: [{ fabric_id: id, cost: 4.125 }],
  entries: [{ id: "e1", kind: "used", fabric_id: id, qty: 2, note: "", by: "p1", at: "2026-12-30T08:00:00Z", status: "approved" }],
  orders: [], fabric_requests: [],
  clients: [{ id: "c1", name: "Dar Al Hareer", contact: "", phone: "", email: "", place: "", note: "" }],
  client_receipts: [{ id: "r1", number: 1001, branch: "bh", client_id: "c1", client: "Dar Al Hareer", items: [{ fabric_id: id, name: "Organza", qty: 50, unit: "yd", price: 7 }], total: 350, paid: 100, note: "", by: "p1", at: "2026-12-30T10:00:00Z", cancelled: false }],
  sales: [{ id: "x1", branch: "bh", amount: 28.5, note: "Invoice 7", by: "p1", at: "2026-12-30T09:00:00Z" }],
  exhibitions: [{ id: "c1", name: "Test show", starts: "2030-01-01", ends: "2030-01-03", place: "Hall", booth: "7", staff: "Sara", notes: "" }],
  exhibition_tasks: [{ id: "k1", exhibition_id: "c1", text: "Pack", done: false, by: "p1" }, { id: "k2", exhibition_id: "c1", text: "Print", done: true, by: "p1" }],
};

test("the zip opens, and every file comes out exactly the same", async () => {
  const at = new Date(2026, 11, 30, 10, 20, 30);
  const photo = Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) & 255);
  const files = [...backupFiles(T, at), { name: photoName(T.fabrics[0].photo), data: photo }];
  const dir = mkdtempSync(join(tmpdir(), "backup-"));
  writeFileSync(join(dir, "b.zip"), Buffer.from(await zip(files, at).arrayBuffer()));
  assert.match(execFileSync("unzip", ["-t", join(dir, "b.zip")], { encoding: "utf8" }), /No errors detected/);
  execFileSync("unzip", ["-q", join(dir, "b.zip"), "-d", join(dir, "out")]);
  for (const f of files) assert.deepEqual(new Uint8Array(readFileSync(join(dir, "out", f.name))), f.data, f.name);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "out", "backup.json"), "utf8")).tables, T);
});
test("the Excel files read well, and formulas can't run", () => {
  const get = (n) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(backupFiles(T, new Date()).find((f) => f.name === n).data);
  assert.ok(get("fabrics.csv").startsWith("\ufeff"));
  assert.ok(get("fabrics.csv").includes(`'=Organza,Blush,أورجانزا,,Silk,30,yd,5,BHD,8.5,4.125,"Al Noor, Textiles",photos/${id}.jpg`));
  assert.ok(get("sales.csv").includes("2026-12-30T09:00:00Z,Bahrain,sale,BHD,28.5,Invoice 7,Sara"));
  assert.ok(get("client_receipts.csv").includes("1001,2026-12-30T10:00:00Z,Bahrain,Dar Al Hareer,Organza,50,yd,BHD,7,350,100,"));
  assert.ok(get("entries.csv").includes("used,'=Organza · Blush,2,yd,,Sara,approved"));
  assert.ok(get("exhibitions.csv").includes("2030-01-01,2030-01-03,Test show,Hall,7,Sara,,Pack"));
});
