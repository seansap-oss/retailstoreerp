import type { Department } from './categories';
import type { Catalog, Item } from './model';

type Branch = [id: string, name: string, children?: Branch[], departments?: Department[]];
const directory: Branch[] = [
  ['clothing', 'Clothing', [
    ['t-shirts', 'T-Shirts', [['casual-tees', 'Casual'], ['graphic-tees', 'Graphic'], ['long-sleeve-tees', 'Long sleeve'], ['tank-tops', 'Tank tops']]],
    ['shirts', 'Shirts', [['casual-shirts', 'Casual'], ['formal-shirts', 'Formal'], ['flannel-shirts', 'Flannel'], ['blouses', 'Blouses', [], ['women','kids']]]],
    ['polos', 'Polo Shirts'],
    ['pants', 'Pants', [['casual-pants', 'Casual'], ['formal-pants', 'Formal'], ['denim', 'Denim', [
      ['jeans', 'Jeans', [['straight-jeans', 'Straight'], ['slim-jeans', 'Slim'], ['wide-jeans', 'Wide leg']]], ['denim-cargo', 'Cargo pants'],
    ]], ['cargo-pants', 'Cargo pants'], ['chinos', 'Chinos'], ['joggers', 'Joggers'], ['leggings', 'Leggings'], ['shorts', 'Shorts']]],
    ['dresses-skirts', 'Dresses & Skirts', [['dresses', 'Dresses'], ['skirts', 'Skirts']], ['women','kids']],
    ['outerwear', 'Outerwear', [['jackets', 'Jackets', [['denim-jackets', 'Denim jackets']]], ['coats', 'Coats'], ['blazers', 'Blazers'], ['vests', 'Vests']]],
    ['sweats-fleece', 'Sweats & Fleece', [['hoodies', 'Hoodies'], ['sweatshirts', 'Sweatshirts'], ['fleece', 'Fleece']]],
    ['knitwear', 'Knitwear', [['sweaters', 'Sweaters'], ['cardigans', 'Cardigans']]],
    ['activewear', 'Activewear', [['running', 'Running'], ['training', 'Training']]],
    ['innerwear', 'Innerwear', [['briefs', 'Briefs'], ['boxers', 'Boxers'], ['bras', 'Bras', [], ['women','kids']], ['undershirts', 'Undershirts']]],
    ['loungewear', 'Loungewear & Sleepwear', [['pajamas', 'Pajamas'], ['lounge-sets', 'Lounge sets']]],
    ['baby-essentials', 'Baby Essentials', [['newborn', 'Newborn'], ['toddler', 'Toddler'], ['bodysuits', 'Bodysuits'], ['rompers', 'Rompers & one-pieces'], ['matching-sets', 'Matching sets']], ['baby']],
  ]],
  ['footwear', 'Footwear', [['casual-shoes', 'Casual', [['sneakers', 'Sneakers'], ['loafers', 'Loafers']]], ['sports-shoes', 'Sports shoes', [['running-shoes', 'Running shoes'], ['training-shoes', 'Training shoes']]], ['formal-shoes', 'Formal'], ['sandals', 'Sandals'], ['sliders', 'Slides'], ['boots', 'Boots']]],
  ['accessories', 'Accessories', [['belts', 'Belts'], ['shoelaces', 'Shoelaces'], ['bags', 'Bags'], ['caps', 'Caps & Hats'], ['socks', 'Socks'], ['sunglasses', 'Sunglasses'], ['scarves', 'Scarves'], ['gloves', 'Gloves'], ['bibs', 'Bibs', [], ['baby']]]],
];

function flatten(branches: Branch[], parentId?: string): Catalog['categories'] {
  return branches.flatMap(([id, name, children = [], departments]) => [
    { id, name, active: true, description: '', ...(parentId && { parentId }), ...(departments && { departments }) },
    ...flatten(children, id),
  ]);
}

export const initialCategories = flatten(directory);
export const exampleBrand = { id: 'manikunj-edit-brand', name: 'ManiKunj Edit', logo: '', active: true, directory: false };
export const existingItemCategories = {
  'denim-trucker': { previous: 'clothing', next: 'denim-jackets', departments: ['men','women'] },
  '511-slim': { previous: 'denim', next: 'slim-jeans', departments: ['men'] },
  'air-force-1': { previous: 'footwear', next: 'sneakers', departments: ['men','women'] },
} satisfies Record<string, { previous: string; next: string; departments: Department[] }>;

export const campaignFilm = '/media/manikunj-campaign.mp4';
export const defaultTickerSpeed = 22;

function example(id: string, title: string, category: string, departments: Department[], color: string, fit: string,
  material: string, price: number, sizes: string[], detail?: string): Item {
  return {
    id: 'sample-' + id, title, category, departments, color, fit, material, price, gst: 0, care: 'See garment label',
    brand: exampleBrand.id, active: true, sample: true, description: 'Illustrative styling sample for the ManiKunj catalog.', condition: 'New',
    photos: [{src:`/media/sample-${id}.jpg`,label:'Styled view'}, ...(detail ? [{src:detail,label:'Detail'}] : [])],
    variants: sizes.map((size,index) => ({sku:`MK-DEMO-${id}-${index + 1}`,size,stock:0,reorder:0})),
  };
}

export const exampleItems: Item[] = [
  example('shirt','Oversized Button-Down','casual-shirts',['women'],'White','Oversized fit','Cotton-look weave',119900,['XS','S','M','L']),
  example('skirt','Pleated Midi Skirt','skirts',['women'],'Beige','Midi length','Pleated weave',149900,['S','M','L','XL']),
  example('trousers','Wide-Leg Trousers','casual-pants',['women'],'White','Wide leg','Woven fabric',159900,['26','28','30','32']),
  example('cargo','Utility Cargo Pants','cargo-pants',['men'],'Brown','Relaxed fit','Woven fabric',169900,['28','30','32','34']),
  example('kids-tee','Everyday Crew Tee','casual-tees',['kids'],'White','Regular fit','Jersey',59900,['4–5 yr','6–7 yr','8–9 yr','10–11 yr']),
  example('baby','Everyday Bodysuit','bodysuits',['baby'],'Blue / White','Easy fit','Soft knit',69900,['0–3 mo','3–6 mo','6–12 mo'],'/media/sample-baby-detail.jpg'),
  example('sandals','Everyday Sandals','sandals',['women','men'],'Brown','Open toe','Strap upper',99900,['UK 5','UK 6','UK 7','UK 8']),
  example('belt','Buckle Belt','belts',['women','men'],'Brown','Adjustable','Leather-look finish',79900,['S','M','L']),
];
