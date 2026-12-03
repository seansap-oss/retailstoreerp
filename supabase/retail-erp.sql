alter table public.retail_movements add column if not exists branch_id text not null default 'main-branch';
alter table public.retail_movements add column if not exists actor uuid references auth.users(id) on delete set null;
create index if not exists retail_sales_recent on public.retail_sales(created_at desc,id desc);
create index if not exists retail_movements_branch_recent on public.retail_movements(branch_id,created_at desc);

create table if not exists manikunj_private.branch_inventory (
  branch_id text not null, sku text not null, stock integer not null check (stock>=0), primary key(branch_id,sku)
);
create table if not exists manikunj_private.stock_batches (
  id uuid primary key, actor uuid not null, payload jsonb not null
);

create or replace function manikunj_private.retail_branch(catalog jsonb, branch text)
returns boolean language sql stable set search_path = '' as $$
  select branch='main-branch' or exists(select 1 from jsonb_array_elements(coalesce(catalog#>'{footer,branches}','[]'::jsonb)) b where b.value->>'id'=branch)
$$;

create or replace function public.retail_inventory(branch text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare catalog jsonb; balances jsonb; movements jsonb;
begin
  if public.retail_role() not in ('admin','manager','staff') then raise exception 'Retail access is required.' using errcode='42501'; end if;
  select value into catalog from public.retail_catalog where id;
  if branch is null or not manikunj_private.retail_branch(catalog,branch) then raise exception 'Unknown branch.'; end if;
  if branch='main-branch' then
    select jsonb_object_agg(v->>'sku',v->'stock') into balances from jsonb_array_elements(catalog->'items') i
      cross join lateral jsonb_array_elements(i->'variants') v;
  else
    select jsonb_object_agg(sku,stock) into balances from manikunj_private.branch_inventory where branch_id=branch;
  end if;
  select jsonb_agg(jsonb_build_object('id',m.id,'sku',m.sku,'delta',m.delta,'reason',m.reason,
    'createdAt',m.created_at,'actor',m.actor,'branchId',m.branch_id) order by m.created_at desc) into movements
  from (select * from public.retail_movements where branch_id=branch order by created_at desc limit 500) m;
  return jsonb_build_object('branchId',branch,'balances',coalesce(balances,'{}'::jsonb),'movements',coalesce(movements,'[]'::jsonb),'syncedAt',now());
end $$;
revoke all on function public.retail_inventory(text) from public;
grant execute on function public.retail_inventory(text) to authenticated;

create or replace function public.retail_stock_batch(batch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare catalog jsonb; branch text := batch->>'branchId'; batch_id uuid := (batch->>'id')::uuid;
  actor_id uuid := auth.uid(); existing manikunj_private.stock_batches; entry jsonb; sku_code text;
  balance integer; qty integer; expected integer; path text[]; seen text[] := '{}';
begin
  if public.retail_role() not in ('admin','manager') then raise exception 'Manager access is required.' using errcode='42501'; end if;
  if batch_id is null or jsonb_typeof(batch->'lines') is distinct from 'array' or jsonb_array_length(batch->'lines') not between 1 and 500
    or length(trim(coalesce(batch->>'reason',''))) not between 1 and 160 then raise exception 'Invalid stock batch.'; end if;
  select value into catalog from public.retail_catalog where id for update;
  select * into existing from manikunj_private.stock_batches where id=batch_id;
  if found then
    if existing.actor is distinct from actor_id or existing.payload is distinct from batch then raise exception 'Stock batch identifier already used.' using errcode='42501'; end if;
    return;
  end if;
  if branch is null or not manikunj_private.retail_branch(catalog,branch) then raise exception 'Unknown branch.'; end if;
  for entry in select value from jsonb_array_elements(batch->'lines') loop
    sku_code := entry->>'sku'; qty := (entry->>'delta')::integer; expected := (entry->>'expectedStock')::integer;
    path := manikunj_private.stock_path(catalog,sku_code);
    if qty is null or qty=0 or abs(qty::bigint)>100000 or path is null or sku_code=any(seen) then raise exception 'Invalid SKU or quantity.'; end if;
    if coalesce(catalog#>>array[path[1],path[2],'sample'],'false')='true' then raise exception 'Preview SKUs are unavailable.'; end if;
    seen := array_append(seen,sku_code);
    if branch='main-branch' then
      balance := (catalog#>>path)::integer;
      if expected is not null and balance<>expected then raise exception 'Stock changed for %. Review the workbook counts.',sku_code; end if;
      balance := balance + qty;
      if balance<0 then raise exception 'Stock cannot be negative for %.',sku_code; end if;
      catalog := jsonb_set(catalog,path,to_jsonb(balance));
    else
      select b.stock into balance from manikunj_private.branch_inventory b where b.branch_id=branch and b.sku=sku_code;
      balance := coalesce(balance,0);
      if expected is not null and balance<>expected then raise exception 'Stock changed for %. Review the workbook counts.',sku_code; end if;
      balance := balance + qty;
      if balance<0 then raise exception 'Stock cannot be negative for %.',sku_code; end if;
      insert into manikunj_private.branch_inventory(branch_id,sku,stock) values(branch,sku_code,balance)
      on conflict (branch_id,sku) do update set stock=excluded.stock;
    end if;
    insert into public.retail_movements(sku,delta,reason,branch_id,actor) values(sku_code,qty,trim(batch->>'reason'),branch,actor_id);
  end loop;
  if branch='main-branch' then update public.retail_catalog set value=catalog,revision=revision+1 where id; end if;
  insert into manikunj_private.stock_batches(id,actor,payload) values(batch_id,actor_id,batch);
end $$;
revoke all on function public.retail_stock_batch(jsonb) from public;
grant execute on function public.retail_stock_batch(jsonb) to authenticated;

create or replace function public.retail_register_quote(lines jsonb, coupon_code text, use_reward boolean, buyer_email text, branch text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare catalog jsonb; entry jsonb; path text[]; balance integer; member_email text; next_percent integer;
begin
  if public.retail_role() not in ('admin','manager','staff') then raise exception 'Retail access is required.' using errcode='42501'; end if;
  select value into catalog from public.retail_catalog where id;
  if branch is null or not manikunj_private.retail_branch(catalog,branch) then raise exception 'Unknown branch.'; end if;
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'Add items to this sale.'; end if;
  if branch<>'main-branch' then
    for entry in select value from jsonb_array_elements(lines) loop
      path:=manikunj_private.stock_path(catalog,entry->>'sku');
      if path is not null then
        select stock into balance from manikunj_private.branch_inventory b where b.branch_id=branch and b.sku=entry->>'sku';
        catalog:=jsonb_set(catalog,path,to_jsonb(coalesce(balance,0)));
      end if;
    end loop;
  end if;
  member_email:=case when trim(coalesce(buyer_email,''))='' then null else manikunj_private.club_identity(buyer_email) end;
  if use_reward then
    select percent into next_percent from manikunj_private.club_rewards where email=member_email and redeemed_sale is null order by id limit 1;
    if not found then raise exception 'No Discount Club reward is available.'; end if;
  end if;
  return manikunj_private.club_price(catalog,lines,coupon_code,member_email,next_percent);
end $$;
revoke all on function public.retail_register_quote(jsonb,text,boolean,text,text) from public;
grant execute on function public.retail_register_quote(jsonb,text,boolean,text,text) to authenticated;

create or replace function public.retail_record_sale(sale jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare catalog jsonb; previous public.retail_sales; sale_id uuid := (sale->>'id')::uuid; channel text := sale->>'channel';
  result jsonb; member_email text; reward_id bigint; reward_rate integer; awarded boolean := false;
  paid_now boolean; earn_rule jsonb; line jsonb; path text[]; balance integer; delta_qty integer; threshold integer;
  branch text := case when channel='POS' then coalesce(sale->>'branchId','main-branch') else 'main-branch' end;
  sold_at timestamptz := now();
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
      if channel <> 'POS' or previous.payload->>'channel' <> 'POS'
        or coalesce(previous.payload->>'branchId','main-branch') <> branch
        or previous.payload->'lines' is distinct from sale->'lines'
        or previous.payload->>'recordedAt' is distinct from sale->>'recordedAt'
        or previous.payload->>'paymentMethod' is distinct from sale->>'paymentMethod'
        or previous.payload->>'register' is distinct from sale->>'register'
        or previous.payload->>'total' is distinct from sale->>'expectedTotal'
        or coalesce(previous.payload->>'email','') <> '' or coalesce(previous.payload->>'coupon','') <> ''
        or previous.payload->>'useReward'='true' then
        raise exception 'Sale identifier already used.' using errcode = '42501';
      end if;
    end if;
    return previous.payload;
  end if;
  if not manikunj_private.retail_branch(catalog,branch) then raise exception 'Unknown branch.'; end if;
  if channel='POS' and sale ? 'recordedAt' then
    sold_at := (sale->>'recordedAt')::timestamptz;
    if sold_at > now()+interval '5 minutes' then raise exception 'Receipt time is ahead of the server.'; end if;
  end if;
  paid_now:=channel='POS';
  earn_rule:=catalog->'club';
  member_email:=case when channel='POS' and coalesce(trim(sale->>'email'),'')='' then null
    else manikunj_private.club_identity(case when channel='POS' then sale->>'email' else '' end) end;
  if sale->>'useReward'='true' then
    select id,percent into reward_id,reward_rate from manikunj_private.club_rewards where email=member_email and redeemed_sale is null order by id limit 1 for update;
    if not found then raise exception 'No Discount Club reward is available.'; end if;
  end if;
  if branch <> 'main-branch' then
    for line in select value from jsonb_array_elements(sale->'lines') loop
      path := manikunj_private.stock_path(catalog,line->>'sku');
      if path is not null then
        select stock into balance from manikunj_private.branch_inventory b where b.branch_id=branch and b.sku=line->>'sku';
        catalog := jsonb_set(catalog,path,to_jsonb(coalesce(balance,0)));
      end if;
    end loop;
  end if;
  result:=manikunj_private.club_price(catalog,sale->'lines',sale->>'coupon',member_email,reward_rate);
  if channel='POS' and sale ? 'expectedTotal' and (sale->>'expectedTotal')::bigint <> (result->>'total')::bigint then
    raise exception 'Receipt total changed. Review this sale before syncing.';
  end if;
  if channel='POS' and sale->>'paymentMethod'='Cash' and sale ? 'cashReceived' and (sale->>'cashReceived')::bigint < (result->>'total')::bigint then raise exception 'Cash received is below the amount due.'; end if;
  for line in select * from jsonb_array_elements(sale->'lines') loop
    path := manikunj_private.stock_path(catalog,line->>'sku');
    delta_qty := -(line->>'quantity')::integer;
    balance := (catalog#>>path)::integer + delta_qty;
    threshold := (catalog#>>array[path[1],path[2],path[3],path[4],'reorder'])::integer;
    if branch='main-branch' then catalog := jsonb_set(catalog,path,to_jsonb(balance));
    else update manikunj_private.branch_inventory b set stock=balance where b.branch_id=branch and b.sku=line->>'sku';
    end if;
    insert into public.retail_movements(sku,delta,reason,branch_id,actor,created_at) values (line->>'sku',delta_qty,channel||' sale',branch,auth.uid(),sold_at);
    if balance <= threshold and branch='main-branch' then
      insert into public.retail_work(id,payload)
      select work_id,jsonb_build_object('id',work_id,'kind','Procurement','title','Restock '||(line->>'sku'),
        'notes','Stock reached its reorder point.','owner','','due','','status','Open')
      from (select gen_random_uuid() work_id) ids on conflict do nothing;
    end if;
  end loop;
  if branch='main-branch' then update public.retail_catalog set value=catalog, revision=revision+1 where id; end if;
  result := (sale - array['clubEmail','clubEarnRule','paid','clubEarned','clubRedeemed']) || result ||
    jsonb_build_object('createdAt',sold_at,'state','Synced','paid',paid_now,'clubRedeemed',reward_id is not null,
      'clubEmail',member_email,'clubEarnRule',earn_rule);
  insert into public.retail_sales(id,actor,payload,created_at) values(sale_id,auth.uid(),result,sold_at);
  if reward_id is not null then
    update manikunj_private.club_rewards set redeemed_sale=sale_id where id=reward_id;
  end if;
  if paid_now then
    awarded:=manikunj_private.club_award(sale_id,member_email,(result->>'total')::bigint,earn_rule);
  end if;
  result:=jsonb_set(result,'{clubEarned}',to_jsonb(awarded));
  update public.retail_sales set payload=result where id=sale_id;
  return result;
end $$;
revoke all on function public.retail_record_sale(jsonb) from public;
grant execute on function public.retail_record_sale(jsonb) to anon,authenticated;
