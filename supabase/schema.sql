-- Bella Roog inventory: shared database, sign-in roles and access rules.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run again after an update.

create extension if not exists pgcrypto with schema extensions;

-- People -------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '',
  email text,
  role text not null default 'pending' check (role in ('admin', 'input', 'pending', 'rejected', 'sub')),
  created_at timestamptz not null default now()
);
-- sub = sub-admin: an input user who also manages their own branch (see is_sub below).
-- rejected = the admin said no, or took access away. Like pending, it can't see or record anything.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'input', 'pending', 'rejected', 'sub'));
alter table public.profiles add column if not exists phone text not null default '';
-- Which sales branch someone works in: kw = Kuwait (KD), bh = Bahrain (BD).
alter table public.profiles add column if not exists branch text not null default 'kw' check (branch in ('kw', 'bh'));

-- Fabrics, entries, orders ------------------------------------------------------
create table if not exists public.fabrics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  colour text not null,
  name_ar text not null default '',
  colour_ar text not null default '',
  type text not null,
  hex text not null default '#cccccc',
  qty numeric not null default 0 check (qty >= 0),
  reorder numeric not null default 0 check (reorder >= 0),
  unit text not null default 'm' check (unit in ('m', 'yd', 'spools')),
  supplier_id text not null default 's1',
  created_at timestamptz not null default now()
);
-- Stock is counted in metres, yards or spools.
alter table public.fabrics drop constraint if exists fabrics_unit_check;
alter table public.fabrics add constraint fabrics_unit_check check (unit in ('m', 'yd', 'spools'));

-- Fabric types: everyone with access sees them; the admin creates and deletes them.
create table if not exists public.fabric_types (
  name text primary key check (name = btrim(name) and length(name) between 1 and 30),
  name_ar text not null default '' check (length(name_ar) <= 30),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists fabric_types_name_key on public.fabric_types (lower(name));
insert into public.fabric_types (name, name_ar, position)
select * from (values
  ('Velvet', 'مخمل', 1), ('Silk', 'حرير', 2), ('Chiffon', 'شيفون', 3), ('Linen', 'كتان', 4), ('Cotton', 'قطن', 5),
  ('Satin', 'ساتان', 6), ('Crepe', 'كريب', 7), ('Lace', 'دانتيل', 8), ('Lining', 'بطانة', 9), ('Thread', 'خيوط', 10)
) as v
where not exists (select 1 from public.fabric_types);
-- A type that a fabric still uses can't be deleted.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fabrics_type_fk') then
    alter table public.fabrics add constraint fabrics_type_fk foreign key (type) references public.fabric_types (name);
  end if;
end $$;

-- Each branch keeps its own stock.
alter table public.fabrics add column if not exists branch text not null default 'kw' check (branch in ('kw', 'bh'));
-- Sale price per metre (or spool), in the branch's currency. Staff in that branch can see it.
alter table public.fabrics add column if not exists price numeric(12, 3) not null default 0 check (price >= 0);

-- The fabric's photo: a file in the private "fabric-photos" storage, or '' for none.
alter table public.fabrics add column if not exists photo text not null default ''
  check (photo = '' or photo ~ '^[0-9a-f-]{36}/[0-9a-z]{6,40}[.]jpg$');

-- Barcode (EAN-13) for every fabric, never changed once set. A real barcode printed by the supplier
-- (read from a receipt) is kept; every other fabric is given one of our own.
-- 2 = in-store number, then branch (1 Kuwait, 2 Bahrain), a 10-digit running number and a check digit.
alter table public.fabrics add column if not exists barcode text;
create sequence if not exists public.fabric_barcode_seq;

create or replace function public.ean13(body text) returns text
language plpgsql immutable set search_path = public as $$
declare s int := 0;
begin
  for i in 1..12 loop
    s := s + substr(body, i, 1)::int * case when i % 2 = 0 then 3 else 1 end;
  end loop;
  return body || ((10 - s % 10) % 10)::text;
end;
$$;

create or replace function public.fabric_barcode() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.barcode := old.barcode; -- barcodes never change
  elsif new.barcode is null or new.barcode !~ '^[0-9]{13}$' or public.ean13(left(new.barcode, 12)) <> new.barcode then
    new.barcode := public.ean13('2' || case when new.branch = 'bh' then '2' else '1' end
      || lpad(nextval('public.fabric_barcode_seq')::text, 10, '0'));
  end if;
  return new;
end;
$$;
drop trigger if exists fabric_barcode on public.fabrics;
create trigger fabric_barcode before insert or update on public.fabrics
  for each row execute function public.fabric_barcode();

-- Give fabrics that were added before barcodes existed one each.
alter table public.fabrics disable trigger fabric_barcode;
update public.fabrics
  set barcode = public.ean13('2' || case when branch = 'bh' then '2' else '1' end
    || lpad(nextval('public.fabric_barcode_seq')::text, 10, '0'))
  where barcode is null;
alter table public.fabrics enable trigger fabric_barcode;
-- Both branches may stock the same bought fabric, so a barcode is unique within its branch.
create unique index if not exists fabrics_branch_barcode_key on public.fabrics (branch, barcode);
drop index if exists public.fabrics_barcode_key;

