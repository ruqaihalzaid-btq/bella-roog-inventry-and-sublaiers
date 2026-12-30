import { barcode13 } from "./barcode.ts";
import type { FabricType, TypeRow, Unit } from "./data";
import { colourIn, tidy, typeIn, word, type Line } from "./photoText.ts";

/** One fabric line on a supplier's receipt. Anything that wasn't clear is left out for the person to fill in. */
export type ReceiptItem = {
  /** 13 digits as printed. `badCode` means its check digit is wrong, so a digit was misread. */
  barcode?: string;
  badCode?: boolean;
  name?: string;
  nameAr?: string;
  colour?: string;
  colourAr?: string;
  hex?: string;
  type?: FabricType;
  qty?: number;
  unit?: Unit;
  /** Price for one metre or yard. */
  price?: number;
  /** The line's amount as printed. */
  total?: number;
  /** Quantity × price doesn't give the printed amount, so one of them was misread. */
  misfit?: boolean;
};
export type Receipt = { items: ReceiptItem[]; total?: number; currency?: string };

const AR = /[\u0600-\u06ff]/;
const letters = (t: string) => (t.match(/[A-Za-z\u0600-\u06ff]/g) ?? []).length;

const YARD = "yards?|yds?|y|ياردات|ياردة|يارده|يارد|وار";
const METRE = "met(?:er|re)s?|mtrs?|mts?|m|أمتار|امتار|متر|م";
const UNIT = word(`${YARD}|${METRE}`);
const IS_YARD = new RegExp(`^(?:${YARD})$`, "i");
const FOOT = word("sub ?-?total|total|grand|vat|tax|discount|cash|visa|knet|change|balance|paid|payment|thank(?: you|s)?|المجموع|مجموع|الإجمالي|الاجمالي|إجمالي|اجمالي|ضريبة|الضريبة|خصم|الخصم|نقد[اًي]*|الباقي|المدفوع|شكرا[ً]?");
const TOTAL = word("(?<!sub[ -]?)total|المجموع|الإجمالي|الاجمالي|إجمالي|اجمالي");
// Lines that never describe a fabric.
const ABOUT = word("tel|phone|mob|mobile|fax|date|time|invoice|receipt|bill|cashier|customer|c\\.?r|p\\.?o|www|هاتف|تلفون|التاريخ|تاريخ|الوقت|فاتورة|الفاتورة|رقم|العميل|الزبون|الكاشير");
const HEAD: [string, RegExp][] = [
  ["code", word("barcode|code|sku|الباركود|باركود|الكود|الرمز")],
  ["desc", word("description|desc|item|items|article|product|fabric|البيان|الصنف|الوصف|القماش")],
  ["colour", word("colou?r|اللون")],
  ["qty", word("qty|quantity|الكمية|كمية")],
  ["price", word("price|rate|السعر|سعر")],
  ["amount", word("amount|total|value|المبلغ|الإجمالي|الاجمالي|القيمة|المجموع")],
];
const CURRENCY: [string, RegExp][] = [
  ["KD", word("kd|k\\.d|kwd|د\\.?ك|دينار كويتي")], ["BD", word("bd|b\\.d|bhd|د\\.?ب|دينار بحريني")],
  ["USD", /\$|(?<![a-z])usd(?![a-z])/i], ["EUR", /€|(?<![a-z])eur(?![a-z])/i], ["AED", word("aed|dhs?|درهم")], ["SAR", word("sar|ريال")],
  ["GBP", /£|(?<![a-z])gbp(?![a-z])/i], ["TRY", /₺|(?<![a-z])try(?![a-z])/i], ["INR", /₹|(?<![a-z])(?:inr|rs)(?![a-z])/i], ["CNY", /¥|(?<![a-z])(?:cny|rmb)(?![a-z])/i],
];
const MONEY_WORDS = /[$€£₺₹¥]|(?<![A-Za-z\u0600-\u06ff])(?:kd|k\.d\.?|kwd|bd|b\.d\.?|bhd|usd|eur|aed|sar|د\.?ك\.?|د\.?ب\.?|دينار)(?![A-Za-z\u0600-\u06ff])/gi;
// Width and weight belong to the cloth, not to the amount bought: 150 cm, 90 g/m2, 1.5 m wide, 100%.
const SIZE = /(?:width|عرض)\s*:?\s*\d+(?:[.,]\d+)?\s*(?:m|cm|م|سم)?|\d+(?:[.,]\d+)?\s*(?:cms?|mm|inch(?:es)?|"|gsm|gr?\/m[2²]|gr|%|سم)(?![A-Za-z\u0600-\u06ff])|\d+(?:[.,]\d+)?\s*m\s*wide/gi;

function toNumber(t: string): number {
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(t)) return Number(t.replace(/,/g, "")); // 1,250.500
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, "").replace(",", ".")); // 1.250,50
  return Number(t.replace(",", "."));
}
const NUM = /(?<![\d.,A-Za-z-])\d+(?:[.,]\d+)*(?![\d-])/g;
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

