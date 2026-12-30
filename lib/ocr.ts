import type { Line } from "./photoText";
import type { Worker } from "tesseract.js";

// Reads text from a photo on this device (English and Arabic). The photo is never uploaded.
// The reader's own files (about 9 MB) are downloaded from this website the first time and then kept by the browser.

let worker: Promise<Worker> | null = null;
let onProgress: (share: number) => void = () => {};

function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker } = await import("tesseract.js");
    const base = new URL("./ocr", document.baseURI).href;
    return createWorker(["eng", "ara"], 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      logger: (m) => m.status === "recognizing text" && onProgress(m.progress),
    });
  })().catch((e) => {
    worker = null; // let the next try start again
    throw e;
  });
  return worker;
}

const MAX = 2000;
const MIN = 1200;
// A receipt can be long and narrow, so its short side decides: letters that are too big are misread as often as small ones.
const ROWS_SIDE = 1300;
const ROWS_LONG = 4500;

/** Straightens (camera rotation), resizes and greys the photo so letters are easier to read. */
async function prepare(file: File, rows: boolean): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    const short = Math.min(img.naturalWidth, img.naturalHeight);
    const k = rows ? Math.min(Math.min(ROWS_SIDE, Math.max(short, 900)) / short, 2200 / img.naturalWidth, ROWS_LONG / long)
      : long > MAX ? MAX / long : long < MIN ? MIN / long : 1;
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height);
    const a = px.data;
    const [W, H] = [c.width, c.height];
    const grey = new Uint8ClampedArray(W * H);
    for (let i = 0, j = 0; j < grey.length; i += 4, j++) grey[j] = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2];
    // Average each dot with its neighbours: camera grain confuses the reader, above all in Arabic.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0;
      let n = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { sum += grey[v * W + u]; n++; }
      const i = (y * W + x) * 4;
      a[i] = a[i + 1] = a[i + 2] = sum / n;
    }
    g.putImageData(px, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Placed = Line & { top: number; bottom: number };
const ARABIC = /[\u0621-\u064a]/g;
const mostlyArabic = (t: string) => (t.match(ARABIC) ?? []).length > (t.match(/[A-Za-z]/g) ?? []).length;

async function readLines(w: Worker, image: HTMLCanvasElement): Promise<Placed[]> {
  const { data } = await w.recognize(image, {}, { text: true, blocks: true });
  const lines: Placed[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    // Skip marks and picture edges that the reader is unsure about.
    const words = l.words.filter((x) => x.confidence >= 35);
    if (!words.length) continue;
    const heights = words.map((x) => x.bbox.y1 - x.bbox.y0).sort((x, y) => x - y);
    lines.push({ text: words.map((x) => x.text).join(" "), size: heights[heights.length >> 1], top: l.bbox.y0, bottom: l.bbox.y1 });
  }
  return lines;
}

/* ---------- Receipts: whole printed rows ---------- */

type Word = { text: string; sure: number; x0: number; x1: number; y: number; h: number };
const hasArabic = (t: string) => /[\u0621-\u064a]/.test(t);
const EASTERN = /[٠-٩]/;

/** Every word with its place, and how much the photo leans (down per step to the right). */
async function readWords(w: Worker, image: HTMLCanvasElement): Promise<{ words: Word[]; lean: number }> {
  const { data } = await w.recognize(image, {}, { text: true, blocks: true });
  const words: Word[] = [];
  const leans: [number, number][] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    const wide = l.baseline.x1 - l.baseline.x0;
    if (wide > image.width / 8) leans.push([(l.baseline.y1 - l.baseline.y0) / wide, wide]);
    // A dropped digit would be worse than a doubtful one: every number stays, and its sum is checked later.
    for (const x of l.words) if (x.confidence >= 35 || /[\d٠-٩]/.test(x.text)) {
      words.push({ text: x.text, sure: x.confidence, x0: x.bbox.x0, x1: x.bbox.x1, y: (x.bbox.y0 + x.bbox.y1) / 2, h: x.bbox.y1 - x.bbox.y0 });
    }
  }
  leans.sort((a, b) => a[0] - b[0]);
  let half = leans.reduce((a, l) => a + l[1], 0) / 2;
  return { words, lean: leans.find((l) => (half -= l[1]) <= 0)?.[0] ?? 0 };
}

const over = (a: Word, b: Word) => Math.abs(a.y - b.y) < 0.6 * Math.max(a.h, b.h) && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.3 * Math.min(a.x1 - a.x0, b.x1 - b.x0);

