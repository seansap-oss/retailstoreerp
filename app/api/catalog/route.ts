import { NextResponse } from 'next/server';
import { z } from 'zod';
import { catalogSchema } from '@/lib/model';
import { apiClient, body, fail, rpcError } from '@/lib/server';
const schema = z.object({ value: catalogSchema, revision:z.number().int().min(0) });
export async function GET(req: Request) {
  try {
    const {data,error} = await apiClient(req).rpc('retail_catalog_read');
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
export async function PUT(req: Request) {
  try {
    const client = apiClient(req);
    const record = schema.parse(await body(req));
    const {data,error} = await client.rpc('retail_catalog_publish',{new_catalog:record.value, expected_revision:record.revision});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
