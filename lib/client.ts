'use client';

import Dexie, { type Table } from 'dexie';
import { useEffect, useState } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { applySale, catalogSchema, quote, saleSchema, type Catalog, type ClubStatus, type Lead, type Sale, type SaleInput, type Work } from './model';
import { seed } from './seed';
import type { StockBatch, StockSnapshot } from './retail-data';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key) : null;
type Movement = { id: string; sku: string; delta: number; reason: string; createdAt: string };
type LocalReward = { id: string; email: string; percent: number; redeemed?: string };
class RetailDatabase extends Dexie {
  settings!: Table<{ id: string; value: Catalog; revision: number }, string>;
  sales!: Table<Sale & { actor: string }, string>;
  work!: Table<Work, string>;
  leads!: Table<Lead & { id: string; createdAt: string }, string>;
  movements!: Table<Movement, string>;
  rewards!: Table<LocalReward, string>;
  retailReceipts!: Table<{id:string; actor:string; receipts:Sale[]; syncedAt:string}, string>;
  retailStocks!: Table<StockSnapshot & {id:string}, string>;
  retailBatches!: Table<StockBatch & {actor:string; state:'Pending'|'Synced'|'Needs review'; error?:string}, string>;
  constructor() {
    super('manikunj-retail');
    this.version(1).stores({ settings: 'id', sales: 'id,actor,state,createdAt', work: 'id,kind', leads: 'id,email,createdAt' });
    this.version(2).stores({ movements: 'id,sku,createdAt' });
    this.version(3).stores({ rewards: 'id,email' });
    this.version(4).stores({ retailReceipts:'id', retailStocks:'id', retailBatches:'id,actor' });
  }
}
let database: RetailDatabase;
export function db() { return database ??= new RetailDatabase(); }
export const notify = () => window.dispatchEvent(new Event('manikunj:update'));
export type Role = 'admin' | 'manager' | 'staff' | 'customer';
export class RequestError extends Error {
  constructor(message:string, readonly status:number){super(message);}
}
export function useAccess(preview = false) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (preview || !cloud) { setRole('admin'); setReady(true); return; }
    const client = cloud;
    let current = true;
    let request = 0;
    async function load(value: Session | null) {
      const version = ++request;
      if (!current) return;
      setSession(value);
      setRole(null);
      if (value) {
        const { data } = await client.from('retail_roles').select('role').eq('user_id', value.user.id).maybeSingle();
        const assigned = data?.role as Role | undefined;
        if (current && version === request) {
          if (assigned) localStorage.setItem(`manikunj.role.${value.user.id}`, assigned);
          const cached = !navigator.onLine ? localStorage.getItem(`manikunj.role.${value.user.id}`) as Role | null : null;
          setRole(assigned ?? cached ?? 'customer');
        }
      }
      if (current && version === request) setReady(true);
    }
    void client.auth.getSession().then(({ data }) => load(data.session));
    const { data: listener } = client.auth.onAuthStateChange((_event, value) => { setTimeout(() => void load(value), 0); });
    return () => { current = false; listener.subscription.unsubscribe(); };
  }, [preview]);
  return { session, role, ready };
}
export async function request<T>(path: string, options?: RequestInit) {
  const headers = new Headers(options?.headers);
  const { data } = cloud ? await cloud.auth.getSession() : { data: null };
  if (data?.session && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  if (options?.body) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...options, headers, cache: 'no-store' });
  const result = await res.json();
  if (!res.ok) throw new RequestError(result.error ?? 'The request could not be completed.',res.status);
  return result as T;
}
export function useCatalog(privateView = false, preview = false) {
  const [state, setState] = useState({ value: seed, revision: 0, loaded: false });
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const cached = preview || !cloud || !privateView ? await db().settings.get(preview ? 'studio-preview-catalog' : 'live') : undefined;
        if (active && cached) setState({ ...cached, loaded: true });
        if (!preview && cloud && navigator.onLine) {
          const record = await request<{ value: Catalog; revision: number }>('/api/catalog', privateView ? undefined : {headers:{Authorization:''}});
          if (!privateView) await db().settings.put({ id: 'live', ...record });
          if (active) setState({ ...record, loaded: true });
        } else if (active && !cached) setState({ value: seed, revision: 0, loaded: true });
      } catch {
        if (active) setState(previous => ({ ...previous, loaded: true }));
      }
    }
    void refresh();
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('manikunj-retail') : null;
    const listener = privateView && !preview ? cloud?.auth.onAuthStateChange(() => setTimeout(() => void refresh(),0)) : null;
    channel?.addEventListener('message', refresh);
    window.addEventListener('manikunj:update', refresh);
    window.addEventListener('online', refresh);
    const interval = !preview && cloud && !privateView ? window.setInterval(() => {
      if (!document.hidden && navigator.onLine) void refresh();
    },60_000) : undefined;
    return () => {
      active = false;
      channel?.close();
      listener?.data.subscription.unsubscribe();
      window.removeEventListener('manikunj:update', refresh);
      window.removeEventListener('online', refresh);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [privateView, preview]);
  return state;
}
function broadcast() {
  notify();
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('manikunj-retail');
    channel.postMessage('update');
    channel.close();
  }
}
async function draftKey(preview = false) {
  if (preview) return 'studio-preview-draft';
  if (!cloud) return 'studio-draft';
  const { data } = await cloud.auth.getSession();
  if (!data.session) throw new Error('Sign in to edit your draft.');
  return `studio-draft-${data.session.user.id}`;
}
export async function getDraft(preview = false) { return db().settings.get(await draftKey(preview)); }
export async function saveDraft(value: Catalog, revision: number, preview = false) { await db().settings.put({ id: await draftKey(preview), value, revision }); }
export async function publish(value: Catalog, revision: number, preview = false) {
  const catalog = catalogSchema.parse(value);
  const catalogKey = preview ? 'studio-preview-catalog' : 'live';
  const saved = cloud && !preview ? await request<{ value: Catalog; revision: number }>('/api/catalog', {
    method: 'PUT', body: JSON.stringify({ value: catalog, revision }),
  }) : await db().transaction('rw', db().settings, async () => {
    const old = await db().settings.get(catalogKey);
    if ((old?.revision ?? 0) !== revision) throw new Error('The catalog changed. Reload the latest catalog and reapply the changes.');
    const record = { value: catalog, revision: revision + 1 };
    await db().settings.put({ id: catalogKey, ...record });
    return record;
  });
  await db().settings.delete(await draftKey(preview));
  broadcast();
  return saved;
}
export async function placeSale(input: SaleInput) {
  const sale = saleSchema.parse(input);
  if (sale.useReward && !navigator.onLine) throw new Error('Connect to redeem a Discount Club reward.');
  if (!cloud) {
    const saved = await db().transaction('rw', [db().settings, db().sales, db().movements, db().work, db().leads, db().rewards], async () => {
      const existing = await db().sales.get(sale.id);
      if (existing) return existing;
      const catalog = await db().settings.get('live');
      const source = catalog?.value ?? seed;
      const email = sale.email.toLowerCase();
      const member = !!email && !!(await db().leads.get(email))?.consent;
      const reward = member && sale.useReward ? await db().rewards.where('email').equals(email).filter(entry=>!entry.redeemed).first() : undefined;
      const price = localClubPricing(source,sale.coupon,!!sale.useReward,reward?.percent);
      const result = applySale(price.catalog, {...sale,coupon:price.code},member);
      result.catalog.coupons = source.coupons;
      await db().settings.put({ id: 'live', revision: (catalog?.revision ?? 0) + 1, value: result.catalog });
      const paid = sale.channel === 'POS';
      const earned = paid && member && !!source.club?.enabled && result.sale.total >= source.club.minimum;
      const record: Sale & { actor: string } = { ...result.sale, ...sale, actor: 'demo', paid, clubEarned: earned, clubRedeemed: !!reward,
        state: sale.channel === 'POS' && !navigator.onLine ? 'Pending' : 'Synced' };
      await db().sales.add(record);
      if(reward) await db().rewards.update(reward.id,{redeemed:sale.id});
      if(earned && source.club) await db().rewards.add({id:sale.id,email,percent:source.club.percent});
      for (const line of sale.lines) {
        await db().movements.add({ id: crypto.randomUUID(), sku:line.sku, delta:-line.quantity, reason:`${sale.channel} sale`, createdAt:record.createdAt });
        const variant = result.catalog.items.flatMap(item => item.variants).find(entry => entry.sku === line.sku);
        const title = `Restock ${line.sku}`;
        if (variant && variant.stock <= variant.reorder && !await db().work.where('kind').equals('Procurement').filter(entry=>entry.title===title && ['Open','Reviewed'].includes(entry.status)).first()) {
          await db().work.add({id:crypto.randomUUID(),kind:'Procurement',title,notes:'Stock reached its reorder point.',owner:'',due:'',status:'Open'});
        }
      }
      return record;
    });
    broadcast();
    return saved;
  }
  const { data } = await cloud.auth.getSession();
  const actor = data.session?.user.id ?? 'guest';
  if (sale.channel === 'POS' && !navigator.onLine) {
    if (actor === 'guest') throw new Error('Sign in online before using offline POS.');
    const catalog = await db().settings.get('live');
    if (!catalog) throw new Error('Open the retail dashboard online before using offline POS.');
    const record = await db().transaction('rw', db().sales, async () => {
      const past = await db().sales.get(sale.id);
      if (past) return past;
      const pending = await db().sales.where('actor').equals(actor).filter(entry => entry.state === 'Pending').toArray();
      let available = catalog.value;
      for (const entry of pending) available = applySale(available, entry).catalog;
      const result = applySale(available, sale);
      const record = { ...result.sale, actor, state: 'Pending' as const };
      await db().sales.add(record);
      return record;
    });
    broadcast();
    return record;
  }
  const saved = await request<Sale>('/api/sales', { method: 'POST', body: JSON.stringify(sale) });
  if (sale.channel === 'POS') await db().sales.put({ ...saved, actor });
  broadcast();
  return saved;
}
let syncing = false;
export async function flushSales(actor: string) {
  if (!navigator.onLine || syncing) return;
  if (!cloud) {
    const count = await db().sales.where('actor').equals('demo').filter(entry=>entry.state==='Pending').modify({state:'Synced'});
    if (count > 0) broadcast();
    return;
  }
  syncing = true;
  try {
    const queued = await db().sales.where('actor').equals(actor).filter(entry => entry.state === 'Pending').sortBy('createdAt');
    for (const item of queued) {
      try {
        const res = await request<Sale>('/api/sales', { method: 'POST', body: JSON.stringify(item) });
        await db().sales.put({ ...res, actor });
      } catch (error) {
        if (!navigator.onLine || error instanceof TypeError) break;
        const reason = error instanceof Error ? error.message : 'Could not sync this sale.';
        if (!/stock|available|coupon|total changed|receipt time|unknown branch/i.test(reason)) break;
        await db().sales.update(item.id, { state: 'Needs review', error: reason });
      }
    }
  } finally { syncing = false; broadcast(); }
}
export async function getSales(actor: string) {
  const local = await db().sales.where('actor').equals(actor).toArray();
  if (!cloud || !navigator.onLine) return local;
  const remote = await request<Sale[]>('/api/sales');
  const combined = new Map<string, Sale>(local.map(item => [item.id, item]));
  for (const sale of remote) combined.set(sale.id, sale);
  return [...combined.values()];
}
export async function clubStatus(email = ''): Promise<ClubStatus> {
  if (cloud) return request<ClubStatus>('/api/club'+(email ? '?email='+encodeURIComponent(email) : ''));
  const member = !!email && !!(await db().leads.get(email.toLowerCase()))?.consent;
  const rewards = member ? await db().rewards.where('email').equals(email.toLowerCase()).filter(entry=>!entry.redeemed).toArray() : [];
  return {member,available:rewards.length,percent:rewards[0]?.percent ?? null};
}
function localClubPricing(catalog: Catalog, coupon: string, useReward: boolean, percent?: number | null) {
  if (!useReward) return {catalog,code:coupon};
  if (!catalog.club?.enabled || !percent) throw new Error('No Discount Club reward is available.');
  if (coupon.trim()) throw new Error('Use one discount per purchase.');
  const code = 'mk-club-reward';
  return {catalog:{...catalog,coupons:[{id:code,code,type:'percentage' as const,value:percent,active:true,expires:''}]},code};
}
export async function clubQuote(catalog: Catalog, lines: SaleInput['lines'], coupon: string, useReward: boolean, email = '', branch?:string) {
  if (cloud) return request<Pick<Sale,'subtotal'|'discount'|'gst'|'total'>>('/api/quote',{method:'POST',body:JSON.stringify({lines,coupon,useReward,email,branch})});
  const status = await clubStatus(email);
  const price = localClubPricing(catalog,coupon,useReward,status.percent);
  return quote(price.catalog,lines,price.code,new Date(),status.member);
}
export async function confirmPayment(id: string) {
  if (cloud) await request('/api/club',{method:'PATCH',body:JSON.stringify({id})});
  else await db().transaction('rw',[db().settings,db().sales,db().leads,db().rewards],async()=>{
    const sale=await db().sales.get(id);
    if (!sale || sale.channel !== 'Online') throw new Error('Online order not found.');
    if (sale.paid) return;
    const catalog=(await db().settings.get('live'))?.value ?? seed;
    const email=sale.email.toLowerCase();
    const earned=!!catalog.club?.enabled && sale.total>=catalog.club.minimum && !!(await db().leads.get(email))?.consent;
    if (earned && catalog.club) await db().rewards.add({id:sale.id,email,percent:catalog.club.percent});
    await db().sales.update(id,{paid:true,clubEarned:earned});
  });
  broadcast();
}
export async function resolveSale(id: string, discard: boolean) {
  const sale = await db().sales.get(id);
  if (!sale || sale.state !== 'Needs review') return;
  if (discard) await db().sales.delete(id);
  else await db().sales.update(id,{state:'Pending',error:undefined});
  broadcast();
}
export async function getMovements() {
  return cloud ? request<Movement[]>('/api/stock') : db().movements.orderBy('createdAt').reverse().toArray();
}
export async function adjustStock(sku: string, delta: number, reason: string) {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000 || !reason.trim()) throw new Error('Enter a non-zero stock change and a reason.');
  if (cloud) await request('/api/stock',{method:'POST',body:JSON.stringify({sku,delta,reason})});
  else await db().transaction('rw', db().settings, db().movements, async () => {
    const previous = await db().settings.get('live');
    const catalog = structuredClone(previous?.value ?? seed);
    const variant = catalog.items.flatMap(item=>item.variants).find(entry=>entry.sku===sku);
    if (!variant || variant.stock + delta < 0) throw new Error('Stock cannot be negative.');
    variant.stock += delta;
    await db().settings.put({id:'live',value:catalog,revision:(previous?.revision ?? 0)+1});
    await db().movements.add({id:crypto.randomUUID(),sku,delta,reason:reason.trim(),createdAt:new Date().toISOString()});
  });
  broadcast();
}
export async function addLead(lead: Lead) {
  if (cloud) await request('/api/leads', { method: 'POST', body: JSON.stringify(lead) });
  else await db().leads.put({ ...lead, id: lead.email.toLowerCase(), createdAt: new Date().toISOString() });
}
export async function listLeads() {
  return cloud ? request<(Lead & { id: string; createdAt: string })[]>('/api/leads') : db().leads.toArray();
}
export async function listWork() {
  return cloud ? request<Work[]>('/api/work') : db().work.toArray();
}
export async function updateWork(entry: Work) {
  if (cloud) await request('/api/work', { method: 'PUT', body: JSON.stringify(entry) });
  else await db().work.put(entry);
}
export async function upload(file: File, preview = false) {
  if (!['image/jpeg','image/png','image/webp','image/avif','video/mp4'].includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, AVIF or MP4 file.');
  const remote = preview ? null : cloud;
  if (file.size > (remote ? 15 : 2) * 1024 * 1024) throw new Error(remote ? 'Use a file under 15 MB.' : 'Use a file under 2 MB in this preview.');
  if (remote) {
    const filename = `${crypto.randomUUID()}.${file.type.split('/')[1]}`;
    const { error } = await remote.storage.from('retail-media').upload(filename, file);
    if (error) throw error;
    return remote.storage.from('retail-media').getPublicUrl(filename).data.publicUrl;
  }
  if (!file.type.startsWith('image/')) throw new Error('Upload video to cloud storage, or enter an HTTPS video URL.');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}
export function bagTotals(catalog: Catalog, lines: SaleInput['lines'], coupon: string) {
  try { return { value: quote(catalog, lines, coupon), error: '' }; }
  catch (error) { return { value: null, error: error instanceof Error ? error.message : 'Check your bag.' }; }
}
