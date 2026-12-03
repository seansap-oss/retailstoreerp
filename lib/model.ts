import { z } from 'zod';
import { categoryTrail, categoryVisible } from './categories';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const label = z.string().trim().min(1).max(160);
const image = z.string().max(2_800_000).refine(value => /^\/(?!\/)[^\\\s]+$/.test(value) || /^https:\/\/[^\s]{1,1380}$/.test(value) || /^data:image\/(?:jpeg|png|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(value), 'Use an uploaded image or an HTTPS image URL.');
const money = z.number().int().min(0).max(100_000_000);
export const photoSchema = z.object({ src: image, label });
const departmentList = z.array(z.enum(['women','men','kids','baby'])).max(4).optional();
export const categorySchema = z.object({ id, name: label, description: z.string().max(500), active: z.boolean(), parentId: id.optional(), departments: departmentList });
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Enter a six-digit hex color.');
export const brandSchema = z.object({
  id, name: label, logo: image.or(z.literal('')), active: z.boolean(),
  featured: z.boolean().optional(), color: hexColor.optional(), logoBackground: hexColor.optional(), directory: z.boolean().optional(),
});
export const itemSchema = z.object({
  id, title: label, brand: id, category: id, color: label, fit: label, material: label, care: label,
  description: z.string().max(1200), condition: z.enum(['New', 'Second Edit']), price: money,
  gst: z.number().int().min(0).max(100), active: z.boolean(),
  departments: departmentList, sample: z.boolean().optional(),
  photos: z.array(photoSchema).max(12),
  variants: z.array(z.object({ sku: id, size: label, stock: z.number().int().min(0), reorder: z.number().int().min(0), barcode: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,80}$/).or(z.literal('')).optional() })).min(1).max(100),
});
export const slideSchema = z.object({ id, eyebrow: label, title: label, subtitle: label, primary: image,
  secondary: image.or(z.literal('')), media: z.enum(['image','video']), category: id.or(z.literal('')), active: z.boolean(),
  motionVideo: z.string().max(1500).refine(value => !value || /^(?:\/(?!\/)|https:\/\/)[^\\\s]+$/.test(value), 'Use an uploaded MP4 or an HTTPS video URL.').optional(),
  startsAt: z.string().max(40), endsAt: z.string().max(40) });
export const tickerSchema = z.object({ id, text: label, active: z.boolean(), sample: z.boolean().optional(), color: hexColor.optional() });
export const couponSchema = z.object({ id, code: label, type: z.enum(['percentage','fixed']), value: money, active: z.boolean(), expires: z.string().max(40), membersEarly: z.boolean().optional() });
const httpsLink = z.string().max(1500).refine(value => value === '' || /^https:\/\/[^\s]+$/.test(value), 'Enter an HTTPS link.');
export const branchSchema = z.object({ id, name: label, address: z.string().max(400), hours: z.string().max(120), mapUrl: httpsLink });
const optionalDate = z.string().max(40).refine(value => !value || Number.isFinite(Date.parse(value)), 'Enter a valid date.');
export const clubSchema = z.object({ enabled: z.boolean(), minimum: money, percent: z.number().int().min(1).max(100), earlyAccess: optionalDate, publicAccess: optionalDate })
  .refine(club => !club.earlyAccess || !club.publicAccess || Date.parse(club.earlyAccess)<Date.parse(club.publicAccess), 'Member access must start before public access.');
