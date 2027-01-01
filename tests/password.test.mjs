import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { weakPassword } from "../lib/password.ts";

test("easy passwords are refused, normal ones are fine", () => {
  for (const pw of ["12345678", "00000000", "98765432", "PASSWORD1", "x51234567"]) assert.equal(weakPassword(pw, "96551234567"), true, pw);
  for (const pw of ["quiet-river-88", "Velvet2071rose", "51234568"]) assert.equal(weakPassword(pw, "96551234567"), false, pw);
});
test("the website and the database refuse the same list", () => {
  const list = (f, re) => readFileSync(new URL(f, import.meta.url), "utf8").match(re)[1].match(/[a-z0-9]{8,}/g);
  assert.deepEqual(list("../lib/password.ts", /COMMON = \[(.*?)\]/s), list("../supabase/schema.sql", /lower\(pw\) = any \(array\[(.*?)\]/s));
});
