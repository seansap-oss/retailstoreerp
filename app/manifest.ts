import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'ManiKunj', short_name: 'ManiKunj', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#fbfaf4', theme_color: '#17171c',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }] };
}
