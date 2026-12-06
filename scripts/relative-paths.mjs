// Post-export step so the static site can be hosted as a claude.ai artifact:
// - asset paths become relative ("./assets/..."), so it works from any folder
// - Next's "_next" folder is renamed to "assets" (the host reserves names starting with "_")
import { readFileSync, writeFileSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const out = "out";
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

for (const f of readdirSync(out)) {
  if (f.endsWith(".txt") || f === "404.html" || f.startsWith("_not-found") || f === "404") rmSync(join(out, f), { recursive: true, force: true });
}
renameSync(join(out, "_next"), join(out, "assets"));

for (const p of walk(out)) {
  if (!/\.(html|js|css)$/.test(p)) continue;
  const s = readFileSync(p, "utf8");
  const t = s.replaceAll("./_next/", "./assets/").replaceAll('"/_next/', '"./assets/').replaceAll("'/_next/", "'./assets/");
  if (t !== s) writeFileSync(p, t);
}
// Build manifests are unused by a single static page, and "_" names are reserved by the host.
for (const p of walk(out)) if (p.split("/").some((seg) => seg.startsWith("_"))) rmSync(p);
const left = walk(out).filter((p) => /\.(html|js|css)$/.test(p) && /[^_]_next\//.test(readFileSync(p, "utf8")));
if (left.length) console.warn("Still mentions _next/:", left);
console.log("Export ready in out/ (assets in out/assets)");
