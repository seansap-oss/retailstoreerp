import type { Metadata, Viewport } from 'next';
import './styles.css';

export const metadata: Metadata = {
  title: { default: 'ManiKunj | Multi-brand fashion in Imphal', template: '%s | ManiKunj' },
  description: 'Find your fit at ManiKunj, a multi-brand fashion store in Imphal, Manipur.',
  appleWebApp: { capable: true, title: 'ManiKunj', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
};
export const viewport: Viewport = { themeColor: '#17171c', viewportFit: 'cover' };

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
