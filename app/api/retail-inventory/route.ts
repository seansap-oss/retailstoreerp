import { NextResponse } from 'next/server';
import { apiClient,body,fail,rpcError } from '@/lib/server';
import { mainBranch, stockBatchSchema } from '@/lib/retail-data';

export async function GET(req: Request) {
  try {
    const branch = new URL(req.url).searchParams.get('branch') || mainBranch;
    const {data,error} = await apiClient(req).rpc('retail_inventory',{branch});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}

export async function POST(req: Request) {
  try {
    const batch = stockBatchSchema.parse(await body(req));
    const {error} = await apiClient(req).rpc('retail_stock_batch',{batch});
    if (error) rpcError(error);
    return NextResponse.json({ok:true});
  } catch (error) { return fail(error); }
}
