const scope = self.registration.scope;
const prefix = 'book-typesetter:' + scope + ':';
const version = '1.10.0';
const cacheName = prefix + version;
const pages = new Set(['./','index.html'].map(path=>new URL(path,scope).href));
const revisioned = new Set(['qwen-worker.js','assistant.js','studio.js','press-color.js','vec.js','publication.css','publication.js','vendor/i18n-en.js'].map(path=>new URL(path,scope).pathname));
const assets = [
  './','index.html','manifest.webmanifest','icon-192.png','icon-512.png',
  'qwen-worker.js?v='+version,'vendor/webllm-0.2.80.js','vendor/wllama-2.4.0.js','vendor/wllama-2.4.0.wasm',
  'assistant.js?v='+version,'studio.js?v='+version,'press-color.js?v='+version,'vendor/lcms-local.js',
  'vendor/paper-core.min.js','vendor/opentype.min.js','vendor/diff.min.js','publication.css?v='+version,'publication.js?v='+version,
  'vec.js?v='+version,'vendor/jszip.min.js','vendor/opencc.js','vendor/i18n-en.js?v='+version,
  'vendor/mammoth.browser.min.js','vendor/pdf.js','vendor/pdf.worker.js',
  'fonts/noto-serif-sc-400.js','fonts/noto-serif-sc-700.js',
  'fonts/noto-sans-sc-400.js','fonts/noto-sans-sc-700.js',
  'fonts/lxgw-wenkai-tc-400.woff','fonts/lxgw-wenkai-tc-700.woff'
];
const urls = new Set(assets.map(path=>new URL(path,scope).href));
const marker = '<meta name="book-typesetter-version" content="'+version+'">';
const safeResponse = (response,page) => response && response.ok && !response.redirected &&
  (response.headers.get('content-type')?.includes('text/html')===page || (!page&&!response.headers.get('content-type')));

// Promote a release only when its matching page and all offline assets exist.
self.addEventListener('install', event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName), queue=[...urls];
  try{
    await Promise.all(Array.from({length:4},async()=>{
      while(queue.length){
        const url=queue.shift();
        const response=await fetch(url,{cache:'reload'});
        const page=pages.has(url);
        if(!safeResponse(response,page) || (page&&!(await response.clone().text()).includes(marker)))throw Error('离线资源版本不一致 '+url);
        await cache.put(url,response);
      }
    }).map(p=>p.catch(error=>{queue.length=0;return error}))).then(results=>{
      const error=results.find(Boolean);if(error)throw error;
    });
  }catch(error){await caches.delete(cacheName);throw error;}
  await self.skipWaiting();
})()));
self.addEventListener('activate', event=>event.waitUntil((async()=>{
  // A still-open editor can use the preceding version's lazy files.
  const names=(await caches.keys()).filter(k=>k.startsWith(prefix)&&k!==cacheName).reverse();
  await Promise.all(names.slice(1).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(req.mode==='navigate')url.search='';
  const page=req.mode==='navigate'&&pages.has(url.href);
  const exact=urls.has(url.href);
  const sameSite=url.origin===new URL(scope).origin;
  const versioned=sameSite&&revisioned.has(url.pathname);
  if(!page&&!exact&&!versioned)return;
  if(!page&&pages.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    if(page){
      try{
        const fresh=await fetch(req,{cache:'no-store'});
        if(fresh.status<500)return fresh;
      }catch{}
      return await cache.match(url.href)||fetch(req);
    }
    const hit=await cache.match(url.href);
    if(hit)return hit;
    if(versioned){
      const names=(await caches.keys()).filter(k=>k.startsWith(prefix)&&k!==cacheName);
      for(const name of names){
        const old=await (await caches.open(name)).match(url.href);
        if(old)return old;
      }
    }
    return fetch(req);
  })());
});
self.addEventListener('message', event=>{
  if(event.data!=='check-resources'||!event.ports[0])return;
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const keys=new Set((await cache.keys()).map(r=>r.url));
    event.ports[0].postMessage({version,ready:[...urls].every(u=>keys.has(u))});
  })());
});
