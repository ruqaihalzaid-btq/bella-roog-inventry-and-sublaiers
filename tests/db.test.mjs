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
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade);
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant all on storage.objects to anon, authenticated;
    create publication supabase_realtime;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  await db.exec(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
  // Running it twice must be safe.
  await db.exec(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
  // Everyone who signs up waits, the owner included.
  // Sign-ups use a mobile number; the app turns it into a login ID.
  const people = [["admin", "Owner", "96550000000"], ["u1", "User 1", "96551111111"], ["u2", "User 2", "96552222222"], ["u3", "User 3", "96553333333"], ["stranger", "Someone", "96559999999"]];
  for (const [k, name, phone] of people) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [ids[k], `${phone}@ruqaihalzaid-btq.github.io`, { name, phone }]);
  }
  const waiting = await db.query("select count(*)::int as n from profiles where role <> 'pending'");
  assert.equal(waiting.rows[0].n, 0, "signing up never makes anyone the admin, not even the first person");
  // The owner is made admin in Supabase, as README.md describes.
  await db.query("update profiles set role = 'admin' where phone = '96550000000'");
});

test("only the chosen account is admin; other sign-ups wait for access", async () => {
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
  await fails("anon", "select * from fabrics", [], /permission denied/);
  await fails("anon", "select * from profiles", [], /permission denied/);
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

test("each branch only sees its own stock", async () => {
  await as("admin", "insert into fabrics (branch, name, colour, type, qty, reorder) values ('bh', 'Velvet', 'Bahrain Pearl', 'Velvet', 15, 5)");
  await as("admin", "update profiles set branch = 'bh' where id = $1", [ids.u2]);
  const kw = await rows("u1", "select branch from fabrics");
  const bh = await rows("u2", "select colour, branch from fabrics");
  assert.ok(kw.length > 0 && kw.every((f) => f.branch === "kw"), "Kuwait user sees only Kuwait fabrics");
  assert.deepEqual(bh, [{ colour: "Bahrain Pearl", branch: "bh" }], "Bahrain user sees only Bahrain fabrics");
  const all = await rows("admin", "select distinct branch from fabrics order by branch");
  assert.deepEqual(all.map((r) => r.branch), ["bh", "kw"], "admin sees both");
});

test("users cannot record or suggest changes for the other branch", async () => {
  const bhPearl = await fabric("Bahrain Pearl");
  const ruby = await fabric("Ruby");
  await fails("u1", "insert into entries (kind, fabric_id, qty) values ('used', $1, 1)", [bhPearl.id], /row-level security/);
  await fails("u1", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, '{\"qty\":1}')", [bhPearl.id], /row-level security/);
  await fails("u2", "insert into entries (kind, fabric_id, qty) values ('used', $1, 1)", [ruby.id], /row-level security/);
  await as("u2", "insert into entries (kind, fabric_id, qty) values ('used', $1, 2)", [bhPearl.id]);
  assert.equal((await rows("admin", "select * from entries where fabric_id = $1 and status = 'waiting'", [bhPearl.id])).length, 1);
});

test("a new fabric suggested in Bahrain is added to Bahrain", async () => {
  await as("u2", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Tulle", colour: "Manama Blue", type: "Lining", qty: 9 }]);
  const [r] = await rows("admin", "select id from fabric_requests where data ->> 'colour' = 'Manama Blue'");
  await as("admin", "select review_request($1, true)", [r.id]);
  assert.equal((await fabric("Manama Blue")).branch, "bh");
  assert.ok((await rows("u2", "select colour from fabrics")).some((f) => f.colour === "Manama Blue"));
  assert.ok(!(await rows("u1", "select colour from fabrics")).some((f) => f.colour === "Manama Blue"));
});

test("sales are recorded in the person's own branch and currency", async () => {
  await as("u1", "insert into sales (branch, amount, note) values ('kw', 45.250, 'Invoice 1001')");
  await as("u2", "insert into sales (branch, amount) values ('bh', 38.5)");
  await fails("u1", "insert into sales (branch, amount) values ('bh', 10)", [], /row-level security/);
  await fails("u2", "insert into sales (branch, amount) values ('kw', 10)", [], /row-level security/);
  await fails("u1", "insert into sales (branch, amount, by) values ('kw', 10, $1)", [ids.u2], /row-level security/);
  await fails("u1", "insert into sales (branch, amount) values ('kw', 0)", [], /check constraint/);
  await fails("u1", "insert into sales (branch, amount) values ('kw', -5)", [], /check constraint/);
  await fails("u1", "insert into sales (branch, amount) values ('kw', 2000000)", [], /check constraint/);
  await fails("stranger", "insert into sales (branch, amount) values ('kw', 10)", [], /row-level security/);
  await fails("anon", "insert into sales (branch, amount) values ('kw', 10)", [], /row-level security|permission denied/);
  await as("admin", "insert into sales (branch, amount, note) values ('bh', 12.125, 'Admin sale')");
  const mine = await rows("u1", "select amount::text, branch from sales");
  assert.deepEqual(mine, [{ amount: "45.250", branch: "kw" }], "users see only their own sales");
  const totals = await rows("admin", "select branch, sum(amount)::text as total from sales group by branch order by branch");
  assert.deepEqual(totals, [{ branch: "bh", total: "50.625" }, { branch: "kw", total: "45.250" }], "admin totals per branch, never mixed");
});

test("only the admin can remove a sale; nobody can change one", async () => {
  const [s] = await rows("u1", "select id from sales");
  await as("u1", "delete from sales where id = $1", [s.id]);
  await as("u1", "update sales set amount = 1 where id = $1", [s.id]);
  assert.equal((await rows(null, "select amount::text from sales where id = $1", [s.id]))[0].amount, "45.250");
  await as("admin", "delete from sales where id = $1", [s.id]);
  assert.equal((await rows(null, "select * from sales where id = $1", [s.id])).length, 0);
});

test("moving someone to the other branch changes what they see straight away", async () => {
  await as("admin", "update profiles set branch = 'kw' where id = $1", [ids.u2]);
  assert.ok((await rows("u2", "select branch from fabrics")).every((f) => f.branch === "kw"));
  await fails("u2", "update profiles set branch = 'bh' where id = $1", [ids.u2], /x^/).catch(() => {});
  await as("u2", "update profiles set branch = 'bh' where id = $1", [ids.u2]);
  assert.equal((await rows(null, "select branch from profiles where id = $1", [ids.u2]))[0].branch, "kw", "users cannot move themselves");
});

test("supplier prices are admin only; sale prices are seen by that branch", async () => {
  const ruby = await fabric("Ruby");
  await as("admin", "update fabrics set price = 12.500 where id = $1", [ruby.id]);
  await as("admin", "insert into fabric_costs (fabric_id, cost) values ($1, 7.250) on conflict (fabric_id) do update set cost = excluded.cost", [ruby.id]);
  assert.equal((await rows("admin", "select cost::text from fabric_costs where fabric_id = $1", [ruby.id]))[0].cost, "7.250");
  assert.equal((await rows("u1", "select price::text from fabrics where id = $1", [ruby.id]))[0].price, "12.500", "staff see the sale price");
  assert.equal((await rows("u1", "select * from fabric_costs")).length, 0, "staff never see supplier prices");
  await as("u1", "update fabrics set price = 1 where id = $1", [ruby.id]);
  await as("u1", "update fabric_costs set cost = 1 where fabric_id = $1", [ruby.id]);
  await fails("u1", "insert into fabric_costs (fabric_id, cost) values ($1, 1)", [(await fabric("Emerald")).id], /row-level security/);
  assert.equal((await rows(null, "select price::text from fabrics where id = $1", [ruby.id]))[0].price, "12.500");
  assert.equal((await rows(null, "select cost::text from fabric_costs where fabric_id = $1", [ruby.id]))[0].cost, "7.250");
  await fails("admin", "update fabrics set price = -1 where id = $1", [ruby.id], /check constraint/);
});

test("every fabric gets its own valid barcode, and it never changes", async () => {
  const ean = (c) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += Number(c[i]) * (i % 2 ? 3 : 1);
    return /^\d{13}$/.test(c) && (10 - (s % 10)) % 10 === Number(c[12]);
  };
  const all = await rows(null, "select barcode, branch from fabrics");
  assert.ok(all.length > 8);
  for (const f of all) {
    assert.ok(ean(f.barcode), `valid EAN-13: ${f.barcode}`);
    assert.equal(f.barcode.slice(0, 2), f.branch === "bh" ? "22" : "21", "starts with 2 + branch");
  }
  assert.equal(new Set(all.map((f) => f.barcode)).size, all.length, "all different");

  // New fabrics get one, whatever is sent; a valid one can't be faked onto another fabric.
  const taken = all[0].barcode;
  await as("admin", "insert into fabrics (branch, name, colour, type, barcode) values ('kw', 'Crepe', 'Sand', 'Silk', 'hello')");
  await fails("admin", "insert into fabrics (branch, name, colour, type, barcode) values ('kw', 'Crepe', 'Ash', 'Silk', $1)", [taken], /duplicate key|unique/);
  const sand = await fabric("Sand");
  assert.ok(ean(sand.barcode) && sand.barcode !== "hello");

  // Approved suggestions get one too.
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Organza", colour: "Ivory mist", type: "Silk" }]);
  const [r] = await rows("admin", "select id from fabric_requests where data ->> 'colour' = 'Ivory mist'");
  await as("admin", "select review_request($1, true)", [r.id]);
  assert.ok(ean((await fabric("Ivory mist")).barcode));

  // Nobody can change a barcode, not even the admin.
  await as("admin", "update fabrics set barcode = '2100000009999', qty = 5 where id = $1", [sand.id]);
  const after = await fabric("Sand");
  assert.equal(after.barcode, sand.barcode);
  assert.equal(Number(after.qty), 5, "the rest of the update still applies");

  // Staff can look a fabric up by barcode in their own branch only.
  const kwCode = (await fabric("Ruby")).barcode;
  const bhCode = (await fabric("Bahrain Pearl")).barcode;
  assert.equal((await rows("u1", "select colour from fabrics where barcode = $1", [kwCode]))[0].colour, "Ruby");
  assert.equal((await rows("u1", "select * from fabrics where barcode = $1", [bhCode])).length, 0);
});

test("a supplier's own barcode is kept, once in each branch, and only the admin can add it", async () => {
  const code = "6281000000014"; // made up, with a right check digit
  const add = "insert into fabrics (branch, name, colour, type, barcode) values ($1, 'Receipt', $2, 'Silk', $3)";
  await as("admin", add, ["kw", "Receipt one", code]);
  assert.equal((await fabric("Receipt one")).barcode, code);
  await as("admin", add, ["bh", "Receipt two", code]);
  assert.equal((await fabric("Receipt two")).barcode, code, "the other branch may stock it too");
  await fails("admin", add, ["kw", "Receipt three", code], /duplicate key|unique/);
  await as("admin", add, ["kw", "Receipt four", "6281000000015"]);
  assert.match((await fabric("Receipt four")).barcode, /^21\d{11}$/, "a misread barcode is replaced by our own");
  await fails("u1", add, ["kw", "Receipt five", "8690000001234"], /row-level security/);
  await as("admin", "update fabrics set barcode = '2100000009999' where barcode = $1", [code]);
  assert.equal((await fabric("Receipt one")).barcode, code, "and it never changes");
  // Our own numbering carries on from where it was.
  const last = Number((await fabric("Receipt four")).barcode.slice(2, 12));
  await as("admin", "insert into fabrics (name, colour, type) values ('Receipt', 'Receipt six', 'Silk')");
  const six = Number((await fabric("Receipt six")).barcode.slice(2, 12));
  assert.ok(six > last && six <= last + 3, "a refused insert may skip a number");
});

test("refunds and exchanges change the money and the stock together", async () => {
  const call = (who, ...a) => as(who, "select record_return($1, $2, $3, $4, $5, $6, $7, $8)", [...a, ...Array(8 - a.length).fill(null)]);
  const add = "insert into fabrics (branch, name, colour, type, qty) values ($1, 'Return', $2, 'Silk', $3)";
  await as("admin", add, ["kw", "Back", 10]); await as("admin", add, ["kw", "Next", 5]); await as("admin", add, ["bh", "Other", 5]);
  const [back, next, other] = [await fabric("Back"), await fabric("Next"), await fabric("Other")];
  const qty = async (c) => Number((await fabric(c)).qty);
  const count = async () => (await rows(null, "select (select count(*) from sales)::int as s, (select count(*) from entries)::int as e"))[0];

  // The admin: straight away.
  await call("admin", "refund", "kw", -9.5, "Invoice 7", back.id, 2);
  assert.equal(await qty("Back"), 12);
  await call("admin", "exchange", "kw", 3, "", back.id, 1, next.id, 2);
  assert.deepEqual([await qty("Back"), await qty("Next")], [13, 3]);
  await call("admin", "exchange", "kw", 0, "A dress for another size");
  assert.deepEqual((await rows(null, "select kind, amount::text, note from sales where kind <> 'sale' order by at")).map((r) => [r.kind, r.amount, r.note]),
    [["refund", "-9.500", "Invoice 7"], ["exchange", "3.000", ""], ["exchange", "0.000", "A dress for another size"]]);

  // Anything wrong leaves everything as it was.
  const before = await count();
  await fails("admin", "select record_return('exchange', 'kw', 1, '', $1, 1, $2, 99)", [back.id, next.id], /not enough/);
  await fails("admin", "select record_return('refund', 'kw', 5)", [], /check constraint/);
  await fails("admin", "select record_return('refund', 'kw', -5, '', $1, 0)", [back.id], /above 0/);
  await fails("admin", "select record_return('refund', 'kw', -5, '', $1, 1)", [other.id], /not in this branch/);
  assert.deepEqual(await count(), before);
  assert.deepEqual([await qty("Back"), await qty("Next")], [13, 3]);

  // Staff: the money counts, the stock waits for approval, and only in their own branch.
  await call("u1", "refund", "kw", -4, "Staff refund", back.id, 1);
  assert.equal(await qty("Back"), 13, "not before it is approved");
  const [e] = await rows(null, "select id, status, note from entries where note = 'Refund · Staff refund'");
  assert.equal(e.status, "waiting");
  await as("admin", "select review_entry($1, true)", [e.id]);
  assert.equal(await qty("Back"), 14);
  await fails("u1", "select record_return('refund', 'bh', -4)", [], /another branch/);
  await fails("stranger", "select record_return('refund', 'kw', -4)", [], /access/);
  await fails("anon", "select record_return('refund', 'kw', -4)", [], /permission denied/);
  await fails("u1", "insert into sales (kind, branch, amount) values ('refund', 'kw', -5)", [], /row-level security/);
  await as("admin", "delete from sales where kind <> 'sale'");
  await as("admin", "delete from fabrics where name = 'Return'");
});

test("a merchant client's bulk receipt changes the stock and the sales in one step", async () => {
  await as("admin", "insert into clients (name, phone) values ('Dar Al Hareer', '+965 5000 1111')");
  const [c] = await rows("admin", "select id from clients");
  const add = "insert into fabrics (branch, name, colour, type, qty) values ($1, 'Bulk', $2, 'Silk', $3)";
  await as("admin", add, ["kw", "Bulk one", 100]); await as("admin", add, ["bh", "Bulk two", 100]);
  const [one, two] = [await fabric("Bulk one"), await fabric("Bulk two")];
  const make = (who, lines, paid = 0, shop = "kw", client = c.id) => as(who, "select record_receipt($1, $2, $3::jsonb, $4, 'Thanks') as id", [shop, client, JSON.stringify(lines), paid]);
  const line = (f, qty, price) => ({ fabric_id: f.id, qty, price });
  const qty = async () => Number((await fabric("Bulk one")).qty);

  const id = (await make("admin", [line(one, 60, 4.25), { name: "Buttons", unit: "spools", qty: 3, price: 1.5 }], 100)).rows[0].id;
  const get = async (x) => (await rows("admin", "select number::int, client, total::text, paid::text, cancelled, jsonb_array_length(items) as n from client_receipts where id = $1", [x]))[0];
  assert.deepEqual(await get(id), { number: 1001, client: "Dar Al Hareer", total: "259.500", paid: "100.000", cancelled: false, n: 2 });
  assert.equal(await qty(), 40);
  assert.equal((await rows(null, "select amount::text from sales where note = 'Receipt 1001 · Dar Al Hareer'"))[0].amount, "259.500");

  // Anything wrong leaves everything as it was.
  for (const [lines, paid, re, shop] of [
    [[line(one, 30, 4), line(one, 30, 4)], 0, /not enough/], [[line(two, 1, 4)], 0, /not in this branch/], [[line(one, 1, 0)], 0, /quantity and a price/],
    [[line(one, 1, 4)], 5, /more than the total/], [[], 0, /at least one/], [[{ unit: "m", qty: 1, price: 1 }], 0, /type the material/],
  ]) await assert.rejects(() => make("admin", lines, paid, shop), re);
  assert.equal(await qty(), 40);
  assert.equal((await rows(null, "select count(*)::int as n from client_receipts"))[0].n, 1);

  // Payments, up to what is left.
  await as("admin", "select pay_receipt($1, 59.5)", [id]);
  await fails("admin", "select pay_receipt($1, 100.001)", [id], /left to pay/);
  assert.equal((await get(id)).paid, "159.500");

  // Cancelling puts the fabric back and removes the sale, once.
  const second = (await make("admin", [line(one, 10, 4)])).rows[0].id;
  assert.equal(await qty(), 30);
  await as("admin", "select cancel_receipt($1)", [second]);
  assert.equal(await qty(), 40);
  assert.equal((await rows(null, "select count(*)::int as n from sales where note like 'Receipt%'"))[0].n, 1);
  await fails("admin", "select cancel_receipt($1)", [second], /cancelled/);
  await fails("admin", "delete from clients", [], /foreign key/);

  // Nobody but the admin, and nobody around the rules.
  for (const who of ["u1", "stranger"]) {
    assert.equal((await rows(who, "select * from clients")).length, 0);
    assert.equal((await rows(who, "select * from client_receipts")).length, 0);
    await assert.rejects(() => make(who, [line(one, 1, 1)]), /Only the admin/);
    await fails(who, "select pay_receipt($1, 1)", [id], /Only the admin/);
    await fails(who, "select cancel_receipt($1)", [id], /Only the admin/);
    await fails(who, "insert into clients (name) values ('Mine')", [], /row-level security/);
  }
  await fails("anon", "select * from clients", [], /permission denied/);
  await assert.rejects(() => make("anon", [line(one, 1, 1)]), /permission denied/);
  await fails("admin", "update client_receipts set total = 1", [], /permission denied/);
});

test("only the admin sees and changes suppliers and their contacts", async () => {
  assert.equal((await rows("admin", "select * from suppliers")).length, 4, "running the schema twice adds them once");
  await as("admin", "insert into suppliers (name, contact, phone, email) values ('Al Noor', 'Sara', '+965 5000 1234', 'info@alnoor.example')");
  const [x] = await rows("admin", "select * from suppliers where name = 'Al Noor'");
  await as("admin", "update suppliers set phone = '+965 5000 9999' where id = $1", [x.id]);
  assert.equal((await rows("admin", "select phone from suppliers where id = $1", [x.id]))[0].phone, "+965 5000 9999");

  for (const who of ["u1", "u3", "stranger"]) assert.equal((await rows(who, "select * from suppliers")).length, 0, `${who} sees none`);
  await fails("anon", "select * from suppliers", [], /permission denied/);
  await fails("u1", "insert into suppliers (name) values ('Mine')", [], /row-level security/);
  await as("u1", "update suppliers set phone = '1' where id = $1", [x.id]);
  assert.equal((await rows("admin", "select phone from suppliers where id = $1", [x.id]))[0].phone, "+965 5000 9999");

  await fails("admin", "insert into suppliers (name) values ('  ')", [], /check constraint/);
  await fails("admin", "delete from suppliers where id = 's1'", [], /foreign key/);
  await as("admin", "delete from suppliers where id = $1", [x.id]);
  assert.equal((await rows("admin", "select * from suppliers where id = $1", [x.id])).length, 0);
});

test("someone waiting for access can't make themselves admin", async () => {
  await as("stranger", "update profiles set role = 'admin' where id = $1", [ids.stranger]);
  assert.equal((await rows(null, "select role from profiles where id = $1", [ids.stranger]))[0].role, "pending");
});

test("the database accepts every fabric type the app offers, and no others", async () => {
  const list = readFileSync(new URL("../lib/data.ts", import.meta.url), "utf8").match(/FABRIC_TYPES: TypeRow\[\] = \[([^]+?)\n\]/)[1];
  const FABRIC_TYPES = [...list.matchAll(/name: "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(FABRIC_TYPES, (await rows("u1", "select name from fabric_types order by position")).map((r) => r.name));
  assert.ok(FABRIC_TYPES.includes("Lace"));
  for (const type of [...FABRIC_TYPES, "Plastic"]) {
    await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Type test", colour: type, type }]);
    const [r] = await rows("admin", "select id from fabric_requests where data ->> 'name' = 'Type test' and data ->> 'colour' = $1", [type]);
    if (type === "Plastic") await fails("admin", "select review_request($1, true)", [r.id], /Unknown fabric type/);
    else await as("admin", "select review_request($1, true)", [r.id]);
  }
});

test("only the admin saves fabric photos; staff see their own branch's only", async () => {
  const kw = await fabric("Ruby");
  const bh = await fabric("Bahrain Pearl");
  const path = (f) => `${f.id}/abc123abc123.jpg`;
  for (const f of [kw, bh]) {
    await as("admin", "insert into storage.objects (bucket_id, name) values ('fabric-photos', $1)", [path(f)]);
    await as("admin", "update fabrics set photo = $1 where id = $2", [path(f), f.id]);
  }
  await as("admin", "insert into storage.objects (bucket_id, name) values ('fabric-photos', 'unused/file.jpg')");
  const sees = async (who) => (await rows(who, "select name from storage.objects")).map((r) => r.name);
  assert.equal((await sees("admin")).length, 3);
  assert.deepEqual(await sees("u1"), [path(kw)]);
  for (const who of ["stranger", "anon"]) assert.deepEqual(await sees(who), [], who);
  await fails("u1", "insert into storage.objects (bucket_id, name) values ('fabric-photos', 'x/y.jpg')", [], /row-level security/);
  await as("u1", "delete from storage.objects");
  assert.equal((await sees("admin")).length, 3, "staff can't delete photos");
  await fails("admin", "update fabrics set photo = 'https://elsewhere.example/x.jpg' where id = $1", [kw.id], /check constraint/);
  assert.equal((await rows(null, "select public from storage.buckets"))[0].public, false);
});

test("only the admin creates and deletes fabric types, and never one in use", async () => {
  await as("admin", "insert into fabric_types (name, name_ar) values ('Organza', 'أورجانزا')");
  assert.equal((await rows("u1", "select name_ar from fabric_types where name = 'Organza'"))[0].name_ar, "أورجانزا");
  assert.equal((await rows("stranger", "select * from fabric_types")).length, 0);
  await fails("anon", "select * from fabric_types", [], /permission denied/);
  await fails("u1", "insert into fabric_types (name) values ('Mine')", [], /row-level security/);
  await as("u1", "delete from fabric_types where name = 'Organza'");
  await fails("admin", "insert into fabric_types (name) values ('organza')", [], /unique|duplicate/);
  await fails("admin", "insert into fabric_types (name) values (' ')", [], /check constraint/);
  await as("admin", "insert into fabrics (name, colour, type) values ('Organza', 'Mist', 'Organza')");
  await fails("admin", "delete from fabric_types where name = 'Organza'", [], /foreign key/);
  await as("admin", "delete from fabrics where colour = 'Mist'");
  await as("admin", "delete from fabric_types where name = 'Organza'");
  assert.equal((await rows("admin", "select * from fabric_types where name = 'Organza'")).length, 0);
});

test("stock can be counted in metres, yards or spools", async () => {
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Yard goods", colour: "Sky", type: "Cotton", qty: 20, unit: "yd" }]);
  const next = async () => (await rows("admin", "select id from fabric_requests where status = 'waiting' order by at desc limit 1"))[0].id;
  await as("admin", "select review_request($1, true)", [await next()]);
  const f = await fabric("Sky");
  assert.deepEqual([f.unit, Number(f.qty)], ["yd", 20]);
  // Changing something else keeps the unit; changing the unit is possible too.
  await as("u1", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, $2)", [f.id, { type: "Linen" }]);
  await as("admin", "select review_request($1, true)", [await next()]);
  assert.equal((await fabric("Sky")).unit, "yd");
  await as("u1", "insert into fabric_requests (kind, fabric_id, data) values ('edit', $1, $2)", [f.id, { unit: "inches" }]);
  await fails("admin", "select review_request($1, true)", [await next()], /Unknown unit/);
  await fails("admin", "update fabrics set unit = 'inches' where id = $1", [f.id], /check constraint/);
});

test("forgot password: only the person's own recovery code works, and only once", async () => {
  const login = (n) => `${n}@ruqaihalzaid-btq.github.io`;
  const passwordIs = async (who, pw) => (await rows(null, "select encrypted_password = extensions.crypt($2, encrypted_password) as ok from auth.users where id = $1", [ids[who], pw]))[0].ok;
  const reset = async (who, l, code, pw) => (await rows(who, "select reset_password($1, $2, $3) as ok", [l, code, pw]))[0].ok;
  await db.query("update auth.users set encrypted_password = extensions.crypt('first-pass-1', extensions.gen_salt('bf')) where id = any($1)", [[ids.u1, ids.u3]]);
  await db.query("insert into auth.sessions (user_id) values ($1), ($2)", [ids.u1, ids.u3]);

  // Getting a code needs to be signed in and to know the password.
  await fails("anon", "select new_recovery_code('first-pass-1')", [], /permission denied/);
  await fails("u1", "select new_recovery_code('wrong')", [], /not right/);
  assert.equal((await rows("u1", "select has_recovery_code() as h"))[0].h, false);
  const old = (await rows("u1", "select new_recovery_code('first-pass-1') as c"))[0].c;
  const code = (await rows("u1", "select new_recovery_code('first-pass-1') as c"))[0].c;
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  assert.notEqual(old, code);
  assert.equal((await rows("u1", "select has_recovery_code() as h"))[0].h, true);
  for (const who of ["admin", "u1", "anon"]) await fails(who, "select * from recovery_codes", [], /permission denied/);
  await fails("anon", "select recovery_hash('x')", [], /permission denied/);

  // Wrong code, replaced code, empty code, or another person's number: no.
  for (const c of ["AAAA-AAAA-AAAA", old, "", null]) assert.equal(await reset("anon", login("96551111111"), c, "taken-over-1"), false);
  assert.equal(await reset("anon", login("96550000000"), code, "taken-over-1"), false, "a code never opens someone else's account");
  assert.equal(await reset("anon", login("96500000000"), code, "taken-over-1"), false, "same answer when there is no such account");
  await fails("anon", "select reset_password($1, $2, 'short')", [login("96551111111"), code], /at least 8/);
  assert.equal(await passwordIs("u1", "first-pass-1"), true);

  // The right one works however it is typed, ends old sign-ins, and can't be used again.
  assert.equal(await reset("anon", login("96551111111"), ` ${code.toLowerCase().replaceAll("-", " ")}`, "second-pass-2"), true);
  assert.equal(await passwordIs("u1", "second-pass-2"), true);
  assert.equal((await rows(null, "select role from profiles where id = $1", [ids.u1]))[0].role, "input", "access stays the same");
  assert.deepEqual((await rows(null, "select user_id from auth.sessions")).map((r) => r.user_id), [ids.u3]);
  assert.equal(await reset("anon", login("96551111111"), code, "third-pass-33"), false);
});

test("a backup puts back everything that was deleted, and changes nothing else", async () => {
  const { TABLES } = await import("../lib/backup.ts");
  const snapshot = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) =>
    [t, (await db.query(`select to_jsonb(x) as r from ${t} x order by to_jsonb(x)::text`)).rows.map((x) => x.r)])));
  await as("admin", "insert into orders (fabric_id, qty) values ($1, 15)", [(await fabric("Ruby")).id]);
  await as("admin", "insert into fabric_costs (fabric_id, cost) values ($1, 4.125) on conflict (fabric_id) do update set cost = 4.125", [(await fabric("Ruby")).id]);
  const before = await snapshot();
  for (const t of ["fabrics", "suppliers", "sales", "clients", "client_receipts", "entries", "orders", "fabric_costs"]) assert.ok(before[t].length, `${t} has something to lose`);
  const sql = readFileSync(new URL("../supabase/restore.sql", import.meta.url), "utf8")
    .replace("PASTE_BACKUP_JSON_HERE$backup$", () => JSON.stringify({ tables: { ...before, sales: before.sales.map(({ kind, ...old }) => old) } }) + "$backup$");

  // Backups made before refunds existed don't say what kind a sale is.
  await db.exec("delete from client_receipts; delete from clients; delete from sales; delete from fabrics; delete from suppliers; delete from fabric_types;");
  await db.exec("select setval('fabric_barcode_seq', 1)");
  await db.exec(sql);
  assert.deepEqual(await snapshot(), before, "everything is back, barcodes included");
  await as("admin", "insert into fabrics (name, colour, type) values ('After', 'Restore', 'Silk')"); // no barcode clash
  await as("admin", "update suppliers set phone = 'changed later' where id = 's1'");
  await db.exec(sql);
  assert.equal((await rows("admin", "select phone from suppliers where id = 's1'"))[0].phone, "changed later");
  assert.ok(await fabric("Restore"));
});

