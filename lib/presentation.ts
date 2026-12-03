import type { Catalog } from './model';

export const defaultTickerBackground = '#D9FA40';

export function tickerColors(background?: string) {
  const color = background && /^#[0-9a-f]{6}$/i.test(background) ? background : defaultTickerBackground;
  const values = [1, 3, 5].map(index => {
    const value = Number.parseInt(color.slice(index, index + 2), 16) / 255;
    return value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const lightness = values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  return { backgroundColor: color, color: lightness > 0.179 ? '#000000' : '#ffffff' };
}

export function orderedBrands(brands: Catalog['brands'], recent: string[] = []) {
  const alphabetical = brands.filter(brand => brand.active && brand.directory !== false).sort((a, b) =>
    a.name.localeCompare(b.name, 'en-IN', { sensitivity: 'base' }));
  const byId = new Map(alphabetical.map(brand => [brand.id, brand]));
  const pinned = brands.filter(brand => brand.active && brand.featured).map(brand => brand.id);
  const featured = [...new Set([...recent,...pinned])].flatMap(id => {
    const brand = byId.get(id);
    return brand ? [brand] : [];
  }).slice(0,5);
  return { alphabetical, featured, rail: [...featured, ...alphabetical.filter(brand => !featured.some(pick => pick.id === brand.id))] };
}
