-- Expand the catalog while preserving inventory, prices, and saved content.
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

with incoming as (
  select '[{"id":"clothing","name":"Clothing","active":true,"description":""},{"id":"t-shirts","name":"T-Shirts","active":true,"description":"","parentId":"clothing"},{"id":"casual-tees","name":"Casual","active":true,"description":"","parentId":"t-shirts"},{"id":"graphic-tees","name":"Graphic","active":true,"description":"","parentId":"t-shirts"},{"id":"long-sleeve-tees","name":"Long sleeve","active":true,"description":"","parentId":"t-shirts"},{"id":"tank-tops","name":"Tank tops","active":true,"description":"","parentId":"t-shirts"},{"id":"shirts","name":"Shirts","active":true,"description":"","parentId":"clothing"},{"id":"casual-shirts","name":"Casual","active":true,"description":"","parentId":"shirts"},{"id":"formal-shirts","name":"Formal","active":true,"description":"","parentId":"shirts"},{"id":"flannel-shirts","name":"Flannel","active":true,"description":"","parentId":"shirts"},{"id":"blouses","name":"Blouses","active":true,"description":"","parentId":"shirts","departments":["women","kids"]},{"id":"polos","name":"Polo Shirts","active":true,"description":"","parentId":"clothing"},{"id":"pants","name":"Pants","active":true,"description":"","parentId":"clothing"},{"id":"casual-pants","name":"Casual","active":true,"description":"","parentId":"pants"},{"id":"formal-pants","name":"Formal","active":true,"description":"","parentId":"pants"},{"id":"denim","name":"Denim","active":true,"description":"","parentId":"pants"},{"id":"jeans","name":"Jeans","active":true,"description":"","parentId":"denim"},{"id":"straight-jeans","name":"Straight","active":true,"description":"","parentId":"jeans"},{"id":"slim-jeans","name":"Slim","active":true,"description":"","parentId":"jeans"},{"id":"wide-jeans","name":"Wide leg","active":true,"description":"","parentId":"jeans"},{"id":"denim-cargo","name":"Cargo pants","active":true,"description":"","parentId":"denim"},{"id":"cargo-pants","name":"Cargo pants","active":true,"description":"","parentId":"pants"},{"id":"chinos","name":"Chinos","active":true,"description":"","parentId":"pants"},{"id":"joggers","name":"Joggers","active":true,"description":"","parentId":"pants"},{"id":"leggings","name":"Leggings","active":true,"description":"","parentId":"pants"},{"id":"shorts","name":"Shorts","active":true,"description":"","parentId":"pants"},{"id":"dresses-skirts","name":"Dresses & Skirts","active":true,"description":"","parentId":"clothing","departments":["women","kids"]},{"id":"dresses","name":"Dresses","active":true,"description":"","parentId":"dresses-skirts"},{"id":"skirts","name":"Skirts","active":true,"description":"","parentId":"dresses-skirts"},{"id":"outerwear","name":"Outerwear","active":true,"description":"","parentId":"clothing"},{"id":"jackets","name":"Jackets","active":true,"description":"","parentId":"outerwear"},{"id":"denim-jackets","name":"Denim jackets","active":true,"description":"","parentId":"jackets"},{"id":"coats","name":"Coats","active":true,"description":"","parentId":"outerwear"},{"id":"blazers","name":"Blazers","active":true,"description":"","parentId":"outerwear"},{"id":"vests","name":"Vests","active":true,"description":"","parentId":"outerwear"},{"id":"sweats-fleece","name":"Sweats & Fleece","active":true,"description":"","parentId":"clothing"},{"id":"hoodies","name":"Hoodies","active":true,"description":"","parentId":"sweats-fleece"},{"id":"sweatshirts","name":"Sweatshirts","active":true,"description":"","parentId":"sweats-fleece"},{"id":"fleece","name":"Fleece","active":true,"description":"","parentId":"sweats-fleece"},{"id":"knitwear","name":"Knitwear","active":true,"description":"","parentId":"clothing"},{"id":"sweaters","name":"Sweaters","active":true,"description":"","parentId":"knitwear"},{"id":"cardigans","name":"Cardigans","active":true,"description":"","parentId":"knitwear"},{"id":"activewear","name":"Activewear","active":true,"description":"","parentId":"clothing"},{"id":"running","name":"Running","active":true,"description":"","parentId":"activewear"},{"id":"training","name":"Training","active":true,"description":"","parentId":"activewear"},{"id":"innerwear","name":"Innerwear","active":true,"description":"","parentId":"clothing"},{"id":"briefs","name":"Briefs","active":true,"description":"","parentId":"innerwear"},{"id":"boxers","name":"Boxers","active":true,"description":"","parentId":"innerwear"},{"id":"bras","name":"Bras","active":true,"description":"","parentId":"innerwear","departments":["women","kids"]},{"id":"undershirts","name":"Undershirts","active":true,"description":"","parentId":"innerwear"},{"id":"loungewear","name":"Loungewear & Sleepwear","active":true,"description":"","parentId":"clothing"},{"id":"pajamas","name":"Pajamas","active":true,"description":"","parentId":"loungewear"},{"id":"lounge-sets","name":"Lounge sets","active":true,"description":"","parentId":"loungewear"},{"id":"baby-essentials","name":"Baby Essentials","active":true,"description":"","parentId":"clothing","departments":["baby"]},{"id":"newborn","name":"Newborn","active":true,"description":"","parentId":"baby-essentials"},{"id":"toddler","name":"Toddler","active":true,"description":"","parentId":"baby-essentials"},{"id":"bodysuits","name":"Bodysuits","active":true,"description":"","parentId":"baby-essentials"},{"id":"rompers","name":"Rompers & one-pieces","active":true,"description":"","parentId":"baby-essentials"},{"id":"matching-sets","name":"Matching sets","active":true,"description":"","parentId":"baby-essentials"},{"id":"footwear","name":"Footwear","active":true,"description":""},{"id":"casual-shoes","name":"Casual","active":true,"description":"","parentId":"footwear"},{"id":"sneakers","name":"Sneakers","active":true,"description":"","parentId":"casual-shoes"},{"id":"loafers","name":"Loafers","active":true,"description":"","parentId":"casual-shoes"},{"id":"sports-shoes","name":"Sports shoes","active":true,"description":"","parentId":"footwear"},{"id":"running-shoes","name":"Running shoes","active":true,"description":"","parentId":"sports-shoes"},{"id":"training-shoes","name":"Training shoes","active":true,"description":"","parentId":"sports-shoes"},{"id":"formal-shoes","name":"Formal","active":true,"description":"","parentId":"footwear"},{"id":"sandals","name":"Sandals","active":true,"description":"","parentId":"footwear"},{"id":"sliders","name":"Slides","active":true,"description":"","parentId":"footwear"},{"id":"boots","name":"Boots","active":true,"description":"","parentId":"footwear"},{"id":"accessories","name":"Accessories","active":true,"description":""},{"id":"belts","name":"Belts","active":true,"description":"","parentId":"accessories"},{"id":"shoelaces","name":"Shoelaces","active":true,"description":"","parentId":"accessories"},{"id":"bags","name":"Bags","active":true,"description":"","parentId":"accessories"},{"id":"caps","name":"Caps & Hats","active":true,"description":"","parentId":"accessories"},{"id":"socks","name":"Socks","active":true,"description":"","parentId":"accessories"},{"id":"sunglasses","name":"Sunglasses","active":true,"description":"","parentId":"accessories"},{"id":"scarves","name":"Scarves","active":true,"description":"","parentId":"accessories"},{"id":"gloves","name":"Gloves","active":true,"description":"","parentId":"accessories"},{"id":"bibs","name":"Bibs","active":true,"description":"","parentId":"accessories","departments":["baby"]}]'::jsonb as categories, '{"id":"manikunj-edit-brand","name":"ManiKunj Edit","logo":"","active":true,"directory":false}'::jsonb as example_brand,
    '[{"id":"sample-shirt","title":"Oversized Button-Down","category":"casual-shirts","departments":["women"],"color":"White","fit":"Oversized fit","material":"Cotton-look weave","price":119900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-shirt.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-shirt-1","size":"XS","stock":0,"reorder":0},{"sku":"MK-DEMO-shirt-2","size":"S","stock":0,"reorder":0},{"sku":"MK-DEMO-shirt-3","size":"M","stock":0,"reorder":0},{"sku":"MK-DEMO-shirt-4","size":"L","stock":0,"reorder":0}]},{"id":"sample-skirt","title":"Pleated Midi Skirt","category":"skirts","departments":["women"],"color":"Beige","fit":"Midi length","material":"Pleated weave","price":149900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-skirt.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-skirt-1","size":"S","stock":0,"reorder":0},{"sku":"MK-DEMO-skirt-2","size":"M","stock":0,"reorder":0},{"sku":"MK-DEMO-skirt-3","size":"L","stock":0,"reorder":0},{"sku":"MK-DEMO-skirt-4","size":"XL","stock":0,"reorder":0}]},{"id":"sample-trousers","title":"Wide-Leg Trousers","category":"casual-pants","departments":["women"],"color":"White","fit":"Wide leg","material":"Woven fabric","price":159900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-trousers.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-trousers-1","size":"26","stock":0,"reorder":0},{"sku":"MK-DEMO-trousers-2","size":"28","stock":0,"reorder":0},{"sku":"MK-DEMO-trousers-3","size":"30","stock":0,"reorder":0},{"sku":"MK-DEMO-trousers-4","size":"32","stock":0,"reorder":0}]},{"id":"sample-cargo","title":"Utility Cargo Pants","category":"cargo-pants","departments":["men"],"color":"Brown","fit":"Relaxed fit","material":"Woven fabric","price":169900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-cargo.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-cargo-1","size":"28","stock":0,"reorder":0},{"sku":"MK-DEMO-cargo-2","size":"30","stock":0,"reorder":0},{"sku":"MK-DEMO-cargo-3","size":"32","stock":0,"reorder":0},{"sku":"MK-DEMO-cargo-4","size":"34","stock":0,"reorder":0}]},{"id":"sample-kids-tee","title":"Everyday Crew Tee","category":"casual-tees","departments":["kids"],"color":"White","fit":"Regular fit","material":"Jersey","price":59900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-kids-tee.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-kids-tee-1","size":"4–5 yr","stock":0,"reorder":0},{"sku":"MK-DEMO-kids-tee-2","size":"6–7 yr","stock":0,"reorder":0},{"sku":"MK-DEMO-kids-tee-3","size":"8–9 yr","stock":0,"reorder":0},{"sku":"MK-DEMO-kids-tee-4","size":"10–11 yr","stock":0,"reorder":0}]},{"id":"sample-baby","title":"Everyday Bodysuit","category":"bodysuits","departments":["baby"],"color":"Blue / White","fit":"Easy fit","material":"Soft knit","price":69900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-baby.jpg","label":"Styled view"},{"src":"/media/sample-baby-detail.jpg","label":"Detail"}],"variants":[{"sku":"MK-DEMO-baby-1","size":"0–3 mo","stock":0,"reorder":0},{"sku":"MK-DEMO-baby-2","size":"3–6 mo","stock":0,"reorder":0},{"sku":"MK-DEMO-baby-3","size":"6–12 mo","stock":0,"reorder":0}]},{"id":"sample-sandals","title":"Everyday Sandals","category":"sandals","departments":["women","men"],"color":"Brown","fit":"Open toe","material":"Strap upper","price":99900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-sandals.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-sandals-1","size":"UK 5","stock":0,"reorder":0},{"sku":"MK-DEMO-sandals-2","size":"UK 6","stock":0,"reorder":0},{"sku":"MK-DEMO-sandals-3","size":"UK 7","stock":0,"reorder":0},{"sku":"MK-DEMO-sandals-4","size":"UK 8","stock":0,"reorder":0}]},{"id":"sample-belt","title":"Buckle Belt","category":"belts","departments":["women","men"],"color":"Brown","fit":"Adjustable","material":"Leather-look finish","price":79900,"gst":0,"care":"See garment label","brand":"manikunj-edit-brand","active":true,"sample":true,"description":"Illustrative styling sample for the ManiKunj catalog.","condition":"New","photos":[{"src":"/media/sample-belt.jpg","label":"Styled view"}],"variants":[{"sku":"MK-DEMO-belt-1","size":"S","stock":0,"reorder":0},{"sku":"MK-DEMO-belt-2","size":"M","stock":0,"reorder":0},{"sku":"MK-DEMO-belt-3","size":"L","stock":0,"reorder":0}]}]'::jsonb as examples, '{"denim-trucker":{"previous":"clothing","next":"denim-jackets","departments":["men","women"]},"511-slim":{"previous":"denim","next":"slim-jeans","departments":["men"]},"air-force-1":{"previous":"footwear","next":"sneakers","departments":["men","women"]}}'::jsonb as assignments
), locked_catalog as (
  select id,value from public.retail_catalog where id for update
), merged as (
  select locked_catalog.id, jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(
        case when old_category.entry->>'id'='denim' and not old_category.entry ? 'parentId'
          then jsonb_build_object('parentId','pants') || old_category.entry else old_category.entry end order by old_category.position)
      from jsonb_array_elements(value->'categories') with ordinality old_category(entry,position)
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(addition.entry order by addition.position)
      from jsonb_array_elements(incoming.categories) with ordinality addition(entry,position)
      where not exists (
        select 1 from jsonb_array_elements(value->'categories') old_category(entry)
        where old_category.entry->>'id'=addition.entry->>'id'
      )
    ), '[]'::jsonb),
    'brands', (value->'brands') || case when exists (
      select 1 from jsonb_array_elements(value->'brands') old_brand(entry)
      where old_brand.entry->>'id'=incoming.example_brand->>'id'
    ) then '[]'::jsonb else jsonb_build_array(incoming.example_brand) end,
    'items', coalesce((
      select jsonb_agg(
        (case when assignment.entry is not null then jsonb_build_object('departments',assignment.entry->'departments') else '{}'::jsonb end)
        || old_item.entry
        || (case when old_item.entry->>'category'=assignment.entry->>'previous'
          then jsonb_build_object('category',assignment.entry->>'next') else '{}'::jsonb end)
        order by old_item.position)
      from jsonb_array_elements(value->'items') with ordinality old_item(entry,position)
      cross join lateral (select incoming.assignments->(old_item.entry->>'id') as entry) assignment
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(example.entry order by example.position)
      from jsonb_array_elements(incoming.examples) with ordinality example(entry,position)
      where not exists (
        select 1 from jsonb_array_elements(value->'items') old_item(entry)
        where old_item.entry->>'id'=example.entry->>'id'
      )
    ), '[]'::jsonb),
    'slides', coalesce((
      select jsonb_agg(case when slide.entry->>'id'='manikunj-edit' and not slide.entry ? 'motionVideo'
        then jsonb_build_object('motionVideo','"/media/manikunj-campaign.mp4"'::jsonb) || slide.entry else slide.entry end order by slide.position)
      from jsonb_array_elements(value->'slides') with ordinality slide(entry,position)
    ), '[]'::jsonb),
    'tickerSpeed', coalesce(value->'tickerSpeed','22'::jsonb)
  ) as patch
  from locked_catalog cross join incoming
)
update public.retail_catalog catalog
set value=catalog.value || merged.patch, revision=catalog.revision+1
from merged where catalog.id=merged.id and catalog.value is distinct from (catalog.value || merged.patch);
