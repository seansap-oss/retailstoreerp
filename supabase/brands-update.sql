-- Add the brand directory and sample promotions to an existing catalog.
-- Preserve existing product records, brand edits, and announcement settings.
with incoming as (
  select '[{"id":"levis","name":"Levi''s","color":"#C8102E","active":true,"logo":"/media/levis.png","featured":true},{"id":"nike","name":"Nike","color":"#161616","active":true,"logo":"/media/nike.png","featured":true},{"id":"crocs","name":"Crocs","color":"#366C17","active":true,"logo":"/media/brands/crocs.png","featured":true},{"id":"louis-philippe","name":"Louis Philippe","color":"#17171C","active":true,"logo":"/media/brands/louis-philippe.png","featured":true},{"id":"allen-solly","name":"Allen Solly","color":"#071C6E","active":true,"logo":"/media/brands/allen-solly.png","featured":true},{"id":"adidas","name":"Adidas","color":"#161616","active":true,"logo":"/media/brands/adidas.png"},{"id":"arrow","name":"Arrow","color":"#765923","active":true,"logo":"/media/brands/arrow.png"},{"id":"blackberrys","name":"Blackberrys","color":"#544129","active":true,"logo":"/media/brands/blackberrys.png"},{"id":"calvin-klein","name":"Calvin Klein","color":"#171717","active":true,"logo":"/media/brands/calvin-klein.png"},{"id":"campus","name":"Campus","color":"#AA2931","active":true,"logo":"/media/brands/campus.png"},{"id":"clarks","name":"Clarks","color":"#202020","active":true,"logo":"/media/brands/clarks.png"},{"id":"colorplus","name":"ColorPlus","color":"#1B4F36","active":true,"logo":"/media/brands/colorplus.png"},{"id":"dollar","name":"Dollar","color":"#8D1F2B","active":true,"logo":"/media/brands/dollar.png","logoBackground":"#941B2F"},{"id":"enamor","name":"Enamor (Women)","color":"#A80062","active":true,"logo":"/media/brands/enamor.png"},{"id":"hm","name":"H&M","color":"#C9002B","active":true,"logo":"/media/brands/hm.png"},{"id":"hrx","name":"HRX","color":"#AE1F25","active":true,"logo":"/media/brands/hrx.png"},{"id":"hush-puppies","name":"Hush Puppies","color":"#6E482D","active":true,"logo":"/media/brands/hush-puppies.png"},{"id":"jack-jones","name":"Jack & Jones","color":"#171717","active":true,"logo":"/media/brands/jack-jones.png"},{"id":"jockey","name":"Jockey","color":"#171717","active":true,"logo":"/media/brands/jockey.png"},{"id":"levis-innerwear","name":"Levi''s Innerwear","color":"#C8102E","active":true,"logo":"/media/levis.png"},{"id":"lux-cozi","name":"Lux Cozi","color":"#252567","active":true,"logo":"/media/brands/lux-cozi.png"},{"id":"park-avenue","name":"Park Avenue","color":"#171717","active":true,"logo":"/media/brands/park-avenue.png"},{"id":"pepe-jeans","name":"Pepe Jeans","color":"#242424","active":true,"logo":"/media/brands/pepe-jeans.png"},{"id":"peter-england","name":"Peter England","color":"#16334D","active":true,"logo":"/media/brands/peter-england.png"},{"id":"puma","name":"Puma","color":"#171717","active":true,"logo":"/media/brands/puma.png"},{"id":"raymond","name":"Raymond","color":"#AF1E2D","active":true,"logo":"/media/brands/raymond.png"},{"id":"red-tape","name":"Red Tape","color":"#B31D2B","active":true,"logo":"/media/brands/red-tape.png"},{"id":"reebok","name":"Reebok","color":"#BA142A","active":true,"logo":"/media/brands/reebok.png"},{"id":"roadster","name":"Roadster","color":"#4B3A2C","active":true,"logo":"/media/brands/roadster.png"},{"id":"rupa","name":"Rupa","color":"#BD1729","active":true,"logo":"/media/brands/rupa.png"},{"id":"skechers","name":"Skechers","color":"#15528C","active":true,"logo":"/media/brands/skechers.png"},{"id":"sparx","name":"Sparx","color":"#A1300D","active":true,"logo":"/media/brands/sparx.png"},{"id":"tommy-hilfiger","name":"Tommy Hilfiger","color":"#182B4A","active":true,"logo":"/media/brands/tommy-hilfiger.png"},{"id":"us-polo-innerwear","name":"U.S. Polo Assn. Innerwear","color":"#23365C","active":true,"logo":"/media/brands/us-polo-innerwear.png"},{"id":"van-heusen","name":"Van Heusen","color":"#84552F","active":true,"logo":"/media/brands/van-heusen.png"},{"id":"van-heusen-innerwear","name":"Van Heusen Innerwear","color":"#84552F","active":true,"logo":"/media/brands/van-heusen.png"},{"id":"woodland","name":"Woodland","color":"#0F502E","active":true,"logo":"/media/brands/woodland.png"},{"id":"zara","name":"Zara","color":"#191919","active":true,"logo":"/media/brands/zara.png"},{"id":"zivame","name":"Zivame (Women)","color":"#AA325A","active":true,"logo":"/media/brands/zivame.png"}]'::jsonb as brands, '[{"id":"demo-christmas-new-year","text":"🎄 Christmas to New Year • 10% off selected styles","active":true,"sample":true},{"id":"demo-new-year-fit","text":"✨ New year, new fit • Discover the festive edit","active":true,"sample":true},{"id":"demo-hot-item","text":"🔥 Hot item • Levi’s Denim Trucker","active":true,"sample":true},{"id":"demo-louis-philippe","text":"👔 Louis Philippe • 20% off selected styles","active":true,"sample":true},{"id":"demo-suitcase","text":"🧳 Spend over ₹5,000 and get a suitcase","active":true,"sample":true}]'::jsonb as tickers
), locked_catalog as (
  select id, value from public.retail_catalog where id for update
), merged as (
  select locked_catalog.id, jsonb_build_object(
    'brands', coalesce((
      select jsonb_agg(
        case when replacement.brand is null then existing.brand
          else replacement.brand || existing.brand || case
            when coalesce(existing.brand->>'logo', '') = ''
              then jsonb_build_object('logo',replacement.brand->>'logo')
            else '{}'::jsonb end end
      order by existing.position)
      from jsonb_array_elements(value->'brands') with ordinality existing(brand,position)
      left join lateral (
        select candidate as brand from jsonb_array_elements(incoming.brands) incoming_brand(candidate)
        where candidate->>'id' = existing.brand->>'id' limit 1
      ) replacement on true
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(brand order by position)
      from jsonb_array_elements(incoming.brands) with ordinality addition(brand,position)
      where not exists (
        select 1 from jsonb_array_elements(value->'brands') old_brand(entry)
        where entry->>'id'=addition.brand->>'id' or lower(entry->>'name')=lower(addition.brand->>'name')
      )
    ), '[]'::jsonb),
    'tickers', coalesce(value->'tickers','[]'::jsonb) || coalesce((
      select jsonb_agg(ticker order by position)
      from jsonb_array_elements(incoming.tickers) with ordinality addition(ticker,position)
      where not exists (
        select 1 from jsonb_array_elements(value->'tickers') old_ticker(entry)
        where entry->>'id'=addition.ticker->>'id'
      )
    ), '[]'::jsonb),
    'tickerBackground', coalesce(value->'tickerBackground','"#D9FA40"'::jsonb)
  ) as patch
  from locked_catalog cross join incoming
)
update public.retail_catalog catalog
set value=catalog.value || merged.patch, revision=catalog.revision+1
from merged
where catalog.id=merged.id and catalog.value is distinct from (catalog.value || merged.patch);
