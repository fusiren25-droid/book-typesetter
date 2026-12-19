/* Pure pagination rules shared by the preview, job sheet and PDF writer. */
const Publication = (() => {
  function bounds(book) {
    const pages = book.pages;
    const start = pages[0]?.kind === 'cover' ? (pages[1]?.kind === 'blank' ? 2 : 1) : 0;
    let end = pages.length;
    if (pages[end - 1]?.kind === 'back') end--;
    if (pages[end - 1]?.coverLiner) end--;
    return {start, end, length: end - start, last: end - book.front};
  }

  function range(value, book) {
    const input = String(value).normalize('NFKC').trim()
      .replace(/\s*[-－—–~～到至]\s*/g, '-').replace(/[,、\s]+/g, ',');
    if (!input || !book) return null;
    const last = bounds(book).last;
    const result = new Set();
    for (const part of input.split(',')) {
      const match = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!match) return null;
      const first = Number(match[1]), end = Number(match[2] || first);
      if (first < 1 || first > end || end > last) return null;
      for (let i = first; i <= end; i++) result.add(i);
    }
    return result;
  }

  function signatures(book, size) {
    const {length} = bounds(book);
    const count = Math.ceil(length / size);
    return {count, pad: count * size - length};
  }

  function interior(book, size) {
    const {start, end} = bounds(book);
    const pages = book.pages.slice(start, end);
    const pad = size ? signatures(book, size).pad : 0;
    for (let i = 0; i < pad; i++) pages.push({kind:'blank', ops:[]});
    return pages;
  }

  function chapters(book) {
    const last = bounds(book).last;
    const entries = book.toc.filter(e => e.lv < 2 && e.p >= 1 && e.p <= last);
    return entries.map((e,i) => ({
      label:e.s, first:e.p, end:Math.max(e.p, (entries[i+1]?.p ?? (last+1))-1)
    }));
  }
  return {bounds, range, signatures, interior, chapters};
})();
if (typeof module !== 'undefined') module.exports = Publication;


async function setupOffline(label, updateButton, hasDraft=()=>false){
  if(location.protocol==='file:'){
    label.textContent='本地版 · 请保留解压后的完整文件夹，定期备份工程。';
    return;
  }
  const pageVersion=document.querySelector('meta[name="book-typesetter-version"]')?.content;
  const sw=navigator.serviceWorker;
  const supported=!!sw;
  const fallback='离线资源尚未就绪，请保持联网并稍后重试。';
  const isNewer=(candidate,current)=>{
    if(!/^\d+\.\d+\.\d+$/.test(candidate)||!/^\d+\.\d+\.\d+$/.test(current))return false;
    const a=candidate.split('.').map(Number), b=current.split('.').map(Number);
    for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
    return false;
  };
  let latest='', offline='', reg, inFlight=false, lastCheck=-Infinity;
  function show(){
    label.textContent=offline+(latest?' 有新版 '+latest+'；保存书稿后可手动更新。':'')+(pageVersion?' 当前 '+pageVersion+'。':'');
    if(updateButton)updateButton.hidden=!latest;
  }
  async function checkLatest(force=false){
    if(inFlight||!navigator.onLine||document.visibilityState==='hidden'||(!force&&performance.now()-lastCheck<12000))return;
    inFlight=true;lastCheck=performance.now();
    try{
      const response=await fetch(new URL('version.json',document.baseURI),{cache:'no-store',credentials:'same-origin',signal:globalThis.AbortSignal?.timeout?.(8000)});
      if(!response.ok || response.redirected)return;
      const {version}=await response.json();
      if(isNewer(version,pageVersion)){latest=version;show();reg?.update().catch(()=>{});}
    }catch{}finally{inFlight=false}
  }
  if(updateButton)updateButton.addEventListener('click',()=>{
    if(!latest)return;
    if(hasDraft()&&!confirm('更新会重新打开页面。请先保存或下载目前的书稿备份。确认现在更新吗？'))return;
    location.reload();
  });
  function checkOffline(){
    if(!sw?.controller){show();return;}
    const channel=new MessageChannel();
    const close=()=>channel.port1.close();
    const timer=setTimeout(close,4500);
    channel.port1.onmessage=({data})=>{
      clearTimeout(timer);close();
      if(isNewer(data.version,pageVersion)){latest=data.version;}
      offline=data.ready?(navigator.onLine?'离线资源已就绪。':'离线工作中。')+'书稿保存在本机，请定期备份。':fallback;
      show();
    };
    try{sw.controller.postMessage('check-resources',[channel.port2]);}catch{clearTimeout(timer);close();}
  }
  addEventListener('pageshow',()=>checkLatest());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkLatest();});
  addEventListener('online',()=>{checkOffline();checkLatest(true)});
  addEventListener('offline',checkOffline);
  offline=supported?'正在准备离线资源，首次使用请保持联网。':'当前浏览器不支持离线缓存。';
  show();checkLatest();
  if(!supported)return;
  try{
    sw.addEventListener('controllerchange',checkOffline);
    reg=await sw.register('sw.js',{updateViaCache:'none'});
    const observeInstall=()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{
      if(worker.state==='redundant'){offline=fallback;show();}
    });};
    reg.addEventListener('updatefound',observeInstall);
    observeInstall();checkOffline();
    await sw.ready;checkOffline();
  }catch{offline=fallback;show();}
}