export const catalogSchema = z.object({
  items: z.array(itemSchema).max(2500), brands: z.array(brandSchema).max(500), categories: z.array(categorySchema).max(1500),
  slides: z.array(slideSchema).max(100), tickers: z.array(tickerSchema).max(100), coupons: z.array(couponSchema).max(250),
  tickerBackground: hexColor.optional(), tickerSpeed: z.number().int().min(12).max(55).optional(),
  showStock: z.boolean().optional(), club: clubSchema.optional(),
  footer: z.object({ address: label, email: z.string().max(160), phone: z.string().max(40), notice: z.string().max(500),
    branches: z.array(branchSchema).max(30).optional(),
    socials: z.object({ instagram: httpsLink, facebook: httpsLink, youtube: httpsLink }).optional(),
  }),
}).superRefine((catalog, ctx) => {
  const lists = [catalog.items, catalog.brands, catalog.categories, catalog.slides, catalog.tickers, catalog.coupons];
  const sku = catalog.items.flatMap(item => item.variants.map(variant => variant.sku));
  if (lists.some(list => new Set(list.map(entry => entry.id)).size !== list.length) || new Set(sku).size !== sku.length) {
    ctx.addIssue({ code: 'custom', message: 'IDs and SKUs must be unique.' });
  }
  const stockCodes=new Map<string,string>();
  for(const variant of catalog.items.flatMap(item=>item.variants)) {
    for(const code of [variant.sku,variant.barcode].filter(Boolean)) {
      const key=code!.toLowerCase();
      if(stockCodes.has(key)&&stockCodes.get(key)!==variant.sku) {
        ctx.addIssue({code:'custom',path:['items'],message:'SKUs and barcodes cannot identify more than one size.'});
        break;
      }
      stockCodes.set(key,variant.sku);
    }
  }
  if (catalog.items.some(item => !catalog.brands.some(brand => brand.id === item.brand) || !catalog.categories.some(category => category.id === item.category))) {
    ctx.addIssue({ code: 'custom', message: 'Each item needs an existing brand and category.' });
  }
  if (catalog.categories.some(category => !categoryTrail(catalog.categories, category.id).length)) {
    ctx.addIssue({ code: 'custom', path: ['categories'], message: 'Each category must have a valid parent and cannot contain itself.' });
  }
  if (catalog.coupons.some(coupon => coupon.type === 'percentage' && coupon.value > 100)) {
    ctx.addIssue({ code: 'custom', message: 'Percentage discounts cannot exceed 100%.' });
  }
  if (catalog.coupons.some(coupon => coupon.active && coupon.membersEarly) && (!catalog.club?.earlyAccess || !catalog.club.publicAccess)) {
    ctx.addIssue({ code: 'custom', message: 'Set both Discount Club dates before publishing a coupon with early access.' });
  }
  if (catalog.items.some(item => item.active && item.photos.length === 0)) {
    ctx.addIssue({ code: 'custom', message: 'Visible items require at least one photo.' });
  }
});
export const lineSchema = z.object({ sku: id, quantity: z.number().int().min(1).max(100) });
export const paymentMethods = ['Cash','UPI','Card','Other'] as const;
export const saleSchema = z.object({
  id: z.uuid(), lines: z.array(lineSchema).min(1).max(100), channel: z.enum(['POS', 'Online']),
  customer: z.string().trim().max(160), email: z.email().or(z.literal('')), address: z.string().trim().max(650),
  coupon: z.string().trim().max(40), interstate: z.boolean(), useReward: z.boolean().optional(),
  branchId: id.optional(), register: label.optional(), paymentMethod: z.enum(paymentMethods).optional(),
  recordedAt: z.iso.datetime().optional(), cashReceived: money.optional(), expectedTotal: money.optional(),
}).superRefine((sale, context) => {
  if (sale.channel === 'Online' && (!sale.customer || !sale.email || !sale.address)) {
    context.addIssue({ code: 'custom', message: 'Enter your name, email, and delivery address.' });
  }
  if (new Set(sale.lines.map(line => line.sku)).size !== sale.lines.length) {
    context.addIssue({ code: 'custom', message: 'Combine repeated items in the bag.' });
  }
});
export const leadSchema = z.object({ name: label, email: z.email(), phone: z.string().regex(/^[+\d ()-]{7,25}$/), consent: z.literal(true) });
export const workSchema = z.object({
  id: z.uuid(), kind: z.enum(['Procurement','Consignment','Staff','Calendar','Message']),
  title: label, notes: z.string().max(1200), owner: z.string().max(160), due: z.string().max(40),
  status: z.enum(['Open','Reviewed','Approved','Completed']),
});
export type Catalog = z.infer<typeof catalogSchema>;
export type Item = z.infer<typeof itemSchema>;
export type SaleInput = z.infer<typeof saleSchema>;
export type Lead = z.infer<typeof leadSchema>;
export type ClubStatus = { member: boolean; available: number; percent: number | null };
export type Work = z.infer<typeof workSchema>;
export type Sale = SaleInput & { createdAt: string; subtotal: number; discount: number; gst: number; total: number; state: 'Synced' | 'Pending' | 'Needs review'; error?: string; paid?: boolean; clubEarned?: boolean; clubRedeemed?: boolean };
export const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { currency: 'INR', style: 'currency', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

export function quote(catalog: Catalog, lines: SaleInput['lines'], code = '', now = new Date(), member = false) {
  const entries = lines.map(line => {
    const item = catalog.items.find(entry => entry.variants.some(variant => variant.sku === line.sku));
    const variant = item?.variants.find(entry => entry.sku === line.sku);
    if (!item?.active || item.sample || !variant || !categoryVisible(catalog.categories, item.category)
      || !catalog.brands.some(brand => brand.id === item.brand && brand.active)) throw new Error('An item is no longer available.');
    const amount = item.price * line.quantity;
    return { ...line, item, variant, amount };
  });
  const subtotal = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const coupon = code.trim() ? catalog.coupons.find(candidate => candidate.code.toLowerCase() === code.trim().toLowerCase()
    && candidate.active && (!candidate.expires || new Date(candidate.expires) > now)) : undefined;
  if (code.trim() && !coupon) throw new Error('This coupon is invalid or expired.');
  if (coupon?.membersEarly) {
    const club = catalog.club;
    const early = Date.parse(club?.earlyAccess ?? '');
    const publicAt = Date.parse(club?.publicAccess ?? '');
    if (!Number.isFinite(publicAt) || (+now < publicAt && (!club?.enabled || !member || !Number.isFinite(early) || +now < early))) {
      throw new Error('This offer is not open to your account yet.');
    }
  }
  const discount = Math.min(subtotal, coupon ? coupon.type === 'percentage' ? Math.round(subtotal * coupon.value / 100) : coupon.value : 0);
  let remainingDiscount = discount;
  let remainingAmount = subtotal;
  const gst = entries.reduce((sum, entry) => {
    const share = remainingAmount ? Math.round(remainingDiscount * entry.amount / remainingAmount) : 0;
    remainingDiscount -= share;
    remainingAmount -= entry.amount;
    return sum + Math.round((entry.amount - share) * entry.item.gst / (100 + entry.item.gst));
  }, 0);
  return { entries, subtotal, discount, gst, total: subtotal - discount };
}

export function applySale(catalog: Catalog, sale: SaleInput, member = false) {
  const result = quote(catalog, sale.lines, sale.coupon, new Date(), member);
  for (const { variant, quantity } of result.entries) {
    if (variant.stock < quantity) throw new Error(`Only ${variant.stock} available for ${variant.sku}.`);
  }
  const updated = structuredClone(catalog);
  for (const { sku, quantity } of result.entries) {
    const variant = updated.items.flatMap(item => item.variants).find(entry => entry.sku === sku);
    if (variant) variant.stock -= quantity;
  }
  const { subtotal, discount, gst, total } = result;
  return { catalog: updated, sale: { ...sale, subtotal, discount, gst, total, createdAt: new Date().toISOString(), state: 'Synced' } satisfies Sale };
}
