/* 离线缓存：第一次打开后，断网也能使用 */
const V='book-typesetter-1.0.6.2';
/* 从网上取到的字体、组件单独存一份，网站更新时不删，免得每次更新后又要联网 */
const KEEP='book-typesetter-keep';
const CORE=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png',
  './vec.js','./vendor/jszip.min.js','./vendor/opencc.js','./vendor/i18n-en.js','./vendor/pdf.js','./vendor/pdf.worker.js',
  './fonts/noto-serif-sc-400.js','./fonts/noto-serif-sc-700.js','./fonts/noto-sans-sc-400.js','./fonts/noto-sans-sc-700.js'];
/* 比较大、不是马上要用的：网站装好后在后台慢慢存 */
const LATER=['./fonts/lxgw-wenkai-tc-400.woff','./fonts/lxgw-wenkai-tc-700.woff'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!==KEEP).map(k=>caches.delete(k))))
  .then(()=>self.clients.claim())
  .then(()=>caches.open(KEEP)).then(c=>Promise.all(LATER.map(u=>c.match(u).then(m=>m||c.add(u)).catch(()=>{})))))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url),same=u.origin===location.origin;
  if(same&&(r.mode==='navigate'||u.pathname.endsWith('/index.html')||u.pathname.endsWith('/'))){
    /* 网页本身：有网时取最新版，断网时用缓存 */
    e.respondWith(fetch(r.url,{cache:'no-store'}).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./index.html'))));return}
  /* 组件、字体：先用缓存；网上的字体和组件、后台存的大文件取到后放进不会被清掉的那份 */
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res&&(res.ok||res.type==='opaque')&&(same||/fonts\.(googleapis|gstatic)\.com|cdnjs|jsdelivr/.test(u.host))){const c=res.clone();caches.open(same&&!LATER.some(x=>u.pathname.endsWith(x.slice(1)))?V:KEEP).then(x=>x.put(r,c))}return res})))});
