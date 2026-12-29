// Copies the photo reader (Tesseract: English + Arabic) into public/ocr, so photos are
// read on the phone itself and never sent to another company's server.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/ocr";
mkdirSync(out, { recursive: true });
const files = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz",
];
for (const f of files) copyFileSync(`node_modules/${f}`, `${out}/${f.split("/").pop()}`);
console.log(`Photo reader ready in ${out}/`);
