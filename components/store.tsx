'use client';

import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Grid2X2, House, Menu, Minus, Pause, Play, Plus, Search, ShoppingBag, SlidersHorizontal, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { addLead, bagTotals, cloud, clubStatus, getSales, placeSale, request, useAccess, useCatalog } from '@/lib/client';
import { leadSchema, rupees, type ClubStatus, type Item, type Sale, type SaleInput } from '@/lib/model';
import { orderedBrands, tickerColors } from '@/lib/presentation';
import { BrandDirectory, BrandMark } from './brand-directory';
import { AuthForm, Message, Modal, Pwa, StudioPreviewForm } from './common';
import StoreFooter from './store-footer';
import { defaultClub } from '@/lib/store-settings';
import { categoryTrail, categoryVisible, departments, sizeOrder, type Department } from '@/lib/categories';
import { CategoryTree } from './category-tree';

type Panel = 'product' | 'bag' | 'checkout' | 'account' | 'brands' | 'filters' | 'club' | 'search' | 'studio' | 'categories';
type Filters = { brand: string; size: string; condition: string; availability: boolean; limit: boolean; color: string; fit: string; min: string; max: string };
const emptyFilters: Filters = { brand: '', size: '', condition: '', availability: false, limit: false, color: '', fit: '', min: '', max: '' };
const note = (error: unknown) => error instanceof Error ? error.message : 'Please try again.';