test("a rejected person sees and records nothing, and can be let in later", async () => {
  const f = await fabric("Ruby");
  await as("admin", "update profiles set role = 'rejected', branch = 'kw' where id = $1", [ids.u2]);
  for (const t of ["fabrics", "suppliers", "fabric_types", "fabric_costs"]) assert.equal((await rows("u2", `select * from ${t}`)).length, 0, t);
  await fails("u2", "insert into entries (kind, fabric_id, qty) values ('used', $1, 1)", [f.id], /row-level security/);
  await fails("u2", "insert into sales (branch, amount) values ('kw', 5)", [], /row-level security/);
  await as("u2", "update profiles set role = 'input' where id = $1", [ids.u2]);
  assert.equal((await rows("u2", "select role from profiles"))[0].role, "rejected", "can't let themselves in");
  await as("admin", "update profiles set role = 'input' where id = $1", [ids.u2]);
  assert.ok((await rows("u2", "select * from fabrics")).length > 0);
  await fails("admin", "update profiles set role = 'boss' where id = $1", [ids.u2], /check constraint/);
});

test("a sub-admin manages their own branch, and nothing more", async () => {
  const kw = await fabric("Emerald");
  const bh = await fabric("Bahrain Pearl");
  const role = async (who) => (await rows(null, "select role from profiles where id = $1", [ids[who]]))[0].role;
  await as("admin", "update profiles set role = 'input', branch = 'kw' where id in ($1, $2)", [ids.u1, ids.u2]);
  await as("admin", "update profiles set role = 'input', branch = 'bh' where id = $1", [ids.u3]);

  // Only the admin makes someone a sub-admin.
  await as("u1", "update profiles set role = 'sub' where id = $1", [ids.u1]);
  assert.equal(await role("u1"), "input");
  await as("admin", "update profiles set role = 'sub' where id = $1", [ids.u1]);
  for (const [who, r] of [["u2", "sub"], ["u1", "admin"], ["admin", "input"]]) await as("u1", "update profiles set role = $1 where id = $2", [r, ids[who]]);
  assert.deepEqual([await role("u1"), await role("u2"), await role("admin")], ["sub", "input", "admin"], "a sub-admin can't change anyone's role");

  // Everything an input user does.
  await as("u1", "insert into entries (kind, fabric_id, qty, note) values ('used', $1, 1, 'mine')", [kw.id]);
  await as("u1", "insert into sales (branch, amount) values ('kw', 7)");
  await as("u1", "insert into fabric_requests (kind, data) values ('add', $1)", [{ name: "Sub idea", colour: "Sub", type: "Silk" }]);

  // Approves entries of their own branch, but not their own.
  await as("u2", "insert into entries (kind, fabric_id, qty, note) values ('used', $1, 2, 'theirs')", [kw.id]);
  await as("u3", "insert into entries (kind, fabric_id, qty, note) values ('used', $1, 1, 'other branch')", [bh.id]);
  const entry = async (note) => (await rows(null, "select id from entries where note = $1", [note]))[0].id;
  const before = Number((await fabric("Emerald")).qty);
  await as("u1", "select review_entry($1, true)", [await entry("theirs")]);
  assert.equal(Number((await fabric("Emerald")).qty), before - 2);
  await fails("u1", "select review_entry($1, true)", [await entry("mine")], /Someone else/);
  await fails("u1", "select review_entry($1, true)", [await entry("other branch")], /another branch/);
  assert.equal((await rows("u1", "select * from entries where note = 'other branch'")).length, 0);
  await fails("u2", "select review_entry($1, true)", [await entry("mine")], /Only the admin/);

  // Reorder level, supplier and photo only.
  await as("u1", "select manage_fabric($1, 33, 's3')", [kw.id]);
  const path = (f) => `${f.id}/sub123sub123.jpg`;
  await as("u1", "insert into storage.objects (bucket_id, name) values ('fabric-photos', $1)", [path(kw)]);
  await as("u1", "select set_fabric_photo($1, $2)", [kw.id, path(kw)]);
  const now = await fabric("Emerald");
  assert.deepEqual([Number(now.reorder), now.supplier_id, now.photo, now.price, Number(now.qty)], [33, "s3", path(kw), kw.price, before - 2]);
  await fails("u1", "select set_fabric_photo($1, $2)", [kw.id, path(bh)], /another fabric/);
  await fails("u1", "select manage_fabric($1, 1, null)", [bh.id], /Only the admin/);
  await fails("u1", "insert into storage.objects (bucket_id, name) values ('fabric-photos', $1)", [path(bh)], /row-level security/);
  await as("u1", "update fabrics set price = 1, qty = 999, name = 'Hacked' where id = $1", [kw.id]);
  await as("u1", "delete from fabrics where id = $1", [kw.id]);
  assert.deepEqual([(await fabric("Emerald")).name, (await fabric("Emerald")).price], [kw.name, kw.price]);
  await fails("u1", "insert into fabrics (name, colour, type) values ('X', 'X', 'Silk')", [], /row-level security/);
  await fails("u1", "insert into fabric_types (name) values ('Mine')", [], /row-level security/);
  for (const sql of ["select manage_fabric($1, 1, null)", "select set_fabric_photo($1, '')"]) for (const who of ["u2", "stranger"]) await fails(who, sql, [kw.id], /Only the admin/);
  await fails("anon", "select manage_fabric($1, 1, null)", [kw.id], /permission denied/);

  // Suppliers, contacts and orders.
  await as("u1", "insert into suppliers (name, phone) values ('Sub supplier', '+965 5000 0001')");
  await as("u1", "update suppliers set phone = '+965 5000 0002' where name = 'Sub supplier'");
  assert.equal((await rows("admin", "select phone from suppliers where name = 'Sub supplier'"))[0].phone, "+965 5000 0002");
  await as("u1", "delete from suppliers where name = 'Sub supplier'");
  await as("u1", "insert into orders (fabric_id, qty) values ($1, 11)", [kw.id]);
  await fails("u1", "insert into orders (fabric_id, qty) values ($1, 11)", [bh.id], /row-level security/);
  const [o] = await rows("u1", "select id from orders where qty = 11");
  await as("u1", "select receive_order($1)", [o.id]);
  assert.equal(Number((await fabric("Emerald")).qty), before + 9);
  await as("admin", "insert into orders (fabric_id, qty) values ($1, 12)", [bh.id]);
  await fails("u1", "select receive_order($1)", [(await rows("admin", "select id from orders where qty = 12"))[0].id], /another branch/);

  // Passwords: input users of their branch only.
  await as("u1", "select set_password($1, 'by-sub-admin-1')", [ids.u2]);
  for (const who of ["admin", "u1", "u3", "stranger"]) await fails("u1", "select set_password($1, 'taken-over-1')", [ids[who]], /Only the admin/);
  await as("admin", "update profiles set role = 'sub' where id = $1", [ids.u2]);
  await fails("u1", "select set_password($1, 'taken-over-1')", [ids.u2], /Only the admin/);
  await as("admin", "update profiles set role = 'input' where id = $1", [ids.u2]);

  // Still for the admin only: supplier prices, other people's sales, suggestions, new users, the other branch.
  await as("admin", "insert into fabric_costs (fabric_id, cost) values ($1, 5) on conflict (fabric_id) do nothing", [kw.id]);
  assert.equal((await rows("u1", "select * from fabric_costs")).length, 0);
  await as("u2", "insert into sales (branch, amount) values ('kw', 8)");
  assert.deepEqual([...new Set((await rows("u1", "select \"by\" from sales")).map((r) => r.by))], [ids.u1]);
  assert.ok((await rows("u1", "select branch from fabrics")).every((r) => r.branch === "kw"));
  assert.deepEqual((await rows("u1", "select id from profiles order by id")).map((r) => r.id), [ids.u1, ids.u2], "sees self and the input users of their branch");
  const [rq] = await rows(null, "select id from fabric_requests where data ->> 'name' = 'Sub idea'");
  await fails("u1", "select review_request($1, true)", [rq.id], /Only the admin/);
  await fails("u1", "select admin_entry('used', $1, 1)", [kw.id], /Only the admin/);

  // Back to input user: all of it is gone at once.
  await as("admin", "update profiles set role = 'input' where id = $1", [ids.u1]);
  assert.equal((await rows("u1", "select * from suppliers")).length, 0);
  await fails("u1", "select set_password($1, 'by-sub-admin-2')", [ids.u2], /Only the admin/);
});

