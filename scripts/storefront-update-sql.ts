import { sampleTickers } from '../lib/brand-data';
import { defaultClub, emptySocials, storeBranches } from '../lib/store-settings';

const literal = (value: unknown) => "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
process.stdout.write(`-- Initial settings for the approved storefront revision.
-- Preserve catalog items, custom announcements and saved store settings.
with incoming as (
  select ${literal(sampleTickers)} as tickers, ${literal(storeBranches)} as branches,
    ${literal(emptySocials)} as socials, ${literal(defaultClub)} as club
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
`);
