// Tests the real database rules in supabase/schema.sql on Postgres (PGlite),
// with a small stand-in for Supabase's sign-in (auth.users, auth.uid(), roles).
// Run: npm run test:db
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { pgcrypto } });
const ids = {
  admin: "00000000-0000-0000-0000-0000000000a1",
  u1: "00000000-0000-0000-0000-000000000001",
  u2: "00000000-0000-0000-0000-000000000002",
  u3: "00000000-0000-0000-0000-000000000003",
  stranger: "00000000-0000-0000-0000-0000000000ff",
};

// Run SQL as a signed-in person (RLS applies), as anon, or as the owner (null).
async function as(who, sql, params = []) {
  await db.exec("reset role");
  if (who === "anon") {
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    await db.exec("set role anon");
  } else if (who) {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [ids[who]]);
    await db.exec("set role authenticated");
  }
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
const rows = async (who, sql, params) => (await as(who, sql, params)).rows;
const fails = (who, sql, params, re) => assert.rejects(() => as(who, sql, params), re);
const fabric = async (colour) => (await rows(null, "select * from fabrics where colour = $1", [colour]))[0];

before(async () => {
  // Stand-in for what Supabase provides.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create schema extensions;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb,
      encrypted_password text, updated_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create publication supabase_realtime;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  await db.exec(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
  // Running it twice must be safe.
  await db.exec(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
  // Sign-ups: the first becomes admin, the rest wait.
  // Sign-ups use a mobile number; the app turns it into a login ID.
  const people = [["admin", "Owner", "96550000000"], ["u1", "User 1", "96551111111"], ["u2", "User 2", "96552222222"], ["u3", "User 3", "96553333333"], ["stranger", "Someone", "96559999999"]];
  for (const [k, name, phone] of people) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [ids[k], `${phone}@ruqaihalzaid-btq.github.io`, { name, phone }]);
  }
});

test("first sign-up is admin, later sign-ups wait for access", async () => {
  const p = await rows(null, "select id, role, name from profiles order by created_at, name");
  const role = Object.fromEntries(p.map((r) => [r.id, r.role]));
  assert.equal(role[ids.admin], "admin");
  for (const k of ["u1", "u2", "u3", "stranger"]) assert.equal(role[ids[k]], "pending");
  assert.equal(p.find((r) => r.id === ids.u1).name, "User 1");
});

test("each person's mobile number is saved with their profile", async () => {
  const [u1] = await rows(null, "select phone from profiles where id = $1", [ids.u1]);
  assert.equal(u1.phone, "96551111111");
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    "00000000-0000-0000-0000-0000000000b1", "x@ruqaihalzaid-btq.github.io", { name: "  ", phone: "+965 5 abc 1" },
  ]);
  const [odd] = await rows(null, "select name, phone, role from profiles where id = $1", ["00000000-0000-0000-0000-0000000000b1"]);
  assert.deepEqual(odd, { name: "x", phone: "96551", role: "pending" }, "phone keeps digits only; blank name falls back");
  await db.query("delete from auth.users where id = $1", ["00000000-0000-0000-0000-0000000000b1"]);
});

test("only the admin can give access; users cannot promote themselves", async () => {
  await as("u1", "update profiles set role = 'admin' where id = $1", [ids.u1]);
  assert.equal((await rows(null, "select role from profiles where id = $1", [ids.u1]))[0].role, "pending");
  for (const k of ["u1", "u2", "u3"]) await as("admin", "update profiles set role = 'input' where id = $1", [ids[k]]);
  const p = await rows(null, "select role from profiles where id = any($1)", [[ids.u1, ids.u2, ids.u3]]);
  assert.deepEqual(p.map((r) => r.role), ["input", "input", "input"]);
});

test("people waiting for access and visitors see nothing", async () => {
  assert.equal((await rows("stranger", "select * from fabrics")).length, 0);
  assert.equal((await rows("anon", "select * from fabrics")).length, 0);
  assert.equal((await rows("anon", "select * from profiles")).length, 0);
  await fails("stranger", "insert into fabric_requests (kind, data) values ('add', '{\"name\":\"X\",\"colour\":\"Y\"}')", [], /row-level security/);
  const pearl = await fabric("Pearl");
  await fails("stranger", "insert into entries (kind, fabric_id, qty) values ('used', $1, 1)", [pearl.id], /row-level security/);
  await fails("anon", "select review_request($1, true)", [ids.u1], /permission denied/);
});

