import { z } from 'zod';
import { categoryLabel } from './categories';
import { type Catalog, type Sale, saleSchema } from './model';

export const mainBranch = 'main-branch';
export const indiaZone = 'Asia/Kolkata';
const minute = 60_000;
const offset = 330 * minute;
const day = 1440 * minute;
export type Period = 'Today' | 'This week' | 'This month';

export function salesPeriod(period: Period, now = Date.now()) {
  const local = new Date(now + offset);
  const date = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()) - offset;
  const start = period === 'Today' ? date : period === 'This week' ? date - ((local.getUTCDay()+6)%7)*day :
    Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),1) - offset;
  const interval = period === 'Today' ? 180*minute : period === 'This month' ? 5*day : day;
  const slots = period === 'Today' ? 8 : period === 'This week' ? 7 : Math.ceil((date-start+day)/interval);
  return { start, end: now, interval, slots };
}

export function branchOf(sale: Sale) { return sale.branchId ?? mainBranch; }
export function paymentOf(sale: Sale) { return sale.paymentMethod ?? (sale.channel === 'POS' ? 'Cash' : 'Unspecified'); }

export function stockRows(catalog: Catalog, values?: Record<string,number>) {
  return catalog.items.filter(item => item.active && !item.sample).flatMap(item => item.variants.map(variant => ({
    ...variant, stock: values == null ? variant.stock : values[variant.sku] ?? 0,
    title: item.title, color: item.color, category: categoryLabel(catalog.categories,item.category), price: item.price,
    brand: catalog.brands.find(entry => entry.id === item.brand)?.name ?? '',
  })));
}

const code = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const stockBatchSchema = z.object({
  id: z.uuid(), branchId: code, reason: z.string().trim().min(1).max(160),
  recordedAt: z.iso.datetime(),
  lines: z.array(z.object({sku:code,delta:z.number().int().min(-100000).max(100000).refine(n=>n!==0),expectedStock:z.number().int().min(0).optional()})).min(1).max(500),
}).refine(value => new Set(value.lines.map(line=>line.sku)).size === value.lines.length,'Each stock code can appear only once.');
export type StockBatch = z.infer<typeof stockBatchSchema>;
export type StockMovement = { id:string; sku:string; delta:number; reason:string; createdAt:string; branchId?:string; actor?:string; state?:'Pending'|'Synced'|'Needs review' };
export type StockSnapshot = { branchId:string; balances:Record<string,number>; movements:StockMovement[]; syncedAt:string };

export const receiptTransferSchema = z.object({
  format:z.literal('manikunj-register-1'),
  receipts:z.array(saleSchema).max(500),
}).refine(file => file.receipts.every(receipt=>receipt.channel==='POS' && receipt.recordedAt && !receipt.email && !receipt.coupon && !receipt.useReward),
  'A register transfer accepts POS receipts without personal or Discount Club information.');
