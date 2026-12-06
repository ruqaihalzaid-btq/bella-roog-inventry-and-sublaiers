// EAN-13 barcodes for fabrics. Numbers starting with 2 are reserved for in-store use,
// so they never clash with barcodes printed on bought products.
// Format: 2 + branch (1 = Kuwait, 2 = Bahrain) + 10-digit running number + check digit.
import type { Branch } from "./data";

export function checkDigit(body12: string): string {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(body12[i]) * (i % 2 === 0 ? 1 : 3);
  return String((10 - (s % 10)) % 10);
}

export const isEan13 = (code: string) => /^\d{13}$/.test(code) && checkDigit(code.slice(0, 12)) === code[12];

export function makeBarcode(branch: Branch, n: number): string {
  const body = `2${branch === "bh" ? 2 : 1}${String(n).padStart(10, "0")}`;
  return body + checkDigit(body);
}

/** Next free running number, given the barcodes already in use. */
export function nextBarcode(branch: Branch, used: string[]): string {
  const max = used.filter(isEan13).reduce((m, c) => Math.max(m, Number(c.slice(2, 12))), 0);
  return makeBarcode(branch, max + 1);
}

/** Digits only, so a scanner's or keyboard's extra characters don't matter. */
export const cleanCode = (s: string) => s.replace(/\D/g, "");

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
const G = R.map((p) => [...p].reverse().join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** 95 modules: "1" is a bar. Guard bars are marked so they can be drawn longer. */
export function ean13Modules(code: string): { bits: string; guard: boolean[] } {
  if (!isEan13(code)) throw new Error("Not a valid EAN-13 barcode");
  const d = [...code].map(Number);
  const par = PARITY[d[0]];
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (par[i - 1] === "L" ? L : G)[d[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  bits += "101";
  const guard = [...bits].map((_, i) => i < 3 || (i >= 45 && i < 50) || i >= 92);
  return { bits, guard };
}
