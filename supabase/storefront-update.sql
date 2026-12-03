-- Initial settings for the approved storefront revision.
-- Preserve catalog items, custom announcements and saved store settings.
with incoming as (
  select '[{"id":"demo-christmas-new-year","text":"🎄 Christmas edit · 10% off selected styles","color":"#8A1427","active":true,"sample":true},{"id":"demo-new-year-fit","text":"✨ New year, new fit","color":"#39216A","active":true,"sample":true},{"id":"demo-hot-item","text":"🔥 Hot pick · Levi’s Denim Trucker","color":"#771B12","active":true,"sample":true},{"id":"demo-louis-philippe","text":"👔 Louis Philippe · 20% off select styles","color":"#122B62","active":true,"sample":true},{"id":"demo-suitcase","text":"🧳 Spend over ₹5,000 and get a suitcase","color":"#164329","active":true,"sample":true},{"id":"demo-sneakers","text":"👟 Sneaker spotlight · Step into the edit","color":"#303037","active":true,"sample":true},{"id":"demo-denim","text":"💙 Denim picks · Find your fit","color":"#142B57","active":true,"sample":true},{"id":"demo-club","text":"🎁 Discount Club · 5% off your next shop after ₹5,000","color":"#262227","active":true,"sample":true},{"id":"demo-early-access","text":"⏰ Club preview · Christmas offers a day early","color":"#5B226E","active":true,"sample":true},{"id":"demo-second-edit","text":"♻️ Second Edit · Give great fits another life","color":"#11472E","active":true,"sample":true}]'::jsonb as tickers, '[{"id":"main-branch","name":"Khoyathong-Thangmieband","address":"Khoyathong-Thangmieband, Imphal, Manipur","hours":"9:00 AM – 7:00 PM","mapUrl":"https://www.google.com/maps/dir/?api=1&destination=Khoyathong-Thangmieband%2C%20Imphal%2C%20Manipur"},{"id":"thangal-bazar","name":"Thangal Bazar","address":"Thangal Bazar, Imphal, Manipur","hours":"9:00 AM – 7:00 PM","mapUrl":"https://www.google.com/maps/dir/?api=1&destination=Thangal%20Bazar%2C%20Imphal%2C%20Manipur"}]'::jsonb as branches,
    '{"instagram":"","facebook":"","youtube":""}'::jsonb as socials, '{"enabled":true,"minimum":500000,"percent":5,"earlyAccess":"2026-12-24T09:00+05:30","publicAccess":"2026-12-25T09:00+05:30"}'::jsonb as club
), locked_catalog as (
  select id,value from public.retail_catalog where id for update
), merged as (
  select locked_catalog.id, jsonb_build_object(
    'tickers', coalesce((
      select jsonb_agg(
        case when candidate.entry is null then old_ticker.entry
          else candidate.entry || old_ticker.entry end order by old_ticker.position)
      from jsonb_array_elements(value->'tickers') with ordinality old_ticker(entry,position)
      left join lateral (
        select entry from jsonb_array_elements(incoming.tickers) new_ticker(entry)
        where new_ticker.entry->>'id' = old_ticker.entry->>'id' limit 1
      ) candidate on true
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(addition.entry order by addition.position)
      from jsonb_array_elements(incoming.tickers) with ordinality addition(entry,position)
      where not exists (
        select 1 from jsonb_array_elements(value->'tickers') old_ticker(entry)
        where old_ticker.entry->>'id' = addition.entry->>'id'
      )
    ), '[]'::jsonb),
    'showStock', coalesce(value->'showStock','true'::jsonb),
    'club', coalesce(value->'club',incoming.club),
    'footer', coalesce(value->'footer','{}'::jsonb) || jsonb_build_object(
      'branches',coalesce(value->'footer'->'branches',incoming.branches),
      'socials',coalesce(value->'footer'->'socials',incoming.socials))
  ) as patch
  from locked_catalog cross join incoming
)
update public.retail_catalog catalog
set value=catalog.value || merged.patch, revision=catalog.revision+1
from merged where catalog.id=merged.id and catalog.value is distinct from (catalog.value || merged.patch);
