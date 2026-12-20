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
      const file=new URL(url).pathname.slice('/book/'.length)||'index.html';
      const content=fs.readFileSync(file);
      assert.ok(content.length);
      return new Response(file==='index.html'?content:'asset',{headers:{'content-type':file==='index.html'?'text/html':'application/javascript'}});
    },
    caches:{open:async()=>cache,keys:async()=>['other', 'book-typesetter:'+scope+':1.3.1','book-typesetter:'+scope+':1.3.2'],delete:k=>removed.push(k)}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),ctx);
  const send=(type,opts)=>new Promise((resolve,reject)=>{
    const take=p=>Promise.resolve(p).then(resolve,reject);
    events[type]({...opts,waitUntil:take,respondWith:take});
  });
  await send('install');await send('activate');
  assert.deepEqual(removed,['book-typesetter:'+scope+':1.3.1']);
  assert.ok(saved.has(scope+'publication.css?v='+require('../version.json').version));
  assert.ok(saved.has(scope+'publication.js?v='+require('../version.json').version));
  assert.ok(saved.has(scope+'vec.js?v='+require('../version.json').version));
  assert.ok(!saved.has(scope+'publication.css'));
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
const env={URL,window:{},location:{href:'file:///index.html'},document:{},atob,TextDecoder,TextEncoder,console};
vm.createContext(env);
vm.runInContext(fs.readFileSync('press-color.js','utf8'),env);
const ink=env.window.PressColor;
test('黑字只使用 K 版，灰度照片保留明暗',async()=>{
  const gray=await ink.create('mono');
  assert.deepEqual([...gray.convert(Uint8Array.of(255,255,255,0,0,0,255,0,0))],[255,0,76]);
  assert.equal(ink.paint({channels:4},[.07,.07,.07],false,String,true),'0 0 0 1 k');
  assert.equal(ink.paint({channels:4},[1,1,1],true,String),'0 0 0 0 K');
});
test('拒绝缺失、损坏、RGB 和不符合 PDF/X-1a 要求的 ICC',async()=>{
  await assert.rejects(ink.create('x1a'),/ICC/);
  assert.throws(()=>ink.validate(new Uint8Array(40)),/ICC/);
  const bytes=Buffer.alloc(132);
  bytes.writeUInt32BE(132);bytes[8]=4;bytes.write('acsp',36);bytes.write('prtrRGB ',12);
  assert.throws(()=>ink.validate(bytes),/CMYK/);
  bytes.write('CMYK',16);
  assert.throws(()=>ink.validate(bytes,true),/v2/);
});
test('脱机加载嵌入的 Little CMS，并按指定测试配置转换颜色',async()=>{
  vm.runInContext(fs.readFileSync('vendor/lcms-local.js','utf8'),env);
  const cms=await env.window.localCMS.open();
  const srgb=cms.cmsCreate_sRGBProfile();
  assert.ok(srgb);cms.cmsCloseProfile(srgb);
  if(process.env.TEST_ICC){
    const file=new Blob([fs.readFileSync(process.env.TEST_ICC)]);
    const sep=await ink.create('cmyk',file);
    const out=sep.convert(Uint8Array.of(255,0,0,255,255,255));
    assert.equal(out.length,8);assert.ok(out[1]>out[0]&&out[2]>out[0]);
    const proof=sep.proof(Uint8Array.of(240,20,10,250,250,250));
    assert.equal(proof.length,6);assert.ok(proof[0]>proof[1]);
    sep.close();
  }
});
test('底栏快速切换、取消手势和触摸捕获转移',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const source=html.slice(html.indexOf('const tabBar='),html.indexOf('/* 三步引导'));
  let reads=0;const handlers={},panels={bookHero:{}},location={hash:''};
  const buttons=['file','copy','ai','text','out'].map((t,i)=>{
    panels['p-'+t]={setAttribute(){},scrollIntoView(){}};
    return {dataset:{t},classList:{add(){},toggle(){},remove(){}},focus(){},getAttribute(k){return this[k]},
      setAttribute(k,v){this[k]=String(v)},addEventListener(k,fn){this[k]=fn},
      getBoundingClientRect(){reads++;return {left:70*i,right:70*(i+1)}}};
  });
  const bar={querySelectorAll:()=>buttons,addEventListener(k,fn){handlers[k]=fn},
    getBoundingClientRect:()=>({top:400,bottom:455}),setPointerCapture(){}};
  const root={scrollTop:0,scrollHeight:1700},style=new Map(),scrolls=[];
  vm.runInNewContext(source,{document:{querySelector:()=>bar,scrollingElement:root,documentElement:{style:{
    setProperty:(key,value)=>style.set(key,value),removeProperty:key=>style.delete(key)
  }}},window:{addEventListener(){}},location,history:{replaceState(a,b,h){location.hash=h}},$:id=>panels[id],
    scrollTo(opts){scrolls.push(opts.top);root.scrollTop=opts.top},requestAnimationFrame(){}});
  function check(t){
    assert.equal(location.hash,'#'+t);
    assert.deepEqual(buttons.filter(b=>b['aria-selected']==='true').map(b=>b.dataset.t),[t]);
    assert.deepEqual(Object.keys(panels).filter(k=>k.startsWith('p-')&&!panels[k].hidden),['p-'+t]);
  }
  for(let i=0;i<10;i++)for(const button of buttons){button.click();check(button.dataset.t)}
  buttons[0].click();
  for(const name of ['file','copy','text','out']){
    const other=buttons.find(b=>b.dataset.t===name);
    other.click();root.scrollTop=420;scrolls.length=0;
    buttons[2].click();check('ai');
    assert.equal(root.scrollTop,420);
    assert.equal(style.get('--ai-scroll-space'),'1700px');
    assert.deepEqual(scrolls,[]);
    root.scrollTop=0; // Simulate Safari moving the page during keyboard use.
    other.click();check(name);
    assert.equal(root.scrollTop,420);
    assert.deepEqual(scrolls,[420]);
    assert.equal(style.has('--ai-scroll-space'),false);
  }
  buttons[0].click();
  const send=(k,x,y=420)=>handlers[k]({target:{closest:()=>buttons[0]},pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y});
  send('pointerdown',20);send('pointermove',225);reads=0;for(let i=0;i<120;i++)send('pointermove',20+i*2);assert.equal(reads,0);send('pointercancel',225);check('file');
  send('pointerdown',20);send('pointermove',25,450);send('pointerup',166);check('file');
  send('pointerdown',20);send('pointermove',85);send('lostpointercapture',85);send('pointerup',155);check('ai');
  assert.equal(panels.bookHero.hidden,true);
  buttons[2].keydown({key:'ArrowRight',preventDefault(){}});check('text');
  assert.equal(panels.bookHero.hidden,false);
});
test('发布版本、离线缓存与两个前端资源版本必须一致',()=>{
  const html=fs.readFileSync('index.html','utf8'),worker=fs.readFileSync('sw.js','utf8');
  const {version}=JSON.parse(fs.readFileSync('version.json','utf8'));
  assert.ok(html.includes('<meta name="book-typesetter-version" content="'+version+'">'));
  assert.ok(html.includes('href="publication.css?v='+version+'"'));
  assert.ok(html.includes('src="publication.js?v='+version+'"'));
  assert.ok(worker.includes("const version = '"+version+"';"));
  assert.doesNotMatch(html,/@media\(display-mode:standalone\)\{\.dock\{bottom/);
});
test('侧栏滚动区与底部工具栏分开，弹层停用编辑器底栏并只磨砂一次',()=>{
  const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('publication.css','utf8');
  assert.match(html,/<div id="sideScroll">[\s\S]*?<\/div>\s*<footer class="sideFoot">/);
  assert.match(html,/\$\('sideScroll'\)\.scrollTop=0/);
  assert.match(css,/background:none;\s*\}\s*#menu \.sideFoot > div/);
  assert.match(css,/body:has\(> :is\(\.sheet,\.guide,\.lbox,\.viewer\):not\(\[hidden\]\)\) > :is\(\.dock/);
  assert.match(css,/#menu \.sideFoot > div\{\s*isolation:auto;[\s\S]*?backdrop-filter:none;/);
});
test('顶栏搜索直达，专业工具深链会展开折叠区',()=>{
  const html=fs.readFileSync('index.html','utf8');
  assert.match(html,/id="topFind"[^>]*aria-controls="srsheet"/);
  assert.match(html,/\$\('topFind'\)\.addEventListener\('click',searchTools\)/);
  const reveal=html.match(/function revealTool\(el\)\{[\s\S]*?\n\}/)[0];
  const f=vm.runInNewContext(reveal+';revealTool');
  const outer={tagName:'DETAILS',open:false,parentElement:{closest:()=>null}};
  const inner={tagName:'DETAILS',open:false,parentElement:{closest:()=>outer}};
  const target={tagName:'SELECT',parentElement:{closest:()=>inner}};
  f(target);assert.ok(outer.open&&inner.open);
});
test('骑马订对折页序、左右装订、末尾补白及完整性',()=>{
  assert.deepEqual(P.saddlePairs(8),[[7,0],[1,6],[5,2],[3,4]]);
  assert.deepEqual(P.saddlePairs(5,true),[[0,null],[null,1],[2,null],[4,3]]);
  for(let n=1;n<200;n++){
    const slots=P.saddlePairs(n).flat();
    assert.equal(slots.length,Math.ceil(n/4)*4);
    assert.deepEqual(slots.filter(i=>i!==null).sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
  }
});
test('按成品叶向上取整、加放与吨价换算',()=>{
  const r=P.stock(9,200,250,1000,80,5,5000);
  assert.deepEqual(r,{leaves:5250,kg:21,cost:105});
  assert.equal(P.stock(10,200,250,100,70,0,null).cost,null);
  assert.equal(P.stock(10,200,250,0,70,1,1000),null);
  assert.equal(P.stock(10,200,250,1,70,-1,1000),null);
});
test('页序图排除封面衬页，保留前置页，匹配章首、插图和少字页',()=>{
  const pages=book.pages.map(p=>({...p,ops:[]}));
  pages[4].ops=[{k:'img'},{k:'t',s:'图 一'}];
  const rows=P.pageTable({...book,pages});
  assert.equal(rows.length,6);
  assert.equal(rows[0].body,'');
  assert.equal(rows[2].title,'卷一');
  assert.equal(rows[2].chars,2);
  assert.ok(rows[2].chapter&&rows[2].image&&!rows[2].short);
  assert.ok(rows[3].blank&&rows[4].short);
});
test('分段玻璃只在水平拖动后松手选中，取消、越界和纵向滑动不更改选项',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const src=html.slice(html.indexOf('function glassTrack('),html.indexOf('function followGlass('))+html.slice(html.indexOf('function segLens('),html.indexOf("document.querySelectorAll('.seg').forEach(segLens)"));
  for(const RM of [false,true]){
    let selected=0,clicks=0;
    const handlers={},buttons=[0,1,2].map(i=>({
      tagName:'BUTTON',offsetWidth:100,offsetHeight:40,offsetLeft:i*100,offsetTop:4,
      closest(){return this},click(){selected=i;clicks++},classList:{add(){},toggle(){},remove(){}}
    }));
    const seg={children:buttons,querySelector:()=>buttons[selected],classList:{add(){}},
      getBoundingClientRect:()=>({left:0,right:300,top:0,bottom:48}),clientLeft:0,
      setPointerCapture(){},prepend(lens){lens.parentElement=this;lens.offsetWidth=100;lens.offsetLeft=0},addEventListener(k,fn){handlers[k]=fn}};
    const init=vm.runInNewContext(src+';segLens',{RM,window:{addEventListener(){}},
      document:{createElement:()=>({style:{},setAttribute(){}})},MutationObserver:class{observe(){}},
      liquidSpring:()=>({to(){},grab(){}}),followGlass(){},releaseGlass(){}});
    init(seg);
    function send(type,x,y=20){
      handlers[type]({type,target:type==='pointerdown'?buttons[selected]:seg,
        clientX:x,clientY:y,pointerId:1,isPrimary:true,button:0});
    }
    for(const type of ['pointercancel','lostpointercapture']){
      send('pointerdown',40);send('pointermove',230);send(type,230);
      assert.equal(clicks,0);
    }
    send('pointerdown',40);send('pointermove',50,90);send('pointerup',260);
    send('pointerdown',40);send('pointermove',210);send('pointerup',240,60);
    assert.equal(clicks,0);
    send('pointerdown',40);send('pointermove',250);send('pointermove',130);send('pointerup',140);
    assert.equal(clicks,1);assert.equal(selected,1);
  }
});

test('liquid rim follows spring lift and disappears at rest or with reduced motion',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const src=html.slice(html.indexOf('function liquidSpring('),html.indexOf('function followGlass('));
  for(const RM of [false,true]){
    const vars={};
    const make=vm.runInNewContext(src+';liquidSpring',{RM,Spring:(_,opts)=>opts,glassView(){}});
    const {onDraw}=make({style:{setProperty:(key,v)=>vars[key]=v}});
    for(const pop of [0,.5,1,.5,0]){
      onDraw({pop,vx:0});
      assert.equal(Number(vars['--lift']),RM?0:pop);
    }
  }
});

const studioContext={window:{},Publication:P};
vm.runInNewContext(fs.readFileSync('studio.js','utf8'),studioContext);
const studio=studioContext.window.Studio;
test('锁线按帖补白，双拼胶装裁后依序叠放，双面不漏页',()=>{
  for(const n of [1,3,4,5,15,16,17,33,123])for(const right of [true,false]){
    for(const style of ['sewn','glue','saddle']){
      const pairs=studio.pairs(n,right,style,16);
      assert.equal(pairs.length%2,0);
      assert.deepEqual(Array.from(pairs.flat()).filter(i=>i!==null).sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
      if(style==='sewn')assert.equal(pairs.length,Math.ceil(n/16)*8);
      if(style==='glue')for(let i=0;i<pairs.length;i++)assert.equal(pairs[i][Number(Boolean(i%2)!==right)],i<n?i:null);
    }
  }
});
test('章节母版优先匹配，基线吸附保持已对齐的行',()=>{
  const rules=[['*','{书}','{页}'],['序','{章}','']];
  assert.deepEqual(studio.master(rules,'自序','春',1),['自序','']);
  assert.deepEqual(studio.master(rules,'一','春',3),['春','3']);
  assert.equal(studio.snap(19,10,10),20);assert.equal(studio.snap(20,10,10),20);
});
test('引用采用重排后的正文页码，重复和缺失目标明确警告',async()=>{
  let calls=0;
  const b=await studio.layout('见{{引:A}}第{{页:A}}页\n湖水{{图:A}}',async text=>{
    calls++;
    return {text,front:1,pages:[{}, {ops:[]},{ops:[{ln:1}]}]};
  });
  assert.equal(calls,2);assert.equal(b.text,'见图1第2页\n湖水图1');
  const bad=await studio.layout('{{章:B}}{{章:B}}{{引:C}}',async()=>({front:0,pages:[{ops:[{ln:0}]}]}));
  assert.equal(bad.refIssues.length,2);
});
test('离线缓存纳入交付工具与本地依赖',()=>{
  const worker=fs.readFileSync('sw.js','utf8');
  for(const path of ['studio.js','press-color.js','vendor/paper-core.min.js','vendor/opentype.min.js','vendor/diff.min.js']){
    assert.ok(fs.existsSync(path)&&worker.includes(path));
  }
});

const assistantEnv={window:{}};
vm.runInNewContext(fs.readFileSync('assistant.js','utf8'),assistantEnv);
const assistant=assistantEnv.window.PressAssistant;
test('离线助手组合指令和相对字号',()=>{
  const cur={fs:10.5,lh:1.8};
  assert.deepEqual({...assistant.parse('文学风，大32开，宋体小四，双栏，关闭页眉',cur)},
    {theme:'文学',size:'大32开',font:'宋体',fs:12,cols:'双栏',hdr:false});
  assert.deepEqual({...assistant.parse('字再大一点，行距1.9，页边距2厘米',cur)},
    {fs:11,lh:1.9,mt:20,mb:20,mi:20,mo:20});
  assert.equal(assistant.parse('检查印刷问题',cur).tool,'体检');
  assert.throws(()=>assistant.parse('只改第三章的字号',cur));
  assert.throws(()=>assistant.parse('不要改行距',cur));
});
test('模型方案白名单拒绝任意字段、越界值、错误类型和冲突',()=>{
  for(const s of ['{"txt":"新内容"}','{"__proto__":{}}','{"fs":35}','{"lh":1.111}','{"hdr":"false"}','{"vert":"竖排","cols":"双栏"}','{"tool":"删除"}','{}','not json'])assert.throws(()=>assistant.decode(s));
  assert.equal(assistant.decode('{"fs":12}').fs,12);
  assert.ok(fs.readFileSync('sw.js','utf8').includes("'assistant.js?v='+version"));
});
