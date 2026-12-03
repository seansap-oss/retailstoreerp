import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Studio from '@/components/studio';
import { StudioPreviewForm } from '@/components/common';
import { previewAllowed, previewCookie } from '@/lib/studio-preview';
export const metadata: Metadata = { title: 'Studio', robots: { index: false, follow: false } };
export default async function Page() {
  if (previewAllowed((await cookies()).get(previewCookie)?.value)) return <Studio preview/>;
  return <main className="workspace">
    <header className="workspace-header"><a className="wordmark" href="/">ManiKunj</a><span className="workspace-name">Studio</span></header>
    <div className="workspace-main"><section className="form-card access-card stack">
      <h1>Open Studio</h1>
      <StudioPreviewForm/>
      <a className="text-button" href="/admin/live">Live Studio sign-in</a>
    </section></div>
  </main>;
}
