import { NextResponse } from 'next/server';
import { workSchema } from '@/lib/model';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function GET(req: Request) {
  try {
    const {data,error} = await apiClient(req).from('retail_work').select('payload').order('created_at',{ascending:false}).limit(2000);
    if (error) rpcError(error);
    return NextResponse.json(data?.map(entry => entry.payload) ?? []);
  } catch (error) { return fail(error); }
}
export async function PUT(req: Request) {
  try {
    const client = apiClient(req);
    const entry = workSchema.parse(await body(req));
    const {data,error} = await client.rpc('retail_save_work',{entry});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
