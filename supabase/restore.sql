-- Puts back what is missing from a backup made with "Back up everything".
-- It only ADDS rows that are gone. It never changes or deletes anything that is there now.
-- How: open backup.json (inside the .zip), copy all of it, and replace PASTE_BACKUP_JSON_HERE below.
-- Then run this in Supabase > SQL Editor. Photos are put back by hand from the photos folder.
-- Staff accounts can't be restored (passwords are never in a backup): people sign up again,
-- and rows recorded by someone whose account is gone are skipped.
do $restore$
declare
  t jsonb := ($backup$PASTE_BACKUP_JSON_HERE$backup$::jsonb) -> 'tables';
begin
  if t is null then raise exception 'This is not a backup file'; end if;
  insert into public.suppliers select * from jsonb_populate_recordset(null::public.suppliers, t -> 'suppliers') on conflict do nothing;
  insert into public.fabric_types select * from jsonb_populate_recordset(null::public.fabric_types, t -> 'fabric_types') on conflict do nothing;
  insert into public.fabrics select * from jsonb_populate_recordset(null::public.fabrics, t -> 'fabrics') on conflict do nothing;
  insert into public.fabric_costs select c.* from jsonb_populate_recordset(null::public.fabric_costs, t -> 'fabric_costs') c
    where exists (select 1 from public.fabrics f where f.id = c.fabric_id) on conflict do nothing;
  insert into public.entries select e.* from jsonb_populate_recordset(null::public.entries, t -> 'entries') e
    where exists (select 1 from public.profiles p where p.id = e."by") and exists (select 1 from public.fabrics f where f.id = e.fabric_id) on conflict do nothing;
  insert into public.orders select o.* from jsonb_populate_recordset(null::public.orders, t -> 'orders') o
    where exists (select 1 from public.fabrics f where f.id = o.fabric_id) on conflict do nothing;
  insert into public.fabric_requests select r.* from jsonb_populate_recordset(null::public.fabric_requests, t -> 'fabric_requests') r
    where exists (select 1 from public.profiles p where p.id = r."by") and (r.fabric_id is null or exists (select 1 from public.fabrics f where f.id = r.fabric_id)) on conflict do nothing;
  insert into public.sales select s.* from jsonb_populate_recordset(jsonb_populate_record(null::public.sales, '{"kind": "sale"}'), t -> 'sales') s
    where exists (select 1 from public.profiles p where p.id = s."by") on conflict do nothing;
  insert into public.exhibitions select * from jsonb_populate_recordset(null::public.exhibitions, t -> 'exhibitions') on conflict do nothing;
  insert into public.exhibition_tasks select k.* from jsonb_populate_recordset(null::public.exhibition_tasks, t -> 'exhibition_tasks') k
    where exists (select 1 from public.exhibitions x where x.id = k.exhibition_id) and (k."by" is null or exists (select 1 from public.profiles p where p.id = k."by")) on conflict do nothing;
  insert into public.clients select * from jsonb_populate_recordset(null::public.clients, t -> 'clients') on conflict do nothing;
  insert into public.client_receipts select r.* from jsonb_populate_recordset(null::public.client_receipts, t -> 'client_receipts') r
    where (r."by" is null or exists (select 1 from public.profiles p where p.id = r."by"))
      and (r.sale_id is null or exists (select 1 from public.sales s where s.id = r.sale_id)) on conflict do nothing;
  perform setval('public.client_receipt_seq', greatest(
    (select last_value from public.client_receipt_seq), (select coalesce(max(number), 1000) from public.client_receipts)));
  -- New fabrics must not be given a barcode that a restored fabric already has.
  perform setval('public.fabric_barcode_seq', greatest(
    (select last_value from public.fabric_barcode_seq),
    (select coalesce(max(substr(barcode, 3, 10)::bigint), 1) from public.fabrics where barcode ~ '^2[12]')));
end
$restore$;
