import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Retail from '@/components/retail';
import { previewAllowed,previewCookie } from '@/lib/studio-preview';

export const metadata:Metadata={title:'Retail ERP preview',robots:{index:false,follow:false}};
export default async function Page() {
  if (!previewAllowed((await cookies()).get(previewCookie)?.value)) redirect('/admin');
  return <Retail preview/>;
}