/** Puts words back into the rows they were printed in, however far apart the columns are. */
function toRows(words: Word[], lean: number): Line[] {
  const at = (w: Word) => w.y - lean * ((w.x0 + w.x1) / 2);
  const heights = words.map((w) => w.h).sort((a, b) => a - b);
  const h = heights[heights.length >> 1] ?? 0;
  const rows: { y: number; words: Word[] }[] = [];
  for (const w of [...words].sort((a, b) => at(a) - at(b))) {
    const row = rows[rows.length - 1];
    if (row && at(w) - row.y < 0.7 * h) {
      row.words.push(w);
      row.y = row.words.reduce((a, x) => a + at(x), 0) / row.words.length;
    } else rows.push({ y: at(w), words: [w] });
  }
  const text = words.map((w) => w.text).join("");
  const rtl = (text.match(ARABIC) ?? []).length > (text.match(/[A-Za-z]/g) ?? []).length;
  return rows.map((r) => {
    // An Arabic receipt reads from right to left, all but its English words; an English one the other way round.
    const line = r.words.sort((a, b) => (rtl ? b.x0 - a.x0 : a.x0 - b.x0));
    const turned = (t: string) => (rtl ? /[A-Za-z]/.test(t) : hasArabic(t));
    const out: string[] = [];
    for (let i = 0; i < line.length;) {
      let j = i;
      while (j < line.length && turned(line[j].text)) j++;
      if (j > i) { out.push(...line.slice(i, j).reverse().map((w) => w.text)); i = j; } else out.push(line[i++].text);
    }
    return { text: out.join(" "), size: h };
  });
}

/**
 * Reads a receipt. English is read alone, because with Arabic switched on the reader turns some
 * numbers into "0"; Arabic words are then read alone and laid over it.
 */
async function readRows(w: Worker, image: HTMLCanvasElement): Promise<Line[]> {
  try {
    await w.reinitialize("eng", 1);
    const eng = await readWords(w, image);
    await w.reinitialize("ara", 1);
    const ara = await readWords(w, image);
    // Each reader also "reads" the other language's words as nonsense. Where two readings overlap the surer one
    // wins, with a head start for the language the receipt is mostly in.
    const count = (ws: Word[], re: RegExp) => ws.reduce((a, x) => a + (x.sure >= 70 ? (x.text.match(re) ?? []).length : 0), 0);
    const mostlyAr = count(ara.words, ARABIC) > count(eng.words, /[A-Za-z]/g);
    const lead = mostlyAr ? 25 : -25;
    const arabic = ara.words.filter((x) => (hasArabic(x.text) || EASTERN.test(x.text)) && x.sure >= (mostlyAr ? 40 : 70)
      && !eng.words.some((k) => over(k, x) && (k.sure > x.sure + lead || (/^[\d.,]{3,}$/.test(k.text) && k.sure >= 60))));
    if (count(arabic, ARABIC) < 6) return toRows(eng.words, eng.lean);
    const kept = [...eng.words.filter((x) => !arabic.some((k) => over(k, x))), ...arabic];
    // A small number beside an Arabic unit is often only seen by the Arabic reader.
    const numbers = ara.words.filter((x) => /^\d[\d.,]*$/.test(x.text) && !kept.some((k) => over(k, x)));
    return toRows([...kept, ...numbers], eng.lean);
  } finally {
    await w.reinitialize("eng+ara", 1);
  }
}

/** `rows` is for receipts: the result is one line per printed row. */
export async function readPhoto(file: File, progress: (share: number) => void, rows = false): Promise<Line[]> {
  let image: HTMLCanvasElement;
  try {
    image = await prepare(file, rows);
  } catch {
    throw new Error("photo");
  }
  onProgress = progress;
  const w = await getWorker();
  if (rows) return readRows(w, image);
  const both = await readLines(w, image);
  if (!both.some((l) => (l.text.match(ARABIC) ?? []).length >= 2)) return both;

  // There is Arabic: read it again with Arabic alone, which is more accurate, and keep the English lines from before.
  try {
    await w.reinitialize("ara", 1);
    const arabic = (await readLines(w, image)).filter((l) => mostlyArabic(l.text));
    const same = (a: Placed, b: Placed) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.bottom - a.top, b.bottom - b.top);
    const kept = both.filter((l) => !(l.text.match(ARABIC) && arabic.some((x) => same(l, x))));
    return [...kept, ...arabic].sort((a, b) => a.top - b.top);
  } finally {
    await w.reinitialize("eng+ara", 1);
  }
}
