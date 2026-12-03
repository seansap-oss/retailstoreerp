import assert from 'node:assert/strict';
import test from 'node:test';
import { applySale, catalogSchema, quote, saleSchema, type SaleInput } from '../lib/model';
import { seed } from '../lib/seed';
import { receiptTransferSchema, salesPeriod, stockBatchSchema } from '../lib/retail-data';

const sale: SaleInput = { id:'a0b9c233-d60d-4872-958d-2da76f8680de', lines:[{sku:'LV-TRUCKER-M',quantity:1}],
  channel:'POS', customer:'', email:'', address:'', coupon:'', interstate:false };
test('the approved products retain four distinct images and catalog previews have photos', () => {
  assert.equal(catalogSchema.safeParse(seed).success,true);
  for (const item of seed.items) {
    if (item.sample) assert.ok(item.photos.length > 0);
    else assert.equal(new Set(item.photos.map(photo=>photo.src)).size,4);
  }
});
test('a sale updates stock without mutating the input and prevents overselling', () => {
  const catalog = structuredClone(seed);
  const first = applySale(catalog,{...sale,lines:[{sku:'LV-TRUCKER-M',quantity:2}]});
  assert.equal(catalog.items[0].variants.find(variant=>variant.size==='M')?.stock,2);
  assert.equal(first.catalog.items[0].variants.find(variant=>variant.size==='M')?.stock,0);
  assert.throws(()=>applySale(first.catalog,sale),/Only 0/);
});
test('GST is calculated on the discounted inclusive total and expired coupons fail', () => {
  const catalog = structuredClone(seed);
  catalog.items[0].price = 11200;
  catalog.items[0].gst = 12;
  catalog.coupons = [{id:'ten',code:'TEN',type:'percentage',value:10,active:true,expires:'2030-01-01'}];
  const amount = quote(catalog,sale.lines,'ten',new Date('2026-12-03'));
  assert.deepEqual([amount.subtotal,amount.discount,amount.gst,amount.total],[11200,1120,1080,10080]);
  assert.throws(()=>quote(catalog,sale.lines,'TEN',new Date('2031-01-01')),/expired/);
});
test('hidden categories stop sales and duplicate SKUs are rejected', () => {
  const catalog = structuredClone(seed);
  catalog.categories[0].active = false;
  assert.throws(()=>applySale(catalog,sale),/no longer available/);
  assert.equal(saleSchema.safeParse({...sale,lines:[...sale.lines,...sale.lines]}).success,false);
});
test('publishing rejects a category cycle and preview items cannot be sold even with stock', () => {
  const catalog = structuredClone(seed);
  catalog.categories[0].parentId = 'casual-tees';
  assert.equal(catalogSchema.safeParse(catalog).success,false);
  const preview = seed.items.find(item => item.sample)!;
  assert.throws(() => quote(seed,[{sku:preview.variants[0].sku,quantity:1}]),/no longer available/);
});

test('retail periods start at local midnight, Monday, and the first of the month',()=>{
  const now=Date.parse('2026-12-07T01:00:00+05:30');
  assert.equal(new Date(salesPeriod('Today',now).start).toISOString(),'2026-12-06T18:30:00.000Z');
  assert.equal(salesPeriod('This week',now).start,salesPeriod('Today',now).start);
  assert.equal(new Date(salesPeriod('This month',now).start).toISOString(),'2026-11-30T18:30:00.000Z');
});

test('bulk stock changes reject duplicate SKUs and register transfers reject customer contacts',()=>{
  const batch={id:sale.id,branchId:'thangal-bazar',reason:'Workbook count',recordedAt:'2026-12-07T00:00:00.000Z',lines:[{sku:'LV-TRUCKER-M',delta:2,expectedStock:1}]};
  assert.equal(stockBatchSchema.safeParse(batch).success,true);
  assert.equal(stockBatchSchema.safeParse({...batch,lines:[...batch.lines,...batch.lines]}).success,false);
  const receipt={...sale,recordedAt:batch.recordedAt};
  assert.equal(receiptTransferSchema.safeParse({format:'manikunj-register-1',receipts:[receipt]}).success,true);
  assert.equal(receiptTransferSchema.safeParse({format:'manikunj-register-1',receipts:[{...receipt,email:'example@example.com'}]}).success,false);
});
