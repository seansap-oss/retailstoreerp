import type { Catalog, Item } from './model';
import { sampleTickers, storeBrands } from './brand-data';
import { defaultTickerBackground } from './presentation';
import { defaultClub, emptySocials, storeBranches } from './store-settings';
import { campaignFilm, defaultTickerSpeed, exampleBrand, exampleItems, existingItemCategories, initialCategories } from './category-seed';

const photos = (...names: [string, string][]) => names.map(([file, label]) => ({ src: `/media/${file}.jpg`, label }));
const variants = (code: string, sizes: string[], counts: number[]) => sizes.map((size, index) => ({
  sku: `${code}-${size}`, size, stock: counts[index] ?? 5, reorder: 3,
}));
const items: Item[] = [
  { id: 'denim-trucker', title: 'Denim Trucker', brand: 'levis', category: 'clothing', color: 'Blue', fit: 'Regular fit',
    material: '100% cotton denim', care: 'Machine wash cold, inside out with similar colours.',
    description: 'A button-front denim layer with a spread collar and full sleeves.', condition: 'New', price: 229900, gst: 0, active: true,
    photos: photos(['j-front','Front'],['j-back','Back'],['j-side','Side'],['j-style','Styled']),
    variants: variants('LV-TRUCKER', ['XS','S','M','L','XL','XXL'], [4,7,2,5,3,2]) },
  { id: '511-slim', title: '511 Slim Jeans', brand: 'levis', category: 'denim', color: 'Blue', fit: 'Slim leg · Mid rise',
    material: '78% cotton, 20% polyester, 2% elastane', care: 'Wash inside out on a cold cycle with similar colours.',
    description: 'Stretch denim with a zip fly and a slim cut from hip to ankle.', condition: 'New', price: 180900, gst: 0, active: true,
    photos: photos(['d-front','Front'],['d-back','Back'],['d-side','Side'],['d-detail','Pocket detail']),
    variants: variants('LV-511', ['28','30','32','34','36','38'], [3,5,0,6,4,1]) },
  { id: 'air-force-1', title: "Air Force 1 ’07", brand: 'nike', category: 'footwear', color: 'White / White', fit: 'Low top · Runs large',
    material: 'Leather upper · Rubber outsole', care: 'Clean with a soft cloth and air-dry.',
    description: 'A low-profile sneaker with a perforated toe, padded collar and Nike Air cushioning.', condition: 'New', price: 749500, gst: 0, active: true,
    photos: photos(['n4','Angled'],['n0','Side'],['n5','Heel'],['n6','Toe detail']),
    variants: variants('NK-AF1', ['6','7','8','9','10','11','12'], [3,4,2,5,3,1,0]) },
];

export const seed: Catalog = {
  items: [...items.map(item => {
    const assignment = existingItemCategories[item.id as keyof typeof existingItemCategories];
    return { ...item, category: assignment.next, departments: assignment.departments };
  }), ...exampleItems],
  categories: initialCategories,
  brands: [...storeBrands, exampleBrand],
  slides: [
    { id: 'manikunj-edit', eyebrow: 'THE MANIKUNJ EDIT', title: 'Good finds.\nNo dress code.', subtitle: 'Fresh drops. Second finds. Fits under ₹2,000.', primary: '/media/cover.jpg', secondary: '/media/street.jpg', motionVideo: campaignFilm, category: '', media: 'image', active: true, startsAt: '', endsAt: '' },
    { id: 'denim-edit', eyebrow: 'THE DENIM EDIT', title: 'Find your cut.', subtitle: 'Classic blue, slim fits and layers you can wear on repeat.', primary: '/media/j-style.jpg', secondary: '/media/d-detail.jpg', category: 'denim', media: 'image', active: true, startsAt: '', endsAt: '' },
  ],
  tickers: [{ id: 'visit', text: 'Discover multi-brand fashion in Imphal', active: true },...sampleTickers],
  tickerBackground: defaultTickerBackground,
  tickerSpeed: defaultTickerSpeed,
  showStock: true,
  club: defaultClub,
  coupons: [],
  footer: { address: 'Imphal, Manipur', phone: '', email: '', notice: '', branches: storeBranches, socials: emptySocials },
};
