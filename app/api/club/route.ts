import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiClient, body, fail, rpcError } from '@/lib/server';

export async function GET(req: Request) {
  try {
    const buyer = z.email().or(z.literal('')).parse(new URL(req.url).searchParams.get('email') ?? '');
    const {data,error} = await apiClient(req).rpc('retail_club_status',{buyer_email:buyer});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}

export async function PATCH(req: Request) {
  try {
    const input = z.object({id:z.uuid()}).parse(await body(req));
    const {data,error} = await apiClient(req).rpc('retail_confirm_payment',{order_id:input.id});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
