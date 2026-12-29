// Checks how text read from a photo is turned into supplier and fabric details.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fillForm, readCard, readLabel } from "../lib/photoText.ts";

const L = (...t) => t.map((x) => (Array.isArray(x) ? { text: x[0], size: x[1] } : { text: x, size: 20 }));

test("business card: name, person, mobile, email and place", () => {
  assert.deepEqual(
    readCard(L(["Al Noor Textiles W.L.L", 48], "Sara Ahmed", "Sales Manager", "Tel: 2222 1111  Fax: 2222 1112", "Mob: +965 5000-1234", "P.O. Box 1234567 Safat", "Info@AlNoor.example", "www.alnoor.example", "Block 2, Kuwait City, Kuwait")),
    { name: "Al Noor Textiles W.L.L", contact: "Sara Ahmed", phone: "+965 5000 1234", email: "info@alnoor.example", place: "Block 2, Kuwait City, Kuwait" },
  );
});
test("Arabic business card with Arabic digits", () => {
  const c = readCard(L(["شركة النور للأقمشة", 40], "هاتف: ٥٠٠٠١٢٣٤", "فاكس: ٢٢٢٢١١١٢", "المنامة، البحرين"));
  assert.equal(c.name, "شركة النور للأقمشة");
  assert.equal(c.phone, "50001234");
  assert.equal(c.place, "المنامة، البحرين");
});
test("a fax or registration number is never used as the phone", () => {
  assert.equal(readCard(L("Fax: 2222 1112", "C.R. 12345678")).phone, undefined);
});
test("no company word: the biggest line is the name", () => {
  assert.equal(readCard(L(["Seta Bella", 60], "Como, Italy", "+39 031 000000")).name, "Seta Bella");
});
test("fabric label with field names", () => {
  assert.deepEqual(
    readLabel(L("AL NOOR TEXTILES", "Article: Silk Crepe", "Colour: Emerald", "Composition: 100% Silk", "Width: 1.5 m", "Weight: 90 g/m2", "Length: 25.5 m")),
    { type: "Silk", name: "Silk Crepe", colour: "Emerald", colourAr: "زمردي", hex: "#2c6b5c", qty: 25.5, unit: "m" },
  );
});
test("Arabic fabric label", () => {
  const f = readLabel(L("القماش: مخمل", "اللون: كحلي", "الكمية: ٣٠ متر"));
  assert.equal(f.type, "Velvet");
  assert.equal(f.nameAr, "مخمل");
  assert.equal(f.colourAr, "كحلي");
  assert.equal(f.qty, 30);
});
test("plain label, no field names", () => {
  const f = readLabel(L("SATIN LINING", "CREAM", "60 m"));
  assert.deepEqual([f.type, f.name, f.colour, f.qty], ["Lining", "Satin lining", "Cream", 60]);
});
test("velvet with silk content stays velvet", () => {
  assert.equal(readLabel(L("Velvet Royal", "Composition: 18% silk 82% viscose")).type, "Velvet");
});
test("a fabric we have no type for is left for the person to choose", () => {
  const f = readLabel(L("Article: Wool flannel", "Colour: White"));
  assert.equal(f.type, undefined);
  assert.equal(f.name, "Wool flannel");
});
test("nothing useful gives nothing", () => {
  assert.deepEqual(readCard(L("~~", "..")), {});
  assert.deepEqual(readLabel(L("~~", "..")), {});
});
test("a second photo replaces the first one's details but keeps what was typed", () => {
  const blank = { name: "", email: "", phone: "", place: "" };
  const first = { name: "A", email: "a@a.example" };
  const form = { ...blank, ...first, place: "typed" };
  assert.deepEqual(fillForm(form, blank, first, { name: "B", phone: "1" }), { name: "B", email: "", phone: "1", place: "typed" });
});
test("cotton, satin, crepe and lace, in English and Arabic", () => {
  const type = (t) => readLabel(L(t)).type;
  assert.deepEqual(["Cotton poplin", "Satin", "CREPE", "French lace", "Cotton lace", "Silk crepe", "Satin lining"].map(type), ["Cotton", "Satin", "Crepe", "Lace", "Lace", "Silk", "Lining"]);
  assert.deepEqual(["قطن", "ساتان", "كريب", "دانتيل"].map(type), ["Cotton", "Satin", "Crepe", "Lace"]);
});
test("yards on a label, and types the admin created or deleted", () => {
  const f = readLabel(L("Article: Organza", "Colour: Blush", "Length: 30 yards"), [{ name: "Organza", nameAr: "أورجانزا" }]);
  assert.deepEqual([f.type, f.qty, f.unit], ["Organza", 30, "yd"]);
  assert.equal(readLabel(L("أورجانزا"), [{ name: "Organza", nameAr: "أورجانزا" }]).type, "Organza");
  assert.equal(readLabel(L("الكمية: 12 ياردة")).unit, "yd");
  assert.equal(readLabel(L("Article: Velvet"), [{ name: "Silk", nameAr: "حرير" }]).type, undefined);
});
