'use client';

import { useState } from 'react';
import { type StockBatch, stockRows } from '@/lib/retail-data';
import { readStockWorkbook,workbookDownload } from '@/lib/retail-files';
import { Message } from './common';

type Rows = ReturnType<typeof stockRows>;
const normalized=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]+/g,'');

export default function RetailImport({items,canManage,branch,onImport}:{items:Rows;canManage:boolean;branch:string;onImport:(batch:StockBatch)=>Promise<void>}) {
  const [workbook,setWorkbook]=useState<Awaited<ReturnType<typeof readStockWorkbook>>>();
  const [name,setName]=useState('');
  const [skuColumn,setSku]=useState(-1);
  const [quantityColumn,setQuantity]=useState(-1);
  const [categoryColumn,setCategory]=useState(-1);
  const [mode,setMode]=useState<'count'|'receive'>('count');
  const [status,setStatus]=useState('');
  const [working,setWorking]=useState(false);
  const selected=new Set<string>();
  const reviewed=(workbook?.rows??[]).map(({row,number})=>{
    const code=row[skuColumn]??'';
    const item=items.find(entry=>entry.sku.toLowerCase()===code.toLowerCase()||entry.barcode?.toLowerCase()===code.toLowerCase());
    const raw=row[quantityColumn]??'';
    const quantity=Number(raw);
    const category=row[categoryColumn]??'';
    const duplicate=item && selected.has(item.sku);
    if(item) selected.add(item.sku);
    const issue=skuColumn<0||quantityColumn<0?'Match the SKU and quantity columns.':!item?'Unknown SKU or barcode':duplicate?'Duplicate SKU':!raw||!Number.isSafeInteger(quantity)||quantity<0||quantity>100000?'Invalid quantity':
      category && normalized(category)!==normalized(item.category) && normalized(category)!==normalized(item.category.split(' / ').at(-1)??'')?'Category differs from the catalog':'';
    return {number,code,item,delta:mode==='count'?quantity-(item?.stock??0):quantity,issue};
  });
  const errors=reviewed.filter(entry=>entry.issue);
  const good=reviewed.filter(entry=>!entry.issue&&entry.item&&entry.delta!==0);
  function column(label:string,value:number,update:(value:number)=>void, optional=false) {
    return <label>{label}<select aria-label={label} disabled={working} value={value} onChange={event=>update(Number(event.target.value))}><option value={-1}>{optional?'Use catalog category':'Select column'}</option>{workbook?.head.map((text,index)=><option key={index} value={index}>{text||'Column '+(index+1)}</option>)}</select></label>;
  }
  return <section className="form-card stack"><div className="section-heading"><h2>Import stock from Excel</h2>
    <button className="button" onClick={()=>void workbookDownload('manikunj-stock-template.xlsx',['SKU','Category','Quantity'],items.map(item=>[item.sku,item.category,item.stock])).catch(error=>setStatus(error.message))}>Download template</button></div>
    {canManage && <label>Choose an Excel or CSV file<input type="file" accept=".xlsx,.csv" disabled={working} onChange={async event=>{
      const file=event.target.files?.[0]; if(!file)return;
      event.target.value='';setWorking(true);setStatus('');setWorkbook(undefined);
      try {
        const result=await readStockWorkbook(file);
        setWorkbook(result);setName(file.name);
        const find=(names:string[])=>result.head.findIndex(value=>names.includes(normalized(value)));
        setSku(find(['sku','barcode','itemcode','stockcode','productcode']));setQuantity(find(['quantity','qty','stock','onhand','count']));setCategory(find(['category','categorypath','department']));
      } catch(error) {setStatus(error instanceof Error?error.message:'The workbook could not be opened.');}
      finally {setWorking(false);}
    }}/></label>}
    {workbook && <><p><strong>{name}</strong> · {good.length} changes ready · {errors.length} rows to review</p>
      <div className="form-grid">{column('SKU or barcode column',skuColumn,setSku)}{column('Quantity column',quantityColumn,setQuantity)}{column('Category column',categoryColumn,setCategory,true)}
        <label>Import type<select value={mode} disabled={working} onChange={event=>setMode(event.target.value as typeof mode)}><option value="count">Set counted quantity</option><option value="receive">Add received units</option></select></label></div>
      <div className="table-wrap retail-import-rows"><table><thead><tr><th>Row</th><th>SKU</th><th>Category</th><th>Change</th><th>Status</th></tr></thead><tbody>
        {reviewed.map(result=><tr key={result.number}><td>{result.number}</td><td>{result.code}</td><td>{result.item?.category}</td><td>{result.issue?'—':result.delta}</td><td>{result.issue||'Ready'}</td></tr>)}</tbody></table></div>
      <button className="button lime" disabled={!good.length || !!errors.length || working} onClick={async()=>{
        setWorking(true);setStatus('');
        try {
          await onImport({id:crypto.randomUUID(),branchId:branch,reason:`Stock workbook · ${name}`.slice(0,160),recordedAt:new Date().toISOString(),lines:good.map(row=>({sku:row.item!.sku,delta:row.delta,expectedStock:mode==='count'?row.item!.stock:undefined}))});
          setWorkbook(undefined);setStatus('Workbook applied to this register.');
        } catch(error){setStatus(error instanceof Error?error.message:'Import failed.');}finally{setWorking(false);}
      }}>Apply reviewed rows</button></>}
    <Message text={status}/>
  </section>;
}
