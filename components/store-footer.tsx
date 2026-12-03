'use client';

import { ArrowUpRight, Map, Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Catalog } from '@/lib/model';
import { defaultClub, emptySocials, mapDirections, storeBranches } from '@/lib/store-settings';
import { rupees } from '@/lib/model';

export default function StoreFooter({catalog, onStudio, onClub, onShop, onBrands, onSecondEdit}: {
  catalog: Catalog; onStudio: () => void; onClub: () => void; onShop: () => void; onBrands: () => void; onSecondEdit: () => void;
}) {
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function cancelHold() { clearTimeout(hold.current); hold.current = undefined; }
  function beginHold() {
    if (!hold.current) hold.current = setTimeout(() => { cancelHold(); onStudio(); }, 5000);
  }
  useEffect(() => () => clearTimeout(hold.current), []);
  const { footer } = catalog;
  const club = catalog.club ?? defaultClub;
  const socials = footer.socials ?? emptySocials;
  const locations = footer.branches ?? storeBranches;
  return <>
    {club.enabled && <aside className="club-strip">
      <div><h2>Discount Club</h2><p>Spend {rupees(club.minimum)} and earn {club.percent}% off your next purchase.</p></div>
      <button className="button dark" onClick={onClub}>Join the club <ArrowUpRight size={16}/></button>
    </aside>}
    <footer className="site-footer">
      <div className="footer-locations">
        <a className="wordmark" href="#top">ManiKunj</a><p>Visit us in {footer.address}</p>
        <div className="location-list">{locations.map(location => <article key={location.id}>
          <a className="map-tile" href={location.mapUrl || mapDirections(location.address || location.name)} target="_blank" rel="noreferrer" aria-label={`Google Maps directions to ${location.name}`}><Map size={22}/></a>
          <div><h3>{location.name}</h3>{location.address && <p>{location.address}</p>}{location.hours && <p>{location.hours}</p>}</div>
          <a className="directions" href={location.mapUrl || mapDirections(location.address || location.name)} target="_blank" rel="noreferrer">Directions <ArrowUpRight size={14}/></a>
        </article>)}</div>
        <div className="socials" aria-label="Social links">
          {(['instagram','facebook','youtube'] as const).map(service => {
            const label = {instagram:'Instagram',facebook:'Facebook',youtube:'YouTube'}[service];
            return socials[service] ? <a key={service} href={socials[service]} target="_blank" rel="noreferrer" aria-label={label}><img src={`/media/social/${service}.png`} alt=""/></a> : null;
          })}
        </div>
      </div>
      <nav aria-label="Shop footer"><h3>Shop</h3><button onClick={onShop}>Shop the edit</button><button onClick={onBrands}>All brands</button><button onClick={onSecondEdit}>Second Edit</button>{club.enabled && <button onClick={onClub}>Discount Club</button>}</nav>
      <nav aria-label="Store help"><h3>Store</h3><a href="/erp">Retail operations</a>
        {footer.email && <a href={`mailto:${footer.email}`}>{footer.email}</a>}
        {footer.phone && <a href={`tel:${footer.phone}`}>{footer.phone}</a>}
      </nav>
      <div className="footer-copyright"><button className="copyright-hold" type="button" aria-label="Hold settings for five seconds to open Studio"
        onPointerDown={event=>{ if(event.button===0) beginHold(); }} onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
        onContextMenu={event=>event.preventDefault()} onKeyDown={event=>{ if(event.key===' ' || event.key==='Enter'){event.preventDefault();beginHold();} }}
        onKeyUp={cancelHold} onBlur={cancelHold}><Settings size={17}/></button> © ManiKunj</div>
    </footer>
  </>;
}