-- Suppliers and how to reach them. Only the admin can see them.
create table if not exists public.suppliers (
  id text primary key default gen_random_uuid()::text,
  name text not null check (length(btrim(name)) between 1 and 80),
  place text not null default '' check (length(place) <= 120),
  lead_time text not null default '' check (length(lead_time) <= 60),
  min_order text not null default '' check (length(min_order) <= 60),
  contact text not null default '' check (length(contact) <= 80),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 120),
  created_at timestamptz not null default now()
);
-- Starting suppliers (only added when the table is empty), then link fabrics to them:
-- a supplier that still has fabrics can't be removed.
insert into public.suppliers (id, name, place, lead_time, min_order)
select * from (values
  ('s1', '[Velvet mill]', '[City, country]', '[x] weeks', '[x] m'),
  ('s2', '[Silk house]', '[City, country]', '[x] weeks', '[x] m'),
  ('s3', '[Linen weaver]', '[City, country]', '[x] weeks', '[x] m'),
  ('s4', '[Trim supplier]', '[City, country]', '[x] weeks', '[x] spools')
) as v
where not exists (select 1 from public.suppliers);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fabrics_supplier_fk') then
    alter table public.fabrics add constraint fabrics_supplier_fk foreign key (supplier_id) references public.suppliers (id);
  end if;
end $$;

-- Supplier price per metre (or spool), in the branch's currency. Only the admin can see it.
create table if not exists public.fabric_costs (
  fabric_id uuid primary key references public.fabrics on delete cascade,
  cost numeric(12, 3) not null default 0 check (cost >= 0)
);

create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('used', 'received')),
  fabric_id uuid not null references public.fabrics on delete cascade,
  qty numeric not null check (qty > 0),
  note text not null default '' check (length(note) <= 200),
  by uuid not null default auth.uid() references public.profiles on delete cascade,
  at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected'))
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  fabric_id uuid not null references public.fabrics on delete cascade,
  qty numeric not null check (qty > 0),
  at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'received'))
);

-- Suggested new fabrics and suggested changes, waiting for the admin.
create table if not exists public.fabric_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('add', 'edit')),
  fabric_id uuid references public.fabrics on delete cascade,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and length(data::text) <= 2000),
  by uuid not null default auth.uid() references public.profiles on delete cascade,
  at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  check ((kind = 'add' and fabric_id is null) or (kind = 'edit' and fabric_id is not null))
);

-- Sales: an amount in the branch's own currency (Kuwait in KD, Bahrain in BD; both have 3 decimals).
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  branch text not null check (branch in ('kw', 'bh')),
  amount numeric(12, 3) not null check (amount > 0 and amount <= 1000000),
  note text not null default '' check (length(note) <= 120),
  by uuid not null default auth.uid() references public.profiles on delete cascade,
  at timestamptz not null default now()
);

-- Refunds (below 0) and exchanges (what the customer paid on top, or was given back) are kept with the sales,
-- so adding up the amounts is always right.
alter table public.sales add column if not exists kind text not null default 'sale' check (kind in ('sale', 'refund', 'exchange'));
alter table public.sales drop constraint if exists sales_amount_check;
alter table public.sales add constraint sales_amount_check check (
  abs(amount) <= 1000000 and case kind when 'sale' then amount > 0 when 'refund' then amount < 0 else true end);

-- Merchant clients: businesses that buy in bulk. A receipt keeps its own copy of the names and prices,
-- so it never changes when a fabric or client does. Receipts are made only by the functions below.
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  contact text not null default '' check (length(contact) <= 80),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 120),
  place text not null default '' check (length(place) <= 120),
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now()
);
create sequence if not exists public.client_receipt_seq start 1001;
create table if not exists public.client_receipts (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('public.client_receipt_seq'),
  branch text not null check (branch in ('kw', 'bh')),
  client_id uuid not null references public.clients,
  client text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  total numeric(12, 3) not null check (total > 0),
  paid numeric(12, 3) not null default 0 check (paid >= 0 and paid <= total),
  note text not null default '' check (length(note) <= 200),
  sale_id uuid references public.sales on delete set null,
  by uuid default auth.uid() references public.profiles on delete set null,
  at timestamptz not null default now(),
  cancelled boolean not null default false
);

-- Role helpers -------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'sub', 'input'));
$$;

create or replace function public.is_sub() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'sub');
$$;

create or replace function public.my_branch() returns text
language sql stable security definer set search_path = public as $$
  select branch from profiles where id = auth.uid();
$$;

