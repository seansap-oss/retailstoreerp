'use client';

import { ArrowUpRight, CalendarDays, Check, CloudOff, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { adjustStock, clubQuote, clubStatus, confirmPayment, flushSales, getMovements, getSales, listWork, placeSale, resolveSale, updateWork, useAccess, useCatalog } from '@/lib/client';
import { quote, rupees, workSchema, type ClubStatus, type Sale, type SaleInput, type Work } from '@/lib/model';
import { Message, Modal, Workspace } from './common';

const tabs = ['Overview','Sales','Inventory','Consignments','Purchasing','Staff','Calendar','Sync queue'] as const;
const err = (value: unknown) => value instanceof Error ? value.message : 'Something went wrong.';
const date = (value: string) => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'});
const spreadsheetCell = (value: string | number) => '"' + (typeof value === 'string' && /^[=@+-]/.test(value) ? "'" : '') + String(value).replaceAll('"','""') + '"';

export default function Retail() {
  const { value: catalog } = useCatalog();
  const { session, role, ready } = useAccess();
  const actor = session?.user.id ?? 'demo';
  const allowed = role === 'admin' || role === 'manager' || role === 'staff';
  const [tab,setTab] = useState('Overview');
  const [days,setDays] = useState(7);
  const [online,setOnline] = useState(true);
  const [sales,setSales] = useState<Sale[]>([]);
  const [work,setWork] = useState<Work[]>([]);
  const [movements,setMovements] = useState<Awaited<ReturnType<typeof getMovements>>>([]);
  const [message,setMessage] = useState('');
  const [status,setStatus] = useState('');
  const [query,setQuery] = useState('');
  const [selling,setSelling] = useState(false);
  const [adjusting,setAdjusting] = useState('');
  const [draft,setDraft] = useState<Work>();
  const [lines,setLines] = useState<SaleInput['lines']>([]);
  const [pick,setPick] = useState('');
  const [saleId,setSaleId] = useState('');
  const [clubEmail,setClubEmail] = useState('');
  const [saleCoupon,setSaleCoupon] = useState('');
  const [saleReward,setSaleReward] = useState(false);
  const [member,setMember] = useState<ClubStatus>();
  const [checkedPrice,setCheckedPrice] = useState<{key:string;total:number|null;error:string}>();
  const [busy,setBusy] = useState(false);
  const [receipt,setReceipt] = useState<Sale>();
  useEffect(() => {
    if (!ready || !allowed) { setSales([]); setWork([]); setMovements([]); return; }
    let active = true;
    const refresh = () => {
      void getSales(actor).then(entries => { if (active) setSales(entries.sort((a,b) => b.createdAt.localeCompare(a.createdAt))); }).catch(error => { if (active) setStatus(err(error)); });
      if (navigator.onLine) {
        void listWork().then(entries => { if (active) setWork(entries); }).catch(() => {});
        void getMovements().then(entries => { if (active) setMovements(entries); }).catch(() => {});
      }
    };
    const network = () => { setOnline(navigator.onLine); refresh(); if (navigator.onLine) void flushSales(actor); };
    network();
    window.addEventListener('online',network); window.addEventListener('offline',network); window.addEventListener('manikunj:update',refresh);
    return () => { active = false; window.removeEventListener('online',network); window.removeEventListener('offline',network); window.removeEventListener('manikunj:update',refresh); };
  }, [actor,allowed,ready]);
  const stock = catalog.items.flatMap(item => item.active && !item.sample ? item.variants.map(variant => ({...variant,title:item.title,price:item.price,brand:catalog.brands.find(entry => entry.id === item.brand)?.name ?? ''})) : []);
  const low = stock.filter(item => item.stock <= item.reorder);
  const queued = sales.filter(sale => sale.state === 'Pending');
  const conflicts = sales.filter(sale => sale.state === 'Needs review');
  const recorded = sales.filter(sale => sale.state !== 'Needs review' && Date.now()-Date.parse(sale.createdAt) < days*86400000);
  const total = recorded.reduce((sum,sale) => sum+sale.total,0);
  const toApprove = work.filter(entry => entry.kind === 'Procurement' && entry.status === 'Reviewed');
  const series = useMemo(() => {
    const count = days > 31 ? 12 : days > 7 ? 7 : days;
    const interval = Math.ceil(days/count)*86400000;
    return Array.from({length:count},(_,index) => {
      const end = Date.now()-(count-index-1)*interval;
      const start = end-interval;
      return { label:date(new Date(end).toISOString()), value:recorded.filter(sale => Date.parse(sale.createdAt) > start && Date.parse(sale.createdAt) <= end).reduce((sum,sale) => sum+sale.total,0) };
    });
  },[recorded,days]);
  const max = Math.max(1,...series.map(entry => entry.value));
  const y = (value: number) => 226-value/max*180;
  const x = (index: number) => 24+index*(632/Math.max(1,series.length-1));
  const points = series.map((entry,index) => `${x(index)},${y(entry.value)}`).join(' ');
  const filteredStock = stock.filter(entry => [entry.title,entry.sku,entry.brand,entry.size].join(' ').toLowerCase().includes(query.toLowerCase()));
  const canManage = role === 'admin' || role === 'manager';
  const workKind = tab === 'Purchasing' ? 'Procurement' : tab === 'Staff' ? 'Staff' : tab === 'Consignments' ? 'Consignment' : 'Calendar';
  let estimate = 0;
  try { estimate = quote(catalog,lines).total; } catch {}
  const requiresQuote = !!saleCoupon.trim() || saleReward;
  const chargeKey = JSON.stringify({lines,saleCoupon,saleReward,clubEmail});
  const priced = checkedPrice?.key===chargeKey ? checkedPrice : undefined;
  useEffect(() => {
    if (!selling || !online || !requiresQuote || !lines.length) return;
    let current = true;
    const timer = setTimeout(() => {
      void clubQuote(catalog,lines,saleCoupon,saleReward,clubEmail.trim())
        .then(result=>{if(current) setCheckedPrice({key:chargeKey,total:result.total,error:''});})
        .catch(error=>{if(current) setCheckedPrice({key:chargeKey,total:null,error:err(error)});});
    },250);
    return ()=>{current=false;clearTimeout(timer);};
  },[selling,online,lines,requiresQuote,saleCoupon,saleReward,clubEmail,chargeKey,catalog]);

  function changeTab(next: string) { setTab(next); setStatus(''); setQuery(''); }
  function startSale() { setLines([]); setPick(''); setReceipt(undefined); setClubEmail(''); setSaleCoupon(''); setSaleReward(false); setMember(undefined); setCheckedPrice(undefined); setSaleId(crypto.randomUUID()); setMessage(''); setSelling(true); }
  function newWork(kind: Work['kind'], title = '', notes = '') {
    setMessage(''); setDraft({ id:crypto.randomUUID(), kind, title, notes, owner:'', due:'', status:'Open' });
  }
  async function commitWork(entry: Work) {
    setBusy(true); setMessage('');
    try { await updateWork(workSchema.parse(entry)); setWork(await listWork()); setDraft(undefined); setStatus('Record saved.'); }
    catch (error) { setMessage(err(error)); } finally { setBusy(false); }
  }
  function taxCSV() {
    const rows = recorded.filter(sale => sale.state === 'Synced').map(sale => {
      const half = Math.floor(sale.gst/2);
      return [sale.id,date(sale.createdAt),sale.channel,sale.subtotal/100,sale.discount/100,sale.interstate ? 0 : half/100,sale.interstate ? 0 : (sale.gst-half)/100,sale.interstate ? sale.gst/100 : 0,sale.total/100];
    });
    const csv = [['Order','Date','Channel','Subtotal INR','Discount INR','CGST INR','SGST INR','IGST INR','Total INR'],...rows].map(row => row.map(spreadsheetCell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
    const a = document.createElement('a'); a.href = url; a.download = 'manikunj-sales-gst.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function stockTable(items: typeof stock, expanded = false) {
    return <div className="table-wrap"><table><thead><tr><th>Product</th><th>Brand</th><th>SKU</th><th>On hand</th><th>Reorder at</th><th>Status</th>{expanded && <th>Actions</th>}</tr></thead>
      <tbody>{items.map(entry => <tr key={entry.sku}><td>{entry.title} · {entry.size}</td><td>{entry.brand}</td><td>{entry.sku}</td><td>{entry.stock}</td><td>{entry.reorder}</td>
        <td><span className={`table-badge ${entry.stock === 0 ? 'red' : entry.stock <= entry.reorder ? 'amber' : ''}`}>{entry.stock === 0 ? 'Out of stock' : entry.stock <= entry.reorder ? 'Low stock' : 'In stock'}</span></td>
        {expanded && <td><div className="toolbar">
          {canManage && <button className="text-button" disabled={!online} onClick={() => { setMessage(''); setAdjusting(entry.sku); }}>Adjust</button>}
          {entry.stock <= entry.reorder && <button className="text-button" disabled={!online} onClick={() => newWork('Procurement',`Restock ${entry.sku}`,`${entry.title}, size ${entry.size}: ${entry.stock} on hand.`)}>Request restock</button>}
        </div></td>}
      </tr>)}</tbody></table>{!items.length && <p>No stock matches.</p>}</div>;
  }
  return <Workspace area="Retail operations" tabs={tabs} current={tab} setTab={changeTab}>
    <div className="workspace-title"><div><p className="eyebrow">IMPHAL STORE / {date(new Date().toISOString()).toUpperCase()}</p><h1>{tab === 'Overview' ? 'Store overview' : tab}</h1></div>
      <div className="toolbar"><button className={`button ${online ? '' : 'offline'}`} onClick={() => changeTab('Sync queue')}>{online ? <Check size={16}/> : <CloudOff size={16}/>} {online ? 'Online' : 'Offline'} · {queued.length} queued</button>
        <button className="button lime" onClick={startSale}><Plus size={17}/> New sale</button></div>
    </div><Message text={status}/>
    {(tab === 'Overview' || tab === 'Sales') && <div className="toolbar section-tools">
      <label>Period<select value={days} onChange={event => setDays(Number(event.target.value))}><option value={1}>Today / last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={365}>Last year</option></select></label>
      {tab === 'Sales' && <button className="button" onClick={taxCSV}>Export GST summary</button>}
    </div>}
    {tab === 'Overview' && <div className="stack"><div className="overview-grid">
      <article className="form-card chart-card">
        <div className="chart-heading"><div><p>Recorded sales</p><h2>{rupees(total)}</h2></div><div><strong>{recorded.length} {recorded.length === 1 ? 'transaction' : 'transactions'}</strong><p>Includes {queued.length} offline {queued.length === 1 ? 'sale' : 'sales'}</p></div></div>
        <svg viewBox="0 0 680 260" role="img" aria-label={`Sales over ${days} days, total ${rupees(total)}`}>
          {[46,106,166,226].map(line => <line key={line} x1="24" x2="656" y1={line} y2={line} stroke="#e3e5d8"/>)}
          <polygon points={`24,226 ${points} ${x(series.length-1)},226`} fill="#ebf5b4"/><polyline points={points} fill="none" stroke="#232329" strokeWidth="3"/>
          {series.map((entry,index) => <g key={index}><circle cx={x(index)} cy={y(entry.value)} r="4" fill="#232329"><title>{entry.label}: {rupees(entry.value)}</title></circle>
            {(series.length < 9 || index % 2 === 0) && <text x={x(index)} y="251" fill="#57594c" fontSize="11" textAnchor="middle">{entry.label}</text>}</g>)}
        </svg>
      </article>
      <aside className="action-queue"><h2>Action queue</h2>
        {[[low.length,'Stock below threshold','Inventory'],[toApprove.length,'Purchase orders to approve','Purchasing'],[queued.length+conflicts.length,'Sales awaiting sync or review','Sync queue']].map(([count,label,section]) =>
          <button key={String(section)} onClick={() => changeTab(String(section))}><b>{count}</b><span>{label}</span><ArrowUpRight size={18}/></button>)}
      </aside>
    </div><section className="form-card stack"><div className="section-heading"><h2>Stock to reorder</h2><button className="button" onClick={() => changeTab('Inventory')}>View inventory</button></div>{stockTable(low.slice(0,8))}</section></div>}
    {tab === 'Inventory' && <div className="stack"><section className="form-card stack">
      <input aria-label="Search inventory" placeholder="Search product or SKU" value={query} onChange={event => setQuery(event.target.value)}/>
      {stockTable(filteredStock,true)}</section>
      <section className="form-card stack"><h2>Stock movements</h2><div className="table-wrap"><table><thead><tr><th>SKU</th><th>Change</th><th>Reason</th><th>Date</th></tr></thead>
        <tbody>{movements.map(entry => <tr key={entry.id}><td>{entry.sku}</td><td>{entry.delta > 0 ? '+' : ''}{entry.delta}</td><td>{entry.reason}</td><td>{date(entry.createdAt)}</td></tr>)}</tbody>
      </table></div>{!movements.length && <p>No stock movements recorded.</p>}</section></div>}
    {(tab === 'Sales' || tab === 'Sync queue') && <section className="form-card stack">
      {tab === 'Sync queue' && <div className="toolbar"><button className="button" disabled={!online} onClick={async () => { await flushSales(actor); setStatus('Sync check finished.'); }}><RefreshCw size={16}/> Sync now</button></div>}
      <div className="table-wrap"><table><thead><tr><th>Order</th><th>Channel</th><th>Date</th><th>Total</th><th>Status</th><th>{tab==='Sales' ? 'Payment' : 'Actions'}</th></tr></thead><tbody>
        {(tab === 'Sales' ? recorded : [...queued,...conflicts]).map(sale => <tr key={sale.id}><td>{sale.id.slice(0,8).toUpperCase()}</td><td>{sale.channel}</td><td>{date(sale.createdAt)}</td><td>{rupees(sale.total)}</td><td>{sale.state}{sale.error && <p>{sale.error}</p>}</td>
          {tab === 'Sales' && <td>{sale.paid || sale.channel==='POS' ? 'Paid' : canManage ? <button className="text-button" disabled={!online || busy} onClick={async()=>{
            if (!confirm('Confirm that payment was received for this order?')) return;
            setBusy(true);
            try { await confirmPayment(sale.id); setStatus('Payment confirmed.'); }
            catch(error){setStatus(err(error));} finally {setBusy(false);}
          }}>Confirm payment</button> : 'Pending'}</td>}
          {tab === 'Sync queue' && <td>{sale.state === 'Needs review' && <div className="toolbar"><button className="text-button" onClick={async () => { await resolveSale(sale.id, false); await flushSales(actor); }}>Retry</button>
            <button className="text-button" onClick={async () => { if (confirm('Discard this unsynced sale from this device?')) await resolveSale(sale.id,true); }}>Discard</button></div>}</td>}</tr>)}
      </tbody></table></div>
      {(tab === 'Sales' ? !recorded.length : !queued.length && !conflicts.length) && <p>{tab === 'Sales' ? 'No sales in this period.' : 'No sales waiting to sync.'}</p>}
    </section>}
    {['Purchasing','Consignments','Staff','Calendar'].includes(tab) && <section className="form-card stack">
      <div className="toolbar">
        <button className="button lime" disabled={!online} onClick={() => newWork(workKind)}><Plus size={17}/> Add {workKind.toLowerCase()}</button>
        {tab === 'Staff' && <button className="button" disabled={!online} onClick={() => newWork('Message')}>Add staff message</button>}
      </div>
      <div className="table-wrap"><table><thead><tr><th>Title</th><th>Assigned to</th><th>Due</th><th>Status</th><th/></tr></thead><tbody>
        {work.filter(entry => entry.kind === workKind || tab === 'Calendar' && entry.due || tab === 'Staff' && entry.kind === 'Message').sort((a,b) => a.due.localeCompare(b.due)).map(entry =>
          <tr key={entry.id}><td>{entry.title}</td><td>{entry.owner || 'Unassigned'}</td><td>{entry.due ? <><CalendarDays size={14}/> {entry.due}</> : '—'}</td><td>{entry.status}</td><td><button className="text-button" disabled={!online} onClick={() => { setMessage(''); setDraft(entry); }}>Open</button></td></tr>)}
      </tbody></table></div>
    </section>}
    {selling && <Modal title={receipt ? 'Sale recorded' : 'New sale'} onClose={() => setSelling(false)}>
      {receipt ? <div className="stack"><p>{receipt.id.slice(0,8).toUpperCase()} · {rupees(receipt.total)} · {receipt.state}</p>
        {receipt.clubRedeemed && <p>Discount Club reward used.</p>}{receipt.clubEarned && <p>A Discount Club reward was added for the next purchase.</p>}
        <button className="button lime" onClick={() => setSelling(false)}>Done</button></div> :
        <form className="stack" onSubmit={async event => {
          event.preventDefault(); setBusy(true); setMessage('');
          try { setReceipt(await placeSale({id:saleId,lines,channel:'POS',customer:'',email:clubEmail.trim(),address:'',coupon:saleCoupon,interstate:false,useReward:saleReward})); }
          catch (error) { setMessage(err(error)); } finally { setBusy(false); }
        }}>
          <div className="toolbar"><label>SKU<select value={pick} onChange={event => setPick(event.target.value)}><option value="">Choose an item</option>{stock.filter(entry => entry.stock > 0).map(entry => <option value={entry.sku} key={entry.sku}>{entry.title} · {entry.size} · {entry.sku}</option>)}</select></label><button className="button" type="button" disabled={!pick} onClick={() => setLines(current => [...current.filter(entry => entry.sku !== pick),{sku:pick,quantity:(current.find(entry => entry.sku === pick)?.quantity ?? 0)+1}])}>Add</button></div>
          {lines.map(line => <div className="bag-line" key={line.sku}><span>{line.sku} × {line.quantity}</span><button type="button" className="text-button" onClick={() => setLines(current => current.filter(entry => entry.sku !== line.sku))}>Remove</button></div>)}
          {catalog.club?.enabled && <div className="stack"><label>Discount Club email (optional)<input type="email" value={clubEmail} onChange={event=>{setClubEmail(event.target.value);setMember(undefined);setSaleReward(false);}}/></label>
            <button type="button" className="button" disabled={!online || !clubEmail.trim()} onClick={async()=>{
              setMessage('');
              try { const status=await clubStatus(clubEmail.trim());setMember(status);if(!status.member)setMessage('This email is not enrolled in Discount Club.'); else if(!status.available)setMessage('No reward is available yet.'); }
              catch(error){setMessage(err(error));}
            }}>Check rewards</button>
            {!!member?.available && <label className="check"><input type="checkbox" disabled={!online} checked={saleReward} onChange={event=>{setSaleReward(event.target.checked);setSaleCoupon('');}}/> Apply {member.percent}% Discount Club reward</label>}
          </div>}
          {online && <label>Coupon code<input value={saleCoupon} disabled={saleReward} onChange={event=>setSaleCoupon(event.target.value.toUpperCase())}/></label>}
          <strong>{requiresQuote ? priced?.total == null ? 'Checking discount…' : rupees(priced.total) : rupees(estimate)}</strong><Message text={message || priced?.error || (!online && requiresQuote ? 'Connect to apply this discount.' : '')}/>
          <button className="button lime" disabled={!lines.length || busy || (requiresQuote && (!online || priced?.total == null))}>{online ? 'Record cash sale' : 'Queue offline sale'}</button>
        </form>}
    </Modal>}
    {adjusting && <Modal title={`Adjust stock · ${adjusting}`} onClose={() => setAdjusting('')}><form className="stack" onSubmit={async event => {
      event.preventDefault(); setMessage(''); setBusy(true); const form = new FormData(event.currentTarget);
      try { await adjustStock(adjusting,Number(form.get('delta')),String(form.get('reason'))); setAdjusting(''); setStatus('Stock adjusted.'); }
      catch (error) { setMessage(err(error)); } finally { setBusy(false); }
    }}><label>Change in stock (positive or negative)<input type="number" name="delta" required/></label><label>Reason<input name="reason" required/></label>
      <Message text={message}/><button className="button lime" disabled={busy}>Save adjustment</button></form></Modal>}
    {draft && <Modal title={draft.kind} onClose={() => setDraft(undefined)}><form className="stack" onSubmit={event => { event.preventDefault(); void commitWork(draft); }}>
      <label>Title<input value={draft.title} required onChange={event => setDraft({...draft,title:event.target.value})}/></label>
      <label>{draft.kind === 'Procurement' ? 'Supplier email or assigned manager' : 'Assigned to'}<input value={draft.owner} onChange={event => setDraft({...draft,owner:event.target.value})}/></label>
      <label>Due date<input type="date" value={draft.due} onChange={event => setDraft({...draft,due:event.target.value})}/></label>
      <label>Notes<textarea value={draft.notes} onChange={event => setDraft({...draft,notes:event.target.value})}/></label>
      <label>Status<select value={draft.status} onChange={event => setDraft({...draft,status:event.target.value as Work['status']})}>{(['Open','Reviewed','Approved','Completed'] as const).map(state => <option disabled={(state === 'Reviewed' && !canManage) || (state === 'Approved' && role !== 'admin') || (draft.kind === 'Procurement' && state === 'Approved' && work.find(entry => entry.id === draft.id)?.status !== 'Reviewed' && draft.status !== 'Approved')} key={state}>{state}</option>)}</select></label>
      <Message text={message}/><button className="button lime" disabled={busy}>Save record</button>
      {draft.kind === 'Procurement' && work.some(entry => entry.id === draft.id && entry.status === 'Approved') && draft.owner.includes('@') &&
        <a className="button" href={`mailto:${draft.owner}?subject=${encodeURIComponent(draft.title)}&body=${encodeURIComponent(draft.notes)}`}>Open supplier email</a>}
    </form></Modal>}
  </Workspace>;
}