type Num = { v: number; at: number; end: number; decimals: number; unit?: string };

/** Takes the barcode out of a line. */
function takeCode(t: string): { code?: string; bad?: boolean; rest: string } {
  const m = t.match(/(?<![\d.,])\d{12,13}(?![\d.,]*\d)/) ?? t.match(/(?<![\d.,])\d \d{6} \d{6}(?![\d.,]*\d)/);
  if (m) {
    const digits = m[0].replace(/ /g, "");
    const code = barcode13(digits);
    return { code: code || digits, bad: !code, rest: t.replace(m[0], " ") };
  }
  // Short 8-digit barcodes look like phone numbers and dates: only at the start or end of a line that has more on it.
  const short = t.match(/^\d{8}(?=\s+\S)|(?<=\S\s+)\d{8}$/)?.[0];
  const code = short && letters(t.replace(short, "")) >= 3 && !ABOUT.test(t) ? barcode13(short) : "";
  return code ? { code, rest: t.replace(short!, " ") } : { rest: t };
}

/** Works out which number is the quantity, the price for one, and the amount. */
function amounts(t: string, priceFirst: boolean, twoColumns: boolean): { qty?: number; price?: number; total?: number; unit?: Unit; used: Num[]; sure: boolean; misfit?: boolean; money: number } {
  const nums: Num[] = [];
  for (const m of t.matchAll(NUM)) {
    const end = m.index + m[0].length;
    const unit = t.slice(end).match(new RegExp(`^\\s*(${YARD}|${METRE})(?![A-Za-z\\u0600-\\u06ff²2])`, "i"))?.[1];
    nums.push({ v: toNumber(m[0]), at: m.index, end, decimals: m[0].match(/[.,](\d+)$/)?.[1].length ?? 0, unit });
  }
  const money = nums.filter((n) => n.decimals >= 2).length;
  const word1 = t.match(UNIT)?.[0];
  const unit: Unit | undefined = word1 ? (IS_YARD.test(word1) ? "yd" : "m") : undefined;

  // The sum proves it: quantity × price = amount.
  // A photo easily loses a decimal point ("125" for "12.5"), so a number without one is also tried with it.
  let best: { a: Num; b: Num; c: Num; score: number } | null = null;
  const forms = (n: Num): Num[] => (n.decimals || n.v < 10 ? [n] : [n, { ...n, v: n.v / 10, decimals: 1 }, { ...n, v: n.v / 100, decimals: 2 }, { ...n, v: n.v / 1000, decimals: 3 }]);
  for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) for (let k = 0; k < nums.length; k++) {
    if (k === i || k === j) continue;
    for (const a of forms(nums[i])) for (const b of forms(nums[j])) for (const c of forms(nums[k])) {
      const fixed = [a, b, c].filter((x) => !nums.includes(x)).length;
      // At most one repaired number, and only next to money printed in full; otherwise many sums would fit by chance.
      if (fixed > 1 || (fixed && ![a, b, c].some((x) => nums.includes(x) && x.decimals >= 2))) continue;
      if (!(a.v > 0 && b.v > 0) || Math.abs(a.v * b.v - c.v) > 0.0051 + c.v * 0.0002) continue;
      const score = (a.unit || b.unit ? 4 : 0) + (k > j ? 2 : 0) + (a.v !== 1 && b.v !== 1 ? 1 : 0) + (c.decimals ? 1 : 0) - fixed * 5;
      if (!best || score > best.score) best = { a, b, c, score };
    }
  }
  if (best) {
    const { a, b, c } = best;
    let first = !priceFirst;
    if (!!a.unit !== !!b.unit) first = !!a.unit;
    // Whole number × number with fils: the whole one is the quantity.
    else if (!a.decimals !== !b.decimals) first = !a.decimals;
    // "4.500/m": the unit belongs to the price.
    const [q, p] = first ? [a, b] : [b, a];
    return { qty: q.v, price: p.v, total: c.v, unit, used: [a, b, c], sure: true, money };
  }
  const q = nums.find((n) => n.unit);
  if (!q) return { used: [], unit, sure: false, money };
  const p = nums.find((n) => n !== q && n.decimals >= 2);
  // Two money numbers whose sum doesn't fit: one was misread, so the price is left for the person.
  const many = nums.filter((n) => n !== q && n.decimals >= 2);
  // The quantity came out as 0 (a lost "1" of "10") while price and amount are clear: they give it back when it is a round number.
  if (!q.v && many.length === 2) {
    const [price, total] = [Math.min(many[0].v, many[1].v), Math.max(many[0].v, many[1].v)];
    const qty = round(total / price, 3);
    if (price > 0 && Number.isInteger(qty * 2)) return { qty, price, total, unit, used: [q, ...many], sure: true, money };
  }
  // Leftover bits of number after the quantity are not part of the description.
  const extra = nums.filter((n) => n !== q && !many.includes(n) && n.at > q.at);
  // One money number is the price only when nothing suggests it could be the line's amount.
  const unsure = many.length > 1 || !q.v || (many.length === 1 && (extra.length > 0 || twoColumns));
  return { qty: q.v || undefined, price: !unsure && many.length === 1 ? p!.v : undefined, total: undefined, unit, used: [q, ...many, ...extra], sure: false, misfit: unsure, money };
}

