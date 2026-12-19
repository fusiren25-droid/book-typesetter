const scope = self.registration.scope;
const prefix = 'book-typesetter:' + scope + ':';
const version = '1.2.0';
const cacheName = prefix + version;
const assets = [
  './','index.html','manifest.webmanifest','icon-192.png','icon-512.png',
  'press-color.js','vendor/lcms-local.js','publication.css','publication.js','vec.js','vendor/jszip.min.js','vendor/opencc.js',
  'vendor/i18n-en.js','vendor/mammoth.browser.min.js','vendor/pdf.js','vendor/pdf.worker.js',
  'fonts/noto-serif-sc-400.js','fonts/noto-serif-sc-700.js',
  'fonts/noto-sans-sc-400.js','fonts/noto-sans-sc-700.js',
  'fonts/lxgw-wenkai-tc-400.woff','fonts/lxgw-wenkai-tc-700.woff'
];
const urls = new Set(assets.map(path=>new URL(path,scope).href));

// Only activate a complete set. Never store a login redirect as a font or script.
self.addEventListener('install', event=>event.waitUntil((async()=>{
  const cache = await caches.open(cacheName);
  for(const url of urls){
    const response = await fetch(url,{cache:'reload'});
    const html = response.headers.get('content-type')?.includes('text/html');
    const page = url===scope || url===scope+'index.html';
    if(!response.ok || (!page && (html || response.redirected)))throw Error('资源不可用 '+url);
    if(page && !(await response.clone().text()).includes('id="quickPrint"'))throw Error('页面未就绪');
    await cache.put(url,response);
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(req.mode==='navigate')url.search='';
  if(!urls.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    if(req.mode==='navigate'){
      try{
        const fresh=await fetch(req,{cache:'no-store'});
        if(fresh.status<500)return fresh;
      }catch{}
    }
    return await cache.match(url.href)||fetch(req);
  })());
});
self.addEventListener('message',event=>{
  if(event.data!=='check-resources')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const keys=new Set((await cache.keys()).map(r=>r.url));
    event.ports[0].postMessage({version,ready:[...urls].every(u=>keys.has(u))});
  })());
});
