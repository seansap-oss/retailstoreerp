const CACHE = 'manikunj-shell-v5';
const SHELL = ['/', '/erp', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const pages = await Promise.all(SHELL.map(async path => {
      const response = await fetch(path, { cache: 'reload' });
      if (response.ok) await cache.put(path, response.clone());
      return response.ok && ['/', '/erp'].includes(path) ? response.text() : '';
    }));
    const chunks = [...new Set(pages.flatMap(page => page.match(/\/_next\/static\/[^"\\\s<>]+\.(?:js|css)/g) || []))];
    await Promise.allSettled(chunks.map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('manikunj-shell-') && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'prepare-retail' || !event.source?.url) return;
  const path = new URL(event.source.url).pathname;
  if (path !== '/erp' && path !== '/erp/preview') return;
  event.waitUntil((async()=>{
    try {
      const page = await fetch(path,{cache:'reload',credentials:'same-origin'});
      if (!page.ok || page.redirected) throw new Error('Retail page unavailable');
      const cache = await caches.open(CACHE);
      const html = await page.clone().text();
      const assets = [...new Set(html.match(/\/_next\/static\/[^"\\\s<>]+\.(?:js|css)/g) || [])];
      await Promise.all(assets.map(asset=>cache.match(asset).then(stored=>stored||cache.add(asset))));
      await cache.put(path,page);
      event.ports[0]?.postMessage(true);
    } catch {
      event.ports[0]?.postMessage(false);
    }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')
    || url.pathname === '/preview' || /^\/admin(?:\/|$)/.test(url.pathname)
    || request.destination === 'video' || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok && (SHELL.includes(url.pathname) || url.pathname === '/erp/preview' && !response.redirected)) {
        const cache = await caches.open(CACHE);
        await cache.put(url.pathname, response.clone());
      }
      return response;
    }).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  } else if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/media/') || url.pathname.startsWith('/icon-')) {
    event.respondWith((async () => {
      const cached = await caches.match(request,{ignoreSearch:url.pathname.startsWith('/_next/static/')});
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
