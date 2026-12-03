import { NextResponse } from 'next/server';
import { openPreview, previewCookie, previewSeconds } from '@/lib/studio-preview';

export async function POST(req: Request) {
  if (req.headers.get('origin') !== new URL(req.url).origin) return NextResponse.json({ error: 'Open Studio on the ManiKunj site.' }, { status: 403 });
  const input: unknown = await req.json().catch(() => null);
  const password = input && typeof input === 'object' && 'password' in input ? input.password : undefined;
  const token = typeof password === 'string' && password.length <= 128 ? openPreview(password) : undefined;
  if (!token) return NextResponse.json({ error: 'That Studio password did not match.' }, { status: 401 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(previewCookie, token, { httpOnly: true, secure: new URL(req.url).protocol === 'https:', sameSite: 'strict', maxAge: previewSeconds, path: '/' });
  return response;
}
