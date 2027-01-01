import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkShow, dayNumber, dayOf, monthAfter, monthDays, overlaps, startingSoon } from "../lib/calendar.ts";
import { AR } from "../lib/ar.ts";

const show = (id, starts, ends) => ({ id, name: id, starts, ends, place: "", booth: "", staff: "", notes: "" });

test("a month starts on its weekday and has all its days", () => {
  const jan = monthDays("2027-01-01");
  assert.equal(jan.indexOf("2027-01-01"), 5, "1 January 2027 is a Friday");
  assert.equal(jan.at(-1), "2027-01-31");
  assert.equal(monthDays("2028-02-01").filter(Boolean).length, 29);
  assert.equal(monthAfter("2027-01-31", 1), "2027-02-01");
  assert.equal(monthAfter("2027-01-15", -1), "2026-12-01");
});
test("days count without clock time", () => {
  assert.equal(dayOf(new Date(2027, 0, 6, 23, 59).getTime()), "2027-01-06");
  assert.equal(dayNumber("2027-03-01") - dayNumber("2027-02-28"), 1);
});
test("exhibitions on the same days are found, back to back ones are not", () => {
  const xs = [show("a", "2027-05-01", "2027-05-04"), show("b", "2027-05-05", "2027-05-08"), show("c", "2027-05-08", "2027-05-09")];
  assert.deepEqual(overlaps(xs).map(([a, b]) => a.id + b.id), ["bc"]);
});
test("a wrong exhibition is not saved, and each message has Arabic", () => {
  assert.equal(checkShow(show("a", "2027-05-01", "2027-05-01")), "");
  for (const x of [show(" ", "2027-05-01", "2027-05-01"), show("a", "", "2027-05-01"), show("a", "2027-05-02", "2027-05-01")]) assert.ok(AR[checkShow(x)]);
  for (const m of readFileSync(new URL("../components/Calendar.tsx", import.meta.url), "utf8").matchAll(/set(?:Err|Msg)\("(.+?)"\)/g)) assert.ok(m[1] in AR, m[1]);
});
test("the reminder shows from 2 days before until the first day", () => {
  const xs = [show("a", "2027-05-10", "2027-05-12")];
  const on = (d) => startingSoon(xs, d).length;
  assert.deepEqual(["2027-05-07", "2027-05-08", "2027-05-09", "2027-05-10", "2027-05-11"].map(on), [0, 1, 1, 1, 0]);
});
