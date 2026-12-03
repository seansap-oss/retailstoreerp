begin;
create table if not exists manikunj_private.club_rewards (
  id bigint generated always as identity primary key,
  email text not null,
  percent integer not null check (percent between 1 and 100),
  earned_sale uuid not null unique references public.retail_sales(id),
  redeemed_sale uuid unique references public.retail_sales(id)
);
alter table manikunj_private.club_rewards enable row level security;
create index if not exists club_available_by_email on manikunj_private.club_rewards (email,id) where redeemed_sale is null;

create or replace function manikunj_private.club_identity(pos_email text)
returns text language plpgsql stable set search_path='' as $$
declare candidate text;
begin
  if coalesce(trim(pos_email),'')<>'' then
    if public.retail_role() not in ('admin','manager','staff') then
      raise exception 'Retail access is required.' using errcode='42501';
    end if;
    candidate:=lower(trim(pos_email));
  else
    select lower(u.email) into candidate from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null;
  end if;
  if exists (select 1 from public.retail_leads l where l.email=candidate and l.consent) then return candidate; end if;
  return null;
end $$;

create or replace function manikunj_private.club_price(catalog jsonb, lines jsonb, coupon_code text, member_email text, reward_percent integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare promo jsonb; early_at timestamptz; public_at timestamptz;
begin
  if reward_percent is not null then
    if coalesce(trim(coupon_code),'')<>'' then raise exception 'Use one discount per purchase.'; end if;
    if catalog->'club'->>'enabled' is distinct from 'true' then raise exception 'Discount Club is paused.'; end if;
    return manikunj_private.quote(
      jsonb_set(catalog,'{coupons}',jsonb_build_array(jsonb_build_object('code','mk-club-reward','type','percentage','value',reward_percent,'active',true))),
      lines,'mk-club-reward'
    );
  end if;
  if coalesce(trim(coupon_code),'')<>'' then
    select value into promo from jsonb_array_elements(catalog->'coupons')
      where value->>'active'='true' and lower(value->>'code')=lower(trim(coupon_code))
        and (nullif(value->>'expires','') is null or (value->>'expires')::timestamptz > now()) limit 1;
    if promo->>'membersEarly'='true' then
      early_at:=nullif(catalog->'club'->>'earlyAccess','')::timestamptz;
      public_at:=nullif(catalog->'club'->>'publicAccess','')::timestamptz;
      if public_at is null then raise exception 'This offer is not open yet.'; end if;
      if now()<public_at and (early_at is null or now()<early_at or member_email is null or catalog->'club'->>'enabled' is distinct from 'true') then
        raise exception 'This offer is not open to your account yet.';
      end if;
    end if;
  end if;
  return manikunj_private.quote(catalog,lines,coupon_code);
end $$;

create or replace function manikunj_private.club_award(sale_id uuid, member_email text, paid_total bigint, earn_rule jsonb)
returns boolean language plpgsql set search_path='' as $$
begin
  if member_email is null or earn_rule->>'enabled' is distinct from 'true' or paid_total < (earn_rule->>'minimum')::bigint
    or not exists(select 1 from public.retail_leads where email=member_email and consent) then return false; end if;
  insert into manikunj_private.club_rewards(email,percent,earned_sale) values(member_email,(earn_rule->>'percent')::integer,sale_id)
    on conflict (earned_sale) do nothing;
  return found;
end $$;

create or replace function public.retail_club_status(buyer_email text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member_email text:=manikunj_private.club_identity(buyer_email); available integer; next_percent integer;
begin
  select count(*)::integer into available from manikunj_private.club_rewards where email=member_email and redeemed_sale is null;
  select percent into next_percent from manikunj_private.club_rewards where email=member_email and redeemed_sale is null order by id limit 1;
  return jsonb_build_object('member',member_email is not null,'available',available,'percent',next_percent);
end $$;
revoke all on function public.retail_club_status(text) from public,anon;
grant execute on function public.retail_club_status(text) to authenticated;

create or replace function public.retail_club_quote(lines jsonb, coupon_code text, use_reward boolean, buyer_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare catalog jsonb; member_email text:=manikunj_private.club_identity(buyer_email); next_percent integer;
begin
  select value into catalog from public.retail_catalog where id;
  if not found then raise exception 'The catalog has not been initialized.'; end if;
  if use_reward then
    select percent into next_percent from manikunj_private.club_rewards where email=member_email and redeemed_sale is null order by id limit 1;
    if not found then raise exception 'No Discount Club reward is available.'; end if;
  end if;
  return manikunj_private.club_price(catalog,lines,coupon_code,member_email,next_percent);
end $$;
revoke all on function public.retail_club_quote(jsonb,text,boolean,text) from public;
grant execute on function public.retail_club_quote(jsonb,text,boolean,text) to anon,authenticated;

create or replace function public.retail_quote(lines jsonb, coupon_code text)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.retail_club_quote(lines,coupon_code,false,'')
$$;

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


create or replace function public.retail_confirm_payment(order_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb; member_email text; award boolean;
begin
  if public.retail_role() not in ('admin','manager') then raise exception 'Manager access is required.' using errcode='42501'; end if;
  select payload into receipt from public.retail_sales where id=order_id for update;
  if not found or receipt->>'channel' is distinct from 'Online' then raise exception 'Online order not found.'; end if;
  if receipt->>'paid'='true' then return receipt; end if;
  member_email:=receipt->>'clubEmail';
  award:=manikunj_private.club_award(order_id,member_email,(receipt->>'total')::bigint,coalesce(receipt->'clubEarnRule','{}'::jsonb));
  receipt:=receipt || jsonb_build_object('paid',true,'clubEarned',award);
  update public.retail_sales set payload=receipt where id=order_id;
  return receipt;
end $$;
revoke all on function public.retail_confirm_payment(uuid) from public,anon;
grant execute on function public.retail_confirm_payment(uuid) to authenticated;

commit;
