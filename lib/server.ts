import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
export class HttpError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}
export function apiClient(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new HttpError('The shared store database is not configured.',503);
  const authorization = req.headers.get('Authorization');
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:authorization ? {Authorization:authorization} : {}}});
}
export async function body(req: Request) {
  try { return await req.json(); } catch { throw new HttpError('Enter a valid request.',400); }
}
export function fail(error: unknown) {
  if (error instanceof HttpError) return NextResponse.json({error:error.message},{status:error.status});
  if (error instanceof ZodError) return NextResponse.json({error:error.issues[0]?.message ?? 'Check the request.'},{status:400});
  console.error('ManiKunj API error', error);
  return NextResponse.json({error:'The request could not be completed.'},{status:500});
}
export function rpcError(error: {code?:string;message:string}) {
  if (error.code === '42501' || error.code === 'PGRST301') throw new HttpError('Sign in with permission to perform this action.',403);
  if (error.code === '40001') throw new HttpError('The catalog changed. Load the latest version.',409);
  if (error.code === 'P0001' || error.code === '22023') throw new HttpError(error.message,409);
  throw error;
}