test("calendar: members see it, only managers change exhibitions", async () => {
  const add = "insert into exhibitions (name, starts, ends) values ($1, '2030-01-01', '2030-01-03') returning id";
  const id = (await rows("admin", add, ["Test show"]))[0].id;
  assert.equal((await rows("stranger", "select * from exhibitions")).length, 0, "people waiting for access see nothing");
  await fails("anon", "select * from exhibitions", [], /permission denied/);
  await fails("anon", "select * from exhibition_tasks", [], /permission denied/);
  await as(null, "update profiles set role = 'input' where id = $1", [ids.u1]);
  await as(null, "update profiles set role = 'input' where id = $1", [ids.u2]);
  await as(null, "update profiles set role = 'sub' where id = $1", [ids.u3]);
  assert.equal((await rows("u1", "select * from exhibitions where id = $1", [id])).length, 1);
  await fails("u1", add, ["Mine"], /row-level security/);
  assert.equal((await rows("u1", "update exhibitions set name = 'X' where id = $1 returning id", [id])).length, 0);
  assert.equal((await rows("u1", "delete from exhibitions where id = $1 returning id", [id])).length, 0);
  assert.equal((await rows("u3", "update exhibitions set booth = '7' where id = $1 returning id", [id])).length, 1, "a sub-admin can");
  await fails("admin", "insert into exhibitions (name, starts, ends) values ('Bad', '2030-01-03', '2030-01-01')", [], /exhibitions_dates/);

  const task = (await rows("u1", "insert into exhibition_tasks (exhibition_id, text) values ($1, 'Pack') returning id, \"by\"", [id]))[0];
  assert.equal(task.by, ids.u1);
  await fails("u1", "insert into exhibition_tasks (exhibition_id, text, \"by\") values ($1, 'Fake', $2)", [id, ids.u2], /row-level security/);
  await fails("stranger", "insert into exhibition_tasks (exhibition_id, text) values ($1, 'No')", [id], /row-level security/);
  assert.equal((await rows("u2", "update exhibition_tasks set done = true where id = $1 returning done", [task.id])).length, 1, "everyone can tick");
  await fails("u2", "update exhibition_tasks set text = 'Changed' where id = $1", [task.id], /permission denied/);
  assert.equal((await rows("u2", "delete from exhibition_tasks where id = $1 returning id", [task.id])).length, 0, "not someone else's task");
  await as("admin", "delete from exhibitions where id = $1", [id]);
  assert.equal((await rows(null, "select * from exhibition_tasks where id = $1", [task.id])).length, 0, "its tasks go too");
});

