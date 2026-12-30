"use client";

import { useMemo } from "react";
import { AR } from "./ar";
import { BRANCHES, fmtMoney, fmtWhen, sumByUnit, type Branch, type Fabric, type TypeRow, type Unit } from "./data";
import { useStore } from "./store";

const fill = (t: string, args: (string | number)[]) => t.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ""));
const UNIT_AR: Record<Unit, string> = { m: "م", yd: "ياردة", spools: "بكرة" };
type Named = Pick<Fabric, "name" | "colour" | "nameAr" | "colourAr">;

/** Wording in the chosen language. The English wording is the key; anything without Arabic stays as it is. */
export function makeTr(lang: "en" | "ar", types: TypeRow[]) {
  const ar = lang === "ar";
  const say = (en: string) => (ar ? AR[en] ?? en : en);
  const fab = (f: Named, arabic: boolean) => (arabic ? `${f.nameAr || f.name} · ${f.colourAr || f.colour}` : `${f.name} · ${f.colour}`);
  return Object.assign((en: string, ...args: (string | number)[]) => fill(say(en), args), {
    lang,
    /** The same words in the other language, for the small line under a page title. */
    other: (en: string) => (ar ? en : AR[en] ?? ""),
    /** An error message, which may start with "Not saved: ". */
    err: (m: string) => (m.startsWith("Not saved: ") ? fill(say("Not saved: {0}"), [say(m.slice(11))]) : say(m)),
    /** "Velvet · Ruby" */
    fab: (f: Named) => fab(f, ar),
    fabOther: (f: Named) => (ar ? fab(f, false) : `${f.nameAr} ${f.colourAr}`.trim()),
    /** "Ruby velvet" inside a sentence */
    short: (f: Named) => (ar ? `${f.nameAr || f.name} ${f.colourAr || f.colour}` : `${f.colour} ${f.name.toLowerCase()}`),
    type: (name: string) => (ar && types.find((t) => t.name === name)?.nameAr) || name,
    branch: (b: Branch) => (ar ? BRANCHES[b].nameAr : BRANCHES[b].name),
    cur: (b: Branch) => (ar ? BRANCHES[b].curAr : BRANCHES[b].cur),
    unit: (u: Unit) => (ar ? UNIT_AR[u] : u),
    money: (n: number, b: Branch) => fmtMoney(n, b, lang),
    when: (at: number, now: number) => fmtWhen(at, now, lang),
    sum: (list: { qty: number; unit: Unit }[]) => sumByUnit(list, ar ? UNIT_AR : undefined),
  });
}
export function useT() {
  const { s, all } = useStore();
  return useMemo(() => makeTr(s.lang, all.types), [s.lang, all.types]);
}
