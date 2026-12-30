// Checks how text read from a supplier's receipt is turned into fabrics. All names and numbers are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { barcode13, checkDigit, isEan13, nextBarcode } from "../lib/barcode.ts";
import { readReceipt } from "../lib/receipt.ts";

const L = (...t) => t.map((text) => ({ text, size: 20 }));
const ean = (b12) => b12 + checkDigit(b12);
const [A, B, C] = [ean("628100000001"), ean("628100000002"), ean("869000000123")];
const pick = (r, ...k) => r.items.map((x) => k.map((y) => x[y]));

test("a printed invoice with columns", () => {
  const r = readReceipt(L(
    "AL NOOR TEXTILES W.L.L", "Tel: 2222 1111", "Invoice No: 10452 Date: 12/12/2026",
    "Barcode Description Qty Unit Price Amount",
    `${A} Velvet Royal Black 10 M 4.500 45.000`,
    `${B} Silk Crepe Emerald 12.5 YD 6.250 78.125`,
    `${C} Chiffon Navy 20 M 2.750 55.000`,
    "Total KD 178.125", "Thank you",
  ));
  assert.deepEqual(pick(r, "barcode", "name", "colour", "type", "qty", "unit", "price"), [
    [A, "Velvet Royal", "Black", "Velvet", 10, "m", 4.5],
    [B, "Silk Crepe", "Emerald", "Silk", 12.5, "yd", 6.25],
    [C, "Chiffon", "Navy", "Chiffon", 20, "m", 2.75],
  ]);
  assert.equal(r.total, 178.125);
  assert.equal(r.currency, "KD");
});
test("a till receipt: description, then barcode and amounts below", () => {
  const r = readReceipt(L("AL NOOR TEXTILES", "VELVET BLACK 150CM", `${A} 3.00 M x 4.500 13.500`, "SATIN LINING CREAM", `${B} 5 YD x 1.250 6.250`, "TOTAL 19.750", "CASH 20.000", "CHANGE 0.250"));
  assert.deepEqual(pick(r, "barcode", "name", "colour", "qty", "unit", "price"), [
    [A, "Velvet", "Black", 3, "m", 4.5], [B, "Satin lining", "Cream", 5, "yd", 1.25],
  ]);
  assert.equal(r.total, 19.75);
});
test("the barcode on its own line, below or above each fabric", () => {
  const below = readReceipt(L("Velvet Ruby 2 m 5.000 10.000", A, "Lace Ivory 4 m 7.000 28.000", B));
  assert.deepEqual(pick(below, "barcode", "colour"), [[A, "Ruby"], [B, "Ivory"]]);
  const above = readReceipt(L(A, "Velvet Ruby 2 m 5.000 10.000", B, "Lace Ivory 4 m 7.000 28.000"));
  assert.deepEqual(pick(above, "barcode", "colour"), [[A, "Ruby"], [B, "Ivory"]]);
});
test("an Arabic receipt with Arabic digits", () => {
  const r = readReceipt(L("شركة النور للأقمشة", "هاتف: ٢٢٢٢١١١١", "الباركود الصنف الكمية السعر الإجمالي", `${A} مخمل أسود ١٠ متر ٤٫٥٠٠ ٤٥٫٠٠٠`, `${B} حرير كحلي ٦ ياردة ٧٫٢٥٠ ٤٣٫٥٠٠`, "الإجمالي ٨٨٫٥٠٠ د.ك"));
  assert.deepEqual(pick(r, "barcode", "name", "nameAr", "colour", "colourAr", "qty", "unit", "price"), [
    [A, "Velvet", "مخمل", "Black", "أسود", 10, "m", 4.5], [B, "Silk", "حرير", "Navy", "كحلي", 6, "yd", 7.25],
  ]);
  assert.equal(r.total, 88.5);
  assert.equal(r.currency, "KD");
});
test("price before quantity, and the unit only in the column titles", () => {
  const r = readReceipt(L("Item Price Qty (Yards) Amount", "Linen White 3 12 36", "Cotton Red 2.500 10 25.000"));
  assert.deepEqual(pick(r, "name", "qty", "unit", "price"), [["Linen", 12, "yd", 3], ["Cotton", 10, "yd", 2.5]]);
});
test("a colour on its own line", () => {
  const r = readReceipt(L("1 Velvet 10 m 4.500 45.000", "Colour: Dark green", "2 Chiffon 5 m 2.000 10.000", "Colour: Sunset"));
  assert.deepEqual(pick(r, "name", "colour"), [["Velvet", "Dark green"], ["Chiffon", "Sunset"]]);
});
test("a misread barcode digit is pointed out, never trusted", () => {
  const wrong = A.slice(0, 12) + ((Number(A[12]) + 1) % 10);
  const [x] = readReceipt(L(`${wrong} Velvet Black 10 M 4.500 45.000`)).items;
  assert.deepEqual([x.barcode, x.badCode], [wrong, true]);
});
test("a sum that doesn't fit leaves the price for the person", () => {
  const [x] = readReceipt(L("Velvet Black 10 M 4.500 46.000")).items;
  assert.deepEqual([x.qty, x.unit, x.price, x.misfit], [10, "m", undefined, true]);
});
test("a decimal point the photo lost is put back when the sum proves it", () => {
  const r = readReceipt(L("Silk Emerald 125 YD 6.250 78.125", "Velvet Black 10 M 4500 45.000", "Lace Ivory 0 M 4.500 45.000"));
  assert.deepEqual(pick(r, "name", "qty", "price"), [["Silk", 12.5, 6.25], ["Velvet", 10, 4.5], ["Lace", 10, 4.5]]);
});
test("a fabric whose numbers can't be read is still listed, with blanks to fill", () => {
  const r = readReceipt(L(`${A} Velvet Black 10 M 4.500 45.000`, `${B} Silk Crepe Emerald 12570 0 78.125`, `${C} Lace Ivory 0 M 0 45.000`));
  assert.deepEqual(pick(r, "barcode", "name", "colour", "qty", "price", "misfit"), [
    [A, "Velvet", "Black", 10, 4.5, undefined], [B, "Silk Crepe", "Emerald", undefined, undefined, true], [C, "Lace", "Ivory", undefined, undefined, true],
  ]);
});
test("a line's amount is never taken for the price of one", () => {
  const r = readReceipt(L("Item Qty Price Amount", "Silk Emerald 125 YD 65250 78.125", "Velvet Black 10 M 45.000"));
  assert.deepEqual(pick(r, "price", "misfit"), [[undefined, true], [undefined, true]]);
  assert.deepEqual(pick(readReceipt(L("Velvet Black 10 M @ 4.500")), "qty", "price", "misfit"), [[10, 4.5, undefined]]);
});
test("no unit printed: metres or yards is left open", () => {
  const [x] = readReceipt(L("Velvet Black 10 4.500 45.000")).items;
  assert.deepEqual([x.qty, x.unit, x.price], [10, undefined, 4.5]);
});
test("cloth width and weight are not the amount bought", () => {
  const [x] = readReceipt(L("Velvet Black Width 150 cm 280 gsm 10 M 4.500 45.000")).items;
  assert.deepEqual([x.name, x.qty, x.price], ["Velvet", 10, 4.5]);
});
test("another currency is noticed", () => {
  assert.equal(readReceipt(L("Velvet Black 10 M $4.50 $45.00")).currency, "USD");
});
test("dates, phones, totals and shop details never become fabrics", () => {
  assert.deepEqual(readReceipt(L("Al Noor Textiles", "Tel 2222 1111", "Date 12/12/2026 14:30", "Invoice 00012345", "Subtotal 45.000", "VAT 10% 4.500", "Total 49.500", "Visa 49.500", "12345678")).items, []);
  assert.equal(readReceipt(L("Subtotal 45.000", "VAT 10% 4.500", "Total 49.500", "Cash 50.000")).total, 49.5);
});
test("short and American barcodes become 13 digits", () => {
  assert.equal(barcode13("036000291452"), "0036000291452");
  assert.equal(barcode13("96385074"), "0000096385074");
  assert.equal(barcode13(A), A);
  assert.equal(barcode13("1234567890123"), "");
});
test("supplier barcodes don't disturb the website's own numbering", () => {
  const next = nextBarcode("kw", ["2100000000111", C]);
  assert.equal(next.slice(0, 12), "210000000012");
  assert.ok(isEan13(next));
});
