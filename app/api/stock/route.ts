import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function GET(req: Request) {
  try {
    const {data,error} = await apiClient(req).from('retail_movements').select('id,sku,delta,reason,createdAt:created_at').order('created_at',{ascending:false}).limit(2000);
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
export async function POST(req: Request) {
  try {
    const client = apiClient(req);
    const input = z.object({sku:z.string().max(80),delta:z.number().int().min(-100000).max(100000).refine(value=>value!==0),reason:z.string().trim().min(1).max(160)}).parse(await body(req));
    const {data,error} = await client.rpc('retail_adjust_stock',{target_sku:input.sku,quantity_delta:input.delta,reason_text:input.reason});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
