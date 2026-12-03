import { NextResponse } from 'next/server';
import { leadSchema } from '@/lib/model';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function GET(req: Request) {
  try {
    const {data,error} = await apiClient(req).from('retail_leads').select('id,name,email,phone,consent,createdAt:created_at').order('created_at',{ascending:false}).limit(2000);
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
export async function POST(req: Request) {
  try {
    const client = apiClient(req);
    const lead = leadSchema.parse(await body(req));
    const {error} = await client.rpc('retail_lead_signup',{lead});
    if (error) rpcError(error);
    return NextResponse.json({saved:true},{status:201});
  } catch (error) { return fail(error); }
}
