import { NextResponse } from 'next/server';
import { saleSchema } from '@/lib/model';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.get('scope') === 'retail') {
      const client=apiClient(req);
      const role=await client.rpc('retail_role');
      if (role.error) rpcError(role.error);
      if (!['admin','manager','staff'].includes(role.data)) return NextResponse.json({error:'Retail access is required.'},{status:403});
      const receipts=[];
      for (let start=0;;start+=1000) {
        const {data,error}=await client.from('retail_sales').select('payload').order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+999);
        if (error) rpcError(error);
        for (const entry of data??[]) {
          const {address: _address,customer: _customer,email: _email,clubEmail: _clubEmail,clubEarnRule: _rule,...receipt}=entry.payload;
          receipts.push({...receipt,address:'',customer:'',email:''});
        }
        if (!data || data.length<1000) break;
      }
      return NextResponse.json(receipts);
    }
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