test("input users see fabrics but cannot change them directly", async () => {
  assert.equal((await rows("u1", "select * from fabrics")).length, 7);
  await fails("u1", "insert into fabrics (name, colour, type) values ('Wool', 'Grey', 'Velvet')", [], /row-level security/);
  const before = await fabric("Pearl");
  await as("u1", "update fabrics set qty = 999 where id = $1", [before.id]);
  await as("u1", "delete from fabrics where id = $1", [before.id]);
  const after = await fabric("Pearl");
  assert.ok(after, "fabric still there");
  assert.equal(Number(after.qty), 42);
  assert.equal((await rows("u1", "select * from orders")).length, 0);
});

test("input users suggest a new fabric; it waits for the admin", async () => {
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [
    { name: "Organza", colour: "Blush", name_ar: "أورجانزا", colour_ar: "وردي فاتح", type: "Silk", hex: "#e9c3c0", qty: 25 },
  ]);
  const mine = await rows("u1", "select * from fabric_requests");
  assert.equal(mine.length, 1);
  assert.equal(mine[0].status, "waiting");
  assert.equal(mine[0].by, ids.u1);
  assert.equal((await rows(null, "select * from fabrics where name = 'Organza'")).length, 0, "not added yet");
});

test("input users cannot approve, fake the status, or post as someone else", async () => {
  await fails("u1", "insert into fabric_requests (kind, data, status) values ('add', '{\"name\":\"A\",\"colour\":\"B\"}', 'approved')", [], /row-level security/);
  await fails("u1", "insert into fabric_requests (kind, data, by) values ('add', '{\"name\":\"A\",\"colour\":\"B\"}', $1)", [ids.u2], /row-level security/);
  const [r] = await rows("u1", "select id from fabric_requests");
  await fails("u1", "select review_request($1, true)", [r.id], /Only the admin/);
  await as("u1", "update fabric_requests set status = 'approved' where id = $1", [r.id]);
  assert.equal((await rows(null, "select status from fabric_requests where id = $1", [r.id]))[0].status, "waiting");
  await fails("u1", "insert into fabric_requests (kind, data) values ('edit', '{}')", [], /check constraint/);
});

test("users only see their own requests; the admin sees all", async () => {
  const pearl = await fabric("Pearl");
  await as("u2", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, $2)", [pearl.id, { colour: "Ivory", qty: 40 }]);
  assert.equal((await rows("u1", "select * from fabric_requests")).length, 1);
  assert.equal((await rows("u2", "select * from fabric_requests")).length, 1);
  assert.equal((await rows("u3", "select * from fabric_requests")).length, 0);
  assert.equal((await rows("admin", "select * from fabric_requests")).length, 2);
});

test("admin approves a new fabric with supplier and reorder level", async () => {
  const [r] = await rows("admin", "select id from fabric_requests where kind = 'add'");
  await as("admin", "select review_request($1, true, 's2', 12)", [r.id]);
  const f = await fabric("Blush");
  assert.equal(f.name, "Organza");
  assert.equal(f.name_ar, "أورجانزا");
  assert.equal(f.type, "Silk");
  assert.equal(Number(f.qty), 25);
  assert.equal(Number(f.reorder), 12);
  assert.equal(f.supplier_id, "s2");
  assert.equal(f.unit, "m");
  assert.equal((await rows(null, "select status from fabric_requests where id = $1", [r.id]))[0].status, "approved");
  assert.equal((await rows("u1", "select * from fabrics")).length, 8, "input users now see it");
  await fails("admin", "select review_request($1, true)", [r.id], /already checked/);
});

test("admin approves a change; only the suggested fields change", async () => {
  const before = await fabric("Pearl");
  const [r] = await rows("admin", "select id from fabric_requests where kind = 'edit'");
  await as("admin", "select review_request($1, true)", [r.id]);
  const after = (await rows(null, "select * from fabrics where id = $1", [before.id]))[0];
  assert.equal(after.colour, "Ivory");
  assert.equal(Number(after.qty), 40);
  assert.equal(after.name, before.name);
  assert.equal(after.hex, before.hex);
  assert.equal(Number(after.reorder), Number(before.reorder));
});

