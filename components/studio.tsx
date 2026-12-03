'use client';

import { ArrowDown, ArrowUp, ArrowUpRight, CloudUpload, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cloud, getDraft, listLeads, publish, saveDraft, upload, useAccess, useCatalog } from '@/lib/client';
import { catalogSchema, rupees, type Catalog, type Item } from '@/lib/model';
import { seed } from '@/lib/seed';
import { defaultTickerBackground, tickerColors } from '@/lib/presentation';
import { categoryLabel, categoryTrail, departments, type Department } from '@/lib/categories';
import { CategoryTree } from './category-tree';
import StoreSettings from './store-settings';
import { Message, Workspace } from './common';

const tabs = ['Campaigns','Items','Categories','Brands','Coupons','Customers','Store details'] as const;
type Editable = 'items' | 'categories' | 'brands' | 'slides' | 'tickers' | 'coupons';
const id = () => crypto.randomUUID();
const sizeSets = {
  'Clothing XS–XXL': ['XS','S','M','L','XL','XXL'],
  'Waist 26–38': ['26','28','30','32','34','36','38'],
  'Footwear UK 3–12': ['UK 3','UK 4','UK 5','UK 6','UK 7','UK 8','UK 9','UK 10','UK 11','UK 12'],
  'Kids ages 4–14': ['4–5 yr','6–7 yr','8–9 yr','10–11 yr','12–14 yr'],
  'Baby 0–24 months': ['0–3 mo','3–6 mo','6–12 mo','12–18 mo','18–24 mo'],
};
const explain = (error: unknown) => error instanceof Error ? error.message : 'Save failed.';
function csv(value: string) {
  return '"' + (/^[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"','""') + '"';
}

export default function Studio({preview = false}: {preview?: boolean}) {
  const live = useCatalog(true,preview);
  const { role } = useAccess(preview);
  const [draft, setDraft] = useState(seed);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState('Campaigns');
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [leads, setLeads] = useState<Awaited<ReturnType<typeof listLeads>>>([]);
  const [leadQuery, setLeadQuery] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [sizeSet, setSizeSet] = useState<keyof typeof sizeSets>('Clothing XS–XXL');
  useEffect(() => {
    if (role !== 'admin' || !live.loaded || loaded) return;
    let active = true;
    void getDraft(preview).then(saved => {
      if (!active) return;
      setDraft(saved?.value ?? live.value);
      setRevision(saved?.revision ?? live.revision);
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { active = false; };
  }, [live.loaded, live.revision, live.value, loaded, role, preview]);
  useEffect(() => {
    if (!preview && tab === 'Customers') void listLeads().then(setLeads).catch(error => setNotice(explain(error)));
  }, [tab, preview]);
  function change<T extends Editable>(key: T, entry: Catalog[T][number]) {
    setDraft(current => {
      const list = current[key] as (typeof entry)[];
      return { ...current, [key]: list.some(existing => existing.id === entry.id) ? list.map(existing => existing.id === entry.id ? entry : existing) : [...list, entry] };
    });
  }
  function remove(key: Editable, value: string) {
    if (key === 'items') {
      const item = draft.items.find(entry => entry.id === value);
      if (item) { change('items', { ...item, active: false }); setNotice('Item archived. Historical sales and SKU references are preserved.'); }
      return;
    }
    if ((key === 'categories' || key === 'brands') && draft.items.some(item => item[key === 'categories' ? 'category' : 'brand'] === value)) {
      setNotice('Reassign items before removing this entry. You can hide it from the storefront now.');
      return;
    }
    if (key === 'categories' && (draft.categories.some(entry => entry.parentId === value) || draft.slides.some(slide => slide.category === value))) {
      setNotice('Move subcategories and change linked campaigns before removing this category.');
      return;
    }
    setDraft(current => ({ ...current, [key]: current[key].filter(existing => existing.id !== value) }));
    setSelected('');
  }
  function move(key: 'slides' | 'tickers' | 'brands' | 'categories', value: string, offset: number) {
    setDraft(current => {
      const list = [...current[key]];
      const index = list.findIndex(entry => entry.id === value);
      let destination = index + offset;
      if (key === 'categories' && index >= 0) {
        const parent = current.categories[index].parentId;
        while (destination >= 0 && destination < list.length && current.categories[destination].parentId !== parent) destination += offset;
      }
      if (index < 0 || destination < 0 || destination >= list.length) return current;
      [list[index], list[destination]] = [list[destination], list[index]];
      return { ...current, [key]: list };
    });
  }
  async function commit(online: boolean) {
    setSaving(true); setNotice('');
    try {
      if (online) {
        const valid = catalogSchema.safeParse(draft);
        if (!valid.success) throw new Error(valid.error.issues.map(issue => `${issue.path.join(' / ') || 'Catalog'}: ${issue.message}`).slice(0, 3).join(' · '));
        const saved = await publish(valid.data, revision, preview);
        setRevision(saved.revision); setDraft(saved.value); setNotice(cloud && !preview ? 'Changes published.' : 'Changes published in this device preview.');
      } else { await saveDraft(draft, revision, preview); setNotice('Draft saved on this device.'); }
    } catch (error) { setNotice(explain(error)); } finally { setSaving(false); }
  }
  function addItem() {
    if (!draft.categories.length || !draft.brands.length) return setNotice('Add a brand and category before creating an item.');
    const itemId = id();
    change('items', { id: itemId, title: 'New item', brand: draft.brands[0].id, category: draft.categories[0].id, color: 'Unspecified', fit: 'Regular', material: 'See label', care: 'See care label',
      description: '', price: 0, gst: 0, condition: 'New', active: false, photos: [], variants: [{ sku: itemId, size: 'One size', stock: 0, reorder: 3 }] });
    setSelected(itemId);
  }
  function addCategory(parentId?: string) {
    const categoryId = id();
    change('categories', { id: categoryId, name: 'New category', description: '', active: false, parentId });
    setSelected(categoryId);
  }
  function departmentPicker(values: Department[] | undefined, update: (value: Department[]) => void, title: string, defaults: Department[] = []) {
    const chosen = values ?? defaults;
    return <fieldset className="department-picker"><legend>{title}</legend>{departments.map(entry =>
      <label key={entry.id} className="check"><input type="checkbox" checked={chosen.includes(entry.id)} onChange={event =>
        update(event.target.checked ? [...chosen,entry.id] : chosen.filter(value => value !== entry.id))}/>{entry.name}</label>)}</fieldset>;
  }
  function media(name: string, value: string, update: (value: string) => void, kind: 'photo' | 'mixed' | 'film' = 'photo') {
    const images = 'image/jpeg,image/png,image/webp,image/avif';
    return <div className="media-field"><label>{name}<input value={value.startsWith('data:') ? '' : value} placeholder={value.startsWith('data:') ? 'Image uploaded on this device' : 'HTTPS media URL'} onChange={event => update(event.target.value)}/></label>
      <label className="button file-button"><CloudUpload size={16}/> Upload<input type="file" accept={kind === 'film' ? 'video/mp4' : kind === 'mixed' ? images + ',video/mp4' : images} onChange={async event => {
        const file = event.target.files?.[0]; if (!file) return;
        if (kind === 'film' && file.type !== 'video/mp4') return setNotice('Choose an MP4 campaign video.');
        try { update(await upload(file,preview)); } catch (error) { setNotice(explain(error)); }
      }}/></label></div>;
  }
  function editor(item: Item) {
    const update = (field: Partial<Item>) => change('items', { ...item, ...field });
    return <div className="stack">
      <div className="form-grid">
        <label>Item title<input value={item.title} onChange={event => update({ title: event.target.value })}/></label>
        <label>Brand<select value={item.brand} onChange={event => update({brand:event.target.value})}>{draft.brands.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
        <label>Category<select aria-label="Category" value={item.category} onChange={event => update({category:event.target.value})}>{draft.categories.map(entry => <option key={entry.id} value={entry.id}>{categoryLabel(draft.categories,entry.id)}</option>)}</select></label>
        <label>Price (₹)<input type="number" min="0" step=".01" value={item.price / 100} onChange={event => update({price: Math.round(Number(event.target.value) * 100)})}/></label>
        <label>GST (%)<input type="number" min="0" max="100" value={item.gst} onChange={event => update({gst:Number(event.target.value)})}/></label>
        <label>Condition<select value={item.condition} onChange={event => update({condition:event.target.value as Item['condition']})}><option>New</option><option>Second Edit</option></select></label>
        {(['color','fit','material','care'] as const).map(field => <label key={field}><span className="capital">{field}</span><input value={item[field]} onChange={event => update({[field]: event.target.value})}/></label>)}
      </div>
      <div className="toolbar">
        <label>Custom subcategory under selected category<input maxLength={160} value={customCategory} onChange={event => setCustomCategory(event.target.value)}/></label>
        <button type="button" className="button" disabled={!customCategory.trim()} onClick={() => {
          const name = customCategory.trim();
          const existing = draft.categories.find(entry => entry.parentId === item.category && entry.name.toLowerCase() === name.toLowerCase());
          const category = existing?.id ?? id();
          if (!existing) change('categories',{id:category,name,parentId:item.category,description:'',active:true});
          update({category}); setCustomCategory('');
        }}><Plus size={16}/> Add and select</button>
      </div>
      {departmentPicker(item.departments, values => update({departments:values}), 'Storefront departments', ['women','men'])}
      <label>Product description<textarea value={item.description} onChange={event => update({description: event.target.value})}/></label>
      <label className="check"><input type="checkbox" checked={item.active} onChange={event => update({active: event.target.checked})}/> Visible on storefront</label>
      <label className="check"><input type="checkbox" checked={!!item.sample} onChange={event => update({sample:event.target.checked})}/> Preview item · unavailable for purchase</label>
      <h3>Photo gallery</h3>
      {item.photos.map((photo, index) => <div className="photo-editor" key={index}>
        {photo.src && <img alt="" src={photo.src}/>}
        <label>View label<input value={photo.label} onChange={event => update({photos:item.photos.map((entry,i) => i === index ? {...entry,label:event.target.value} : entry)})}/></label>
        {media('Photo', photo.src, src => update({photos:item.photos.map((entry,i) => i === index ? {...entry,src} : entry)}))}
        <button className="icon" aria-label="Remove photo" onClick={() => update({photos:item.photos.filter((_entry,i) => i !== index)})}><Trash2 size={17}/></button>
      </div>)}
      <button className="button" onClick={() => update({photos:[...item.photos,{src:'',label:['Front','Back','Side','Detail'][item.photos.length] ?? 'Alternate'}]})}><Plus size={16}/> Add photo</button>
      <h3>Sizes and stock</h3>
      <div className="toolbar"><label>Size preset<select aria-label="Size preset" value={sizeSet} onChange={event => setSizeSet(event.target.value as keyof typeof sizeSets)}>{Object.keys(sizeSets).map(name => <option key={name}>{name}</option>)}</select></label>
        <button type="button" className="button" onClick={() => {
          const existing = new Set(item.variants.map(entry => entry.size.trim().toLowerCase()));
          const available = sizeSets[sizeSet].filter(size => !existing.has(size.toLowerCase()));
          const onlyPlaceholder = item.variants.length === 1 && item.variants[0].size === 'One size' && !live.value.items.some(entry => entry.id === item.id);
          update({variants:[...(onlyPlaceholder ? [] : item.variants), ...available.map(size => ({sku:id(),size,stock:0,reorder:3}))]});
        }}><Plus size={16}/> Add missing sizes</button></div>
      {item.variants.map((variant,index) => <div key={index} className="variant-editor">
        {(['sku','barcode','size','stock','reorder'] as const).map(field => <label key={field}><span className="capital">{field}</span>
          <input value={variant[field]??''} type={typeof variant[field] === 'number' ? 'number' : 'text'} min="0" readOnly={!preview && field === 'stock' && live.value.items.some(entry => entry.variants.some(old => old.sku === variant.sku))}
            onChange={event => update({variants:item.variants.map((entry,i) => i === index ? {...entry,[field]:typeof variant[field] === 'number' ? Number(event.target.value) : event.target.value} : entry)})}/>
        </label>)}
        <button className="icon" aria-label="Remove variant" disabled={item.variants.length === 1} onClick={() => update({variants:item.variants.filter((_entry,i) => i !== index)})}><Trash2 size={17}/></button>
      </div>)}
      {!preview && <p className="fine-print">Use stock adjustments in Retail for published SKUs.</p>}
      <button className="button" onClick={() => update({variants:[...item.variants,{sku:id(),size:'New size',stock:0,reorder:3}]})}><Plus size={16}/> Add size</button>
      {item.active && <button className="button danger" onClick={() => remove('items', item.id)}><Trash2 size={16}/> Archive item</button>}
    </div>;
  }
  const item = draft.items.find(entry => entry.id === selected);
  const category = draft.categories.find(entry => entry.id === selected);
  const slide = draft.slides.find(entry => entry.id === selected) ?? draft.slides[0];

  return <Workspace area="Studio" tabs={tabs} current={tab} setTab={next => { setTab(next); setSelected(''); setNotice(''); }} adminOnly preview={preview}>
    <div className="workspace-title"><div><p className="eyebrow">MANIKUNJ STUDIO</p><h1>{tab}</h1></div><div className="toolbar">
      <a href={preview ? '/preview' : '/'} className="button" target="_blank" rel="noreferrer">{preview ? 'View storefront preview' : 'View live'} <ArrowUpRight size={16}/></a>
      <button className="button" disabled={saving || !loaded} onClick={() => void commit(false)}>Save draft</button>
      <button className="button lime" disabled={saving || !loaded} onClick={() => void commit(true)}>Publish changes</button>
    </div></div>
    <Message text={notice}/>
    {loaded && revision !== live.revision && <div className="status-message">A newer catalog is available. <button className="text-button" onClick={async () => { if (confirm('Replace your draft with the latest catalog?')) { setDraft(live.value); setRevision(live.revision); await saveDraft(live.value, live.revision, preview); } }}>Load latest</button></div>}

    {tab === 'Campaigns' && <div className="studio-grid">
      <section className="form-card">
        <h2>Campaign preview</h2>
        {slide ? <div className="campaign-preview"><div><p className="eyebrow">{slide.eyebrow}</p><h3>{slide.title}</h3><p>{slide.subtitle}</p></div>
          {slide.motionVideo && <video src={slide.motionVideo} controls muted playsInline preload="metadata" aria-label="Campaign film preview"/>}
          {slide.primary && (slide.media === 'video' ? <video src={slide.primary} controls muted playsInline/> : <img src={slide.primary} alt="Campaign"/> )}</div> : <p>Add a hero slide to get started.</p>}
        <h3>Hero slides</h3>
        <div className="list-rows">{draft.slides.map(entry => <div key={entry.id}>
          <button className={slide?.id === entry.id ? 'selected' : ''} onClick={() => setSelected(entry.id)}>{entry.eyebrow}</button>
          <button className="icon" aria-label="Move slide earlier" onClick={() => move('slides',entry.id,-1)}><ArrowUp size={16}/></button>
          <button className="icon" aria-label="Move slide later" onClick={() => move('slides',entry.id,1)}><ArrowDown size={16}/></button>
          <button className="icon" aria-label="Delete slide" onClick={() => remove('slides',entry.id)}><Trash2 size={16}/></button>
        </div>)}</div>
        <button className="button" onClick={() => { const next = {...seed.slides[0], motionVideo:'', id:id(), eyebrow:'NEW CAMPAIGN', active:false}; change('slides',next); setSelected(next.id); }}><Plus size={16}/> Add hero slide</button>
      </section>
      <div className="stack">
        {slide && <section className="form-card stack"><h2>Slide settings</h2>
          {(['eyebrow','title','subtitle'] as const).map(field => <label key={field}><span className="capital">{field}</span><textarea rows={field === 'title' ? 2 : 1} value={slide[field]} onChange={event => change('slides',{...slide,[field]:event.target.value})}/></label>)}
          <label>Media type<select value={slide.media} onChange={event => change('slides',{...slide,media:event.target.value as typeof slide.media})}><option value="image">Image</option><option value="video">Video</option></select></label>
          {media('Campaign media',slide.primary,primary => change('slides',{...slide,primary}),'mixed')}
          {media('Secondary image',slide.secondary,secondary => change('slides',{...slide,secondary}))}
          {media('Campaign film (optional, MP4)',slide.motionVideo ?? '',motionVideo => change('slides',{...slide,motionVideo}),'film')}
          <label>Linked category<select value={slide.category} onChange={event => change('slides',{...slide,category:event.target.value})}><option value="">All categories</option>{draft.categories.map(entry => <option value={entry.id} key={entry.id}>{categoryLabel(draft.categories,entry.id)}</option>)}</select></label>
          <div className="form-grid">{(['startsAt','endsAt'] as const).map(field => <label key={field}>{field === 'startsAt' ? 'Starts (store time)' : 'Ends (store time)'}<input type="datetime-local" value={slide[field].slice(0,16)} onChange={event => change('slides',{...slide,[field]:event.target.value ? event.target.value+'+05:30' : ''})}/></label>)}</div>
          <label className="check"><input type="checkbox" checked={slide.active} onChange={event => change('slides',{...slide,active:event.target.checked})}/> Include in the live rotation</label>
        </section>}
        <section className="form-card stack"><h2>Announcement ticker</h2>
          <label>Scroll speed ({draft.tickerSpeed ?? 22} pixels per second)<input type="range" min="12" max="55" value={draft.tickerSpeed ?? 22} onChange={event => setDraft(current => ({...current,tickerSpeed:Number(event.target.value)}))}/></label>
          <div className="ticker-editor"><label>Background color<input type="color" value={tickerColors(draft.tickerBackground).backgroundColor} onChange={event => setDraft(current => ({...current,tickerBackground:event.target.value}))}/></label>
            <div className="ticker-editor-preview" style={tickerColors(draft.tickerBackground)}>{draft.tickers.find(entry => entry.active)?.text ?? 'Announcement preview'}</div>
            <button type="button" className="button" onClick={() => setDraft(current => ({...current,tickerBackground:defaultTickerBackground}))}>Restore lime</button>
          </div>
          {draft.tickers.map(entry => <div className="stack ticker-edit-row" key={entry.id}><label>Message<input value={entry.text} onChange={event => change('tickers',{...entry,text:event.target.value})}/></label>
            <div className="ticker-editor"><label>Text color<input type="color" value={entry.color ?? tickerColors(draft.tickerBackground).color} onChange={event => change('tickers',{...entry,color:event.target.value})}/></label>
              <div className="ticker-swatches" aria-label="Suggested text colors">{[['Black','#000000'],['Deep red','#8A1427'],['Navy','#122B62'],['Purple','#39216A'],['Forest','#164329'],['Charcoal','#303037']].map(([name,color]) =>
                <button key={color} type="button" aria-label={name} aria-pressed={entry.color?.toLowerCase()===color.toLowerCase()} title={name} onClick={() => change('tickers',{...entry,color})} style={{backgroundColor:color}}/>)}</div>
              <div className="ticker-editor-preview" style={{...tickerColors(draft.tickerBackground),...(entry.color ? {color:entry.color} : {})}}>{entry.text}</div>
            </div>
            <div className="toolbar"><label className="check"><input type="checkbox" checked={entry.active} onChange={event => change('tickers',{...entry,active:event.target.checked})}/> Show</label>
              <label className="check"><input type="checkbox" checked={!!entry.sample} onChange={event => change('tickers',{...entry,sample:event.target.checked})}/> Sample offer</label>
              <button className="icon" aria-label="Move message earlier" onClick={() => move('tickers',entry.id,-1)}><ArrowUp size={16}/></button>
              <button className="icon" aria-label="Move message later" onClick={() => move('tickers',entry.id,1)}><ArrowDown size={16}/></button>
              <button className="icon" aria-label="Delete message" onClick={() => remove('tickers',entry.id)}><Trash2 size={16}/></button></div></div>)}
          <button className="button" onClick={() => change('tickers',{id:id(),text:'New announcement',active:true})}><Plus size={16}/> Add announcement</button>
        </section>
      </div>
    </div>}
    {tab === 'Items' && <div className="editor-layout">
      <section className="form-card stack"><button className="button lime" onClick={addItem}><Plus size={16}/> New item</button>
        <div className="list-rows">{draft.items.map(entry => <button className={selected === entry.id ? 'selected' : ''} key={entry.id} onClick={() => { setCustomCategory(''); setSelected(entry.id); }}>{entry.title}<small>{entry.active ? rupees(entry.price) : 'Hidden'}</small></button>)}</div>
      </section>
      <section className="form-card">{item ? editor(item) : <p>Select an item to manage its gallery, pricing and sizes.</p>}</section>
    </div>}
    {tab === 'Categories' && <div className="editor-layout">
      <section className="form-card stack"><button className="button lime" onClick={() => addCategory()}><Plus size={16}/> Add top-level category</button>
        <CategoryTree entries={draft.categories} selected={selected} onChoose={setSelected} editor/>
      </section>
      <section className="form-card stack">{category ? <>
        <p className="eyebrow">{categoryLabel(draft.categories,category.id)}</p>
        <label>Name<input value={category.name} onChange={event => change('categories',{...category,name:event.target.value})}/></label>
        <label>Parent category<select value={category.parentId ?? ''} onChange={event => change('categories',{...category,parentId:event.target.value || undefined})}>
          <option value="">Top level</option>{draft.categories.filter(entry => !categoryTrail(draft.categories,entry.id).some(node => node.id === category.id)).map(entry =>
            <option key={entry.id} value={entry.id}>{categoryLabel(draft.categories,entry.id)}</option>)}</select></label>
        <label>Description<input value={category.description} onChange={event => change('categories',{...category,description:event.target.value})}/></label>
        {departmentPicker(category.departments, values => change('categories',{...category,departments:values}), 'Limit to departments · leave clear for all')}
        <label className="check"><input type="checkbox" checked={category.active} onChange={event => change('categories',{...category,active:event.target.checked})}/> Visible on storefront</label>
        <div className="toolbar"><button className="button" onClick={() => addCategory(category.id)}><Plus size={16}/> Add subcategory</button>
          <button className="icon" aria-label="Move category earlier" onClick={() => move('categories',category.id,-1)}><ArrowUp size={16}/></button>
          <button className="icon" aria-label="Move category later" onClick={() => move('categories',category.id,1)}><ArrowDown size={16}/></button>
          <button className="button danger" onClick={() => remove('categories',category.id)}><Trash2 size={16}/> Remove</button></div>
      </> : <p>Select a category to rename it, move it or add a subcategory.</p>}</section>
    </div>}
    {tab === 'Brands' && <div className="stack">
      <button className="button lime" onClick={() => change('brands',{id:id(),name:'New brand',logo:'',active:false})}><Plus size={16}/> Add brand</button>
      {draft.brands.map(entry => {
        const key = 'brands' as const;
        return <section className="form-card stack" key={entry.id}>
          <label>Name<input value={entry.name} onChange={event => change(key,{...entry,name:event.target.value})}/></label>
          {media('Official brand mark',entry.logo,logo => change('brands',{...entry,logo}))}
            <div className="form-grid"><label>Brand label color<input type="color" value={entry.color ?? '#17171c'} onChange={event => change('brands',{...entry,color:event.target.value})}/></label>
              <label className="check"><input type="checkbox" checked={!!entry.featured} disabled={!entry.featured && draft.brands.filter(brand => brand.featured).length >= 5} onChange={event => change('brands',{...entry,featured:event.target.checked})}/> Feature at the start of the rail</label>
              <label className="check"><input type="checkbox" checked={entry.directory !== false} onChange={event => change('brands',{...entry,directory:event.target.checked})}/> Show in brand directory</label></div>
          <div className="toolbar"><label className="check"><input type="checkbox" checked={entry.active} onChange={event => change(key,{...entry,active:event.target.checked})}/> Visible</label>
            <button className="icon" aria-label="Move earlier" onClick={() => move(key,entry.id,-1)}><ArrowUp size={16}/></button>
            <button className="icon" aria-label="Move later" onClick={() => move(key,entry.id,1)}><ArrowDown size={16}/></button>
            <button className="button danger" onClick={() => remove(key,entry.id)}><Trash2 size={16}/> Remove</button>
          </div>
        </section>;
      })}
    </div>}
    {tab === 'Coupons' && <div className="stack"><button className="button lime" onClick={() => change('coupons',{id:id(),code:'NEWCODE',type:'percentage',value:5,active:false,expires:''})}><Plus size={16}/> Create coupon</button>
      {draft.coupons.map(entry => <section className="form-card stack" key={entry.id}><div className="form-grid">
        <label>Code<input value={entry.code} onChange={event => change('coupons',{...entry,code:event.target.value.toUpperCase()})}/></label>
        <label>Type<select value={entry.type} onChange={event => change('coupons',{...entry,type:event.target.value as typeof entry.type,value:0})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></label>
        <label>{entry.type === 'fixed' ? 'Discount (₹)' : 'Discount (%)'}<input type="number" min="0" max={entry.type === 'percentage' ? 100 : undefined} value={entry.type === 'fixed' ? entry.value/100 : entry.value} onChange={event => change('coupons',{...entry,value:Math.round(Number(event.target.value)*(entry.type === 'fixed' ? 100 : 1))})}/></label>
        <label>Expires (store time)<input type="datetime-local" value={entry.expires.slice(0,16)} onChange={event => change('coupons',{...entry,expires:event.target.value ? event.target.value+'+05:30' : ''})}/></label>
      </div><div className="toolbar"><label className="check"><input type="checkbox" checked={entry.active} onChange={event => change('coupons',{...entry,active:event.target.checked})}/> Active</label><label className="check"><input type="checkbox" checked={!!entry.membersEarly} onChange={event => change('coupons',{...entry,membersEarly:event.target.checked})}/> Use Discount Club early-access schedule</label><button className="button danger" onClick={() => remove('coupons',entry.id)}>Delete coupon</button></div></section>)}</div>}
    {tab === 'Customers' && <section className="form-card stack"><div className="toolbar"><input aria-label="Search leads" placeholder="Search by name, phone or email" value={leadQuery} onChange={event => setLeadQuery(event.target.value)}/>
      <button className="button" onClick={() => { const content = ['Name,Email,Phone',...leads.map(lead => [lead.name,lead.email,lead.phone].map(csv).join(','))].join('\n'); const url = URL.createObjectURL(new Blob([content],{type:'text/csv'})); const a = document.createElement('a'); a.href=url; a.download='manikunj-leads.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000); }}>Export CSV</button></div>
      <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>WhatsApp</th></tr></thead><tbody>
        {leads.filter(lead => [lead.name,lead.email,lead.phone].join(' ').toLowerCase().includes(leadQuery.toLowerCase())).map(lead => <tr key={lead.id}><td>{lead.name}</td><td><a href={`mailto:${lead.email}?subject=ManiKunj%20offers`}>{lead.email}</a></td><td><a href={`https://wa.me/${lead.phone.replace(/\D/g,'')}?text=See%20what%27s%20new%20at%20ManiKunj`} rel="noreferrer" target="_blank">{lead.phone}</a></td></tr>)}
      </tbody></table></div>{!leads.length && <p>No discount club signups yet.</p>}
    </section>}
    {tab === 'Store details' && <StoreSettings draft={draft} setDraft={setDraft}/>}
  </Workspace>;
}
