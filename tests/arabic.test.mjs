// Every wording on the admin, sub-admin and sign-in pages must have Arabic (lib/ar.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AR } from "../lib/ar.ts";

const PAGES = ["App", "Inventory", "Calendar", "Sales", "Suppliers", "Orders", "Team", "Backup", "Types", "FabricPhoto", "Barcode", "Receipt", "Return", "Clients", "Login", "Recovery", "ui"];
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const strings = (t) => [...t.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));

test("everything the pages say has Arabic", () => {
  const missing = new Set();
  for (const p of PAGES) for (const m of src(`components/${p}.tsx`).matchAll(/\b(?:tr(?:\.other)?|both)\(((?:[^()]|\([^()]*\))*)\)/g)) {
    for (const s of strings(m[1])) if (/[A-Za-z]{2}/.test(s) && / |^[A-Z]/.test(s) && !(s in AR)) missing.add(`${p}: ${s}`);
  }
  // Fixed lists and messages that are translated where they are shown.
  const data = src("lib/data.ts");
  const lists = [
    ...[...data.matchAll(/^  \["(.+?)", (?:true|false)/gm)].map((m) => m[1]),
    ...strings(data.match(/FIELD_LABELS[^{]*\{([^}]+)\}/)[1]),
    ...[...data.matchAll(/(?:return|\?|:) "([A-Z][a-z][^"]+)"/g)].map((m) => m[1]).filter((s) => / /.test(s)),
    ...[...data.matchAll(/name: "([^"]+\((?:m|yd)\)|Spools)"/g)].map((m) => m[1]),
    ...strings(src("components/App.tsx").match(/const LABELS[^{]*\{([^}]+)\}/)[1]),
    ...strings(src("components/ui.tsx").match(/const statusText[^{]*\{([^}]+)\}/)[1]),
    ...strings(src("components/Login.tsx").match(/const nice = ([^]+?)function Frame/)[1]),
  ];
  // Sample data, and words only used in English sentences.
  const fine = ["Just now", "Yesterday", ...[...data.matchAll(/(?:name|colour|note): "([^"]+)"/g)].map((m) => m[1]).filter((s) => !/\(|Spools/.test(s))];
  missing.delete("Types: 1 fabric");
  for (const s of lists) if (!(s in AR) && !fine.includes(s)) missing.add(`list: ${s}`);
  assert.deepEqual([...missing], []);
});
test("no page has English typed straight into it", () => {
  const left = [];
  for (const p of PAGES) {
    const t = src(`components/${p}.tsx`);
    for (const m of t.matchAll(/>\s*([A-Z][a-z]+(?: [^<>{}\n]*)?)\s*[<{]/g)) if (!/^(Promise|Record|Partial|Array)\b|=>|;/.test(m[1])) left.push(`${p}: ${m[1]}`);
    for (const m of t.matchAll(/(?:placeholder|aria-label|title|what|hint)="([^"]*[a-z]{3}[^"]*)"/g)) left.push(`${p}: ${m[1]}`);
    for (const m of t.matchAll(/notify\([`"]([^`"]+)/g)) left.push(`${p}: ${m[1]}`);
  }
  // Examples inside the fields for English names.
  assert.deepEqual(left.filter((x) => !["Inventory: Velvet", "Inventory: Ruby", "Types: Organza"].includes(x)), []);
});
test("the Arabic keeps the same blanks to fill in", () => {
  const blanks = (s) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
  for (const [en, ar] of Object.entries(AR)) {
    assert.equal(blanks(ar), blanks(en), en);
    assert.match(ar, /[\u0621-\u064a]|^\{0\}/, en);
  }
});
test("the second language line is never the same words again", () => {
  // tr() inside tr.other() or both() would show the Arabic twice.
  for (const p of PAGES) for (const l of src(`components/${p}.tsx`).split("\n")) {
    assert.doesNotMatch(l, /(?:tr\.other|both)\([^)]*\btr\("/, `${p}: ${l.trim()}`);
    if (/titles: Record/.test(l)) assert.doesNotMatch(l, /tr\(/, p);
  }
});
