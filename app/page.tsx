import Store from '@/components/store';
export default function Page() {
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
    '@context': 'https://schema.org', '@type': 'ClothingStore', name: 'ManiKunj',
    address: { '@type': 'PostalAddress', addressLocality: 'Imphal', addressRegion: 'Manipur', addressCountry: 'IN' },
  }) }} /><Store /></>;
}
