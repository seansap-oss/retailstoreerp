begin;
create table if not exists public.retail_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','manager','staff','customer'))
);
create table if not exists public.retail_catalog (
  id boolean primary key default true check (id),
  value jsonb not null,
  revision bigint not null default 0
);
create table if not exists public.retail_sales (
  id uuid primary key, actor uuid references auth.users(id) on delete set null,
  payload jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.retail_movements (
  id uuid primary key default gen_random_uuid(), sku text not null, delta integer not null,
  reason text not null, created_at timestamptz not null default now()
);
create table if not exists public.retail_work (
  id uuid primary key, payload jsonb not null, created_at timestamptz not null default now()
);
create unique index if not exists retail_open_restock on public.retail_work ((payload->>'title'))
  where payload->>'kind' = 'Procurement' and payload->>'status' in ('Open','Reviewed');
create table if not exists public.retail_leads (
  id uuid primary key default gen_random_uuid(), name text not null, email text not null unique,
  phone text not null, consent boolean not null check (consent), created_at timestamptz not null default now()
);
alter table public.retail_roles enable row level security;
alter table public.retail_catalog enable row level security;
alter table public.retail_sales enable row level security;
alter table public.retail_movements enable row level security;
alter table public.retail_work enable row level security;
alter table public.retail_leads enable row level security;
revoke all on public.retail_roles,public.retail_catalog,public.retail_sales,public.retail_movements,public.retail_work,public.retail_leads from anon,authenticated;
grant select on public.retail_roles,public.retail_sales,public.retail_movements,public.retail_work,public.retail_leads to authenticated;
create policy "Read own role" on public.retail_roles for select to authenticated using (user_id = (select auth.uid()));

create schema if not exists manikunj_private;
revoke all on schema manikunj_private from public;
create table manikunj_private.admin_emails (email text primary key check (email=lower(email)));
create table manikunj_private.settings (
  id boolean primary key default true check (id),
  online_orders boolean not null default false
);
insert into manikunj_private.settings (id) values (true);

create or replace function manikunj_private.activate_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null
    and exists(select 1 from manikunj_private.admin_emails where email=lower(new.email)) then
    insert into public.retail_roles(user_id,role) values(new.id,'admin')
    on conflict(user_id) do update set role='admin';
  end if;
  return new;
end $$;
create trigger manikunj_activate_admin
after insert or update of email_confirmed_at on auth.users
for each row execute function manikunj_private.activate_admin();

create or replace function public.retail_role()
returns text language sql stable security invoker set search_path = ''
as $$ select coalesce((select role from public.retail_roles where user_id = (select auth.uid())), 'customer') $$;
revoke all on function public.retail_role() from public;
grant execute on function public.retail_role() to authenticated;

create policy "Sales for store team or account owner" on public.retail_sales for select to authenticated
using (actor = (select auth.uid()) or (select public.retail_role()) in ('admin','manager','staff'));
create policy "Stock activity for store team" on public.retail_movements for select to authenticated
using ((select public.retail_role()) in ('admin','manager','staff'));
create policy "Work for store team" on public.retail_work for select to authenticated
using ((select public.retail_role()) in ('admin','manager','staff'));
create policy "Leads for admin" on public.retail_leads for select to authenticated
using ((select public.retail_role()) = 'admin');

create or replace function public.retail_catalog_read()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare row_data public.retail_catalog; result jsonb;
begin
  select * into row_data from public.retail_catalog where id;
  if not found then raise exception 'The catalog has not been initialized.'; end if;
  result := row_data.value;
  if public.retail_role() not in ('admin','manager','staff') then
    result := pg_catalog.jsonb_set(result, '{coupons}', '[]'::jsonb);
    result := pg_catalog.jsonb_set(result, '{items}', coalesce((
      select jsonb_agg(entry order by idx) from jsonb_array_elements(result->'items') with ordinality i(entry,idx)
      where entry->>'active' = 'true'), '[]'::jsonb));
    result := pg_catalog.jsonb_set(result, '{slides}', coalesce((
      select jsonb_agg(entry order by idx) from jsonb_array_elements(result->'slides') with ordinality s(entry,idx)
      where entry->>'active' = 'true'), '[]'::jsonb));
  end if;
  return jsonb_build_object('value',result,'revision',row_data.revision);
end $$;
revoke all on function public.retail_catalog_read() from public;
grant execute on function public.retail_catalog_read() to anon,authenticated;

create or replace function public.retail_catalog_publish(new_catalog jsonb, expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare row_data public.retail_catalog; collection text;
begin
  if public.retail_role() <> 'admin' then raise exception 'Administrator access is required.' using errcode = '42501'; end if;
  foreach collection in array array['items','brands','categories','slides','tickers','coupons'] loop
    if jsonb_typeof(new_catalog->collection) is distinct from 'array' then raise exception 'Invalid catalog.'; end if;
  end loop;
  if jsonb_typeof(new_catalog->'footer') is distinct from 'object' then raise exception 'Invalid catalog footer.'; end if;
  select * into row_data from public.retail_catalog where id for update;
  if not found or row_data.revision <> expected_revision then raise exception 'The catalog changed.' using errcode = '40001'; end if;
  update public.retail_catalog set value = new_catalog, revision = revision + 1 where id returning * into row_data;
  return jsonb_build_object('value',row_data.value,'revision',row_data.revision);
end $$;
revoke all on function public.retail_catalog_publish(jsonb,bigint) from public;
grant execute on function public.retail_catalog_publish(jsonb,bigint) to authenticated;

create or replace function manikunj_private.category_available(catalog jsonb, category_id text)
returns boolean language plpgsql stable set search_path = '' as $$
declare node jsonb; seen text[] := '{}'::text[];
begin
  if category_id is null then return false; end if;
  while category_id is not null loop
    if category_id = any(seen) then return false; end if;
    seen := array_append(seen,category_id);
    select value into node from jsonb_array_elements(catalog->'categories')
      where value->>'id'=category_id limit 1;
    if not found or node->>'active' is distinct from 'true' then return false; end if;
    category_id := node->>'parentId';
  end loop;
  return true;
end $$;

create or replace function manikunj_private.quote(catalog jsonb, lines jsonb, coupon_code text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare line jsonb; item jsonb; variant jsonb; promo jsonb; unit_count integer; amount bigint;
  subtotal bigint := 0; discount bigint := 0; gst bigint := 0; remaining_amount bigint; remaining_discount bigint;
  tax_share bigint; entries jsonb := '[]'::jsonb; seen text[] := '{}'::text[];
begin
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'Add an item to the sale.'; end if;
  for line in select * from jsonb_array_elements(lines) loop
    unit_count := (line->>'quantity')::integer;
    if unit_count is null or unit_count not between 1 and 100 or line->>'sku' is null or line->>'sku' = any(seen) then raise exception 'Invalid sale quantity or SKU.'; end if;
    seen := array_append(seen,line->>'sku');
    select i.value,v.value into item,variant from jsonb_array_elements(catalog->'items') i
      cross join lateral jsonb_array_elements(i.value->'variants') v
      where i.value->>'active' = 'true' and v.value->>'sku' = line->>'sku'
        and i.value->>'sample' is distinct from 'true'
        and manikunj_private.category_available(catalog,i.value->>'category')
        and exists(select 1 from jsonb_array_elements(catalog->'brands') b where b.value->>'id'=i.value->>'brand' and b.value->>'active'='true')
      limit 1;
    if not found then raise exception 'An item is no longer available.'; end if;
    if (variant->>'stock')::integer < unit_count then raise exception 'Not enough stock for %.',line->>'sku'; end if;
    amount := (item->>'price')::bigint * unit_count;
    if amount < 0 then raise exception 'Invalid item price.'; end if;
    subtotal := subtotal + amount;
    entries := entries || jsonb_build_array(jsonb_build_object('amount',amount,'gst',(item->>'gst')::int));
  end loop;
  if length(trim(coalesce(coupon_code,''))) > 0 then
    select value into promo from jsonb_array_elements(catalog->'coupons')
      where value->>'active' = 'true' and lower(value->>'code') = lower(trim(coupon_code))
        and (nullif(value->>'expires','') is null or (value->>'expires')::timestamptz > now()) limit 1;
    if not found then raise exception 'This coupon is invalid or expired.'; end if;
    discount := least(subtotal, case when promo->>'type' = 'percentage' then round(subtotal*(promo->>'value')::numeric/100)::bigint else (promo->>'value')::bigint end);
  end if;
  remaining_amount := subtotal; remaining_discount := discount;
  for item in select * from jsonb_array_elements(entries) loop
    amount := (item->>'amount')::bigint;
    tax_share := case when remaining_amount > 0 then round(remaining_discount::numeric*amount/remaining_amount)::bigint else 0 end;
    gst := gst + round((amount-tax_share)*(item->>'gst')::numeric/(100+(item->>'gst')::integer))::bigint;
    remaining_amount := remaining_amount - amount; remaining_discount := remaining_discount - tax_share;
  end loop;
  return jsonb_build_object('subtotal',subtotal,'discount',discount,'gst',gst,'total',subtotal-discount);
end $$;
create or replace function public.retail_quote(lines jsonb, coupon_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select manikunj_private.quote(value,lines,coupon_code) from public.retail_catalog where id
$$;
revoke all on function public.retail_quote(jsonb,text) from public;
grant execute on function public.retail_quote(jsonb,text) to anon,authenticated;

create or replace function manikunj_private.stock_path(catalog jsonb, sku text)
returns text[] language sql immutable set search_path = '' as $$
  select array['items',(i.n-1)::text,'variants',(v.n-1)::text,'stock']
  from jsonb_array_elements(catalog->'items') with ordinality i(item,n)
  cross join lateral jsonb_array_elements(i.item->'variants') with ordinality v(variant,n)
  where v.variant->>'sku'=sku limit 1
$$;
create or replace function public.retail_record_sale(sale jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare catalog jsonb; previous public.retail_sales; sale_id uuid := (sale->>'id')::uuid; channel text := sale->>'channel';
  result jsonb; line jsonb; path text[]; balance integer; delta_qty integer; threshold integer;
begin
  if channel is null or channel not in ('POS','Online') or sale_id is null then raise exception 'Invalid sale.'; end if;
  if channel = 'POS' and public.retail_role() not in ('admin','manager','staff') then
    raise exception 'Retail access is required.' using errcode = '42501';
  end if;
  if channel = 'Online' and not coalesce((select online_orders from manikunj_private.settings where id),false) then
    raise exception 'Online orders are not open yet.';
  end if;
  if channel = 'Online' and (length(trim(coalesce(sale->>'customer',''))) not between 1 and 160
    or coalesce(sale->>'email','') not like '%_@_%._%'
    or length(trim(coalesce(sale->>'address',''))) not between 1 and 650) then raise exception 'Enter a valid delivery address and contact.'; end if;
  if pg_column_size(sale) > 30000 then raise exception 'Sale is too large.'; end if;
  select value into catalog from public.retail_catalog where id for update;
  if not found then raise exception 'The catalog has not been initialized.'; end if;
  select * into previous from public.retail_sales where id = sale_id;
  if found then
    if previous.actor is distinct from auth.uid() or previous.payload->>'channel' is distinct from channel then
      raise exception 'Sale identifier already used.' using errcode = '42501';
    end if;
    return previous.payload;
  end if;
  result := manikunj_private.quote(catalog,sale->'lines',sale->>'coupon');
  for line in select * from jsonb_array_elements(sale->'lines') loop
    path := manikunj_private.stock_path(catalog,line->>'sku');
    delta_qty := -(line->>'quantity')::integer;
    balance := (catalog#>>path)::integer + delta_qty;
    threshold := (catalog#>>array[path[1],path[2],path[3],path[4],'reorder'])::integer;
    catalog := jsonb_set(catalog,path,to_jsonb(balance));
    insert into public.retail_movements(sku,delta,reason) values (line->>'sku',delta_qty,channel||' sale');
    if balance <= threshold then
      insert into public.retail_work(id,payload)
      select work_id,jsonb_build_object('id',work_id,'kind','Procurement','title','Restock '||(line->>'sku'),
        'notes','Stock reached its reorder point.','owner','','due','','status','Open')
      from (select gen_random_uuid() work_id) ids on conflict do nothing;
    end if;
  end loop;
  update public.retail_catalog set value=catalog, revision=revision+1 where id;
  result := sale || result || jsonb_build_object('createdAt',now(),'state','Synced');
  insert into public.retail_sales(id,actor,payload) values(sale_id,auth.uid(),result);
  return result;
end $$;
revoke all on function public.retail_record_sale(jsonb) from public;
grant execute on function public.retail_record_sale(jsonb) to anon,authenticated;

create or replace function public.retail_adjust_stock(target_sku text, quantity_delta integer, reason_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare catalog jsonb; path text[]; balance integer;
begin
  if public.retail_role() not in ('admin','manager') then raise exception 'Manager access is required.' using errcode='42501'; end if;
  if quantity_delta = 0 or abs(quantity_delta::bigint) > 100000 or length(trim(reason_text)) not between 1 and 160 then raise exception 'Invalid stock adjustment.'; end if;
  select value into catalog from public.retail_catalog where id for update;
  path := manikunj_private.stock_path(catalog,target_sku);
  if path is null then raise exception 'SKU is not available.'; end if;
  balance := (catalog#>>path)::integer+quantity_delta;
  if balance < 0 then raise exception 'Stock cannot be negative.'; end if;
  update public.retail_catalog set value=jsonb_set(catalog,path,to_jsonb(balance)), revision=revision+1 where id;
  insert into public.retail_movements(sku,delta,reason) values(target_sku,quantity_delta,trim(reason_text));
  return jsonb_build_object('stock',balance);
end $$;
revoke all on function public.retail_adjust_stock(text,integer,text) from public;
grant execute on function public.retail_adjust_stock(text,integer,text) to authenticated;

create or replace function public.retail_lead_signup(lead jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(lead->>'consent','false') <> 'true' or length(trim(coalesce(lead->>'name',''))) not between 1 and 160
    or length(coalesce(lead->>'email','')) > 254 or coalesce(lead->>'email','') not like '%_@_%._%'
    or coalesce(lead->>'phone','') !~ '^[+0-9 ()-]{7,25}$' then raise exception 'Enter valid contact details and consent.'; end if;
  insert into public.retail_leads(name,email,phone,consent) values(trim(lead->>'name'),lower(lead->>'email'),lead->>'phone',true)
  on conflict(email) do nothing;
end $$;
revoke all on function public.retail_lead_signup(jsonb) from public;
grant execute on function public.retail_lead_signup(jsonb) to anon,authenticated;

create or replace function public.retail_save_work(entry jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller text := public.retail_role(); old jsonb; key uuid := (entry->>'id')::uuid;
begin
  if caller not in ('admin','manager','staff') then raise exception 'Retail access is required.' using errcode='42501'; end if;
  if key is null or coalesce(entry->>'kind','') not in ('Procurement','Consignment','Staff','Calendar','Message') or coalesce(entry->>'status','') not in ('Open','Reviewed','Approved','Completed')
    or length(trim(coalesce(entry->>'title',''))) not between 1 and 160 or pg_column_size(entry)>8000 then raise exception 'Invalid work record.'; end if;
  perform pg_advisory_xact_lock(hashtext(key::text));
  select payload into old from public.retail_work where id=key;
  if entry->>'status'='Reviewed' and caller='staff' then raise exception 'Manager review is required.' using errcode='42501'; end if;
  if entry->>'status'='Approved' and (caller <> 'admin' or (entry->>'kind'='Procurement' and coalesce(old->>'status','') not in ('Reviewed','Approved')))
    then raise exception 'Manager review and admin approval are required.' using errcode='42501'; end if;
  if entry->>'kind'='Procurement' and entry->>'status'='Completed' and coalesce(old->>'status','') not in ('Approved','Completed')
    then raise exception 'Approve this purchase request first.'; end if;
  insert into public.retail_work(id,payload) values(key,entry) on conflict(id) do update set payload=excluded.payload;
  return entry;
end $$;
revoke all on function public.retail_save_work(jsonb) from public;
grant execute on function public.retail_save_work(jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('retail-media','retail-media',true,15728640,array['image/jpeg','image/png','image/webp','image/avif','video/mp4'])
on conflict(id) do nothing;
create policy "Admin uploads catalog media" on storage.objects for insert to authenticated
with check (bucket_id='retail-media' and (select public.retail_role())='admin');

commit;
