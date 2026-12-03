import type { Metadata } from 'next';
import Studio from '@/components/studio';
export const metadata: Metadata = { title: 'Studio', robots: { index: false, follow: false } };
export default function Page() { return <Studio />; }
