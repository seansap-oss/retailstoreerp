import { readFileSync } from 'node:fs';
import { campaignFilm, defaultTickerSpeed, exampleBrand, exampleItems, existingItemCategories, initialCategories } from '../lib/category-seed';

const literal = (value: unknown) => "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const start = schema.indexOf('create or replace function manikunj_private.category_available');
const finish = schema.indexOf('create or replace function public.retail_quote', start);
if (start < 0 || finish < 0) throw new Error('Missing category and quote SQL.');

process.stdout.write(`-- Expand the catalog while preserving inventory, prices, and saved content.
${schema.slice(start, finish).trim()}

with incoming as (
  select ${literal(initialCategories)} as categories, ${literal(exampleBrand)} as example_brand,
    ${literal(exampleItems)} as examples, ${literal(existingItemCategories)} as assignments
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
        then jsonb_build_object('motionVideo',${literal(campaignFilm)}) || slide.entry else slide.entry end order by slide.position)
      from jsonb_array_elements(value->'slides') with ordinality slide(entry,position)
    ), '[]'::jsonb),
    'tickerSpeed', coalesce(value->'tickerSpeed',${literal(defaultTickerSpeed)})
  ) as patch
  from locked_catalog cross join incoming
)
update public.retail_catalog catalog
set value=catalog.value || merged.patch, revision=catalog.revision+1
from merged where catalog.id=merged.id and catalog.value is distinct from (catalog.value || merged.patch);
`);
