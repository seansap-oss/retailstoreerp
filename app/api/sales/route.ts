import { NextResponse } from 'next/server';
import { saleSchema } from '@/lib/model';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function GET(req: Request) {
  try {
    const {data,error} = await apiClient(req).from('retail_sales').select('payload').order('created_at',{ascending:false}).limit(2000);
    if (error) rpcError(error);
    return NextResponse.json(data?.map(entry => entry.payload) ?? []);
  } catch (error) { return fail(error); }
}
export async function POST(req: Request) {
  try {
    const client = apiClient(req);
    const sale = saleSchema.parse(await body(req));
    const {data,error} = await client.rpc('retail_record_sale',{sale});
    if (error) rpcError(error);
    return NextResponse.json(data,{status:201});
  } catch (error) { return fail(error); }
}
