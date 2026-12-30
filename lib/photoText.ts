import type { FabricType, TypeRow, Unit } from "./data";

/** One line of text read from a photo. `size` is the height of its letters. */
export type Line = { text: string; size: number };

export type CardFields = { name?: string; contact?: string; phone?: string; email?: string; place?: string };
export type LabelFields = {
  type?: FabricType; name?: string; nameAr?: string; colour?: string; colourAr?: string; hex?: string; qty?: number; unit?: Unit;
};

const AR = /[\u0600-\u06ff]/;
const LETTER = /[A-Za-z\u0600-\u06ff]/g;
const letters = (t: string) => (t.match(LETTER) ?? []).length;

/** Western digits, plain spaces, and no stray marks around the text. */
export function tidy(t: string): string {
  return t
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0640]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s|•·*_~=\-–—:;,.'"“”]+|[\s|•·*_~=\-–—:;,'"“”]+$/g, "")
    .trim();
}

// Whole-word search that also works for Arabic letters.
export const word = (list: string) => new RegExp(`(?<![A-Za-z\\u0600-\\u06ff])(?:${list})(?![A-Za-z\\u0600-\\u06ff])`, "i");

/* ---------- Business card ---------- */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const URL = /(?:https?:\/\/|www\.)\S+/i;
const PHONE = /(?:\+|00)?\(?\d[\d ().-]{5,}\d/g;
const FAX = word("fax|f|فاكس");
const MOBILE = word("mob|mobile|cell|whatsapp|m|جوال|موبايل|نقال|واتساب");
const NOT_PHONE = word("box|p\\.?o|c\\.?r|reg|vat|iban|licen[cs]e|ص\\.?ب|سجل");
const COMPANY = word("co|company|ltd|limited|llc|l\\.l\\.c|w\\.?l\\.?l|inc|est|corp|gmbh|s\\.?r\\.?l|spa|textiles?|fabrics?|mills?|trading|weav(?:er|ers|ing)|silks?|velvets?|linens?|threads?|supplies|suppliers?|group|factory|شركة|مؤسسة|مصنع|أقمشة|اقمشة|للأقمشة|للاقمشة|الأقمشة|للمنسوجات|نسيج|حرير|التجارية|مجموعة");
const TITLE = word("manager|director|sales|owner|founder|ceo|representative|executive|marketing|export|مدير|مديرة|مبيعات|المالك|مندوب");
const PLACE = word("kuwait|bahrain|manama|saudi|ksa|riyadh|jeddah|dammam|dubai|uae|u\\.a\\.e|abu dhabi|sharjah|qatar|doha|oman|muscat|turkey|türkiye|istanbul|bursa|india|mumbai|delhi|surat|china|shanghai|shaoxing|keqiao|guangzhou|italy|como|milano?|prato|france|paris|lyon|london|uk|egypt|cairo|syria|damascus|aleppo|lebanon|beirut|jordan|amman|pakistan|karachi|lahore|korea|seoul|japan|spain|street|st|road|rd|block|floor|souq|الكويت|البحرين|المنامة|السعودية|الرياض|جدة|دبي|الإمارات|قطر|الدوحة|عمان|تركيا|اسطنبول|إسطنبول|الهند|الصين|إيطاليا|مصر|القاهرة|سوريا|لبنان|الأردن|شارع|سوق|قطعة");

/** Finds the supplier's name, contact person, phone, email and place on a business card. */
export function readCard(raw: Line[]): CardFields {
  const lines = raw.map((l) => ({ text: tidy(l.text), size: l.size })).filter((l) => l.text);
  const out: CardFields = {};

  const phones: { value: string; score: number }[] = [];
  const rest: Line[] = [];
  for (const l of lines) {
    const email = l.text.match(EMAIL)?.[0];
    if (email && !out.email) out.email = email.toLowerCase();
    const plain = l.text.replace(EMAIL, " ").replace(URL, " ");
    let hasPhone = false;
    for (const m of plain.matchAll(PHONE)) {
      const value = m[0].replace(/[().-]/g, " ").replace(/\s+/g, " ").trim();
      const n = value.replace(/\D/g, "").length;
      if (n < 7 || n > 15) continue;
      const before = plain.slice(0, m.index);
      if (NOT_PHONE.test(before)) continue;
      hasPhone = true;
      // The label just before the number decides (a line can hold both Tel and Fax).
      const near = before.slice(-14);
      phones.push({ value, score: (FAX.test(near) ? -10 : 0) + (MOBILE.test(near) ? 3 : 0) + (/^(\+|00)/.test(value) ? 1 : 0) });
    }
    if (!email && !URL.test(l.text) && !hasPhone && letters(l.text) >= 3) rest.push(l);
  }
  phones.sort((a, b) => b.score - a.score); // stable: first on the card wins a tie
  if (phones[0] && phones[0].score > -5) out.phone = phones[0].value;

  const titleAt = rest.findIndex((l) => TITLE.test(l.text) && !COMPANY.test(l.text));
  const usable = rest.filter((l, i) => i !== titleAt);
  const biggest = (ls: Line[]) => [...ls].sort((a, b) => b.size - a.size)[0];
  const company = biggest(usable.filter((l) => COMPANY.test(l.text))) ?? biggest(usable.filter((l) => !PLACE.test(l.text)));
  if (company) out.name = company.text.slice(0, 80);

  // The person's name sits just above their job title.
  if (titleAt > 0) {
    const person = rest[titleAt - 1];
    if (person !== company && !COMPANY.test(person.text) && !PLACE.test(person.text) && !/\d/.test(person.text)) out.contact = person.text.slice(0, 80);
  }
  const place = rest.find((l) => l !== company && PLACE.test(l.text));
  if (place) out.place = place.text.slice(0, 120);
  return out;
}

/* ---------- Fabric label ---------- */

// The first match wins, so "satin lining" is Lining, "silk velvet" is Velvet and "silk crepe" is Silk.
const TYPES: [FabricType, RegExp][] = [
  ["Lining", word("lining|بطانة|بطانه")],
  ["Thread", word("threads?|yarns?|spools?|خيط|خيوط")],
  ["Velvet", word("velvets?|velour|velluto|kadife|مخمل|قطيفة|قطيفه")],
  ["Chiffon", word("chiffon|georgette|شيفون|جورجيت")],
  ["Lace", word("lace|guipure|dentelle|دانتيل|جيبور")],
  ["Linen", word("linen|flax|lino|كتان")],
  ["Silk", word("silk|seta|mulberry|حرير")],
  ["Satin", word("satin|ساتان")],
  ["Crepe", word("cr[eê]pe|كريب")],
  ["Cotton", word("cotton|poplin|قطن|قطني")],
];
const FABRIC_WORD = word("velvet|velour|chiffon|georgette|linen|silk|crepe|crêpe|satin|organza|tulle|lace|cotton|wool|lining|thread|yarn|jacquard|brocade|taffeta|مخمل|قطيفة|شيفون|كتان|حرير|كريب|ساتان|أورجانزا|اورجانزا|تول|دانتيل|قطن|صوف|بطانة|خيط|خيوط|جاكار");

export const COLOURS: [string, string, string][] = [
  ["rose sand", "وردي رملي", "#c9a7a0"], ["navy", "كحلي", "#1f2a4d"], ["midnight", "كحلي", "#2a3466"], ["burgundy", "عنابي", "#6d1a2b"],
  ["ruby", "ياقوتي", "#9a3346"], ["emerald", "زمردي", "#2c6b5c"], ["pearl", "لؤلؤي", "#f4ece0"], ["ivory", "عاجي", "#f4efe6"],
  ["cream", "كريمي", "#f1e6d4"], ["champagne", "شمبانيا", "#e8d3b0"], ["gold", "ذهبي", "#d8b878"], ["silver", "فضي", "#c4c6c9"],
  ["blush", "وردي فاتح", "#e9c3c0"], ["pink", "وردي", "#e7a3b3"], ["rose", "وردي", "#d99a9f"], ["turquoise", "تركواز", "#3fa9a3"],
  ["teal", "أزرق مخضر", "#1f6f70"], ["olive", "زيتي", "#6b6b3a"], ["sage", "أخضر رمادي", "#a3ad92"], ["mustard", "خردلي", "#c9992e"],
  ["beige", "بيج", "#d9c6a5"], ["camel", "جملي", "#b98a55"], ["brown", "بني", "#6b4530"], ["grey", "رمادي", "#8c8c8c"], ["gray", "رمادي", "#8c8c8c"],
  ["purple", "بنفسجي", "#6b3f86"], ["lilac", "ليلكي", "#c3a9d6"], ["orange", "برتقالي", "#d9762b"], ["yellow", "أصفر", "#ecca4b"],
  ["green", "أخضر", "#3f7d4e"], ["blue", "أزرق", "#2f5d9e"], ["red", "أحمر", "#b3202c"], ["black", "أسود", "#141414"], ["white", "أبيض", "#ffffff"],
  ["maroon", "ماروني", "#5e1f2a"], ["fuchsia", "فوشي", "#c2267e"], ["coral", "مرجاني", "#ea7a63"], ["peach", "خوخي", "#f2b999"],
  ["mint", "نعناعي", "#b5dcc8"], ["lavender", "لافندر", "#b9a8d9"], ["nude", "نود", "#dcbfa8"], ["charcoal", "فحمي", "#3a3d42"],
];
const plainAr = (t: string) => t.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[\u064b-\u0652]/g, "");
function findColour(t: string) {
  return COLOURS.find(([en, ar]) => word(en).test(t) || word(plainAr(ar)).test(plainAr(t)));
}

