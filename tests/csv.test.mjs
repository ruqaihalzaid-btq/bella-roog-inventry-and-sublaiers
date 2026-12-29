// Checks the exported files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fabricsCsv, suppliersCsv } from "../lib/csv.ts";

const S = { id: "s9", name: 'Al "Noor", Textiles', place: "Block 2, Kuwait", leadTime: "3 weeks", minOrder: "50 m", contact: "Sara\nAhmed", phone: "+965 5000 1234", email: "a@b.example" };
const F = { id: "f1", branch: "bh", name: "Velvet", colour: "Pearl", nameAr: "مخمل", colourAr: "لؤلؤي", type: "Velvet", hex: "#f4ece0", qty: 25.5, reorder: 15, unit: "m", supplierId: "s9", price: 11.5, cost: 5.755, barcode: "2200000000019", photo: "x" };
const lines = (t) => t.replace(/^\ufeff/, "").trimEnd().split("\r\n");

test("fabrics: both branches, Kuwait first, with stock, prices and supplier", () => {
  const out = fabricsCsv([F, { ...F, id: "f2", branch: "kw", unit: "spools", supplierId: "gone", photo: "" }], [S]);
  assert.ok(out.startsWith("\ufeff"), "Excel needs this for Arabic");
  const [head, kw, bh] = lines(out);
  assert.equal(head.split(",").length, 19);
  assert.equal(kw, "f2,2200000000019,KW,Kuwait,Velvet,Pearl,مخمل,لؤلؤي,Velvet,#f4ece0,25.5,spool,15,KWD,11.500,5.755,gone,,no");
  assert.equal(bh, 'f1,2200000000019,BH,Bahrain,Velvet,Pearl,مخمل,لؤلؤي,Velvet,#f4ece0,25.5,m,15,BHD,11.500,5.755,s9,"Al ""Noor"", Textiles",yes');
});
test("suppliers: commas, quotes, new lines and phone numbers survive", () => {
  const out = suppliersCsv([S]);
  assert.ok(out.includes('s9,"Al ""Noor"", Textiles","Sara\nAhmed",+965 5000 1234,a@b.example,"Block 2, Kuwait",3 weeks,50 m\r\n'));
});
test("text that looks like a formula can't run in a spreadsheet", () => {
  const out = fabricsCsv([{ ...F, name: "=HYPERLINK(1)", colour: "@x" }], []);
  assert.ok(out.includes(",'=HYPERLINK(1),'@x,"));
});