-- True if this person may work with that fabric: the admin with any, others only with their branch's.
create or replace function public.can_use_fabric(fabric uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or (public.is_member() and exists (select 1 from fabrics where id = fabric and branch = public.my_branch()));
$$;

-- True if this person may manage that fabric: the admin any, a sub-admin only their own branch's.
create or replace function public.can_manage_fabric(fabric uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or (public.is_sub() and exists (select 1 from fabrics where id = fabric and branch = public.my_branch()));
$$;

-- New sign-ups get a profile and always wait for access: the website is public, so
-- signing up never makes anyone the admin. The first admin is set here in Supabase
-- (see "Set the first admin" in README.md).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email, phone, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 60),
    new.email,
    left(regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone', ''), '[^0-9]', '', 'g'), 15),
    'pending'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Access rules (row level security) -------------------------------------------------
alter table public.profiles enable row level security;
alter table public.fabrics enable row level security;
alter table public.entries enable row level security;
alter table public.orders enable row level security;
alter table public.fabric_requests enable row level security;
alter table public.sales enable row level security;
alter table public.fabric_costs enable row level security;
alter table public.suppliers enable row level security;
alter table public.fabric_types enable row level security;
alter table public.clients enable row level security;
alter table public.client_receipts enable row level security;

drop policy if exists "admin only: clients" on public.clients;
create policy "admin only: clients" on public.clients
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin sees client receipts" on public.client_receipts;
create policy "admin sees client receipts" on public.client_receipts
  for select using (public.is_admin());

drop policy if exists "see own profile or admin sees all" on public.profiles;
create policy "see own profile or admin sees all" on public.profiles
  for select using (id = auth.uid() or public.is_admin() or (public.is_sub() and role = 'input' and branch = public.my_branch()));
drop policy if exists "admin changes roles" on public.profiles;
create policy "admin changes roles" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "members see fabrics" on public.fabrics;
create policy "members see fabrics" on public.fabrics
  for select using (public.is_admin() or (public.is_member() and branch = public.my_branch()));
drop policy if exists "admin adds fabrics" on public.fabrics;
create policy "admin adds fabrics" on public.fabrics
  for insert with check (public.is_admin());
drop policy if exists "admin edits fabrics" on public.fabrics;
create policy "admin edits fabrics" on public.fabrics
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin removes fabrics" on public.fabrics;
create policy "admin removes fabrics" on public.fabrics
  for delete using (public.is_admin());

drop policy if exists "own entries or admin sees all" on public.entries;
create policy "own entries or admin sees all" on public.entries
  for select using (by = auth.uid() or public.is_admin() or public.can_manage_fabric(fabric_id));
drop policy if exists "members add waiting entries" on public.entries;
create policy "members add waiting entries" on public.entries
  for insert with check (public.is_member() and by = auth.uid() and status = 'waiting' and public.can_use_fabric(fabric_id));

drop policy if exists "own requests or admin sees all" on public.fabric_requests;
create policy "own requests or admin sees all" on public.fabric_requests
  for select using (by = auth.uid() or public.is_admin());
drop policy if exists "members add waiting requests" on public.fabric_requests;
create policy "members add waiting requests" on public.fabric_requests
  for insert with check (
    public.is_member() and by = auth.uid() and status = 'waiting'
    and (fabric_id is null or public.can_use_fabric(fabric_id))
  );

drop policy if exists "admin only: supplier prices" on public.fabric_costs;
create policy "admin only: supplier prices" on public.fabric_costs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin only: suppliers" on public.suppliers;
create policy "admin only: suppliers" on public.suppliers
  for all using (public.is_admin() or public.is_sub()) with check (public.is_admin() or public.is_sub());

drop policy if exists "members see fabric types" on public.fabric_types;
create policy "members see fabric types" on public.fabric_types
  for select using (public.is_member());
drop policy if exists "admin creates fabric types" on public.fabric_types;
create policy "admin creates fabric types" on public.fabric_types
  for insert with check (public.is_admin());
drop policy if exists "admin deletes fabric types" on public.fabric_types;
create policy "admin deletes fabric types" on public.fabric_types
  for delete using (public.is_admin());

drop policy if exists "own sales or admin sees all" on public.sales;
create policy "own sales or admin sees all" on public.sales
  for select using (by = auth.uid() or public.is_admin());
drop policy if exists "members record sales in their branch" on public.sales;
create policy "members record sales in their branch" on public.sales
  for insert with check (kind = 'sale' and by = auth.uid() and (public.is_admin() or (public.is_member() and branch = public.my_branch())));
drop policy if exists "admin removes sales" on public.sales;
create policy "admin removes sales" on public.sales
  for delete using (public.is_admin());

drop policy if exists "admin sees orders" on public.orders;
create policy "admin sees orders" on public.orders
  for select using (public.can_manage_fabric(fabric_id));
drop policy if exists "admin adds orders" on public.orders;
create policy "admin adds orders" on public.orders
  for insert with check (public.can_manage_fabric(fabric_id) and status = 'open');

-- Fabric photos: only the admin saves them; staff see the photos of their own branch's fabrics
-- (the check on public.fabrics follows the "members see fabrics" rule above).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fabric-photos', 'fabric-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];
drop policy if exists "fabric photos: admin" on storage.objects;
create policy "fabric photos: admin" on storage.objects
  for all to authenticated using (bucket_id = 'fabric-photos' and public.is_admin())
  with check (bucket_id = 'fabric-photos' and public.is_admin());
drop policy if exists "fabric photos: staff see their branch" on storage.objects;
create policy "fabric photos: staff see their branch" on storage.objects
  for select to authenticated using (
    bucket_id = 'fabric-photos' and exists (select 1 from public.fabrics f where f.photo = storage.objects.name)
  );

-- A sub-admin saves and removes photos of their own branch's fabrics (files are named <fabric id>/<name>.jpg).
drop policy if exists "fabric photos: sub-admin" on storage.objects;
create policy "fabric photos: sub-admin" on storage.objects
  for all to authenticated using (
    bucket_id = 'fabric-photos' and public.is_sub()
    and exists (select 1 from public.fabrics f where f.id::text = split_part(storage.objects.name, '/', 1) and f.branch = public.my_branch())
  ) with check (
    bucket_id = 'fabric-photos' and public.is_sub()
    and exists (select 1 from public.fabrics f where f.id::text = split_part(storage.objects.name, '/', 1) and f.branch = public.my_branch())
  );

-- The only fabric details a sub-admin may change: reorder level, supplier and photo.
create or replace function public.manage_fabric(fabric uuid, reorder_level numeric, supplier text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_fabric(fabric) then raise exception 'Only the admin or that branch''s sub-admin can change this'; end if;
  update fabrics set reorder = greatest(0, coalesce(reorder_level, reorder)), supplier_id = coalesce(supplier, supplier_id) where id = fabric;
end;
$$;
create or replace function public.set_fabric_photo(fabric uuid, path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_fabric(fabric) then raise exception 'Only the admin or that branch''s sub-admin can change this'; end if;
  if path <> '' and split_part(path, '/', 1) <> fabric::text then raise exception 'That photo belongs to another fabric'; end if;
  update fabrics set photo = path where id = fabric;
end;
$$;

-- Actions that change stock (run as one step, admin only) ------------------------------
create or replace function public.review_entry(entry_id uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e entries;
begin
  if not (is_admin() or is_sub()) then raise exception 'Only the admin can check entries'; end if;
  select * into e from entries where id = entry_id and status = 'waiting' for update;
  if not found then raise exception 'This entry was already checked'; end if;
  if not can_manage_fabric(e.fabric_id) then raise exception 'That entry is from another branch'; end if;
  if e."by" = auth.uid() and not is_admin() then raise exception 'Someone else has to check your own entries'; end if;
  update entries set status = case when ok then 'approved' else 'rejected' end where id = entry_id;
  if ok then
    update fabrics
      set qty = greatest(0, qty + case when e.kind = 'used' then -e.qty else e.qty end)
      where id = e.fabric_id;
  end if;
end;
$$;

-- A refund or exchange, in one step: the money, the fabric that came back and the fabric taken instead.
-- The admin's stock changes count straight away; everyone else's wait for approval like any entry.
create or replace function public.record_return(
  what text, shop text, money numeric, remark text default '',
  back_fabric uuid default null, back_qty numeric default null, new_fabric uuid default null, new_qty numeric default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  st text := case when is_admin() then 'approved' else 'waiting' end;
  msg text := case what when 'refund' then 'Refund' else 'Exchange' end
    || case when coalesce(btrim(remark), '') = '' then '' else ' · ' || left(btrim(remark), 120) end;
  left_now numeric;
begin
  if not is_member() then raise exception 'You need access first'; end if;
  if what is null or what not in ('refund', 'exchange') then raise exception 'Choose refund or exchange'; end if;
  if shop is null or shop not in ('kw', 'bh') or (not is_admin() and shop <> my_branch()) then raise exception 'That is another branch'; end if;
  if what = 'refund' and new_fabric is not null then raise exception 'A refund has no new fabric'; end if;
  if (back_fabric is not null and not coalesce(back_qty > 0, false)) or (new_fabric is not null and not coalesce(new_qty > 0, false)) then
    raise exception 'Amount must be above 0';
  end if;
  if exists (select 1 from unnest(array[back_fabric, new_fabric]) x where x is not null and not exists (select 1 from fabrics f where f.id = x and f.branch = shop)) then
    raise exception 'That fabric is not in this branch';
  end if;

  insert into sales (kind, branch, amount, note, by) values (what, shop, money, left(btrim(coalesce(remark, '')), 120), auth.uid());
  if back_fabric is not null then
    insert into entries (kind, fabric_id, qty, note, by, status) values ('received', back_fabric, back_qty, msg, auth.uid(), st);
    if st = 'approved' then update fabrics set qty = qty + back_qty where id = back_fabric; end if;
  end if;
  if new_fabric is not null then
    select qty into left_now from fabrics where id = new_fabric for update;
    if left_now < new_qty then raise exception 'There is not enough of that fabric in stock'; end if;
    insert into entries (kind, fabric_id, qty, note, by, status) values ('used', new_fabric, new_qty, msg, auth.uid(), st);
    if st = 'approved' then update fabrics set qty = qty - new_qty where id = new_fabric; end if;
  end if;
end;
$$;
revoke execute on function public.record_return(text, text, numeric, text, uuid, numeric, uuid, numeric) from public, anon;
grant execute on function public.record_return(text, text, numeric, text, uuid, numeric, uuid, numeric) to authenticated;

-- A bulk receipt for a merchant client, in one step: the receipt, the stock and the sale.
create or replace function public.record_receipt(shop text, buyer uuid, lines jsonb, paid_now numeric default 0, remark text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  who clients; f fabrics; l jsonb; items jsonb := '[]'; q numeric; p numeric; total numeric := 0;
  num bigint; msg text; sale uuid; made uuid;
begin
  if not is_admin() then raise exception 'Only the admin can make client receipts'; end if;
  if shop is null or shop not in ('kw', 'bh') then raise exception 'That is another branch'; end if;
  select * into who from clients where id = buyer;
  if not found then raise exception 'Choose the client'; end if;
  if lines is null or jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'Add at least one material'; end if;
  num := nextval('client_receipt_seq');
  msg := left('Receipt ' || num || ' · ' || who.name, 120);
  for l in select * from jsonb_array_elements(lines) loop
    q := (l ->> 'qty')::numeric;
    p := round((l ->> 'price')::numeric, 3);
    if not coalesce(q > 0 and q <= 1000000 and p > 0 and p <= 1000000, false) then raise exception 'Every material needs a quantity and a price'; end if;
    if l ->> 'fabric_id' is not null then
      select * into f from fabrics where id = (l ->> 'fabric_id')::uuid and branch = shop for update;
      if not found then raise exception 'That fabric is not in this branch'; end if;
      if f.qty < q then raise exception 'There is not enough of that fabric in stock'; end if;
      update fabrics set qty = qty - q where id = f.id;
      insert into entries (kind, fabric_id, qty, note, by, status) values ('used', f.id, q, msg, auth.uid(), 'approved');
      items := items || jsonb_build_object('fabric_id', f.id, 'name', f.name || ' · ' || f.colour,
        'name_ar', coalesce(nullif(f.name_ar, ''), f.name) || ' · ' || coalesce(nullif(f.colour_ar, ''), f.colour), 'qty', q, 'unit', f.unit, 'price', p);
    else
      if coalesce(btrim(l ->> 'name'), '') = '' then raise exception 'Choose a fabric, or type the material'; end if;
      if coalesce(l ->> 'unit', '') not in ('m', 'yd', 'spools') then raise exception 'Unknown unit'; end if;
      items := items || jsonb_build_object('fabric_id', null, 'name', left(btrim(l ->> 'name'), 120), 'name_ar', '', 'qty', q, 'unit', l ->> 'unit', 'price', p);
    end if;
    total := total + round(q * p, 3);
  end loop;
  if coalesce(paid_now, 0) > total then raise exception 'That is more than the total'; end if;
  insert into sales (kind, branch, amount, note, by) values ('sale', shop, total, msg, auth.uid()) returning id into sale;
  insert into client_receipts (number, branch, client_id, client, items, total, paid, note, sale_id, by)
    values (num, shop, who.id, who.name, items, total, coalesce(paid_now, 0), left(btrim(coalesce(remark, '')), 200), sale, auth.uid()) returning id into made;
  return made;
end;
$$;

create or replace function public.pay_receipt(receipt uuid, money numeric) returns void
language plpgsql security definer set search_path = public as $$
declare r client_receipts;
begin
  if not is_admin() then raise exception 'Only the admin can make client receipts'; end if;
  select * into r from client_receipts where id = receipt and not cancelled for update;
  if not found then raise exception 'This receipt was cancelled'; end if;
  if not coalesce(money > 0, false) then raise exception 'Amount must be above 0'; end if;
  if r.paid + money > r.total then raise exception 'That is more than what is left to pay'; end if;
  update client_receipts set paid = paid + money where id = receipt;
end;
$$;

-- Cancelling keeps the receipt (its number is never used again), puts the fabric back and removes the sale.
create or replace function public.cancel_receipt(receipt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r client_receipts; l jsonb;
begin
  if not is_admin() then raise exception 'Only the admin can make client receipts'; end if;
  select * into r from client_receipts where id = receipt and not cancelled for update;
  if not found then raise exception 'This receipt was cancelled'; end if;
  for l in select * from jsonb_array_elements(r.items) loop
    update fabrics set qty = qty + (l ->> 'qty')::numeric where id = (l ->> 'fabric_id')::uuid;
    if found then
      insert into entries (kind, fabric_id, qty, note, by, status)
        values ('received', (l ->> 'fabric_id')::uuid, (l ->> 'qty')::numeric, left('Receipt ' || r.number || ' · ' || r.client, 120), auth.uid(), 'approved');
    end if;
  end loop;
  update client_receipts set cancelled = true where id = receipt;
  delete from sales where id = r.sale_id;
end;
$$;
revoke execute on function public.record_receipt(text, uuid, jsonb, numeric, text), public.pay_receipt(uuid, numeric), public.cancel_receipt(uuid) from public, anon;
grant execute on function public.record_receipt(text, uuid, jsonb, numeric, text), public.pay_receipt(uuid, numeric), public.cancel_receipt(uuid) to authenticated;

create or replace function public.admin_entry(entry_kind text, fabric uuid, amount numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the admin can change stock directly'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  insert into entries (kind, fabric_id, qty, by, status) values (entry_kind, fabric, amount, auth.uid(), 'approved');
  update fabrics
    set qty = greatest(0, qty + case when entry_kind = 'used' then -amount else amount end)
    where id = fabric;
end;
$$;

create or replace function public.receive_order(order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if not (is_admin() or is_sub()) then raise exception 'Only the admin can receive orders'; end if;
  select * into o from orders where id = order_id and status = 'open' for update;
  if not found then raise exception 'This order was already received'; end if;
  if not can_manage_fabric(o.fabric_id) then raise exception 'That order is from another branch'; end if;
  update orders set status = 'received' where id = order_id;
  update fabrics set qty = qty + o.qty where id = o.fabric_id;
end;
$$;

-- Approve or reject a suggested fabric or change. Only known fields are used, and they are checked here.
create or replace function public.review_request(request_id uuid, ok boolean, supplier text default null, reorder_level numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r fabric_requests;
  d jsonb;
  t text;
  q numeric;
begin
  if not is_admin() then raise exception 'Only the admin can check requests'; end if;
  select * into r from fabric_requests where id = request_id and status = 'waiting' for update;
  if not found then raise exception 'This request was already checked'; end if;

  if not ok then
    update fabric_requests set status = 'rejected' where id = request_id;
    return;
  end if;

  d := r.data;
  t := d ->> 'type';
  if t is not null and not exists (select 1 from fabric_types where name = t) then raise exception 'Unknown fabric type'; end if;
  if d ? 'hex' and (d ->> 'hex') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Swatch colour is not valid'; end if;
  if d ? 'unit' and coalesce(d ->> 'unit', '') not in ('m', 'yd', 'spools') then raise exception 'Unknown unit'; end if;
  if d ? 'qty' then
    begin q := (d ->> 'qty')::numeric; exception when others then raise exception 'Stock is not a number'; end;
    if q < 0 then raise exception 'Stock must be 0 or more'; end if;
  end if;
  if d ? 'name' and length(btrim(d ->> 'name')) not between 1 and 60 then raise exception 'Fabric name must be 1 to 60 characters'; end if;
  if d ? 'colour' and length(btrim(d ->> 'colour')) not between 1 and 60 then raise exception 'Colour name must be 1 to 60 characters'; end if;

  if r.kind = 'add' then
    if coalesce(btrim(d ->> 'name'), '') = '' or coalesce(btrim(d ->> 'colour'), '') = '' then
      raise exception 'Fabric and colour names are needed';
    end if;
    insert into fabrics (branch, name, colour, name_ar, colour_ar, type, hex, qty, reorder, unit, supplier_id)
    values (
      (select branch from profiles where id = r."by"),
      btrim(d ->> 'name'), btrim(d ->> 'colour'), coalesce(d ->> 'name_ar', ''), coalesce(d ->> 'colour_ar', ''),
      coalesce(t, 'Velvet'), coalesce(d ->> 'hex', '#cccccc'), coalesce(q, 0), greatest(0, coalesce(reorder_level, 10)),
      coalesce(d ->> 'unit', case when coalesce(t, 'Velvet') = 'Thread' then 'spools' else 'm' end), coalesce(supplier, 's1')
    );
  else
    if not exists (select 1 from fabrics where id = r.fabric_id) then raise exception 'That fabric was removed'; end if;
    update fabrics set
      name = coalesce(btrim(d ->> 'name'), name),
      colour = coalesce(btrim(d ->> 'colour'), colour),
      name_ar = coalesce(d ->> 'name_ar', name_ar),
      colour_ar = coalesce(d ->> 'colour_ar', colour_ar),
      type = coalesce(t, type),
      hex = coalesce(d ->> 'hex', hex),
      qty = coalesce(q, qty),
      unit = coalesce(d ->> 'unit', unit)
    where id = r.fabric_id;
  end if;

  update fabric_requests set status = 'approved' where id = request_id;
end;
$$;

-- Only signed-in people may call these (each one also checks for the admin).
-- The admin sets a new password for someone who forgot theirs
-- (there is no email to send a reset link to: people sign in with a mobile number).
-- Passwords that are guessed first: lists, one repeated character, counting, or the person's own number.
create or replace function public.weak_password(pw text, login text) returns boolean
language sql immutable set search_path = public as $$
  select lower(pw) = any (array['password','password1','password123','qwertyui','qwerty123','qwertyuiop','abcd1234','abc12345','iloveyou','admin123','welcome1','bellaroog','bellaroog1','bellaroog123','a1234567','aa123456','11223344','12341234','1q2w3e4r'])
    or pw ~ '^(.)\1+$'
    or position(pw in '01234567890123456789') > 0 or position(pw in '98765432109876543210') > 0
    or (length(split_part(login, '@', 1)) >= 8 and position(right(split_part(login, '@', 1), 8) in pw) > 0);
$$;
revoke execute on function public.weak_password(text, text) from public, anon, authenticated;

create or replace function public.set_password(person uuid, new_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  -- A sub-admin only for input users in their own branch: never for the admin, another sub-admin or themselves.
  if not (public.is_admin() or (public.is_sub() and exists (select 1 from profiles where id = person and role = 'input' and branch = public.my_branch())))
    then raise exception 'Only the admin can set passwords'; end if;
  if length(coalesce(new_password, '')) < 8 then raise exception 'The password needs at least 8 characters'; end if;
  if not exists (select 1 from profiles where id = person) then raise exception 'That person was not found'; end if;
  if public.weak_password(new_password, (select email from auth.users where id = person)) then raise exception 'That password is too easy to guess'; end if;
  update auth.users
    set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
    where id = person;
  -- A lost phone or a leaked password: whoever had it is signed out, and the old recovery code stops working.
  if person is distinct from auth.uid() then
    delete from auth.sessions where user_id = person;
    delete from recovery_codes where recovery_codes.person = set_password.person;
  end if;
end;
$$;

revoke execute on function public.review_request(uuid, boolean, text, numeric) from public, anon;
revoke execute on function public.review_entry(uuid, boolean) from public, anon;
revoke execute on function public.admin_entry(text, uuid, numeric) from public, anon;
revoke execute on function public.receive_order(uuid) from public, anon;
revoke execute on function public.set_password(uuid, text) from public, anon;
grant execute on function public.review_request(uuid, boolean, text, numeric) to authenticated;
grant execute on function public.review_entry(uuid, boolean) to authenticated;
grant execute on function public.admin_entry(text, uuid, numeric) to authenticated;
grant execute on function public.receive_order(uuid) to authenticated;
grant execute on function public.set_password(uuid, text) to authenticated;

-- Forgot password without the admin: each person has a private recovery code, shown to them once.
-- Only a fingerprint of it is kept here, and nobody can read this table through the website.
-- The code is 12 random characters (60 bits), far too many to guess, and it works once.
create table if not exists public.recovery_codes (
  person uuid primary key references public.profiles on delete cascade,
  code_hash bytea not null,
  created_at timestamptz not null default now()
);
alter table public.recovery_codes enable row level security;
revoke all on public.recovery_codes from public, anon, authenticated;

-- Capital letters; O reads as 0, and I and L read as 1; dashes and spaces don't matter.
create or replace function public.recovery_hash(code text) returns bytea
language sql immutable set search_path = public, extensions as $$
  select extensions.digest(regexp_replace(translate(upper(coalesce(code, '')), 'OIL', '011'), '[^0-9A-Z]', '', 'g'), 'sha256');
$$;

create or replace function public.has_recovery_code() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from recovery_codes where person = auth.uid());
$$;

-- A new code for the signed-in person. Asks for the password, so a phone left open isn't enough.
create or replace function public.new_recovery_code(current_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  letters constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  b bytea := extensions.gen_random_bytes(12);
  code text := '';
begin
  if not exists (
    select 1 from auth.users
    where id = auth.uid() and encrypted_password <> '' and encrypted_password = extensions.crypt(coalesce(current_password, ''), encrypted_password)
  ) then raise exception 'That password is not right'; end if;
  for i in 0..11 loop
    code := code || case when i in (4, 8) then '-' else '' end || substr(letters, (get_byte(b, i) & 31) + 1, 1);
  end loop;
  insert into recovery_codes (person, code_hash) values (auth.uid(), public.recovery_hash(code))
    on conflict (person) do update set code_hash = excluded.code_hash, created_at = now();
  return code;
end;
$$;

-- Sets a new password with the code. Says only "no" when the number or the code is wrong,
-- so nobody can find out who has an account. Signs the person out everywhere else.
create or replace function public.reset_password(login text, code text, new_password text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare who uuid;
begin
  if length(coalesce(new_password, '')) < 8 then raise exception 'The password needs at least 8 characters'; end if;
  if public.weak_password(new_password, lower(btrim(login))) then raise exception 'That password is too easy to guess'; end if;
  delete from recovery_codes r using auth.users u
    where u.id = r.person and u.email = lower(btrim(login)) and r.code_hash = public.recovery_hash(code)
    returning r.person into who;
  if who is null then return false; end if;
  update auth.users
    set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
    where id = who;
  delete from auth.sessions where user_id = who;
  return true;
end;
$$;
revoke execute on function public.recovery_hash(text) from public, anon, authenticated;
revoke execute on function public.has_recovery_code(), public.new_recovery_code(text) from public, anon;
revoke execute on function public.reset_password(text, text, text) from public;
grant execute on function public.has_recovery_code(), public.new_recovery_code(text) to authenticated;
grant execute on function public.reset_password(text, text, text) to anon, authenticated;

-- Helpers used by the rules above: not callable by visitors.
revoke execute on function public.fabric_barcode(), public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_admin(), public.is_member(), public.is_sub(), public.my_branch(), public.can_use_fabric(uuid),
  public.can_manage_fabric(uuid), public.manage_fabric(uuid, numeric, text), public.set_fabric_photo(uuid, text) from public, anon;
grant execute on function public.is_admin(), public.is_member(), public.is_sub(), public.my_branch(), public.can_use_fabric(uuid),
  public.can_manage_fabric(uuid), public.manage_fabric(uuid, numeric, text), public.set_fabric_photo(uuid, text) to authenticated;

-- Table access: signed-in people only, and the rules above decide which rows. Visitors get nothing.
revoke all on public.profiles, public.fabrics, public.fabric_costs, public.suppliers, public.entries,
  public.orders, public.fabric_requests, public.sales, public.fabric_types from anon;
grant select, insert, update, delete on public.profiles, public.fabrics, public.fabric_costs, public.suppliers, public.entries,
  public.orders, public.fabric_requests, public.sales, public.fabric_types to authenticated;

revoke all on public.clients, public.client_receipts from anon, authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select on public.client_receipts to authenticated;

-- Live updates so every phone sees changes straight away -----------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.fabrics; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.entries; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.fabric_requests; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.sales; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.fabric_costs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.suppliers; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.fabric_types; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.clients; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.client_receipts; exception when duplicate_object then null; end;
end $$;

-- Exhibition calendar ---------------------------------------------------------------------------
-- Everyone with access sees it. The admin and sub-admins change exhibitions; staff add tasks and tick them off.
create table if not exists public.exhibitions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  starts date not null,
  ends date not null,
  place text not null default '' check (length(place) <= 120),
  booth text not null default '' check (length(booth) <= 30),
  staff text not null default '' check (length(staff) <= 300),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  constraint exhibitions_dates check (ends >= starts)
);
create table if not exists public.exhibition_tasks (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references public.exhibitions on delete cascade,
  text text not null check (length(btrim(text)) between 1 and 200),
  done boolean not null default false,
  "by" uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists exhibition_tasks_exhibition on public.exhibition_tasks (exhibition_id);
alter table public.exhibitions enable row level security;
alter table public.exhibition_tasks enable row level security;
drop policy if exists "members see exhibitions" on public.exhibitions;
create policy "members see exhibitions" on public.exhibitions for select using (public.is_member());
drop policy if exists "managers add exhibitions" on public.exhibitions;
create policy "managers add exhibitions" on public.exhibitions for insert with check (public.is_admin() or public.is_sub());
drop policy if exists "managers edit exhibitions" on public.exhibitions;
create policy "managers edit exhibitions" on public.exhibitions for update using (public.is_admin() or public.is_sub()) with check (public.is_admin() or public.is_sub());
drop policy if exists "managers remove exhibitions" on public.exhibitions;
create policy "managers remove exhibitions" on public.exhibitions for delete using (public.is_admin() or public.is_sub());
drop policy if exists "members see tasks" on public.exhibition_tasks;
create policy "members see tasks" on public.exhibition_tasks for select using (public.is_member());
drop policy if exists "members add tasks" on public.exhibition_tasks;
create policy "members add tasks" on public.exhibition_tasks for insert with check (public.is_member() and "by" = auth.uid());
drop policy if exists "members tick tasks" on public.exhibition_tasks;
create policy "members tick tasks" on public.exhibition_tasks for update using (public.is_member()) with check (public.is_member());
drop policy if exists "own tasks or managers remove" on public.exhibition_tasks;
create policy "own tasks or managers remove" on public.exhibition_tasks for delete using (public.is_admin() or public.is_sub() or (public.is_member() and "by" = auth.uid()));
revoke all on public.exhibitions, public.exhibition_tasks from anon, authenticated;
grant select, insert, update, delete on public.exhibitions to authenticated;
grant select, insert, delete on public.exhibition_tasks to authenticated;
grant update (done) on public.exhibition_tasks to authenticated; -- a tick is the only change to a task
do $$
begin
  begin alter publication supabase_realtime add table public.exhibitions; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.exhibition_tasks; exception when duplicate_object then null; end;
end $$;

-- Nobody uses these through the website, and TRUNCATE would skip the row rules. New tables start closed to visitors.
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- Starting fabrics (only added when the table is empty) ----------------------------------------
insert into public.fabrics (name, colour, name_ar, colour_ar, type, hex, qty, reorder, unit, supplier_id)
select * from (values
  ('Velvet', 'Pearl', 'مخمل', 'لؤلؤي', 'Velvet', '#f4ece0', 42, 20, 'm', 's1'),
  ('Velvet', 'Ruby', 'مخمل', 'ياقوتي', 'Velvet', '#9a3346', 8, 20, 'm', 's1'),
  ('Silk crepe', 'Emerald', 'كريب حرير', 'زمردي', 'Silk', '#2c6b5c', 31, 15, 'm', 's2'),
  ('Chiffon', 'Midnight', 'شيفون', 'كحلي', 'Chiffon', '#2a3466', 0, 15, 'm', 's2'),
  ('Linen blend', 'Rose sand', 'كتان', 'وردي رملي', 'Linen', '#c9a7a0', 18, 15, 'm', 's3'),
  ('Satin lining', 'Cream', 'بطانة ساتان', 'كريمي', 'Lining', '#f1e6d4', 60, 25, 'm', 's3'),
  ('Tatreez thread', 'Gold', 'خيط تطريز', 'ذهبي', 'Thread', '#d8b878', 12, 10, 'spools', 's4')
) as v
where not exists (select 1 from public.fabrics);
