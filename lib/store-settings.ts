import type { Catalog } from './model';

export const defaultClub: NonNullable<Catalog['club']> = {
  enabled: true, minimum: 500000, percent: 5,
  earlyAccess: '2026-12-24T09:00+05:30', publicAccess: '2026-12-25T09:00+05:30',
};

export const emptySocials = { instagram: '', facebook: '', youtube: '' };

export function mapDirections(address: string) {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address);
}

function branch(id: string, name: string, area: string) {
  const address = area + ', Imphal, Manipur';
  return {id,name,address,hours:'9:00 AM – 7:00 PM',mapUrl:mapDirections(address)};
}

export const storeBranches = [
  branch('main-branch','Khoyathong-Thangmieband','Khoyathong-Thangmieband'),
  branch('thangal-bazar','Thangal Bazar','Thangal Bazar'),
];