test("rejecting leaves the fabric unchanged", async () => {
  const ruby = await fabric("Ruby");
  await as("u3", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, $2)", [ruby.id, { name: "Crushed velvet" }]);
  const [r] = await rows("u3", "select id from fabric_requests");
  await as("admin", "select review_request($1, false)", [r.id]);
  assert.equal((await fabric("Ruby")).name, "Velvet");
  assert.equal((await rows("u3", "select status from fabric_requests"))[0].status, "rejected");
});

test("bad suggestions are refused on approval and stay waiting", async () => {
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Wool", colour: "Grey", type: "Wool" }]);
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Tulle", colour: "Red", type: "Silk", hex: "red" }]);
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Tulle", colour: "Red", type: "Silk", qty: -3 }]);
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: " ", colour: "Red" }]);
  const bad = await rows("admin", "select id, data from fabric_requests where status = 'waiting' order by at");
  assert.equal(bad.length, 4);
  await fails("admin", "select review_request($1, true)", [bad[0].id], /Unknown fabric type/);
  await fails("admin", "select review_request($1, true)", [bad[1].id], /Swatch colour/);
  await fails("admin", "select review_request($1, true)", [bad[2].id], /0 or more/);
  await fails("admin", "select review_request($1, true)", [bad[3].id], /1 to 60|needed/);
  const still = await rows(null, "select status from fabric_requests where id = any($1)", [bad.map((b) => b.id)]);
  assert.ok(still.every((x) => x.status === "waiting"));
  assert.equal((await rows(null, "select count(*)::int as n from fabrics"))[0].n, 8);
});

test("a change to a removed fabric disappears with it", async () => {
  const gold = await fabric("Gold");
  await as("u2", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, $2)", [gold.id, { qty: 3 }]);
  await as("admin", "delete from fabrics where id = $1", [gold.id]);
  assert.equal((await rows(null, "select * from fabric_requests where fabric_id = $1", [gold.id])).length, 0);
});

test("used and received entries still need approval and update stock", async () => {
  const ruby = await fabric("Ruby");
  await as("u1", "insert into entries (kind, fabric_id, qty, note) values ('used', $1, 3, 'Order 1042')", [ruby.id]);
  assert.equal(Number((await fabric("Ruby")).qty), 8, "no change before approval");
  const [e] = await rows("u1", "select id from entries");
  await fails("u1", "select review_entry($1, true)", [e.id], /Only the admin/);
  await as("admin", "select review_entry($1, true)", [e.id]);
  assert.equal(Number((await fabric("Ruby")).qty), 5);
  assert.equal((await rows("u2", "select * from entries")).length, 0, "others' entries are hidden");
});

test("turning off someone's access takes effect straight away", async () => {
  await as("admin", "update profiles set role = 'pending' where id = $1", [ids.u3]);
  assert.equal((await rows("u3", "select * from fabrics")).length, 0);
  await fails("u3", "insert into fabric_requests (kind, data) values ('add', '{\"name\":\"A\",\"colour\":\"B\"}')", [], /row-level security/);
});

test("only the admin can set a new password for someone", async () => {
  const pass = async (who, pw) =>
    (await rows(null, "select encrypted_password = extensions.crypt($2, encrypted_password) as ok from auth.users where id = $1", [ids[who], pw]))[0].ok;
  await as("admin", "select set_password($1, $2)", [ids.u2, "new-pass-123"]);
  assert.equal(await pass("u2", "new-pass-123"), true, "the new password works");
  assert.equal(await pass("u2", "wrong-pass-1"), false, "other passwords do not");
  assert.match((await rows(null, "select encrypted_password from auth.users where id = $1", [ids.u2]))[0].encrypted_password, /^\$2[ab]\$/, "stored scrambled (bcrypt), never as text");
  await fails("admin", "select set_password($1, 'short')", [ids.u2], /at least 8/);
  await fails("u1", "select set_password($1, 'hacked-123')", [ids.u2], /Only the admin/);
  await fails("u1", "select set_password($1, 'hacked-123')", [ids.admin], /Only the admin/);
  await fails("anon", "select set_password($1, 'hacked-123')", [ids.u2], /permission denied/);
  assert.equal(await pass("u2", "new-pass-123"), true, "unchanged after refused attempts");
});
