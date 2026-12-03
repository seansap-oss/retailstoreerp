'use client';

import { CalendarDays, Check, CloudOff, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { cloud, clubQuote, clubStatus, confirmPayment, db, listWork, resolveSale, updateWork, useAccess, useCatalog } from '@/lib/client';
import { paymentMethods, quote, rupees, saleSchema, workSchema, type ClubStatus, type Sale, type SaleInput, type Work } from '@/lib/model';
import { branchOf, indiaZone, mainBranch, paymentOf, receiptTransferSchema, salesPeriod, stockRows, type Period, type StockBatch } from '@/lib/retail-data';
import { demoRegister, registerHistory, registerInventory, registerSale, registerStock, syncRegister } from '@/lib/retail-register';
import { downloadFile, workbookDownload } from '@/lib/retail-files';
import { storeBranches } from '@/lib/store-settings';
import RetailImport from './retail-import';
import { Message, Modal, Workspace } from './common';

const tabs = ['Overview','Point of Sale','Sales','Inventory','Import & Export','Sync queue','Consignments','Purchasing','Staff','Calendar'] as const;
const err = (value: unknown) => value instanceof Error ? value.message : 'Something went wrong.';
const date = (value: string) => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'});
const spreadsheetCell = (value: string | number) => '"' + (typeof value === 'string' && /^[=@+-]/.test(value) ? "'" : '') + String(value).replaceAll('"','""') + '"';

function Barcode({value}:{value:string}) {
  const ref=useRef<SVGSVGElement>(null);
  useEffect(()=>{if(ref.current)JsBarcode(ref.current,value,{format:'CODE128',height:46,displayValue:false,margin:8,width:1.4});},[value]);
  return <svg ref={ref} aria-label={'Barcode '+value}/>;
}

export default function Retail({preview = false}: {preview?:boolean}) {
  const { value: catalog,loaded } = useCatalog(false,preview);
  const { session, role, ready } = useAccess(preview);
  const actor = preview ? demoRegister : session?.user.id ?? 'demo';
  const ctx = useMemo(()=>({actor,local:preview||!cloud,catalog}),[actor,preview,catalog]);
  const allowed = role === 'admin' || role === 'manager' || role === 'staff';
  const [tab,setTab] = useState('Overview');
  const [period,setPeriod] = useState<Period>('This week');
  const [branch,setBranch] = useState(mainBranch);
  const [register,setRegister] = useState('Register 01');
  const [category,setCategory] = useState('');
  const [size,setSize] = useState('');
  const [online,setOnline] = useState(true);
  const [offlineReady,setOfflineReady] = useState(false);
  const [sales,setSales] = useState<Sale[]>([]);
  const [work,setWork] = useState<Work[]>([]);
  const [inventory,setInventory] = useState<Awaited<ReturnType<typeof registerInventory>>>();
  const [cachedAt,setCachedAt] = useState<string>();
  const [inventoryBranch,setInventoryBranch] = useState('');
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
  const [payment,setPayment] = useState<(typeof paymentMethods)[number]>('Cash');
  const [cash,setCash] = useState('');
  const [paymentConfirmed,setPaymentConfirmed] = useState(false);
  const [recordedAt,setRecordedAt] = useState('');
  const [receiving,setReceiving] = useState(false);
  const [tagSku,setTagSku] = useState('');
  const [openingCash,setOpeningCash] = useState('');
  const branches = catalog.footer.branches?.length ? catalog.footer.branches : storeBranches;
  const branchName=(id:string)=>branches.find(entry=>entry.id===id)?.name??id;
  const registerKey=preview?'manikunj.demo-register':'manikunj.register';
  useEffect(()=>{const saved=localStorage.getItem(registerKey);if(saved)setRegister(saved);},[registerKey]);
  const drawerKey=`${registerKey}:drawer:${branch}:${register}:${salesPeriod('Today').start}`;
  useEffect(()=>{setOpeningCash(localStorage.getItem(drawerKey)??'');},[drawerKey]);
  useEffect(()=>{
    if(!allowed||!online||!('serviceWorker' in navigator)||process.env.NODE_ENV!=='production')return;
    let active=true;
    let channel:MessageChannel|undefined;
    async function prepareOffline() {
      const registration=await navigator.serviceWorker.ready;
      if(!active||!registration.active)return;
      channel?.port1.close();
      channel=new MessageChannel();
      channel.port1.onmessage=event=>{if(active)setOfflineReady(event.data===true);};
      registration.active.postMessage({type:'prepare-retail'},[channel.port2]);
    }
    void prepareOffline();
    navigator.serviceWorker.addEventListener('controllerchange',prepareOffline);
    return()=>{active=false;channel?.port1.close();navigator.serviceWorker.removeEventListener('controllerchange',prepareOffline);};
  },[allowed,online]);
  useEffect(() => {
    if (!ready || !allowed || !loaded) return;
    let active = true;
    async function refresh() {
      for (const remote of [false,true]) {
        try {
          const [history,counts]=await Promise.all([registerHistory(ctx,remote),registerInventory(ctx,branch==='all'?mainBranch:branch,remote)]);
          if (active) {setSales(history.sales);setCachedAt(history.syncedAt);setInventory(counts);setInventoryBranch(branch);}
        } catch(error){if(active)setStatus(err(error));}
      }
      if (!ctx.local && navigator.onLine) {
        void listWork().then(entries => { if (active) setWork(entries); }).catch(() => {});
      }
    }
    const network=()=>{setOnline(navigator.onLine);void syncRegister(ctx).then(refresh).catch(error=>{if(active)setStatus(err(error));});};
    network();
    window.addEventListener('online',network); window.addEventListener('offline',network); window.addEventListener('manikunj:update',refresh);
    const interval=window.setInterval(()=>{if(navigator.onLine&&!document.hidden)network();},60_000);
    return () => { active = false; window.clearInterval(interval);window.removeEventListener('online',network); window.removeEventListener('offline',network); window.removeEventListener('manikunj:update',refresh); };
  }, [ctx,branch,allowed,ready,loaded]);
  const stock = stockRows(catalog,(inventoryBranch===branch?inventory?.balances:undefined) ?? (branch===mainBranch?undefined:{}));
  const movements = inventoryBranch===branch?inventory?.movements??[]:[];
  const low = stock.filter(item => item.stock <= item.reorder);
  const queued = sales.filter(sale => sale.state === 'Pending');
  const conflicts = sales.filter(sale => sale.state === 'Needs review');
  const bounds=salesPeriod(period);
  const recorded = sales.filter(sale => sale.state !== 'Needs review' && (branch==='all'||branchOf(sale)===branch) && Date.parse(sale.createdAt)>=bounds.start && Date.parse(sale.createdAt)<=bounds.end);
  const total = recorded.reduce((sum,sale) => sum+sale.total,0);
  const series=Array.from({length:bounds.slots},(_,index)=>{
    const start=bounds.start+index*bounds.interval;
    const label=period==='Today'?new Intl.DateTimeFormat('en-IN',{hour:'2-digit',hourCycle:'h23',timeZone:indiaZone}).format(start)+':00':date(new Date(start).toISOString());
    return {label,value:recorded.filter(sale=>Date.parse(sale.createdAt)>=start&&Date.parse(sale.createdAt)<start+bounds.interval).reduce((sum,sale)=>sum+sale.total,0)};
  });
  const max = Math.max(1,...series.map(entry => entry.value));
  const filteredStock = stock.filter(entry => (!category||entry.category===category||entry.category.startsWith(category+' / '))&&(!size||entry.size===size)&&[entry.title,entry.sku,entry.barcode,entry.brand,entry.size].join(' ').toLowerCase().includes(query.toLowerCase()));
  const canManage = role === 'admin' || role === 'manager';
  const workKind = tab === 'Purchasing' ? 'Procurement' : tab === 'Staff' ? 'Staff' : tab === 'Consignments' ? 'Consignment' : 'Calendar';
  let estimate = 0;
  try { estimate = quote(catalog,lines).total; } catch {}
  const requiresQuote = !!saleCoupon.trim() || saleReward;
  const chargeKey = JSON.stringify({lines,saleCoupon,saleReward,clubEmail,branch});
  const priced = checkedPrice?.key===chargeKey ? checkedPrice : undefined;
  useEffect(() => {
    if (!selling || !online || ctx.local || !requiresQuote || !lines.length) return;
    let current = true;
    const timer = setTimeout(() => {
      void clubQuote(catalog,lines,saleCoupon,saleReward,clubEmail.trim(),branch)
        .then(result=>{if(current) setCheckedPrice({key:chargeKey,total:result.total,error:''});})
        .catch(error=>{if(current) setCheckedPrice({key:chargeKey,total:null,error:err(error)});});
    },250);
    return ()=>{current=false;clearTimeout(timer);};
  },[selling,online,lines,requiresQuote,saleCoupon,saleReward,clubEmail,chargeKey,catalog,ctx.local,branch]);

  function changeTab(next: string) { if(branch==='all'&&!['Overview','Sales'].includes(next))setBranch(mainBranch);setTab(next); setStatus(''); setQuery(''); }
  function startSale() { changeTab('Point of Sale');setLines([]);setPick('');setReceipt(undefined);setClubEmail('');setSaleCoupon('');setSaleReward(false);setMember(undefined);setCheckedPrice(undefined);setSaleId(crypto.randomUUID());setRecordedAt('');setCash('');setPayment('Cash');setPaymentConfirmed(false);setMessage('');setSelling(true); }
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
          {canManage && <button className="text-button" onClick={() => { setMessage(''); setAdjusting(entry.sku); }}>Adjust</button>}
          <button className="text-button" onClick={()=>printTag(entry.sku)}>Print tag</button>
          {entry.stock <= entry.reorder && !ctx.local && <button className="text-button" disabled={!online} onClick={() => newWork('Procurement',`Restock ${entry.sku}`,`${entry.title}, size ${entry.size}: ${entry.stock} on hand.`)}>Request restock</button>}
        </div></td>}
      </tr>)}</tbody></table>{!items.length && <p>No stock matches.</p>}</div>;
  }
  const batchQueue=(inventory?.batches??[]).filter(item=>item.state!=='Synced');
  const localCount=recorded.filter(sale=>sale.state==='Pending').length;
  const units=recorded.reduce((sum,sale)=>sum+sale.lines.reduce((count,line)=>count+line.quantity,0),0);
  const today=salesPeriod('Today');
  const cashSales=sales.filter(sale=>sale.state!=='Needs review'&&sale.channel==='POS'&&paymentOf(sale)==='Cash'&&
    (branch==='all'||branchOf(sale)===branch)&&(sale.register??'Register 01')===register&&Date.parse(sale.createdAt)>=today.start&&Date.parse(sale.createdAt)<=today.end)
    .reduce((sum,sale)=>sum+sale.total,0);
  async function syncNow() {
    await syncRegister(ctx);
    const [history,counts]=await Promise.all([registerHistory(ctx,online),registerInventory(ctx,branch==='all'?mainBranch:branch,online)]);
    setSales(history.sales);setCachedAt(history.syncedAt);setInventory(counts);setInventoryBranch(branch);
  }
  async function postStock(batch:StockBatch) {
    await registerStock(ctx,batch);
    await syncNow();
  }
  function salesWorkbook() {
    void workbookDownload('manikunj-sales.xlsx',['Receipt','Date IST','Branch','Register','Payment','Total INR','Sync'],
      recorded.map(sale=>[sale.id,new Date(sale.createdAt).toLocaleString('en-IN',{timeZone:indiaZone}),branchName(branchOf(sale)),sale.register??'',paymentOf(sale),sale.total/100,sale.state])).catch(error=>setStatus(err(error)));
  }
  function printRecord(record:Sale) {
    setPrint({title:'ManiKunj · '+record.id.slice(0,8).toUpperCase(), lines:[branchName(branchOf(record)),record.register??register,new Date(record.createdAt).toLocaleString('en-IN',{timeZone:indiaZone}),
      ...record.lines.map(line=>line.sku+' × '+line.quantity),paymentOf(record)+' · '+rupees(record.total),
      record.state==='Pending'?'Saved locally · awaiting sync':record.state==='Needs review'?'Needs review':record.paid||record.channel==='POS'?'Paid':'Payment pending']});
  }
  const [print,setPrint]=useState<{title:string;lines:string[];barcode?:string}>();
  function printTag(sku:string) {
    const item=stock.find(row=>row.sku===sku);
    if(item) setPrint({title:'ManiKunj · '+item.title,lines:[item.size+' · '+item.color,rupees(item.price),item.barcode||item.sku],barcode:item.barcode||item.sku});
  }
  useEffect(()=>{if(print){const timer=setTimeout(()=>window.print(),150);return()=>clearTimeout(timer);}},[print]);
  function addScan() {
    const term=pick.trim().toLowerCase();
    const matches=stock.filter(row=>row.stock>0&&[row.sku,row.barcode,row.title+' · '+row.size].some(value=>value?.toLowerCase()===term));
    if(matches.length!==1){setMessage('Select a matching item or scan a barcode in stock.');return;}
    const item=matches[0];
    const quantity=(lines.find(line=>line.sku===item.sku)?.quantity??0)+1;
    if(quantity>Math.min(100,item.stock)){setMessage('Available stock has already been added.');return;}
    setLines(current=>[...current.filter(line=>line.sku!==item.sku),{sku:item.sku,quantity}]);setPick('');setMessage('');
  }
  const tender=requiresQuote?priced?.total??undefined:estimate;
  const cashPaise=Math.round(Number(cash)*100);
  return <Workspace area="Retail operations" tabs={tabs} current={tab} setTab={changeTab} preview={preview} retail>
    {print && <section className="retail-print"><h1>{print.title}</h1>{print.lines.map((line,index)=><p key={index}>{line}</p>)}{print.barcode&&<Barcode value={print.barcode}/>}</section>}
    <div className="workspace-title"><div><p className="eyebrow">MANIKUNJ RETAIL · {date(new Date().toISOString()).toUpperCase()}</p><h1>{tab === 'Overview' ? 'Sales overview' : tab}</h1></div>
      <div className="toolbar"><select aria-label="Branch" disabled={selling&&lines.length>0} value={branch} onChange={event=>{setInventory(undefined);setBranch(event.target.value);setReceiving(false);}}>
        {['Overview','Sales'].includes(tab)&&<option value="all">All branches</option>}{branches.map(entry=><option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
        <button className="button lime" disabled={busy||(selling&&!receipt&&lines.length>0)} onClick={startSale}><Plus size={17}/> New sale</button></div>
    </div><Message text={status}/>
    <div className="retail-status"><span>{register}{online&&offlineReady&&(ctx.local||inventory?.syncedAt)?' · Offline ready':''}{!online&&!ctx.local&&(cachedAt?' · Shared sales snapshot '+new Date(cachedAt).toLocaleString('en-IN',{timeZone:indiaZone}):' · Sales on this register only')}</span>
      <button className={`button ${online ? '' : 'offline'}`} onClick={()=>changeTab('Sync queue')}>{online?<Check size={16}/>:<CloudOff size={16}/>} {online?'Online':'Offline'} · {queued.length+batchQueue.filter(item=>item.state==='Pending').length} queued</button></div>
    {['Overview','Sales','Import & Export'].includes(tab) && <div className="retail-period"><nav aria-label="Sales period" className="retail-segment">{(['Today','This week','This month'] as const).map(value=><button key={value} aria-pressed={period===value} onClick={()=>setPeriod(value)}>{value}</button>)}</nav>
      {tab==='Sales'&&<div className="toolbar"><button className="button" onClick={salesWorkbook}>Excel sales report</button><button className="button" onClick={taxCSV}>Export GST summary</button></div>}</div>}
    {tab === 'Overview' && <div className="stack">
      <div className="retail-metrics">{[
        ['Net sales',rupees(total),localCount+' saved locally'],['Transactions',recorded.length,'In selected period'],['Units sold',units,'In selected period'],
        [branch==='all'?'Cash sales':'Expected cash',rupees(cashSales+(branch==='all'?0:Math.round((Number(openingCash)||0)*100))),register+' · today'],
      ].map(([label,value,detail])=><div className="form-card" key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>)}</div>
      <div className="overview-grid"><section className="form-card stack"><div className="section-heading"><h2>{period==='Today'?'Sales by time':'Sales by day'}</h2><span>IST</span></div>
        <div className="retail-chart" role="img" aria-label={`Sales chart for ${period}, total ${rupees(total)}`}>{series.map(entry=><div key={entry.label} title={entry.label+' · '+rupees(entry.value)}><b style={{height:Math.max(1,entry.value/max*100)+'%'}}/><small>{entry.label}</small></div>)}</div></section>
      <section className="form-card stack"><div className="section-heading"><h2>Stock alerts</h2><small>{branchName(branch==='all'?mainBranch:branch)}</small></div>
        {low.slice(0,4).map(entry=><div className="bag-line" key={entry.sku}><strong>{entry.title} · {entry.size}</strong><span className="table-badge amber">{entry.stock>0?entry.stock+' left':'Out of stock'}</span></div>)}
        {!low.length&&<p>No stock is below its threshold.</p>}<button className="button" onClick={()=>changeTab('Inventory')}>View inventory</button></section></div>
      <section className="form-card stack"><div className="section-heading"><h2>Recent sales</h2><button className="button" onClick={salesWorkbook}>Export sales</button></div>
        <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Time</th><th>Payment</th><th>Total</th><th>Sync</th></tr></thead><tbody>
          {recorded.slice(0,6).map(record=><tr key={record.id}><td>{record.id.slice(0,8).toUpperCase()}</td><td>{new Date(record.createdAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:indiaZone})}</td><td>{paymentOf(record)}</td><td>{rupees(record.total)}</td><td><span className={`table-badge ${record.state==='Pending'?'amber':''}`}>{record.state==='Pending'?'Saved locally':record.state}</span></td></tr>)}
        </tbody></table></div>{!recorded.length&&<p>No sales in this period.</p>}</section></div>}
    {tab === 'Inventory' && <div className="stack"><div className="retail-inventory"><section className="form-card stack">
      <div className="section-heading"><h2>Stock by size</h2>{canManage&&<button className="button lime" onClick={()=>{setTagSku('');setMessage('');setReceiving(true);}}>Receive stock</button>}</div>
      <div className="toolbar"><input aria-label="Search inventory" placeholder="Scan barcode or search SKU" value={query} onChange={event => setQuery(event.target.value)}/>
        <select aria-label="Category filter" value={category} onChange={event=>setCategory(event.target.value)}><option value="">All categories</option>{[...new Set(stock.flatMap(row=>{const parts=row.category.split(' / ');return parts.map((_,index)=>parts.slice(0,index+1).join(' / '));}))].sort().map(item=><option key={item}>{item}</option>)}</select>
        <select aria-label="Size filter" value={size} onChange={event=>setSize(event.target.value)}><option value="">All sizes</option>{[...new Set(stock.map(row=>row.size))].sort().map(item=><option key={item}>{item}</option>)}</select></div>
      {stockTable(filteredStock,true)}</section>
      {receiving && <section className="form-card stack"><div className="section-heading"><h2>Receive stock</h2><button className="text-button" onClick={()=>setReceiving(false)}>Close</button></div>
        <form className="stack" onSubmit={async event=>{
          event.preventDefault();const values=new FormData(event.currentTarget);const item=stock.find(row=>[row.sku,row.barcode].some(value=>value?.toLowerCase()===tagSku.trim().toLowerCase()));
          if(!item){setMessage('Scan an existing barcode or select a SKU.');return;}
          setBusy(true);try{await postStock({id:crypto.randomUUID(),branchId:branch,recordedAt:new Date().toISOString(),reason:'Stock receipt · '+String(values.get('reference')),lines:[{sku:item.sku,delta:Number(values.get('qty'))}]});setMessage('Stock saved.');}catch(error){setMessage(err(error));}finally{setBusy(false);}
        }}><label>Barcode or SKU<input list="inventory-variants" value={tagSku} onChange={event=>setTagSku(event.target.value)} required/></label>
          <datalist id="inventory-variants">{stock.map(row=><option key={row.sku} value={row.sku}>{row.title} · {row.size}</option>)}</datalist>
          {stock.filter(row=>row.sku===tagSku||row.barcode===tagSku).map(row=><p key={row.sku}>{row.category}<br/>{row.title} · {row.size} · {row.stock} on hand</p>)}
          <label>Quantity received<input name="qty" type="number" min="1" max="100000" required/></label>
          <label>Supplier reference<input name="reference" maxLength={120} required/></label><Message text={message}/>
          <div className="toolbar"><button className="button lime" disabled={busy}>{online&&!ctx.local?'Save stock':'Save locally'}</button><button className="button" type="button" onClick={()=>{const item=stock.find(row=>row.sku===tagSku||row.barcode===tagSku);if(item)printTag(item.sku);}}>Print tag</button></div>
        </form></section>}</div>
      <RetailImport key={branch} items={stock} canManage={canManage} branch={branch} onImport={postStock}/>
      <section className="form-card stack"><h2>Stock movements</h2><div className="table-wrap"><table><thead><tr><th>SKU</th><th>Change</th><th>Reason</th><th>Date</th><th>Recorded by</th><th>Sync</th></tr></thead><tbody>
        {movements.map(entry=><tr key={entry.id}><td>{entry.sku}</td><td>{entry.delta>0?'+':''}{entry.delta}</td><td>{entry.reason}</td><td>{date(entry.createdAt)}</td><td>{entry.actor===actor?'You':entry.actor?.slice(0,12)||'—'}</td><td>{entry.state??'Synced'}</td></tr>)}
      </tbody></table></div>{!movements.length&&<p>No stock movements recorded.</p>}</section></div>}

    {(tab === 'Sales' || tab === 'Sync queue') && <section className="form-card stack">
      {tab === 'Sync queue' && <div className="toolbar"><button className="button" disabled={!online||busy} onClick={async () => {setBusy(true);try{await syncNow();setStatus('Sync check finished.');}catch(error){setStatus(err(error));}finally{setBusy(false);}}}><RefreshCw size={16}/> Sync now</button></div>}
      <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Branch / register</th><th>Date</th><th>Total</th><th>Status</th><th>{tab==='Sales' ? 'Payment' : 'Actions'}</th></tr></thead><tbody>
        {(tab === 'Sales' ? recorded : [...queued,...conflicts]).map(sale => <tr key={sale.id}><td><button className="text-button" onClick={()=>printRecord(sale)}>{sale.id.slice(0,8).toUpperCase()}</button></td><td>{branchName(branchOf(sale))}<br/>{sale.register??sale.channel}</td><td>{date(sale.createdAt)}</td><td>{rupees(sale.total)}</td><td>{sale.state==='Pending'?'Saved locally':sale.state}{sale.error && <p>{sale.error}</p>}</td>
          {tab === 'Sales' && <td>{sale.paid || sale.channel==='POS' ? paymentOf(sale) : canManage && !ctx.local ? <button className="text-button" disabled={!online || busy} onClick={async()=>{
            if (!confirm('Confirm that payment was received for this order?')) return;
            setBusy(true);
            try { await confirmPayment(sale.id); setStatus('Payment confirmed.'); }
            catch(error){setStatus(err(error));} finally {setBusy(false);}
          }}>Confirm payment</button> : 'Pending'}</td>}
          {tab === 'Sync queue' && <td>{sale.state === 'Needs review' && <div className="toolbar"><button className="text-button" onClick={async () => { await resolveSale(sale.id, false); await syncNow().catch(error=>setStatus(err(error))); }}>Retry</button>
            <button className="text-button" onClick={async () => { if (confirm('Discard this unsynced sale from this device?')) await resolveSale(sale.id,true); }}>Discard</button></div>}</td>}</tr>)}
      </tbody></table></div>
      {(tab === 'Sales' ? !recorded.length : !queued.length && !conflicts.length) && <p>{tab === 'Sales' ? 'No sales in this period.' : 'No sales waiting to sync.'}</p>}
      {tab==='Sync queue'&&<><h2>Stock batches</h2>{batchQueue.map(batch=><div className="bag-line" key={batch.id}><div><strong>{batch.reason}</strong><p>{branchName(batch.branchId)} · {batch.state} · {batch.lines.length} stock codes</p>{batch.error&&<p>{batch.error}</p>}</div>
        {batch.state==='Needs review'&&<div className="toolbar"><button className="text-button" onClick={async()=>{await db().retailBatches.update(batch.id,{state:'Pending',error:undefined});await syncNow().catch(error=>setStatus(err(error)));}}>Retry</button><button className="text-button" onClick={async()=>{if(confirm('Discard this unsynced stock batch?')){await db().retailBatches.delete(batch.id);await syncNow().catch(error=>setStatus(err(error)));}}}>Discard</button></div>}</div>)}{!batchQueue.length&&<p>No stock batches waiting to sync.</p>}</>}
    </section>}
    {tab==='Import & Export' && <div className="stack"><RetailImport key={branch} items={stock} canManage={canManage} branch={branch} onImport={postStock}/>
      <section className="form-card stack"><h2>Reports and register transfer</h2><div className="toolbar">
        <button className="button" onClick={salesWorkbook}>Export sales workbook</button>
        <button className="button" onClick={()=>void workbookDownload('manikunj-stock.xlsx',['SKU','Barcode','Item','Category','Size','On hand','Reorder at'],stock.map(item=>[item.sku,item.barcode??'',item.title,item.category,item.size,item.stock,item.reorder])).catch(error=>setStatus(err(error)))}>Export stock workbook</button>
        <button className="button" onClick={taxCSV}>Export GST CSV</button>
        <button className="button" onClick={()=>{
          const receipts=queued.filter(sale=>sale.channel==='POS'&&!sale.email&&!sale.useReward&&!sale.coupon&&sale.recordedAt&&branchOf(sale)===branch).slice(0,500).map(sale=>saleSchema.parse(sale));
          if(!receipts.length){setStatus('No transferable receipts are waiting to sync for this branch.');return;}
          downloadFile('manikunj-register-transfer.json',[JSON.stringify({format:'manikunj-register-1',receipts},null,2)],'application/json');setStatus('Register file saved. Attach it to an email or copy it to another computer.');
        }}>Download offline register file</button></div>
        <label>Import register file<input type="file" accept=".json,application/json" disabled={busy} onChange={async event=>{
          const file=event.target.files?.[0];if(!file)return;
          event.target.value='';setBusy(true);
          try{
            if(file.size>2_000_000)throw new Error('Choose a register file under 2 MB.');
            const transfer=receiptTransferSchema.parse(JSON.parse(await file.text()));
            let imported=0;let duplicates=0;const issues:string[]=[];
            const history=new Set(sales.map(receipt=>receipt.id));
            for(const record of transfer.receipts){
              if(history.has(record.id)){duplicates++;continue;}
              if(!branches.some(entry=>entry.id===(record.branchId??mainBranch))){issues.push('Unknown branch for '+record.id.slice(0,8));continue;}
              try{await registerSale(ctx,record,true);history.add(record.id);imported++;}catch(error){issues.push(record.id.slice(0,8)+': '+err(error));}
            }
            await syncNow();setStatus(`${imported} receipts imported. ${duplicates} duplicates skipped.`+(issues.length?' '+issues.slice(0,5).join(' · '):''));
          }catch(error){setStatus(err(error));}finally{setBusy(false);}
        }}/></label>
        <a className="text-button" href="mailto:?subject=ManiKunj%20register%20report">Open email draft and attach an export</a>
      </section></div>}
    {['Purchasing','Consignments','Staff','Calendar'].includes(tab) && <section className="form-card stack">
      <div className="toolbar">
        <button className="button lime" disabled={!online || ctx.local} onClick={() => newWork(workKind)}><Plus size={17}/> Add {workKind.toLowerCase()}</button>
        {tab === 'Staff' && <button className="button" disabled={!online || ctx.local} onClick={() => newWork('Message')}>Add staff message</button>}
      </div>
      <div className="table-wrap"><table><thead><tr><th>Title</th><th>Assigned to</th><th>Due</th><th>Status</th><th/></tr></thead><tbody>
        {work.filter(entry => entry.kind === workKind || tab === 'Calendar' && entry.due || tab === 'Staff' && entry.kind === 'Message').sort((a,b) => a.due.localeCompare(b.due)).map(entry =>
          <tr key={entry.id}><td>{entry.title}</td><td>{entry.owner || 'Unassigned'}</td><td>{entry.due ? <><CalendarDays size={14}/> {entry.due}</> : '—'}</td><td>{entry.status}</td><td><button className="text-button" disabled={!online} onClick={() => { setMessage(''); setDraft(entry); }}>Open</button></td></tr>)}
      </tbody></table></div>
    </section>}
    {tab==='Point of Sale' && !selling && <section className="form-card stack"><h2>Open the register</h2><label>Register name<input maxLength={50} value={register} onChange={event=>{setRegister(event.target.value);localStorage.setItem(registerKey,event.target.value);}}/></label>
      <label>Cash in drawer at opening (₹)<input type="number" min="0" step=".01" value={openingCash} onChange={event=>{const value=event.target.value;if(Number(value)>=0){setOpeningCash(value);localStorage.setItem(drawerKey,value);}}}/></label>
      <button className="button lime" onClick={startSale}>Start sale</button></section>}
    {tab==='Point of Sale' && selling && <section className="form-card stack">
      <h2>{receipt?'Sale recorded':'Current sale'}</h2>
      {receipt ? <div className="stack"><p>{receipt.id.slice(0,8).toUpperCase()} · {rupees(receipt.total)} · {receipt.state}</p>
        {receipt.clubRedeemed && <p>Discount Club reward used.</p>}{receipt.clubEarned && <p>A Discount Club reward was added for the next purchase.</p>}
        <div className="toolbar"><button className="button" onClick={()=>printRecord(receipt)}>Print receipt</button><button className="button lime" onClick={startSale}>New sale</button><button className="button" onClick={()=>setSelling(false)}>Register settings</button></div></div> :
        <form className="stack" onSubmit={async event => {
          event.preventDefault(); setBusy(true); setMessage('');
          const timestamp=recordedAt||new Date().toISOString();setRecordedAt(timestamp);
          try { setReceipt(await registerSale(ctx,{id:saleId,lines,channel:'POS',customer:'',email:online?clubEmail.trim():'',address:'',coupon:saleCoupon,interstate:false,useReward:saleReward,branchId:branch,register:register.trim()||'Register 01',paymentMethod:payment,recordedAt:timestamp,expectedTotal:tender,cashReceived:payment==='Cash'?cashPaise:undefined})); }
          catch (error) { setMessage(err(error)); } finally { setBusy(false); }
        }}>
          <div className="toolbar"><label>Scan barcode or search SKU<input list="pos-skus" value={pick} onChange={event=>setPick(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();addScan();}}}/></label><button className="button" type="button" disabled={!pick} onClick={addScan}>Add item</button></div>
          <datalist id="pos-skus">{stock.filter(row=>row.stock>0).map(row=><option key={row.sku} value={row.sku}>{row.title} · {row.size}</option>)}</datalist>
          {lines.map(line => <div className="bag-line" key={line.sku}><div><strong>{stock.find(row=>row.sku===line.sku)?.title??line.sku}</strong><p>{line.sku}</p></div><div className="quantity">
            <button type="button" aria-label={'Decrease '+line.sku} onClick={()=>setLines(current=>current.map(entry=>entry.sku===line.sku?{...entry,quantity:entry.quantity-1}:entry).filter(entry=>entry.quantity>0))}>−</button><strong>{line.quantity}</strong>
            <button type="button" aria-label={'Increase '+line.sku} disabled={line.quantity>=Math.min(100,stock.find(row=>row.sku===line.sku)?.stock??0)} onClick={()=>setLines(current=>current.map(entry=>entry.sku===line.sku?{...entry,quantity:entry.quantity+1}:entry))}>+</button></div>
            <strong>{rupees((stock.find(row=>row.sku===line.sku)?.price??0)*line.quantity)}</strong><button type="button" className="text-button" onClick={() => setLines(current => current.filter(entry => entry.sku !== line.sku))}>Remove</button></div>)}
          {catalog.club?.enabled && !ctx.local && <div className="stack"><label>Discount Club email (optional)<input type="email" value={clubEmail} onChange={event=>{setClubEmail(event.target.value);setMember(undefined);setSaleReward(false);}}/></label>
            <button type="button" className="button" disabled={!online || !clubEmail.trim()} onClick={async()=>{
              setMessage('');
              try { const status=await clubStatus(clubEmail.trim());setMember(status);if(!status.member)setMessage('This email is not enrolled in Discount Club.'); else if(!status.available)setMessage('No reward is available yet.'); }
              catch(error){setMessage(err(error));}
            }}>Check rewards</button>
            {!!member?.available && <label className="check"><input type="checkbox" disabled={!online} checked={saleReward} onChange={event=>{setSaleReward(event.target.checked);setSaleCoupon('');}}/> Apply {member.percent}% Discount Club reward</label>}
          </div>}
          {online && !ctx.local && <label>Coupon code<input value={saleCoupon} disabled={saleReward} onChange={event=>setSaleCoupon(event.target.value.toUpperCase())}/></label>}
          <fieldset className="retail-payment"><legend>Payment method</legend>{paymentMethods.map(method=><button type="button" key={method} className="button" aria-pressed={payment===method} onClick={()=>{setPayment(method);setPaymentConfirmed(false);}}>{method}</button>)}</fieldset>
          {payment==='Cash'?<label>Cash received (₹)<input type="number" min="0" step=".01" required value={cash} onChange={event=>setCash(event.target.value)}/></label>:
            <label className="check"><input type="checkbox" checked={paymentConfirmed} onChange={event=>setPaymentConfirmed(event.target.checked)}/> Payment confirmed separately</label>}
          {payment==='Cash'&&cash&&tender!=null&&cashPaise>=tender&&<p>Change due <strong>{rupees(cashPaise-tender)}</strong></p>}
          <strong>{requiresQuote ? priced?.total == null ? 'Checking discount…' : rupees(priced.total) : rupees(estimate)}</strong><Message text={message || priced?.error || (!online && requiresQuote ? 'Connect to apply this discount.' : '')}/>
          <div className="toolbar"><button className="button lime" disabled={!lines.length || busy || tender==null || (payment==='Cash'?(!cash||cashPaise<tender):!paymentConfirmed) || (requiresQuote&&!online)}>{online ? 'Complete sale' : 'Save offline sale'}</button>
            <button type="button" className="button" disabled={busy} onClick={()=>{if(!lines.length||confirm('Clear this unsaved sale?')){setLines([]);setSelling(false);}}}>Cancel sale</button></div>
        </form>}
    </section>}
    {adjusting && <Modal title={`Adjust stock · ${adjusting}`} onClose={() => setAdjusting('')}><form className="stack" onSubmit={async event => {
      event.preventDefault(); setMessage(''); setBusy(true); const form = new FormData(event.currentTarget);
      try { await postStock({id:crypto.randomUUID(),branchId:branch,recordedAt:new Date().toISOString(),reason:String(form.get('reason')),lines:[{sku:adjusting,delta:Number(form.get('delta'))}]}); setAdjusting(''); setStatus('Stock adjusted.'); }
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
