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

/** Straightens (camera rotation), resizes and greys the photo so letters are easier to read. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    const k = long > MAX ? MAX / long : long < MIN ? MIN / long : 1;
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

export async function readPhoto(file: File, progress: (share: number) => void): Promise<Line[]> {
  let image: HTMLCanvasElement;
  try {
    image = await prepare(file);
  } catch {
    throw new Error("photo");
  }
  onProgress = progress;
  const w = await getWorker();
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
