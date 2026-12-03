import { sampleTickers, storeBrands } from '../lib/brand-data';
import { defaultTickerBackground } from '../lib/presentation';

const literal = (value: unknown) => "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";

process.stdout.write(`-- Add the brand directory and sample promotions to an existing catalog.
-- Preserve existing product records, brand edits, and announcement settings.
with incoming as (
  select ${literal(storeBrands)} as brands, ${literal(sampleTickers)} as tickers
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
    'tickerBackground', coalesce(value->'tickerBackground',${literal(defaultTickerBackground)})
  ) as patch
  from locked_catalog cross join incoming
)
update public.retail_catalog catalog
set value=catalog.value || merged.patch, revision=catalog.revision+1
from merged
where catalog.id=merged.id and catalog.value is distinct from (catalog.value || merged.patch);
`);