/** The words of a line once numbers, units and money signs are gone. */
function describe(t: string, used: Num[]): string {
  let s = t;
  for (const n of [...used].sort((a, b) => b.at - a.at)) s = `${s.slice(0, n.at)} ${s.slice(n.end)}`;
  return tidy(
    s.replace(MONEY_WORDS, " ")
      .replace(new RegExp(UNIT.source, "gi"), " ")
      .replace(/(?<![A-Za-z\u0600-\u06ff\d])[x×*@=/|\\#()[\]]+(?![A-Za-z\u0600-\u06ff\d])/gi, " ")
      .replace(/^\s*\d{1,3}\s*[.)-]?\s+(?=\S*[A-Za-z\u0600-\u06ff])/, " ") // line number
      .replace(/(?<=\s)\d+[.,]\d+(?=\s|$)/g, " "),
  );
}
const nice = (t: string) => (t && (t === t.toUpperCase() || t === t.toLowerCase()) ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);

/** Splits a description into fabric name, colour and type, in English and Arabic. */
function details(desc: string, colourText: string, types?: TypeRow[]): Partial<ReceiptItem> {
  const out: Partial<ReceiptItem> = {};
  out.type = typeIn(desc, types);
  const c = colourIn(colourText) ?? colourIn(desc);
  if (c) { out.colour = c.en || nice(c.row[0]); out.colourAr = c.ar || c.row[1]; out.hex = c.row[2]; }
  else if (colourText) { if (AR.test(colourText)) out.colourAr = colourText.slice(0, 60); else out.colour = nice(colourText).slice(0, 60); }
  let rest = desc;
  if (c && !colourText) for (const x of [c.en, c.ar]) if (x) rest = rest.replace(new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  const words = rest.split(/\s+/).filter(Boolean);
  const arabic = tidy(words.filter((w) => AR.test(w) || (/^\d+$/.test(w) && !words.some((x) => /[A-Za-z]/.test(x)))).join(" "));
  const english = tidy(words.filter((w) => !AR.test(w)).join(" "));
  if (letters(english) >= 3) out.name = nice(english).slice(0, 60);
  if (letters(arabic) >= 2) out.nameAr = arabic.slice(0, 60);
  out.name ??= out.type;
  return out;
}

/** Finds the fabrics on a supplier's receipt or invoice: barcode, description, colour, metres or yards, and price for one. */
export function readReceipt(raw: Line[], types?: TypeRow[]): Receipt {
  const lines = raw.map((l) => tidy(l.text.replace(/٫/g, ".").replace(/٬/g, ","))).filter((t) => letters(t) >= 2 || /\d/.test(t));
  const all = lines.join("\n");
  const out: Receipt = { items: [] };
  out.currency = CURRENCY.find(([, re]) => re.test(all))?.[0];

  type Row = { desc: string; colour: string; code?: string; bad?: boolean; n: ReturnType<typeof amounts> };
  const rows: Row[] = [];
  let next: { desc: string; colour: string; code?: string; bad?: boolean } = { desc: "", colour: "" };
  let priceFirst = false;
  let twoColumns = false; // a price column and an amount column
  let unitAll: Unit | undefined;
  const codeFirst = () => rows.length > 0 && rows.every((r) => r.code);

  for (const line of lines) {
    const heads = HEAD.filter(([, re]) => re.test(line)).map(([k]) => k);
    if (heads.length >= 2 && !/\d/.test(line)) {
      // The column titles: what came before is the shop's own details.
      next = { desc: "", colour: "" };
      const at = (k: string) => line.search(HEAD.find(([x]) => x === k)![1]);
      priceFirst = at("price") >= 0 && at("qty") >= 0 && at("price") < at("qty");
      twoColumns = at("price") >= 0 && at("amount") >= 0;
      const u = line.match(UNIT)?.[0];
      if (u) unitAll = IS_YARD.test(u) ? "yd" : "m";
      continue;
    }
    const { code, bad, rest: noCode } = takeCode(line);
    if (!code && FOOT.test(line)) {
      if (TOTAL.test(line)) {
        const nums = [...line.matchAll(NUM)].map((m) => toNumber(m[0]));
        const n = Math.max(0, ...nums);
        if (n) out.total = Math.max(out.total ?? 0, n);
      }
      if (rows.length) next = { desc: "", colour: "" };
      continue;
    }
    if (!code && ABOUT.test(line)) continue;
    const last = rows[rows.length - 1];
    const colour = noCode.match(new RegExp(`^(?:colou?r|col|shade|اللون|لون)\\s*[:：.-]\\s*(.+)$`, "i"))?.[1];
    if (colour) {
      if (last && !next.desc && !next.code) last.colour = tidy(colour); else next.colour = tidy(colour);
      continue;
    }
    const text = noCode.replace(SIZE, " ").replace(/(?<=\d\s*(?:[A-Za-z]{1,6}|[\u0600-\u06ff]{1,6})?\s*)[x×X*@](?=\s*\d)/g, " ");
    const n = amounts(text, priceFirst, twoColumns);
    // A barcode with a description and money is a fabric even when its numbers can't be made out: it must not go missing.
    const unclear = !n.sure && n.qty === undefined && !!code && n.money > 0 && letters(describe(text, [])) >= 3;
    if (unclear) n.misfit = true;
    if (n.sure || n.qty !== undefined || n.misfit) {
      const own = unclear ? describe(text.replace(NUM, " "), []) : describe(text, n.used);
      rows.push({
        desc: letters(own) >= 3 ? own : next.desc, colour: next.colour,
        code: code ?? next.code, bad: code ? bad : next.bad, n,
      });
      next = { desc: "", colour: "" };
      continue;
    }
    const own = describe(text, []);
    if (code) {
      // A barcode on its own line belongs to the fabric above it, unless this receipt prints it first.
      if (last && !last.code && !next.desc && !codeFirst() && letters(own) < 3) { last.code = code; last.bad = bad; }
      else { next.code = code; next.bad = bad; }
    }
    if (letters(own) >= 3) next.desc = own;
  }

  if (!unitAll) {
    const seen = new Set(rows.map((r) => r.n.unit).filter(Boolean));
    if (seen.size === 1) unitAll = [...seen][0];
  }
  for (const { desc, colour, code, bad, n } of rows) {
    const item: ReceiptItem = {
      ...details(desc, colour, types), barcode: code, badCode: bad || undefined,
      qty: n.qty === undefined ? undefined : round(n.qty, 2), unit: n.unit ?? unitAll, price: n.price === undefined ? undefined : round(n.price, 3), total: n.total,
      misfit: n.misfit || undefined,
    };
    for (const k in item) if (item[k as keyof ReceiptItem] === undefined) delete item[k as keyof ReceiptItem];
    out.items.push(item);
  }
  return out;
}
