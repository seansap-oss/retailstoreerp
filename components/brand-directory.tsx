'use client';

import { ArrowUpRight, Search } from 'lucide-react';
import { useState } from 'react';
import type { Catalog } from '@/lib/model';

type Brand = Catalog['brands'][number];
type Choose = (id: string) => void;

export function BrandMark({brand, showLabel = false}: {brand: Brand; showLabel?: boolean}) {
  const [failedLogo, setFailedLogo] = useState('');
  const showImage = brand.logo && brand.logo !== failedLogo;
  return <span className={`brand-mark${showImage ? '' : ' word-only'}`} style={{color:brand.color}}>
    {showImage && <span className={`brand-logo${brand.logoBackground ? ' with-backdrop' : ''}`} style={{backgroundColor:brand.logoBackground}}>
      <img src={brand.logo} alt={showLabel ? '' : brand.name} loading="lazy" decoding="async" onError={() => setFailedLogo(brand.logo)}/>
    </span>}
    {(showLabel || !showImage) && <span>{brand.name}</span>}
  </span>;
}

export function BrandDirectory({alphabetical, featured, recent = false, onChoose}: {alphabetical: Brand[]; featured: Brand[]; recent?: boolean; onChoose: Choose}) {
  const [query, setQuery] = useState('');
  const normalized = query.toLocaleLowerCase('en-IN').trim();
  const pinned = normalized ? [] : featured;
  const letters = new Map<string, Brand[]>();
  for (const brand of alphabetical) {
    if (pinned.some(entry => entry.id === brand.id) || !brand.name.toLocaleLowerCase('en-IN').includes(normalized)) continue;
    const initial = brand.name[0].toLocaleUpperCase('en-IN');
    letters.set(initial, [...(letters.get(initial) ?? []), brand]);
  }
  function tiles(brands: Brand[]) {
    return <div className="brand-list">{brands.map(brand => <button key={brand.id} onClick={() => onChoose(brand.id)}>
      <BrandMark brand={brand} showLabel/><ArrowUpRight size={15} aria-hidden="true"/>
    </button>)}</div>;
  }
  return <div className="brand-directory">
    <div className="brand-directory-search"><Search size={18}/><input aria-label="Find a brand" placeholder="Find a brand" value={query} onChange={event => setQuery(event.target.value)}/></div>
    {pinned.length > 0 && <section><h3>{recent ? 'Recent and featured brands' : 'Featured brands'}</h3>{tiles(pinned)}</section>}
    {!normalized && <nav aria-label="Brand initials" className="brand-initials">{[...letters.keys()].map(letter =>
      <button key={letter} onClick={() => document.getElementById(`brand-initial-${letter}`)?.scrollIntoView({block:'nearest'})}>{letter}</button>)}</nav>}
    {[...letters].map(([letter, brands]) => <section key={letter} id={`brand-initial-${letter}`}>
      <h3>{letter}</h3>{tiles(brands)}
    </section>)}
    {!letters.size && !pinned.length && <p>No brands match your search.</p>}
  </div>;
}
