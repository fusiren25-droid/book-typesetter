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

async function setupOffline(label){
  if(location.protocol==='file:'){
    label.textContent='本地版 · 请保留解压后的完整文件夹，定期备份工程。';
    return;
  }
  const fallback='离线资源尚未就绪，请保持联网并稍后重试。';
  const sw=navigator.serviceWorker;
  if(!sw){label.textContent='当前浏览器不支持离线缓存。';return}
  try{
    function check(){
      if(!sw.controller)return;
      const channel=new MessageChannel();
      channel.port1.onmessage=({data})=>{
        label.textContent=data.ready?
          (navigator.onLine?'离线资源已就绪':'离线工作中')+' · '+data.version+' · 书稿保存在本机，请定期备份。':fallback;
        channel.port1.close();
      };
      sw.controller.postMessage('check-resources',[channel.port2]);
    }
    label.textContent='正在准备离线资源（约 43 MB），首次使用请保持联网。';
    sw.addEventListener('controllerchange',check);
    addEventListener('online',check);
    addEventListener('offline',check);
    const reg=await sw.register('sw.js',{updateViaCache:'none'});
    const worker=reg.installing;
    worker?.addEventListener('statechange',()=>{
      if(worker.state==='redundant')label.textContent=fallback;
    });
    check();
    await sw.ready;
    check();
  }catch{label.textContent=fallback}
}