export default function Store({preview = false}: {preview?: boolean}) {
  const { value: catalog } = useCatalog(false,preview);
  const { session } = useAccess(preview);
  const bagKey = preview ? 'manikunj.preview.bag' : 'manikunj.bag';
  const canCheckout = !preview && (!cloud || process.env.NEXT_PUBLIC_ENABLE_LIVE_CHECKOUT === 'true');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [department, setDepartment] = useState<Department>();
  const [menuDepartment, setMenuDepartment] = useState<Department>();
  const [sort, setSort] = useState('new');
  const [filters, setFilters] = useState(emptyFilters);
  const [slideIndex, setSlide] = useState(0);
  const [panel, setPanel] = useState<Panel>();
  const [productId, setProductId] = useState('');
  const product = catalog.items.find(item => item.id === productId && item.active);
  const [photo, setPhoto] = useState(0);
  const [variant, setVariant] = useState('');
  const [bag, setBag] = useState<SaleInput['lines']>([]);
  const [bagReady, setBagReady] = useState(false);
  const [coupon, setCoupon] = useState('');
  const [useReward, setUseReward] = useState(false);
  const [membership, setMembership] = useState<ClubStatus>();
  const [cloudQuote, setCloudQuote] = useState<{ key: string; value: Pick<Sale,'subtotal'|'discount'|'gst'|'total'> | null; error: string }>();
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [confirmation, setConfirmation] = useState<Sale>();
  const [orders, setOrders] = useState<Sale[]>([]);
  const [signUp, setSignUp] = useState(false);
  const [savedAddress, setSavedAddress] = useState('');
  const [checkoutId, setCheckoutId] = useState('');
  const [recentBrands, setRecentBrands] = useState<string[]>([]);
  const shop = useRef<HTMLElement>(null);
  const brandsRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  const modalHistory = useRef(false);
  const [motion, setMotion] = useState(true);
  const tickerRun = useRef<HTMLDivElement>(null);
  const campaignVideo = useRef<HTMLVideoElement>(null);
  const filmPaused = useRef(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [tickerWidth, setTickerWidth] = useState(0);
  const [brandMotion, setBrandMotion] = useState(true);
  const [view, setView] = useState('Home');

  useEffect(() => {
    const run = tickerRun.current;
    if (!run) return;
    const observer = new ResizeObserver(() => setTickerWidth(run.getBoundingClientRect().width));
    observer.observe(run);
    return () => observer.disconnect();
  }, [catalog.tickers]);
  useEffect(() => {
    try { setBag(JSON.parse(localStorage.getItem(bagKey) ?? '[]')); } catch {}
    try {
      const recent: unknown = JSON.parse(localStorage.getItem('manikunj.recentBrands') ?? '[]');
      if (Array.isArray(recent)) setRecentBrands(recent.filter((id): id is string => typeof id === 'string').slice(0,5));
    } catch {}
    setBagReady(true);
    function handleBack() { modalHistory.current = false; setPanel(undefined); }
    window.addEventListener('popstate', handleBack);
    return () => window.removeEventListener('popstate', handleBack);
  }, [bagKey]);
  useEffect(() => { if (bagReady) localStorage.setItem(bagKey, JSON.stringify(bag)); }, [bag, bagReady, bagKey]);
  const quoteKey = JSON.stringify({lines:bag,coupon:coupon.trim(),useReward});
  useEffect(() => {
    if (!cloud || (!coupon.trim() && !useReward) || !bag.length || panel !== 'checkout') return;
    const controller = new AbortController();
    const delay = setTimeout(() => {
      void request<Pick<Sale,'subtotal'|'discount'|'gst'|'total'>>('/api/quote',{method:'POST',body:quoteKey,signal:controller.signal})
        .then(value => setCloudQuote({key:quoteKey,value,error:''}))
        .catch(error => { if (!controller.signal.aborted) setCloudQuote({key:quoteKey,value:null,error:note(error)}); });
    },250);
    return () => { clearTimeout(delay); controller.abort(); };
  },[bag.length,coupon,panel,quoteKey,useReward]);
  useEffect(() => {
    if (!session) { setSavedAddress(''); setOrders([]); setMembership(undefined); return; }
    const user = session.user.id;
    setSavedAddress(localStorage.getItem(`manikunj.address.${user}`) ?? '');
    if (panel === 'account') void getSales(user).then(setOrders).catch(() => setOrders([]));
    if (panel === 'account' || panel === 'checkout' || panel === 'club') void clubStatus().then(setMembership).catch(() => setMembership(undefined));
  }, [session, panel]);
  useEffect(() => {
    const element = brandsRef.current;
    if (!element || !brandMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let canceled = false;
    let frame = 0;
    let time = 0;
    let offset = element.scrollLeft;
    const animate = (now: number) => {
      if (canceled) return;
      if (!element.matches(':hover, :focus-within')) {
        offset = (offset + Math.min(now - (time || now), 36) * 0.032) % (element.firstElementChild?.getBoundingClientRect().width || 1);
        element.scrollLeft = offset;
      } else offset = element.scrollLeft;
      time = now;
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => { canceled = true; cancelAnimationFrame(frame); };
  }, [brandMotion, catalog.brands]);

  function show(next: Panel) {
    setMessage('');
    if (!modalHistory.current) {
      history.pushState({ manikunjPanel: true }, '', location.href);
      modalHistory.current = true;
    }
    setPanel(next);
  }
  function close() {
    setPanel(undefined);
    setMessage('');
    if (modalHistory.current) { modalHistory.current = false; history.back(); }
  }
  function goShop() {
    setView('Shop');
    requestAnimationFrame(() => shop.current?.scrollIntoView({ behavior: 'smooth' }));
  }
  function chooseBrand(brand: string) {
    rememberBrand(brand);
    setCategory('');
    setDepartment(undefined);
    setQuery('');
    setFilters({ ...emptyFilters, brand });
    if (panel) close();
    goShop();
  }
  function rememberBrand(brand: string) {
    const recent = [brand, ...recentBrands.filter(id => id !== brand)].slice(0,5);
    setRecentBrands(recent);
    try { localStorage.setItem('manikunj.recentBrands',JSON.stringify(recent)); } catch {}
  }
  function openProduct(item: Item) {
    rememberBrand(item.brand);
    setProductId(item.id);
    setPhoto(0);
    setVariant(item.variants.find(entry => entry.stock > 0)?.sku ?? '');
    show('product');
  }
  function changeBag(sku: string, delta: number) {
    setCheckoutId('');
    setBag(previous => {
      const count = previous.find(line => line.sku === sku)?.quantity ?? 0;
      const next = count + delta;
      return next > 0 ? [...previous.filter(line => line.sku !== sku), { sku, quantity: Math.min(next, 100) }] : previous.filter(line => line.sku !== sku);
    });
  }

  const { alphabetical: activeBrands, featured, rail } = orderedBrands(catalog.brands,recentBrands);
  const club = catalog.club ?? defaultClub;
  const selectedSize = product?.variants.find(entry => entry.sku === variant);
  const earlyDate = club.earlyAccess && !Number.isNaN(Date.parse(club.earlyAccess))
    ? new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',timeZone:'Asia/Kolkata'}).format(new Date(club.earlyAccess)) : '';
  const activeCategories = catalog.categories.filter(entry => entry.active);
  const roots = activeCategories.filter(entry => !entry.parentId);
  const activePath = categoryTrail(activeCategories, category);
  const now = Date.now();
  const slides = catalog.slides.filter(slide => slide.active && (!slide.startsAt || Date.parse(slide.startsAt) <= now) && (!slide.endsAt || Date.parse(slide.endsAt) >= now));
  const slide = slides[slideIndex % slides.length];
  useEffect(() => {
    const clip = campaignVideo.current;
    filmPaused.current = false;
    if (!clip || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && !filmPaused.current) void clip.play().catch(() => {});
      else clip.pause();
    }, { threshold: 0.5 });
    observer.observe(clip);
    return () => observer.disconnect();
  }, [slide?.id, slide?.motionVideo]);
  const tickers = catalog.tickers.filter(ticker => ticker.active);
  const browsingItems = catalog.items.filter(item => {
    const brand = catalog.brands.find(entry => entry.id === item.brand && entry.active);
    const path = categoryTrail(activeCategories, item.category);
    return item.active && brand && path.length &&
      (!department || (item.departments ?? ['women','men']).includes(department) && categoryVisible(activeCategories, item.category, department)) &&
      (!category || path.some(entry => entry.id === category)) &&
      (!query.trim() || [item.title, brand.name, ...path.map(entry => entry.name), item.color, item.fit, ...item.variants.map(entry => entry.size)].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  });
  const items = browsingItems.filter(item =>
      (!filters.brand || item.brand === filters.brand) && (!filters.condition || item.condition === filters.condition) &&
      (!filters.color || item.color === filters.color) && (!filters.fit || item.fit === filters.fit) &&
      (!filters.min || item.price >= Number(filters.min) * 100) && (!filters.max || item.price <= Number(filters.max) * 100) &&
      (!filters.limit || item.price < 200000) &&
      item.variants.some(entry => (!filters.size || entry.size === filters.size) && (!filters.availability || !item.sample && entry.stock > 0))
  ).sort((a, b) => sort === 'low' ? a.price - b.price : sort === 'high' ? b.price - a.price : sort === 'clearance' ? Number(b.condition === 'Second Edit') - Number(a.condition === 'Second Edit') : 0);
  const qty = bag.reduce((total, entry) => total + entry.quantity, 0);
  const totals = cloud && (coupon.trim() || useReward)
    ? cloudQuote?.key === quoteKey ? cloudQuote : {value:null,error:'Checking discount…'}
    : bagTotals(catalog, bag, coupon);
  const filterCount = Object.values(filters).filter(Boolean).length;
  const changeSlide = (offset: number) => setSlide(current => (current + offset + slides.length) % slides.length);

  function filterFields() {
    const values = (list: string[]) => [...new Set(list)].sort(sizeOrder);
    const facet = (key: 'size' | 'color' | 'fit' | 'condition', title: string, options: string[]) =>
      <label>{title}<select aria-label={title} value={filters[key]} onChange={event => setFilters({...filters,[key]:event.target.value})}><option value="">Any {title.toLowerCase()}</option>{options.map(value => <option key={value}>{value}</option>)}</select></label>;
    return <div className="filters-fields">
      <label>Brand<select value={filters.brand} onChange={event => setFilters({...filters, brand: event.target.value})}><option value="">All brands</option>{catalog.brands.filter(brand => brand.active && (brand.id === filters.brand || browsingItems.some(item => item.brand === brand.id))).sort((a,b) => a.name.localeCompare(b.name)).map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
      {facet('size','Size',values([...browsingItems.flatMap(item => item.variants.map(entry => entry.size)),filters.size].filter(Boolean)))}
      {facet('color','Colour',values(browsingItems.map(item => item.color)))}
      {facet('fit','Fit',values(browsingItems.map(item => item.fit)))}
      {facet('condition','Condition',['New','Second Edit'])}
      <fieldset className="price-filter"><legend>Price range (₹)</legend>
        <label>From<input type="number" min="0" max={filters.max || undefined} value={filters.min} onChange={event => setFilters({...filters,min:event.target.value})}/></label>
        <label>To<input type="number" min={filters.min || '0'} value={filters.max} onChange={event => setFilters({...filters,max:event.target.value})}/></label>
      </fieldset>
      <label className="check"><input type="checkbox" checked={filters.limit} onChange={event => setFilters({...filters, limit: event.target.checked})}/> Under ₹2,000</label>
      <label className="check"><input type="checkbox" checked={filters.availability} onChange={event => setFilters({...filters, availability: event.target.checked})}/> In stock only</label>
    </div>;
  }
  function browse(next: string, audience?: Department) {
    setCategory(next); setDepartment(audience); setQuery(''); setFilters(emptyFilters);
    if (panel) close();
    goShop();
  }
  function summary() {
    return totals.value && <dl className="price-summary">
      <div><dt>Subtotal</dt><dd>{rupees(totals.value.subtotal)}</dd></div>
      {totals.value.discount > 0 && <div><dt>Discount</dt><dd>−{rupees(totals.value.discount)}</dd></div>}
      <div><dt>Included GST</dt><dd>{rupees(totals.value.gst)}</dd></div>
      <div><dt>Total</dt><dd>{rupees(totals.value.total)}</dd></div>
    </dl>;
  }

  return <div className="store">
    <Pwa/>
    <header className="store-header" id="top">
      <button className="header-action" aria-label="Open shop menu" onClick={() => { setMenuDepartment(department); show('categories'); }}><Menu size={23}/></button>
      <a className="wordmark" href={preview ? '/preview' : '/'} aria-label="ManiKunj home">ManiKunj</a>
      {preview ? <a className="header-action" href="/admin">Studio</a> : <button className="header-action" aria-label="Profile" onClick={() => show('account')}><UserRound size={21}/></button>}
      <button className="header-action header-bag" aria-label={`Bag · ${qty} items`} onClick={() => { setConfirmation(undefined); show('bag'); }}><ShoppingBag size={21}/>{qty > 0 && <b>{qty}</b>}</button>
    </header>
    {preview && <p className="site-notice">Storefront preview · changes are saved on this browser.</p>}
    <nav aria-label="Shop navigation" className="primary-nav">
      <button onClick={() => { setSort('new'); browse(''); }}>New in</button>
      {roots.filter(entry => ['clothing','footwear'].includes(entry.id)).map(entry => <button key={entry.id} onClick={() => browse(entry.id)}>{entry.name}</button>)}
      <button onClick={() => show('brands')}>Brands</button>
      <button className="desktop-search" aria-label="Search" onClick={() => show('search')}><Search size={18}/></button>
    </nav>
    {tickers.length > 0 && <div className="ticker" style={{...tickerColors(catalog.tickerBackground),...(tickerWidth > 0 && {'--ticker-duration': `${tickerWidth / (catalog.tickerSpeed ?? 22)}s`})} as CSSProperties}>
      <div className={motion ? 'ticker-track moving' : 'ticker-track'}>{[0,1].map(copy => <div key={copy} ref={copy === 0 ? tickerRun : undefined} className="ticker-run" aria-hidden={copy ? true : undefined}>
        {tickers.map(ticker => <span key={ticker.id} style={{color:ticker.color}}>{ticker.sample && <small>Sample offer</small>}{ticker.text}<b aria-hidden="true">✦</b></span>)}
      </div>)}</div>
      <button className="motion-control" aria-label={motion ? 'Pause announcement ticker' : 'Play announcement ticker'} onClick={() => setMotion(!motion)}>{motion ? 'Ⅱ' : '▶'}</button>
    </div>}
    {catalog.footer.notice && <p className="site-notice">{catalog.footer.notice}</p>}
    {slide && <section className="hero" aria-label="Featured campaigns" onTouchStart={event => { swipe.current = event.touches[0].clientX; }} onTouchEnd={event => {
      if (swipe.current !== null && slides.length > 1) {
        const offset = swipe.current - event.changedTouches[0].clientX;
        if (Math.abs(offset) > 45) changeSlide(offset > 0 ? 1 : -1);
      }
      swipe.current = null;
    }}>
      <div className="hero-copy" key={slide.id}>
        <p className="eyebrow">{slide.eyebrow}</p><h1>{slide.title}</h1><p>{slide.subtitle}</p>
        <button className="button dark" onClick={() => browse(slide.category)}>Explore the edit <ArrowUpRight size={18}/></button>
      </div>
      <div className={`hero-images ${slide.secondary ? '' : 'single'} ${slide.motionVideo ? 'with-film' : ''}`}>
        {slide.media === 'video' ? <video key={slide.primary} src={slide.primary} muted loop autoPlay playsInline aria-label={slide.eyebrow}/> : <img src={slide.primary} alt={slide.eyebrow} fetchPriority="high"/>}
        {slide.secondary && <img src={slide.secondary} alt="" fetchPriority="high"/>}
        {slide.motionVideo && <div className="hero-film">
          <video key={slide.motionVideo} ref={campaignVideo} src={slide.motionVideo}
            poster={slide.motionVideo === '/media/manikunj-campaign.mp4' ? '/media/manikunj-campaign.jpg' : slide.media === 'image' ? slide.primary : undefined}
            muted loop playsInline preload="metadata" aria-label="ManiKunj campaign film" onPlay={() => setVideoPlaying(true)} onPause={() => setVideoPlaying(false)}/>
          <button type="button" aria-label={videoPlaying ? 'Pause campaign film' : 'Play campaign film'} onClick={() => {
            const clip = campaignVideo.current;
            filmPaused.current = Boolean(clip && !clip.paused);
            if (clip?.paused) void clip.play().catch(() => {});
            else clip?.pause();
          }}>{videoPlaying ? <Pause size={15}/> : <Play size={15}/>}</button>
        </div>}
        {slides.length > 1 && <div className="hero-controls">
          <button title="Previous campaign" aria-label="Previous campaign" onClick={() => changeSlide(-1)}><ChevronLeft/></button>
          <span>{slideIndex % slides.length + 1} / {slides.length}</span>
          <button title="Next campaign" aria-label="Next campaign" onClick={() => changeSlide(1)}><ChevronRight/></button>
        </div>}
      </div>
    </section>}
    <nav className="department-strip" aria-label="Shop by department">
      {departments.map(entry => <button key={entry.id} aria-current={department === entry.id ? 'true' : undefined} onClick={() => {
        setMenuDepartment(entry.id); show('categories');
      }}><span>{entry.name}</span><ArrowUpRight size={15}/></button>)}
    </nav>
    {!!activeBrands.length && <section className="brand-rail" aria-label="Shop by brand">
      <div className="brand-rail-actions"><button className="text-button" onClick={() => show('brands')}>All brands <ArrowUpRight size={13}/></button></div>
      <div className="brand-scroll" ref={brandsRef} onPointerDown={() => setBrandMotion(false)} onWheel={() => setBrandMotion(false)}>
        {(brandMotion ? [0,1] : [0]).map(copy => <div className="brand-set" key={copy} aria-hidden={copy ? true : undefined}>
          {rail.map(brand => <button key={brand.id} aria-label={brand.name} tabIndex={copy ? -1 : 0} onClick={() => chooseBrand(brand.id)}>
            <BrandMark brand={brand} showLabel={brand.id.endsWith('-innerwear') || brand.name.includes('(Women)')}/>
          </button>)}
        </div>)}
      </div>
    </section>}
    <main ref={shop} className="shop" id="shop">
      <div className="section-title"><div><h2>Find your fit</h2><p>Pick your cut, your size, your spend.</p></div>{!!rail.length &&
        <button className="brand-pause button" aria-label={brandMotion ? 'Pause brand scroll' : 'Play brand scroll'} onClick={() => {
          const railElement = brandsRef.current;
          const width = railElement?.firstElementChild?.getBoundingClientRect().width;
          if (railElement && width) railElement.scrollLeft %= width;
          setBrandMotion(!brandMotion);
        }}>{brandMotion ? 'Ⅱ Pause' : '▶ Play'}</button>}</div>
      <div className="shop-tools">
        <nav className="chips" aria-label="Categories">
          <button className={!category && !filters.limit && !filters.condition ? 'selected' : ''} onClick={() => browse('', department)}>All styles</button>
          {[...roots, ...activeCategories.filter(entry => entry.id === 'denim')].filter(entry => categoryVisible(activeCategories, entry.id, department)).map(entry => <button className={category === entry.id ? 'selected' : ''} key={entry.id} onClick={() => browse(entry.id, department)}>{entry.name}</button>)}
          <button className={filters.limit ? 'selected' : ''} onClick={() => { setCategory(''); setFilters({...emptyFilters, limit: true}); }}>Under ₹2,000</button>
          <button className={filters.condition === 'Second Edit' ? 'selected' : ''} onClick={() => { setCategory(''); setFilters({...emptyFilters, condition: 'Second Edit'}); }}>Second Edit</button>
        </nav>
        <button className="button mobile-filter" onClick={() => show('filters')}><SlidersHorizontal size={16}/> Filters{filterCount ? ` (${filterCount})` : ''}</button>
        <label className="sort"><span>Sort</span><select aria-label="Sort products" value={sort} onChange={event => setSort(event.target.value)}><option value="new">Newest first</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="clearance">Clearance</option></select></label>
      </div>
      {(department || activePath.length > 0) && <nav className="shop-breadcrumb" aria-label="Current category">
        {department && <button type="button" className="text-button" onClick={() => browse('',department)}>{departments.find(entry => entry.id === department)?.name}</button>}
        {activePath.map(entry => <button type="button" key={entry.id} className="text-button" onClick={() => browse(entry.id,department)}>{entry.name}</button>)}
        <button className="text-button" onClick={() => { setMenuDepartment(department); show('categories'); }}>Browse categories <ArrowUpRight size={13}/></button>
      </nav>}
      <div className="shop-layout">
        <aside className="filters"><div><h3>Filters</h3><button className="text-button" onClick={() => setFilters(emptyFilters)}>Clear</button></div>{filterFields()}</aside>
        <div className="products">
          {items.map(item => <article className="product-card" key={item.id}>
            <button className="product-image" onClick={() => openProduct(item)} aria-label={`View ${item.title}`}>
              <img loading="lazy" src={item.photos[0].src} alt={`${item.title} · ${item.photos[0].label}`}/>
              {item.photos[1] && <img className="back-photo" loading="lazy" src={item.photos[1].src} alt=""/>}
              {item.sample && <span className="sample-look">Sample look</span>}
            </button>
            <div className="product-caption"><button onClick={() => openProduct(item)}>{item.title}</button><strong>{rupees(item.price)}</strong></div>
            <p title={item.fit}>{item.fit}</p><p title={item.material}>{item.material}</p><p className="sizes">{item.variants.length > 1 ? `${item.variants[0]?.size}–${item.variants.at(-1)?.size}` : item.variants[0]?.size}</p>
          </article>)}
          {!items.length && <p className="empty">No items match. <button className="text-button" onClick={() => browse('')}>Clear search and filters</button></p>}
        </div>
      </div>
    </main>
    <StoreFooter catalog={catalog} onStudio={() => show('studio')} onClub={() => show('club')} onShop={goShop} onBrands={() => show('brands')} onSecondEdit={() => {
      setQuery(''); setCategory(''); setDepartment(undefined); setFilters({...emptyFilters,condition:'Second Edit'}); goShop();
    }}/>
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {[[House,'Home'],[Grid2X2,'Shop'],[Search,'Search'],[ShoppingBag,'Bag']].map(([Icon,label]) => {
        const Glyph = Icon as typeof House;
        return <button key={String(label)} aria-current={view === label ? 'page' : undefined} onClick={() => {
          if (label === 'Home') { setView('Home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
          if (label === 'Shop') goShop();
          if (label === 'Search') { setView('Search'); show('search'); }
          if (label === 'Bag') { setConfirmation(undefined); show('bag'); }
        }}><span><Glyph size={20}/>{label === 'Bag' && qty > 0 && <b>{qty}</b>}</span>{String(label)}</button>;
      })}
    </nav>

    {panel === 'search' && <Modal title="Search ManiKunj" onClose={close}><form className="stack" role="search" onSubmit={event => {
      event.preventDefault(); setCategory(''); setDepartment(undefined); setFilters(emptyFilters); close(); goShop();
    }}><label>Search brands, styles or sizes<input autoFocus value={query} placeholder="Try denim or Nike" onChange={event => setQuery(event.target.value)}/></label><button className="button lime">Search <Search size={17}/></button></form></Modal>}
    {panel === 'studio' && <Modal title="Studio sign-in" onClose={close}><StudioPreviewForm/></Modal>}

    {panel === 'categories' && <Modal title={departments.find(entry => entry.id === menuDepartment)?.name ?? 'Shop categories'} onClose={close}>
      <nav className="department-switch" aria-label="Departments">
        <button className="button" aria-pressed={!menuDepartment} onClick={() => setMenuDepartment(undefined)}>All</button>
        {departments.map(entry => <button key={entry.id} className="button" aria-pressed={menuDepartment === entry.id} onClick={() => setMenuDepartment(entry.id)}>{entry.name}</button>)}
      </nav>
      <CategoryTree key={menuDepartment ?? 'all'} entries={activeCategories.filter(entry => categoryVisible(activeCategories, entry.id, menuDepartment))} selected={category} onChoose={next => browse(next,menuDepartment)}/>
      <div className="dialog-actions"><button className="button" onClick={() => show('search')}><Search size={16}/> Search</button><button className="button" onClick={() => show('brands')}>Brands</button>
        <button className="button lime" onClick={() => browse('',menuDepartment)}>Shop all{menuDepartment ? ' ' + departments.find(entry => entry.id === menuDepartment)?.name : ''}</button></div>
    </Modal>}
    {panel === 'filters' && <Modal title="Filters" onClose={close}>{filterFields()}<div className="dialog-actions"><button className="button" onClick={() => setFilters(emptyFilters)}>Clear all</button><button className="button lime" onClick={close}>Show {items.length} results</button></div></Modal>}
    {panel === 'brands' && <Modal title="All brands" onClose={close}><BrandDirectory alphabetical={activeBrands} featured={featured} recent={recentBrands.length > 0} onChoose={chooseBrand}/></Modal>}
    {panel === 'product' && product && <Modal title={product.title} onClose={close}>
      <div className="product-detail">
        <div><img className="detail-image" src={product.photos[photo].src} alt={product.photos[photo].label}/><div className="thumbnails">
          {product.photos.map((entry,index) => <button className={photo === index ? 'selected' : ''} key={index} onClick={() => setPhoto(index)}><img src={entry.src} alt=""/>{entry.label}</button>)}
        </div></div>
        <div className="stack"><div><p className="eyebrow">{catalog.brands.find(brand => brand.id === product.brand)?.name}</p><h3>{rupees(product.price)}</h3><p>{product.description}</p></div>
          <dl className="specs"><div><dt>Fit</dt><dd>{product.fit}</dd></div><div><dt>Colour</dt><dd>{product.color}</dd></div><div><dt>Material</dt><dd>{product.material}</dd></div><div><dt>Care</dt><dd>{product.care}</dd></div><div><dt>Condition</dt><dd>{product.condition}</dd></div></dl>
          <fieldset className="size-picker"><legend>Choose size</legend>{product.variants.map(entry => <button type="button" className={variant===entry.sku ? 'selected' : ''} aria-pressed={variant===entry.sku} key={entry.sku} onClick={() => setVariant(entry.sku)}>{entry.size}</button>)}</fieldset>
          {!product.sample && (catalog.showStock ?? true) && selectedSize && <p className={`stock-note ${selectedSize.stock <= selectedSize.reorder ? 'stock-low' : ''}`} role="status">
            {selectedSize.stock === 0 ? `Out of stock · ${selectedSize.size}` : selectedSize.stock <= selectedSize.reorder ? `Low stock · ${selectedSize.stock} left in ${selectedSize.size}` : `In stock · ${selectedSize.size}`}
          </p>}
          {product.sample ? <p className="stock-note">Sample look · Preview only</p> : <button className="button dark" disabled={!selectedSize?.stock} onClick={() => { changeBag(variant, 1); setConfirmation(undefined); show('bag'); }}>Add to bag <ShoppingBag size={17}/></button>}
        </div>
      </div>
    </Modal>}
    {(panel === 'bag' || panel === 'checkout') && <Modal title={confirmation ? 'Order received' : panel === 'bag' ? 'Your bag' : 'Checkout'} onClose={close}>
      {confirmation ? <div className="stack"><p>Order <strong>{confirmation.id.slice(0,8).toUpperCase()}</strong> · {rupees(confirmation.total)}</p><p>{cloud ? 'Cash on delivery.' : 'This was a local preview order. Nothing will ship.'}</p><button className="button lime" onClick={close}>Keep browsing</button></div> :
        panel === 'bag' ? <div className="stack">
          {!bag.length && <p>Your bag is empty.</p>}
          {bag.map(line => { const item = catalog.items.find(entry => entry.variants.some(option => option.sku === line.sku)); const size = item?.variants.find(entry => entry.sku === line.sku)?.size;
            return <div className="bag-line" key={line.sku}><div><strong>{item?.title ?? line.sku}</strong><p>{size} · {item && rupees(item.price)}</p></div><div className="quantity"><button aria-label="Decrease quantity" onClick={() => changeBag(line.sku,-1)}><Minus size={16}/></button>{line.quantity}<button aria-label="Increase quantity" onClick={() => changeBag(line.sku,1)}><Plus size={16}/></button></div></div>;
          })}
          {summary()}<Message text={totals.error}/><button className="button lime" disabled={!bag.length || !totals.value || !canCheckout} onClick={() => show('checkout')}>Checkout <ArrowRight size={17}/></button>
          {!canCheckout && <p>{preview ? 'Storefront preview · ordering is paused.' : 'Online orders open after the store launches.'}</p>}
        </div> : <form className="stack" onSubmit={async event => {
          event.preventDefault(); const form = new FormData(event.currentTarget); setWorking(true); setMessage('');
          const id = checkoutId || crypto.randomUUID(); setCheckoutId(id);
          try {
            const sale = await placeSale({ id, lines: bag, channel: 'Online', customer: String(form.get('name')), email: String(form.get('email')), address: String(form.get('address')), coupon, interstate: form.get('interstate') === 'yes', useReward });
            if (session && form.get('saveAddress')) localStorage.setItem(`manikunj.address.${session.user.id}`, sale.address);
            setConfirmation(sale); setBag([]); setCoupon(''); setUseReward(false); setCheckoutId('');
          } catch (error) { setMessage(note(error)); } finally { setWorking(false); }
        }}>
          <button type="button" className="text-button" onClick={() => { setCoupon(''); setUseReward(false); show('bag'); }}><ArrowLeft size={16}/> Back to bag</button>
          <label>Full name<input name="name" autoComplete="name" required/></label><label>Email<input name="email" type="email" autoComplete="email" defaultValue={session?.user.email} required/></label>
          <label>Delivery address<textarea name="address" defaultValue={savedAddress} autoComplete="street-address" required/></label>
          {session && <label className="check"><input name="saveAddress" type="checkbox"/> Save address on this device</label>}
          <label>Delivery state<select name="interstate"><option value="no">Manipur</option><option value="yes">Another state</option></select></label>
          <label>Coupon code<input value={coupon} disabled={useReward} onChange={event => { setCoupon(event.target.value); setCheckoutId(''); }}/></label>
          {club.enabled && !!membership?.available && <label className="check"><input type="checkbox" checked={useReward} onChange={event=>{setUseReward(event.target.checked);setCoupon('');setCheckoutId('');}}/> Apply my {membership.percent}% Discount Club reward</label>}
          <p>Payment: cash on delivery</p>{summary()}<Message text={message || totals.error}/>
          <button className="button lime" disabled={working || !totals.value}>{working ? 'Placing order…' : cloud ? 'Place order' : 'Place preview order'}</button>
        </form>}
    </Modal>}
    {panel === 'account' && <Modal title="Account" onClose={close}>{session ? <div className="stack"><p>{session.user.email}</p>
      {club.enabled && <><h3>Discount Club</h3>{membership?.member ? <p>{membership.available ? `${membership.available} available · ${membership.percent}% off your next purchase` : 'No reward available yet.'}</p> : <button className="button lime" onClick={() => show('club')}>Join the club</button>}</>}
      <h3>Order history</h3>
      {orders.filter(order => order.channel === 'Online').map(order => <p key={order.id}>{order.id.slice(0,8).toUpperCase()} · {rupees(order.total)}</p>)}
      {!orders.some(order => order.channel === 'Online') && <p>No orders linked to this account.</p>}
      <button className="button" onClick={() => void cloud?.auth.signOut()}>Sign out</button></div> :
      <><AuthForm create={signUp}/><button className="text-button" onClick={() => setSignUp(!signUp)}>{signUp ? 'Already have an account? Sign in' : 'Create an account'}</button></>}</Modal>}
    {panel === 'club' && <Modal title="Join the Discount Club" onClose={close}>
      <p className="club-description">Spend {rupees(club.minimum)} on a paid purchase to earn {club.percent}% off your next purchase. Keep using the same email to earn and redeem rewards.{earlyDate && ` Members get early access to configured Christmas offers from ${earlyDate}.`}</p>
      {!preview && <form className="stack" onSubmit={async event => {
        event.preventDefault(); const form = new FormData(event.currentTarget);
        try { await addLead(leadSchema.parse({ name: form.get('name'), email: form.get('email'), phone: form.get('phone'), consent: form.get('consent') === 'on' })); setMessage('You’re on the list.'); if (session) void clubStatus().then(setMembership).catch(()=>{}); }
        catch (error) { setMessage(note(error)); }
      }}><label>Name<input name="name" required/></label><label>Email<input name="email" type="email" required defaultValue={session?.user.email} readOnly={!!session?.user.email}/></label><label>WhatsApp number<input name="phone" type="tel" required/></label><label className="check"><input name="consent" type="checkbox" required/> I agree to receive ManiKunj offers.</label><button className="button lime">Join the club</button><Message text={message}/></form>}
    </Modal>}
  </div>;
}
