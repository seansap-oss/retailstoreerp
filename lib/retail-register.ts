'use client';

import { db, notify, request, RequestError } from './client';
import { applySale, saleSchema, type Catalog, type Sale, type SaleInput } from './model';
import { branchOf, mainBranch, stockBatchSchema, stockRows, type StockBatch, type StockSnapshot } from './retail-data';

export const demoRegister = 'meeting-preview';
type Context = { actor:string; local:boolean; catalog:Catalog };
const stockKey = (actor:string,branch:string) => actor + ':' + branch;

export async function registerHistory(ctx:Context, refresh:boolean) {
  const store = db();
  let remote = await store.retailReceipts.get(ctx.actor);
  if (!ctx.local && refresh && navigator.onLine) {
    const receipts = await request<Sale[]>('/api/sales?scope=retail');
    remote = {id:ctx.actor,actor:ctx.actor,receipts,syncedAt:new Date().toISOString()};
    await store.retailReceipts.put(remote);
  }
  const samples = ctx.actor===demoRegister ? [0,1,2,3,5,9].flatMap((age,index)=>{
    const variant=stockRows(ctx.catalog)[index%Math.max(1,stockRows(ctx.catalog).length)];
    if(!variant)return [];
    const id='90851db5-a3e9-483c-9ef7-'+String(index+1).padStart(12,'0');
    const createdAt=new Date(Date.now()-(age*24+1)*3_600_000).toISOString();
    return [{id,createdAt,channel:'POS' as const,customer:'',email:'',address:'',coupon:'',interstate:false,
      lines:[{sku:variant.sku,quantity:1}],subtotal:variant.price,discount:0,gst:0,total:variant.price,
      branchId:index===4?'thangal-bazar':mainBranch,register:'Sample register',paid:true,state:'Synced' as const,paymentMethod:(['Cash','UPI','Card'] as const)[index%3]}];
  }) : [];
  const combined = new Map((remote?.receipts ?? samples).map(sale=>[sale.id,sale]));
  for (const sale of await store.sales.where('actor').equals(ctx.actor).toArray()) {
    const shared = combined.get(sale.id);
    if (!shared || sale.state !== 'Synced') combined.set(sale.id,sale);
  }
  return {sales:[...combined.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),syncedAt:remote?.syncedAt};
}

export async function registerInventory(ctx:Context, branch:string, refresh:boolean) {
  const store = db();
  const id = stockKey(ctx.actor,branch);
  let snapshot = await store.retailStocks.get(id);
  if (!ctx.local && refresh && navigator.onLine) {
    const value = await request<StockSnapshot>('/api/retail-inventory?branch='+encodeURIComponent(branch));
    snapshot = {...value,id};
    await store.retailStocks.put(snapshot);
  }
  const balances = snapshot ? {...snapshot.balances} : Object.fromEntries(stockRows(ctx.catalog).map(row=>[row.sku,branch===mainBranch ? row.stock : 0]));
  const allBatches = await store.retailBatches.where('actor').equals(ctx.actor).toArray();
  const batches = allBatches.filter(batch=>batch.branchId===branch);
  const localMovements:StockSnapshot['movements'] = [];
  for (const batch of batches) {
    if (ctx.local || batch.state==='Pending') {
      for (const line of batch.lines) balances[line.sku]=(balances[line.sku]??0)+line.delta;
    }
    if (ctx.local || batch.state !== 'Synced') {
      for (const line of batch.lines) localMovements.push({id:batch.id+'-'+line.sku,sku:line.sku,delta:line.delta,reason:batch.reason,createdAt:batch.recordedAt,branchId:branch,actor:ctx.local?'This register':ctx.actor,state:batch.state});
    }
  }
  const receipts = await store.sales.where('actor').equals(ctx.actor).toArray();
  for (const sale of receipts) {
    if (sale.channel !== 'POS' || branchOf(sale)!==branch || sale.state==='Needs review') continue;
    if (ctx.local || sale.state==='Pending') {
      for (const line of sale.lines) {
        balances[line.sku]=(balances[line.sku]??0)-line.quantity;
        localMovements.push({id:sale.id+'-'+line.sku,sku:line.sku,delta:-line.quantity,reason:'POS sale',createdAt:sale.createdAt,branchId:branch,actor:ctx.local?'This register':ctx.actor,state:sale.state});
      }
    }
  }
  return {balances,movements:[...localMovements,...(snapshot?.movements??[])].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),batches:allBatches,syncedAt:snapshot?.syncedAt};
}

function scopedCatalog(catalog:Catalog, balances:Record<string,number>) {
  return {...catalog,items:catalog.items.map(item=>({...item,variants:item.variants.map(variant=>({...variant,stock:balances[variant.sku]??0}))}))};
}

