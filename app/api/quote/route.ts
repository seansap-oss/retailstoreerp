import { NextResponse } from 'next/server';
import { z } from 'zod';
import { lineSchema } from '@/lib/model';
import { apiClient,body,fail,rpcError } from '@/lib/server';
export async function POST(req: Request) {
  try {
    const input = z.object({lines:z.array(lineSchema).min(1).max(100),coupon:z.string().max(40),useReward:z.boolean().default(false),email:z.email().or(z.literal('')).default(''),branch:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional()}).parse(await body(req));
    const {data,error} = await apiClient(req).rpc(input.branch?'retail_register_quote':'retail_club_quote',{lines:input.lines,coupon_code:input.coupon,use_reward:input.useReward,buyer_email:input.email,...(input.branch&&{branch:input.branch})});
    if (error) rpcError(error);
    return NextResponse.json(data);
  } catch (error) { return fail(error); }
}