test("a new password from the admin signs the old phone out and ends the old recovery code", async () => {
  await as(null, "update profiles set role = 'input' where id = $1", [ids.u1]);
  const hash = "extensions.digest('x', 'sha256')";
  await db.query("delete from auth.sessions");
  await db.query("insert into auth.sessions (user_id) values ($1), ($2)", [ids.u1, ids.admin]);
  await db.query(`insert into recovery_codes (person, code_hash) values ($1, ${hash}), ($2, ${hash}) on conflict (person) do nothing`, [ids.u1, ids.admin]);
  await as("admin", "select set_password($1, 'quiet-river-88')", [ids.u1]);
  const left = async (t, c) => (await rows(null, `select ${c} as p from ${t} where ${c} = any($1)`, [[ids.u1, ids.admin]])).map((r) => r.p);
  assert.deepEqual(await left("auth.sessions", "user_id"), [ids.admin], "only that person is signed out");
  assert.deepEqual(await left("recovery_codes", "person"), [ids.admin], "only that person's code ends");
  await as("admin", "select set_password($1, 'quiet-river-99')", [ids.admin]);
  assert.deepEqual(await left("auth.sessions", "user_id"), [ids.admin], "the admin is not signed out by changing her own");
});

test("easy passwords are refused, and staff can't empty tables", async () => {
  for (const pw of ["12345678", "00000000", "87654321", "Password123", "51111111", "my51111111"]) await fails("admin", "select set_password($1, $2)", [ids.u1, pw], /too easy/);
  await fails("anon", "select reset_password('96551111111@ruqaihalzaid-btq.github.io', 'X', '12345678')", [], /too easy/);
  await as("admin", "select set_password($1, 'quiet-river-88')", [ids.u1]);
  for (const t of ["profiles", "sales", "exhibitions", "exhibition_tasks"]) await fails("admin", `truncate ${t} cascade`, [], /permission denied/);
  await db.exec("create table public.later (id int)");
  await fails("anon", "select * from later", [], /permission denied/);
  await db.exec("drop table public.later");
});
