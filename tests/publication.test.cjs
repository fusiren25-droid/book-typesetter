const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const P=require('../publication.js');
const book={
  front:4,
  pages:['cover','blank','title','blank','body','blank','body','body','blank','back'].map((kind,i)=>({kind,coverLiner:i===8})),
  toc:[{s:'卷一',p:1,lv:1},{s:'卷二',p:3,lv:1}]
};
test('保留内文空白，剔除封面、封底与专用衬页',()=>{
  assert.deepEqual(P.bounds(book),{start:2,end:8,length:6,last:4});
  assert.equal(P.interior(book,0).length,6);
  for(const size of [4,8,16,32]){
    const pages=P.interior(book,size);
    assert.equal(pages.length,Math.ceil(6/size)*size);
    assert.equal(pages[3].kind,'blank');
    assert.ok(pages.slice(6).every(p=>p.kind==='blank'&&!p.ops.length));
  }
  assert.equal(book.pages.length,10);
  assert.deepEqual(P.signatures({pages:book.pages.slice(2,6),front:0},4),{count:1,pad:0});
});
test('页码范围去重、全角兼容、拒绝越界及错误输入',()=>{
  assert.deepEqual([...P.range('１ 至 ２，2、4',book)],[1,2,4]);
  for(const v of ['','1-5','3-1','-1','0','1,错','1e3','99999999999999999999999'])assert.equal(P.range(v,book),null);
  assert.equal(P.range('1-4000',{front:0,pages:Array(4000).fill({})}).size,4000);
  assert.deepEqual(P.chapters(book).map(e=>[e.first,e.end]),[[1,2],[3,4]]);
});
test('离线安装、断网导航、非本应用缓存保护、资源完整性',async()=>{
  const scope='https://test.invalid/book/',events={},saved=new Map(),removed=[];
  const cache={put:(key,r)=>saved.set(key,r),keys:()=>[...saved.keys()].map(url=>({url})),match:key=>saved.get(key)};
  let offline=false;
  const ctx={URL,self:{registration:{scope},addEventListener:(k,f)=>events[k]=f,skipWaiting(){},clients:{claim(){}}},
    fetch:async url=>{
      if(offline)throw Error('offline');
      const file=String(url).slice(scope.length)||'index.html';
      const content=fs.readFileSync(file);
      assert.ok(content.length);
      return new Response(file==='index.html'?content:'asset');
    },
    caches:{open:async()=>cache,keys:async()=>['other', 'book-typesetter:'+scope+':old'],delete:k=>removed.push(k)}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),ctx);
  const send=(type,opts)=>new Promise((resolve,reject)=>{
    const take=p=>Promise.resolve(p).then(resolve,reject);
    events[type]({...opts,waitUntil:take,respondWith:take});
  });
  await send('install');await send('activate');
  assert.deepEqual(removed,['book-typesetter:'+scope+':old']);
  offline=true;
  const response=await send('fetch',{request:{method:'GET',mode:'navigate',url:scope+'?from=home'}});
  assert.match(await response.text(),/id="pressPdf"/);
  let ready;
  const inspect=()=>send('message',{data:'check-resources',ports:[{postMessage:m=>ready=m.ready}]});
  await inspect();assert.equal(ready,true);
  saved.delete(scope+'vendor/pdf.worker.js');await inspect();assert.equal(ready,false);
});
test('页面脚本与本地资源均可解析',()=>{
  const html=fs.readFileSync('index.html','utf8');
  for(const m of html.matchAll(/<script>([^]*?)<\/script>/g))new vm.Script(m[1]);
  for(const file of ['publication.js','vec.js','sw.js'])new vm.Script(fs.readFileSync(file,'utf8'));
  assert.doesNotMatch(html,/https:\/\/(?:fonts\.googleapis|cdnjs|cdn\.jsdelivr)/);
});
