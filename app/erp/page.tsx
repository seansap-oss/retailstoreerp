import type { Metadata } from 'next';
import Retail from '@/components/retail';
export const metadata: Metadata = { title: 'Retail operations', robots: { index: false, follow: false } };
export default function Page() { return <Retail />; }
