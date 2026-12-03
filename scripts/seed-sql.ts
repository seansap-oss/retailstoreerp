import { seed } from '../lib/seed';
const value = JSON.stringify(seed).replaceAll("'", "''");
process.stdout.write(`insert into public.retail_catalog (id,value) values (true,'${value}'::jsonb) on conflict (id) do nothing;\n`);