/** The colour words inside a description ("Dark green", "أسود"), and the colour they mean. */
export function colourIn(t: string): { en: string; ar: string; row: [string, string, string] } | undefined {
  const names = COLOURS.map(([en]) => en).join("|");
  const en = t.match(word(`(?:(?:dark|light|deep|pale|off|bright|baby|sky|bottle|hot)[ -]+|royal[ -]+(?=blue))*(?:${names})(?:[ /-]+(?:${names}))*`))?.[0] ?? "";
  const loose = (x: string) => x.replace(/[اأإآ]/g, "[اأإآ]").replace(/[ةه]/g, "[ةه]");
  const ar = t.match(word(`(?:${[...COLOURS].sort((a, b) => b[1].length - a[1].length).map((c) => loose(c[1])).join("|")})(?: (?:فاتح|غامق|داكن))?`))?.[0] ?? "";
  const row = findColour(en) ?? findColour(ar);
  return row && { en: en && titleCase(en), ar, row };
}
/** The fabric type a text names: one of `types`, which may include types the admin created. */
export function typeIn(text: string, types?: TypeRow[]): FabricType | undefined {
  return TYPES.find(([name, re]) => re.test(text) && (!types || types.some((t) => t.name === name)))?.[0]
    ?? types?.find((t) => [t.name, t.nameAr].some((n) => n && word(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(text)))?.name;
}

const LABEL = {
  colour: "colou?r(?: name)?|col|shade|اللون|لون",
  name: "fabric(?: name)?|article|quality|item|product|description|material|القماش|الصنف|اسم القماش|الخامة",
  type: "type|composition|content|النوع|التركيب",
  qty: "qty|quantity|length|metres|meters|mtrs?|yards?|yds?|stock|الكمية|الطول|الأمتار",
};
/** The value after "Colour:", "اللون:" and so on. */
function after(lines: string[], names: string): string | undefined {
  const re = new RegExp(`^(?:${names})\\s*(?:no\\.?|name)?\\s*[:：.\\-–]\\s*(.+)$`, "i");
  for (const l of lines) {
    const v = l.match(re)?.[1];
    if (v && tidy(v)) return tidy(v);
  }
}
const titleCase = (t: string) => (t === t.toUpperCase() || t === t.toLowerCase() ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);
const toNumber = (t: string) => Number(t.replace(",", "."));

/** Finds the fabric type (one of `types`), name, colour and metres or yards on a fabric label. */
export function readLabel(raw: Line[], types?: TypeRow[]): LabelFields {
  const lines = raw.map((l) => tidy(l.text)).filter((t) => letters(t) >= 2 || /\d/.test(t));
  const out: LabelFields = {};
  const nameLine = after(lines, LABEL.name);
  const typeLine = after(lines, LABEL.type);

  // Trust a line that names the fabric before one that only lists what it is made of.
  for (const text of [nameLine, lines.filter((l) => !/%/.test(l)).join("\n"), typeLine, lines.join("\n")]) {
    if (!text) continue;
    const hit = typeIn(text, types);
    if (hit) { out.type = hit; break; }
  }

  const isField = (l: string) => Object.values(LABEL).some((n) => new RegExp(`^(?:${n})\\s*[:：]`, "i").test(l));
  const names = [nameLine, ...lines.filter((l) => !isField(l) && FABRIC_WORD.test(l) && !COMPANY_ONLY.test(l) && !/%/.test(l))].filter((x): x is string => !!x);
  const en = names.find((n) => !AR.test(n) && letters(n) >= 3);
  const ar = names.find((n) => AR.test(n));
  if (en) out.name = titleCase(en).slice(0, 60);
  if (ar) out.nameAr = ar.slice(0, 60);
  if (!out.name && out.type) out.name = out.type;

  const colourLines = lines.map((l) => after([l], LABEL.colour)).filter((x): x is string => !!x);
  const c = findColour(colourLines.join("\n") || lines.join("\n"));
  const enColour = colourLines.find((x) => !AR.test(x) && letters(x) >= 3);
  const arColour = colourLines.find((x) => AR.test(x));
  if (enColour) out.colour = titleCase(enColour).slice(0, 60);
  if (arColour) out.colourAr = arColour.slice(0, 60);
  if (c) {
    out.colour ??= titleCase(c[0]);
    out.colourAr ??= c[1];
    out.hex = c[2];
  }

  const M = /(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*(m|mt|mtrs?|met(?:er|re)s?|متر|أمتار|م|y|yds?|yards?|ياردة|يارد|spools?|بكرة)(?![A-Za-z\u0600-\u06ff²2/])/i;
  const qtyLine = after(lines, LABEL.qty);
  const m = qtyLine?.match(M) ?? qtyLine?.match(/^(\d{1,4}(?:[.,]\d{1,2})?)$/)
    ?? lines.filter((l) => !word("width|wide|عرض|العرض").test(l)).map((l) => l.match(M)).find(Boolean);
  if (m) out.qty = Math.round(toNumber(m[1]) * 10) / 10;
  if (m?.[2]) out.unit = /^(y|يارد)/i.test(m[2]) ? "yd" : /^(spool|بكرة)/i.test(m[2]) ? "spools" : "m";
  return out;
}
const COMPANY_ONLY = word("co|company|ltd|llc|textiles|fabrics|mills?|trading|www|شركة|مؤسسة|للأقمشة");

/** The label's details as form values (stock is typed text in a form). */
export const labelForm = (r: LabelFields): Partial<Record<"name" | "nameAr" | "colour" | "colourAr" | "hex" | "qty", string>> & { type?: FabricType; unit?: Unit } => ({
  ...r, qty: r.qty === undefined ? undefined : String(r.qty),
});

/**
 * Puts what a photo says into a form. Details left over from the photo before it are
 * cleared first, so two suppliers or fabrics never get mixed; what was typed stays.
 */
export function fillForm<T extends Record<string, string>>(form: T, blank: T, last: Partial<T>, found: Partial<T>): T {
  const out = { ...form };
  for (const k in last) if (last[k] !== undefined && out[k] === last[k]) out[k] = blank[k];
  for (const k in found) if (found[k] !== undefined) out[k] = found[k]!;
  return out;
}
