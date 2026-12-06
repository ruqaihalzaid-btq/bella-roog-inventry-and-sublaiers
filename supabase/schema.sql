-- Bella Roog inventory: shared database, sign-in roles and access rules.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run once on a new project.

-- People -------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '',
  email text,
  role text not null default 'pending' check (role in ('admin', 'input', 'pending')),
  created_at timestamptz not null default now()
);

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
  unit text not null default 'm' check (unit in ('m', 'spools')),
  supplier_id text not null default 's1',
  created_at timestamptz not null default now()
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

-- Role helpers -------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'input'));
$$;

-- New sign-ups get a profile. The very first account becomes the admin;
-- everyone after that waits until the admin gives them access.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    new.email,
    case when exists (select 1 from profiles where role = 'admin') then 'pending' else 'admin' end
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

drop policy if exists "see own profile or admin sees all" on public.profiles;
create policy "see own profile or admin sees all" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "admin changes roles" on public.profiles;
create policy "admin changes roles" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "members see fabrics" on public.fabrics;
create policy "members see fabrics" on public.fabrics
  for select using (public.is_member());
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
  for select using (by = auth.uid() or public.is_admin());
drop policy if exists "members add waiting entries" on public.entries;
create policy "members add waiting entries" on public.entries
  for insert with check (public.is_member() and by = auth.uid() and status = 'waiting');

drop policy if exists "admin sees orders" on public.orders;
create policy "admin sees orders" on public.orders
  for select using (public.is_admin());
drop policy if exists "admin adds orders" on public.orders;
create policy "admin adds orders" on public.orders
  for insert with check (public.is_admin() and status = 'open');

-- Actions that change stock (run as one step, admin only) ------------------------------
create or replace function public.review_entry(entry_id uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e entries;
begin
  if not is_admin() then raise exception 'Only the admin can check entries'; end if;
  select * into e from entries where id = entry_id and status = 'waiting' for update;
  if not found then raise exception 'This entry was already checked'; end if;
  update entries set status = case when ok then 'approved' else 'rejected' end where id = entry_id;
  if ok then
    update fabrics
      set qty = greatest(0, qty + case when e.kind = 'used' then -e.qty else e.qty end)
      where id = e.fabric_id;
  end if;
end;
$$;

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
  if not is_admin() then raise exception 'Only the admin can receive orders'; end if;
  select * into o from orders where id = order_id and status = 'open' for update;
  if not found then raise exception 'This order was already received'; end if;
  update orders set status = 'received' where id = order_id;
  update fabrics set qty = qty + o.qty where id = o.fabric_id;
end;
$$;

revoke execute on function public.review_entry(uuid, boolean) from anon;
revoke execute on function public.admin_entry(text, uuid, numeric) from anon;
revoke execute on function public.receive_order(uuid) from anon;

-- Live updates so every phone sees changes straight away -----------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.fabrics; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.entries; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;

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