export async function registerSale(ctx:Context, input:SaleInput, transfer = false) {
  const sale = saleSchema.parse({...input,recordedAt:input.recordedAt??new Date().toISOString()});
  const store = db();
  const needsOnline=Boolean(sale.coupon||sale.useReward||sale.email);
  if (!ctx.local && navigator.onLine && !transfer && needsOnline) {
    try {
      const synced = await request<Sale>('/api/sales',{method:'POST',body:JSON.stringify(sale)});
      await store.sales.put({...synced,actor:ctx.actor});
      notify();
      return synced;
    } catch(error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  if (!ctx.local && needsOnline) throw new Error('Connect to use Discount Club or coupons.');
  if (!ctx.local && navigator.onLine && !await store.retailStocks.get(stockKey(ctx.actor,sale.branchId??mainBranch))) {
    await registerInventory(ctx,sale.branchId??mainBranch,true);
  }
  const record=await store.transaction('rw',[store.sales,store.retailStocks,store.retailBatches],async()=>{
    const previous=await store.sales.get(sale.id);
    if (previous) {
      if (previous.actor !== ctx.actor) throw new Error('This receipt belongs to a different register account.');
      return previous;
    }
    const inventory=await registerInventory(ctx,sale.branchId??mainBranch,false);
    if (!ctx.local && !inventory.syncedAt) throw new Error('Open this branch online before recording or importing offline sales.');
    const result=applySale(scopedCatalog(ctx.catalog,inventory.balances),sale).sale;
    if (sale.expectedTotal != null && sale.expectedTotal!==result.total) throw new Error('Receipt total changed. Review this sale before importing.');
    const record={...result,expectedTotal:result.total,createdAt:sale.recordedAt!,actor:ctx.actor,paid:true,state:(!ctx.local||!navigator.onLine?'Pending':'Synced') as Sale['state']};
    await store.sales.add(record);
    return record;
  });
  notify();
  if (!ctx.local && navigator.onLine && !transfer) {
    await syncRegister(ctx);
    notify();
    return await store.sales.get(record.id)??record;
  }
  return record;
}

export async function registerStock(ctx:Context, input:StockBatch) {
  const batch=stockBatchSchema.parse(input);
  const store=db();
  await store.transaction('rw',[store.sales,store.retailStocks,store.retailBatches],async()=>{
    if (await store.retailBatches.get(batch.id)) return;
    const inventory=await registerInventory(ctx,batch.branchId,false);
    if (!ctx.local && !inventory.syncedAt) throw new Error('Open this branch online before posting stock.');
    const known=new Set(stockRows(ctx.catalog).map(row=>row.sku));
    for(const line of batch.lines) {
      if (!known.has(line.sku)) throw new Error('Unknown stock code '+line.sku+'.');
      if (line.expectedStock!=null && (inventory.balances[line.sku]??0)!==line.expectedStock) throw new Error('Stock changed for '+line.sku+'. Review the workbook again.');
      if ((inventory.balances[line.sku]??0)+line.delta<0) throw new Error('Stock cannot be negative for '+line.sku+'.');
    }
    await store.retailBatches.add({...batch,actor:ctx.actor,state:ctx.local&&navigator.onLine?'Synced':'Pending'});
  });
  notify();
}

let activeSync:Promise<void> | undefined;
export async function syncRegister(ctx:Context) {
  if (!navigator.onLine) return;
  if (activeSync) return activeSync;
  const store=db();
  const run=async()=>{
    const batches=(await store.retailBatches.where('actor').equals(ctx.actor).toArray())
      .filter(batch=>batch.state==='Pending');
    const receipts=await store.sales.where('actor').equals(ctx.actor).filter(sale=>sale.state==='Pending').toArray();
    const jobs=[...batches.map(batch=>({when:batch.recordedAt,batch,receipt:undefined})),
      ...receipts.map(receipt=>({when:receipt.recordedAt??receipt.createdAt,batch:undefined,receipt}))].sort((a,b)=>a.when.localeCompare(b.when));
    for (const {batch,receipt} of jobs) {
      try {
        if(batch){
          if (!ctx.local) await request('/api/retail-inventory',{method:'POST',body:JSON.stringify(stockBatchSchema.parse(batch))});
          await store.retailBatches.update(batch.id,{state:'Synced',error:undefined});
        }
        if(receipt){
          const value=ctx.local?{...receipt,state:'Synced' as const}:await request<Sale>('/api/sales',{method:'POST',body:JSON.stringify(saleSchema.parse({...receipt,recordedAt:receipt.recordedAt??receipt.createdAt,expectedTotal:receipt.expectedTotal??receipt.total}))});
          await store.sales.put({...value,actor:ctx.actor});
        }
      } catch(error) {
        if (!(error instanceof RequestError) || ![400,409].includes(error.status) || !navigator.onLine) return;
        if(batch) await store.retailBatches.update(batch.id,{state:'Needs review',error:error.message});
        if(receipt) await store.sales.update(receipt.id,{state:'Needs review',error:error.message});
      }
    }
  };
  activeSync=(async()=>{if(navigator.locks) await navigator.locks.request('manikunj-register-'+ctx.actor,run);else await run();})();
  try { await activeSync; } finally {activeSync=undefined;}
}
