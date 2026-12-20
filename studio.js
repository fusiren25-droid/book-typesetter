/* Publishing tools. Project-specific values travel in the book, never in shared presets. */
window.Studio=(()=>{
  let app, $, txt, lastMeta, report, art, proofId=0, leaf=0, jacket=false;
  const val=id=>document.getElementById(id).value;
  const set=(id,s)=>document.getElementById(id).textContent=s;
  let rawMeta,cachedMeta;
  function meta(){
    const raw=val('projectMeta');
    if(raw===rawMeta&&cachedMeta)return cachedMeta;
    rawMeta=raw;
    try{
      const m=JSON.parse(raw||'{}');
      cachedMeta=m&&typeof m==='object'&&!Array.isArray(m)?m:{};
    }catch{cachedMeta={}}
    return cachedMeta;
  }
  const vectors=()=>meta().vectors||{};
  const options=()=>{const m=meta();return {rules:String(m.rules||'').split('\n').map(x=>x.split('|').map(t=>t.trim())).filter(r=>r.length===3&&r[0]),grid:!!m.grid,tight:!!m.tight}};
  const save=patch=>{$('projectMeta').value=JSON.stringify({...meta(),...patch});app.histSoon()};
  const snap=(y,top,l)=>top+Math.ceil((y-top)/l-.00001)*l;
  function master(rules,chapter,title,page){
    const row=rules.find(r=>r[0]!=='*'&&chapter?.includes(r[0]))||rules.find(r=>r[0]==='*');
    return row?.slice(1).map(s=>s.replace(/\{([章书页])\}/g,(_,k)=>({章:chapter||'',书:title,页:page})[k]));
  }
  function pairs(n,right,mode,size){
    if(mode==='glue'){
      const half=Math.ceil(n/4)*2;
      return Array.from({length:half},(_,i)=>{
        const p=[i,half+i].map(k=>k<n?k:null);
        return Boolean(i%2)!==right?p.reverse():p;
      });
    }
    if(mode!=='sewn'||![4,8,16,32].includes(size))return Publication.saddlePairs(n,right);
    const result=[];
    for(let start=0;start<n;start+=size)
      for(const pair of Publication.saddlePairs(size,right))result.push(pair.map(i=>i+start<n?i+start:null));
    return result;
  }
  function fees(cost,n){
    const [printing,binding,setup]=['printFee','bindFee','setupFee'].map(id=>Math.max(0,+val(id)));
    const total=cost+(printing+binding)*n+setup;
    return ' · 含加工共 '+total.toFixed(2)+' 元，单册 '+(total/n).toFixed(2)+' 元';
  }
  // Resolve against actual body page operations, repeating when digits change line breaks.
  async function layout(text,build){
    if(!/\{\{[章节图表引页]:/.test(text))return build(text);
    const entries=new Map(),counts={},errors=new Set();
    const base=text.split('\n').map((line,i)=>line.replace(/\{\{([章图表]):([^{}]+)\}\}/g,(_,kind,key)=>{
      if(entries.has(key))errors.add('重名 '+key);
      counts[kind]=(counts[kind]||0)+1;
      const name=kind==='章'?'第'+counts[kind]+'章':kind+counts[kind];
      entries.set(key,{name,i,page:'?'});
      return name;
    })).join('\n');
    let book,prev;
    for(let j=0;j<5;j++){
      const src=base.replace(/\{\{([引页]):([^{}\n]+)\}\}/g,(_,kind,key)=>{
        const e=entries.get(key);
        if(!e){errors.add('未定义 '+key);return '〔缺引用〕'}
        return kind==='引'?e.name:e.page;
      });
      if(src===prev)break;
      prev=src;book=await build(src);
      const lines=new Map();
      book.pages.slice(book.front).forEach((p,i)=>{
        for(const o of p.ops)if(o.ln!=null&&!lines.has(o.ln))lines.set(o.ln,i+1);
        if(p.kind==='open'&&!lines.has(p.ln))lines.set(p.ln,i+1);
      });
      for(const [key,e] of entries){
        const page=lines.get(e.i);
        if(!page)errors.add('未定位 '+key);
        if(j===4&&e.page!==page)errors.add('页码未稳定 '+key);
        e.page=page||'?';
      }
    }
    book.refIssues=[...errors];return book;
  }
  function on(id,fn){
    $(id).onclick=async ev=>{
      try{await fn(ev)}catch(e){app.toast(e.message||'操作失败');console.error(e)}
    };
  }
  function action(parent,label,fn){
    const b=document.createElement('button');b.className='b';b.textContent=label;b.onclick=fn;parent.append(b);return b;
  }
  function bookNow(){
    const {book,layoutPending}=app.current;
    if(layoutPending||!book)throw Error(layoutPending?'等待排版完成后重试':'请先导入书稿');
    return book;
  }
  function jump(i){
    app.openV();
    requestAnimationFrame(()=>$('desk').querySelector('[data-i="'+i+'"]')?.scrollIntoView({block:'start'}));
  }
  function edit(start,end){
    if(txt.classList.contains("big"))$("bigshow").click();
    app.showTab('file');app.edMode('all');txt.focus();txt.setSelectionRange(start,end);
    txt.scrollTop=txt.scrollHeight*start/Math.max(1,txt.value.length)-txt.clientHeight/3;
  }
  function replace(text){txt.value=text;txt.dispatchEvent(new Event('input',{bubbles:true}))}
  function versions(){return Array.isArray(meta().versions)?meta().versions.filter(v=>typeof v?.text==='string').slice(0,6):[]}
  function notes(){return Array.isArray(meta().notes)?meta().notes.filter(n=>typeof n?.quote==='string'):[]}
  const pages=b=>b.pages.map(p=>p.ops.map(o=>o.k==='t'?o.s:o.id?'〔插图 '+o.id+'〕':'').join(''));
  function checkpoint(){
    const b=bookNow();
    save({versions:[{date:new Date().toLocaleString(),text:txt.value,pages:pages(b)},...versions().slice(0,5)]});
    renderNotes();
  }
  function renderNotes(){
    const vs=versions();
    $('versions').replaceChildren(...vs.map((v,i)=>new Option(v.date+' · '+v.text.length+' 字',i)));
    for(const id of ['compare','revert'])$(id).disabled=!vs.length;
    set('changes','');set('notesList','');
    notes().forEach((n,i)=>{
      const row=document.createElement('div');$('notesList').append(row);
      const first=txt.value.indexOf(n.quote);
      const at=txt.value.startsWith(n.quote,n.start)?n.start:first===txt.value.lastIndexOf(n.quote)?first:-1;
      action(row,(at<0?'待定位 · ':'')+n.quote.slice(0,20)+' · '+n.note,()=>edit(at,at+n.quote.length)).disabled=at<0;
      action(row,'解决',()=>{save({notes:notes().filter((_,j)=>i!==j)});renderNotes()});
    });
  }
  async function compare(){
    const vs=versions()[+val('versions')],b=bookNow();
    await app.load('vendor/diff.min.js');
    const el=$('changes');el.replaceChildren();
    const diff=(parent,a,b)=>{
      const parts=Diff.diffChars(a,b,{timeout:250,maxEditLength:2000});
      if(!parts){parent.append('差异较大，请分页面核对');return}
      for(const p of parts){
        const span=document.createElement(p.added?'ins':p.removed?'del':'span');
        span.textContent=p.value.length>160?p.value.slice(0,75)+' … '+p.value.slice(-75):p.value;
        parent.append(span);
      }
    };
    diff(el,vs.text,txt.value);
    const now=pages(b),old=vs.pages||[];
    for(let i=0;i<Math.max(old.length,now.length);i++)if(old[i]!==now[i]){
      const row=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='第 '+(i+1)+' 面 · '+(old[i]==null?'新增':now[i]==null?'删除':'文字变化');
      row.append(summary);el.append(row);
      row.ontoggle=()=>{if(row.open&&row.childNodes.length===1){
        if(now[i]!=null)action(row,'查看当前页',()=>jump(i));
        diff(row,old[i]||'',now[i]||'');
      }};
    }
  }
  // Keep expensive patterns off the UI thread and discard stale previews.
  let regexWorker;
  function previewRegex(){
    regexWorker?.stop();
    set('regexOut','');
    const snapshot=bookNow();
    const source=txt.value,pattern=val('pattern'),subst=val('subst');
    if(!pattern)return;
    function run(){
      onmessage=({data:[source,p,s]})=>{
        try{
          const re=new RegExp(p,'gu');
          let count=0,first=-1;
          for(const m of source.matchAll(re)){
            if(!count)first=m.index;
            if(++count>100000||source.length+count*(s.length+1)>12000000)throw Error('匹配过多，请缩小范围');
          }
          if(/\$[`']/.test(s))throw Error('不支持前后文替换符');
          postMessage({count,first,result:source.replace(re,s)});
        }catch(e){postMessage({error:e.message})}
      };
    }
    const url=URL.createObjectURL(new Blob(['('+run.toString()+')()'],{type:'text/javascript'}));
    const w=new Worker(url);
    URL.revokeObjectURL(url);
    const timer=setTimeout(()=>{w.terminate();set('regexOut','表达式超时，请简化')},1800);
    regexWorker={stop(){clearTimeout(timer);w.terminate()}};
    w.onmessage=({data:d})=>{
      clearTimeout(timer);w.terminate();
      if(d.error||!d.count){set('regexOut',d.error||'无匹配');return}
      const i=Math.max(0,d.first-20);
      set('regexOut',d.count+' 处 · '+source.slice(i,i+80)+' → '+d.result.slice(i,i+80));
      action($('regexOut'),'存版本并替换',()=>{
        if(app.current.book!==snapshot||txt.value!==source||val('pattern')!==pattern||val('subst')!==subst||app.current.layoutPending)return app.toast('请重新预览');
        checkpoint();replace(d.result);set('regexOut','已替换');
      });
    };
    w.postMessage([source,pattern,subst]);
  }
  function terms(){
    const text=txt.value,el=$('findings');el.replaceChildren();
    const rules=['再接再厉|再接再励','一如既往|一如继往','迫不及待|迫不急待','截至|截止至','按部就班|按步就班',...val('variants').split('\n')];
    const found=(a,s,pos)=>{if(el.childElementCount<100)action(el,s,()=>edit(pos,pos+a.length))};
    for(const line of rules){
      const [best,...others]=line.split('|').map(s=>s.trim()).filter(Boolean);
      for(const word of others)for(let p=text.indexOf(word);p>=0;p=text.indexOf(word,p+word.length))found(word,word+' → '+best,p);
    }
    for(const m of text.matchAll(/([\u4e00-\u9fff]{2,8})\1+|([，。；：])\2+/g))found(m[0],'重复 · '+m[0].slice(0,30),m.index);
    if(!el.childElementCount)el.textContent='词表与重复检查未发现疑点';
  }
  function keywords(){
    const freq=new Map(),el=$('findings');el.replaceChildren();
    for(const m of txt.value.matchAll(/《([^》\n]{2,22})》|[\u4e00-\u9fff]{2,}/g)){
      const words=m[1]?[m[1]]:segment(m[0]);
      for(const s of words)if(s.length>=2)freq.set(s,(freq.get(s)||0)+1);
    }
    for(const [word,n] of [...freq].sort((a,b)=>b[1]-a[1]).slice(0,40))
      action(el,word+' × '+n,()=>indexWord(word));
    if(!el.childElementCount)el.textContent='可选中正文中的人名、地名后点「入索引」';
  }
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'word'}):null;
  function segment(t){return segmenter?Array.from(segmenter.segment(t),o=>o.segment):t.match(/.{2,4}/g)||[]}
  function indexWord(word){
    $('idx').value=[...new Set([...val('idx').split(/[，,、\n]/),word])].filter(Boolean).join('，');
    $('idx').dispatchEvent(new Event('input'));app.toast('已加入横排索引');
  }
  async function scan(){
    const b=bookNow(),{IMGS,S}=app.current,artwork=vectors(),issues=[],fonts=new Map();
    const add=(i,msg)=>issues.push({i,msg});
    set('checkResult','核对字库与页面…');
    await app.load('vec.js?v=1.10.0');
    for(const e of b.refIssues||[])add(-1,e);
    for(const m of txt.value.matchAll(/!\[[^\]]*\]\(img:([\w-]+)\)/g))if(!IMGS[m[1]]?.el?.naturalWidth)add(-1,'缺插图 '+m[1]);
    if(!$('pdfprint').checked)add(-1,'当前普通 PDF 未开启出血');
    if(!app.isbn13(val('cf-isbn')))add(-1,'未填写有效 ISBN');
    if(!$('iccBox').hidden&&!$('printICC').files.length)add(-1,'缺少印厂 ICC');
    for(const [i,p] of b.pages.entries()){
      if(p.kind==='blank')add(i,'空白页，核对是否为有意留白');
      if(p.kind==='open'&&(i-b.front)%2)add(i,'章首在偶数页');
      const missing=new Set(),lines=new Map();
      let over=false;
      for(const o of p.ops){
        if(o.k==='img'&&!artwork[o.id]){
          const im=o.id?IMGS[o.id]?.el:o.img;
          if(!im?.naturalWidth)add(i,'缺失插图');
          else{
            const dpi=Math.floor(72*Math.min(im.naturalWidth/(o.w||b.PW+6*app.MM),im.naturalHeight/(o.h||b.PH+6*app.MM)));
            if(dpi<300)add(i,'图片约 '+dpi+' dpi，低于 300');
            if(o.pan)add(i,'跨页图裁到成品线，请另核出血和订口');
          }
        }
        if(o.k!=='t')continue;
        if(!fonts.has(o.f))fonts.set(o.f,await VEC.fontFor(o.f).catch(()=>null));
        const f=fonts.get(o.f);
        if(!f)missing.add('字库不可用');
        else for(const ch of o.s)if(!/[\s\ue000-\uefff]/.test(ch)&&!f.cmap.get(ch.codePointAt(0)))missing.add(ch);
        const size=parseFloat(o.f.match(/[\d.]+px/)[0]);
        const width=o.r?size:(o.sx||1)*((o.ts?.at(-1)||0)+[...(o.ts?o.s.slice(-o.tl.at(-1)):o.s)].reduce((s,c)=>s+app.adv(o.f,c),0));
        const x=o.x-width*(o.a==='c'?.5:o.a==='r'?1:0);
        if(!o.pan&&(x< -1||x+width>b.PW+1||o.y-size/2< -1||o.y+size/2>b.PH+1))over=true;
        if(o.ln!=null&&!o.v){
          const key=o.ln+'/'+o.y+'/'+(S.cols===2&&o.x>b.PW/2);
          lines.set(key,(lines.get(key)||'')+o.s);
        }
      }
      if(over)add(i,'疑似文字越过裁切线');
      if(missing.size)add(i,'字库复核 · '+[...missing].slice(0,15).join(' '));
      const bad=[...lines.values()].find(l=>app.NS.has(l[0])||app.NE.has(l.at(-1)));
      if(bad)add(i,'行首尾禁则 · '+bad.slice(0,10)+' … '+bad.slice(-6));
    }
    if(b!==bookNow())throw Error('书稿已变动，请重新检查');
    const header='共 '+b.pages.length+' 面 · '+issues.length+' 项待复核。按排版数据估算，非 PDF/X 认证。';
    set('checkResult',header);
    report=[header,...issues.map(({i,msg})=>(i<0?'全书':'第 '+(i+1)+' 面')+' · '+msg)];
    for(const [j,{i}] of issues.slice(0,150).entries()){
      if(i<0){const p=document.createElement('p');p.textContent=report[j+1];$('checkResult').append(p)}
      else action($('checkResult'),report[j+1],()=>jump(i));
    }
    if(issues.length>150)$('checkResult').append('其余项目请下载完整报告');
    return report.join('\n');
  }
  async function download(name,data,type){
    const result=await app.saveFile(name,data,'msg2',type);
    if(result==='failed')throw Error('保存失败，请检查浏览器下载权限');
    app.toast('已准备 '+name);
  }
  async function pack(){
    const b=bookNow(),data=app.makeBackup(),{pdf,PDFNAME,CVPDF,S}=app.current;
    const include=$('includeHistory').checked;
    const snapshot=meta();
    await app.load('vendor/jszip.min.js');
    const zip=new JSZip();
    const inUse=new Set(Array.from(data.txt.matchAll(/\(img:([\w-]+)\)/g),m=>m[1]));
    if(!include){
      const {versions,notes,terms,...safe}=snapshot;
      if(safe.vectors)safe.vectors=Object.fromEntries(Object.entries(safe.vectors).filter(([id])=>inUse.has(id)));
      for(const id of Object.keys(data.imgs))if(!inUse.has(id))delete data.imgs[id];
      data.f.projectMeta=JSON.stringify(safe);
    }
    delete data.mystyles;
    zip.file('项目.btbook',JSON.stringify(data));zip.file('书稿.md',data.txt);
    for(const [id,src] of Object.entries({...data.imgs,封面:data.cover,封底:data.back})){
      const m=/^data:image\/(png|jpeg|webp|gif);base64,(.+)$/i.exec(src);
      if(m)zip.file('图片/'+id.replace(/[^\w\u4e00-\u9fff-]/g,'_')+'.'+m[1],m[2],{base64:true});
    }
    if(pdf)zip.file('输出/'+PDFNAME.replace(/[\\/]/g,'_'),await pdf.arrayBuffer());
    if(CVPDF)zip.file('输出/封面.pdf',await CVPDF.arrayBuffer());
    if(snapshot.art)zip.file('矢量/画布.json',JSON.stringify(snapshot.art));
    for(const [key,bytes] of Object.entries(window.pressFonts))zip.file('字体/'+key.replace('/','-')+'.woff',bytes);
    if(/WenKai/.test(S.fam)){
      for(const w of [400,700]){
        const f='fonts/lxgw-wenkai-tc-'+w+'.woff',r=await fetch(f);
        if(!r.ok)throw Error('文楷字体不可读，请从网页版打包');
        zip.file('字体/'+w+'-kai.woff',await r.arrayBuffer());
      }
    }
    zip.file('字体/许可证.txt',"Noto Sans SC © 2014-2021 Adobe. Noto Serif SC © 2017-2023 Adobe.\nCopyright 2022-2026 The LXGW WenKai Project Authors (https://github.com/lxgw/LxgwWenkaiTC)\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\nThis license is copied below, and is also available with a FAQ at:\nhttps://openfontlicense.org\n\n\n-----------------------------------------------------------\nSIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n-----------------------------------------------------------\n\nPREAMBLE\nThe goals of the Open Font License (OFL) are to stimulate worldwide\ndevelopment of collaborative font projects, to support the font creation\nefforts of academic and linguistic communities, and to provide a free and\nopen framework in which fonts may be shared and improved in partnership\nwith others.\n\nThe OFL allows the licensed fonts to be used, studied, modified and\nredistributed freely as long as they are not sold by themselves. The\nfonts, including any derivative works, can be bundled, embedded, \nredistributed and/or sold with any software provided that any reserved\nnames are not used by derivative works. The fonts and derivatives,\nhowever, cannot be released under any other type of license. The\nrequirement for fonts to remain under this license does not apply\nto any document created using the fonts or their derivatives.\n\nDEFINITIONS\n\"Font Software\" refers to the set of files released by the Copyright\nHolder(s) under this license and clearly marked as such. This may\ninclude source files, build scripts and documentation.\n\n\"Reserved Font Name\" refers to any names specified as such after the\ncopyright statement(s).\n\n\"Original Version\" refers to the collection of Font Software components as\ndistributed by the Copyright Holder(s).\n\n\"Modified Version\" refers to any derivative made by adding to, deleting,\nor substituting -- in part or in whole -- any of the components of the\nOriginal Version, by changing formats or by porting the Font Software to a\nnew environment.\n\n\"Author\" refers to any designer, engineer, programmer, technical\nwriter or other person who contributed to the Font Software.\n\nPERMISSION & CONDITIONS\nPermission is hereby granted, free of charge, to any person obtaining\na copy of the Font Software, to use, study, copy, merge, embed, modify,\nredistribute, and sell modified and unmodified copies of the Font\nSoftware, subject to the following conditions:\n\n1) Neither the Font Software nor any of its individual components,\nin Original or Modified Versions, may be sold by itself.\n\n2) Original or Modified Versions of the Font Software may be bundled,\nredistributed and/or sold with any software, provided that each copy\ncontains the above copyright notice and this license. These can be\nincluded either as stand-alone text files, human-readable headers or\nin the appropriate machine-readable metadata fields within text or\nbinary files as long as those fields can be easily viewed by the user.\n\n3) No Modified Version of the Font Software may use the Reserved Font\nName(s) unless explicit written permission is granted by the corresponding\nCopyright Holder. This restriction only applies to the primary font name as\npresented to the users.\n\n4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font\nSoftware shall not be used to promote, endorse or advertise any\nModified Version, except to acknowledge the contribution(s) of the\nCopyright Holder(s) and the Author(s) or with their explicit written\npermission.\n\n5) The Font Software, modified or unmodified, in part or in whole,\nmust be distributed entirely under this license, and must not be\ndistributed under any other license. The requirement for fonts to\nremain under this license does not apply to any document created\nusing the Font Software.\n\nTERMINATION\nThis license becomes null and void if any of the above conditions are\nnot met.\n\nDISCLAIMER\nTHE FONT SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND,\nEXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF\nMERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT\nOF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE\nCOPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,\nINCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL\nDAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING\nFROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM\nOTHER DEALINGS IN THE FONT SOFTWARE.\n");
    zip.file('交接说明.txt','用图书自动排版的「工程备份与恢复」打开项目.btbook。不含印厂 ICC。\n'+
      (pdf?'输出 '+PDFNAME:'尚未生成正文 PDF')+'\n'+(CVPDF?'含封面 PDF':'未生成封面 PDF'));
    if(b!==bookNow())throw Error('书稿已变动');
    return download('出版工程.zip',await zip.generateAsync({type:'blob'}),'application/zip');
  }
  function model(){
    const id=++proofId,b=app.current.book,volume=$('volume');
    if(!b){volume.hidden=true;set('leafNo','请先导入书稿');return}
    volume.hidden=false;
    leaf=Math.max(0,Math.min(leaf,Math.floor(b.pages.length/2)));
    const spine=app.spineMM(),k=540/b.PW;
    volume.style.setProperty('--depth',Math.min(36,spine*1.6)+'px');
    volume.style.setProperty('--bind',Math.max(0,Math.min(25,+val('gutter')))*app.MM/b.PW*100+'%');
    volume.style.setProperty('--tint',val('paperTint'));
    volume.classList.toggle('closedBook',jacket);
    $('angle').min=jacket?-180:-65;$('angle').max=jacket?180:65;
    $('angle').oninput();
    set('showJacket',jacket?'内页':'封面');
    const spread=jacket?app.drawSpread(k):null;
    const face=$('spineFace');
    face.hidden=!jacket;
    if(jacket){
      face.width=Math.max(1,Math.round(spine*app.MM*k));face.height=Math.round(b.PH*k);
      face.getContext('2d').drawImage(spread.cv,-(spread.fx-spine*app.MM)*k,-spread.M*k);
      volume.style.setProperty('--depth',Math.max(1,volume.offsetWidth*spine*app.MM/b.PW)+'px');
    }
    for(const [i,cv] of [$('leafL'),$('leafR')].entries()){
      if(spread){
        cv.width=540;cv.height=Math.round(b.PH*k);
        const offset=i?spread.fx:spread.M+spread.FL;
        cv.getContext('2d').drawImage(spread.cv,-offset*k,-spread.M*k);
      }else app.drawPage(cv,b.pages[leaf*2+(b.vert?1-i:i)-1]||{ops:[]},k);
    }
    set('leafNo',(jacket?'封底 / 封面':'对开 '+(leaf+1)+' / '+(Math.floor(b.pages.length/2)+1))+' · 脊 '+spine+' mm');
    set('proofState','屏幕模拟 · 纸色与订口仅供参考');
    return id;
  }
  async function proof(){
    bookNow();const id=model();
    const color=await PressColor.create('cmyk',$('printICC').files[0],app.load);
    try{
      if(id!==proofId)return;
      for(const cv of [$('leafL'),$('leafR')]){
        const ctx=cv.getContext('2d'),img=ctx.getImageData(0,0,cv.width,cv.height);
        const data=img.data,src=new Uint8Array(data.length/4*3);
        for(let i=0,j=0;i<data.length;i++)if(i%4!==3)src[j++]=data[i];
        const rgb=color.proof(src);
        for(let i=0,j=0;i<data.length;i++)if(i%4!==3)data[i]=rgb[j++];
        ctx.putImageData(img,0,0);
      }
      set('proofState',color.name+' · sRGB → CMYK → sRGB 相对比色模拟，非合同样');
    }finally{color.close()}
  }
  function turn(d){
    if(!app.current.book)return;
    const prev=leaf;leaf+=d;jacket=false;model();
    if(prev===leaf||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const left=(d>0)!==app.current.book.vert;
    $(left?'leafL':'leafR').animate?.([{transform:'rotateY('+(left?90:-90)+'deg)'},{transform:'rotateY(0)'}],{duration:420,easing:'ease-out'});
  }
  async function editor(){
    if(art)return art;
    await app.load('vendor/paper-core.min.js');
    if(art)return art;
    const canvas=$('paths'),p=new paper.PaperScope();
    p.setup(canvas);
    const layer=p.project.activeLayer,undo=[],tool=new p.Tool();
    const items=()=>layer.children.slice(),sel=()=>items().filter(i=>i.selected);
    // Keep cubic geometry for PDF even if the screen preview uses a PNG.
    const geometry=()=>items().map(i=>({
      fill:i.fillColor?.toCSS(true),stroke:i.strokeColor?.toCSS(true),width:i.strokeWidth,
      paths:(i.children||[i]).map(path=>({
        closed:path.closed,
        points:path.segments.map(seg=>{
          const pt=seg.point;
          return [pt,pt.add(seg.handleIn),pt.add(seg.handleOut)].flatMap(point=>{
            const q=path.localToGlobal(point);return [q.x,q.y].map(n=>+n.toFixed(4));
          });
        })
      }))
    }));
    const data=()=>items().map(i=>({d:i.pathData,c:i.fillColor?.toCSS(true),s:i.strokeColor?.toCSS(true),w:i.strokeWidth}));
    const remember=()=>{undo.push(data());if(undo.length>20)undo.shift()};
    const restore=records=>{
      layer.removeChildren();
      for(const r of records)if(typeof r?.d==='string'&&/^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(r.d)){
        const path=new p.CompoundPath(r.d);
        path.fillColor=/^#[\da-f]{6}$/i.test(r.c)?r.c:null;
        path.strokeColor=/^#[\da-f]{6}$/i.test(r.s)?r.s:null;
        path.strokeWidth=Math.min(24,+r.w||1);
      }
      p.view.update();
    };
    function select(i){p.project.deselectAll();i.selected=true}
    const grid=point=>!$('snapGrid').checked?point:new p.Point(Math.round(point.x/12)*12,Math.round(point.y/12)*12);
    let drag;
    tool.onMouseDown=e=>{
      const hit=p.project.hitTest(e.point,{segments:true,handles:true,stroke:true,fill:true,tolerance:9});
      drag=null;
      if(!hit){p.project.deselectAll();return}
      const item=hit.item.parent===layer?hit.item:hit.item.parent;
      if(!item.selected&&!e.modifiers.shift)p.project.deselectAll();
      remember();item.selected=true;
      drag={hit,item,delta:item.position.subtract(e.point)};
    };
    tool.onMouseDrag=e=>{
      if(!drag)return;
      const {hit,item,delta}=drag,pt=grid(e.point);
      if(hit.type==='segment')hit.segment.point=pt;
      else if(hit.type==='handle-in'||hit.type==='handle-out')hit.segment[hit.type==='handle-in'?'handleIn':'handleOut']=e.point.subtract(hit.segment.point);
      else item.position=grid(e.point.add(delta));
    };
    on('addShape',()=>{
      remember();const n=$('shape').selectedIndex;
      const path=[
        ()=>new p.Path.Rectangle([0,0],[180,112]),()=>new p.Path.Ellipse([0,0,160,144]),
        ()=>new p.Path('M0 80 C60 -80 120 160 210 20'),()=>new p.Path.Star([0,0],8,28,80),
        ()=>new p.CompoundPath('M0 30H238V33H0Z M260 18L274 31L260 44L246 31Z M282 30H520V33H282Z'),
        ()=>new p.CompoundPath('M18 18H702V342H18Z M28 28H692V332H28Z')
      ][n]();
      path.position=new p.Point(n>=4?360:300+items().length%5*30,180);
      if(n===2||n===5){path.strokeColor=val('pathColor');path.strokeWidth=3}
      else path.fillColor=val('pathColor');
      select(path);
    });
    $('pathColor').onchange=()=>{remember();for(const i of sel())i[i.fillColor?'fillColor':'strokeColor']=val('pathColor')};
    on('allPaths',()=>items().forEach(i=>i.selected=true));
    on('removePath',()=>{remember();sel().forEach(i=>i.remove())});
    on('pathUndo',()=>{if(undo.length)restore(undo.pop())});
    for(const op of ['unite','subtract','intersect'])on(op,()=>{
      const paths=sel();
      if(paths.length<2||paths.some(i=>!i.fillColor))throw Error('请至少选择两个填充形状');
      remember();const merged=paths.reduce((a,b)=>a[op](b,{insert:false}));
      if(!merged.pathData)throw Error('结果为空，请调整重叠位置');
      layer.addChild(merged);paths.forEach(i=>i.remove());select(merged);
    });
    let font;
    on('outline',async()=>{
      const t=val('outlineText').trim();if(!t)return;
      await Promise.all([app.localFont('Noto Serif SC'),app.load('vendor/opentype.min.js')]);
      font ||= opentype.parse(window.pressFonts['serif/400'].buffer.slice(0));
      for(const ch of t)if(!font.charToGlyphIndex(ch))throw Error('宋体缺字 '+ch);
      remember();
      const path=new p.CompoundPath(font.getPath(t,0,0,88,{kerning:false}).toPathData(3));
      path.fillColor=val('pathColor');path.position=new p.Point(360,180);
      if(path.bounds.width>650)path.scale(650/path.bounds.width);
      select(path);
    });
    function svg(){
      p.project.deselectAll();
      return p.project.exportSVG({asString:true,bounds:'view',precision:4});
    }
    on('saveArt',()=>{save({art:data()});set('artStatus','路径已保存到工程')});
    on('exportArt',()=>download('矢量原稿.svg',svg(),'image/svg+xml'));
    on('insertArt',async()=>{
      if(!items().length)throw Error('请先添加图形');
      const im=new Image(),project=app.current.IMGS;
      im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg());await im.decode();
      const c=document.createElement('canvas');c.width=2160;c.height=1080;
      c.getContext('2d').drawImage(im,0,0,c.width,c.height);
      const el=new Image();el.src=c.toDataURL();await el.decode();
      if(app.current.IMGS!==project)return;
      const id='art'+Date.now().toString(36);project[id]={src:el.src,el};
      save({art:data(),vectors:{...vectors(),[id]:geometry()}});txt.setRangeText('\n![图](img:'+id+')\n',txt.selectionStart,txt.selectionStart,'end');replace(txt.value);
      set('artStatus','已插入至书稿光标处，并保存路径');
    });
    art={reset(){undo.length=0;restore(Array.isArray(meta().art)?meta().art:[]);set('artStatus','')}};
    art.reset();return art;
  }
  function barcode(){
    const e=app.isbn13(val('cf-isbn'));
    if(!e)throw Error('请先在版权页填写有效 ISBN');
    const bars=[...app.eanBits(e)].map((v,i)=>v==='1'?'<rect x="'+(i+11)+'" width="1" height="70"/>':'').join('');
    download(e+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="37.29mm" height="27.06mm" viewBox="0 0 113 82"><rect width="113" height="82" fill="white"/>'+bars+'<text x="56.5" y="80" font-size="9" text-anchor="middle">'+e+'</text></svg>','image/svg+xml');
  }
  let project,selectionReset;
  function refresh(){
    if(!app)return;
    const {book,IMGS}=app.current;
    const changed=project!==IMGS;
    if(changed||lastMeta!==val('projectMeta')){
      if(changed){$('includeHistory').checked=false;regexWorker?.stop();selectionReset();leaf=0;jacket=false;art?.reset();project=IMGS;set('findings','');set('regexOut','')}
      lastMeta=val('projectMeta');
      const m=meta();
      $('masterLines').value=m.rules||'';$('baseGrid').checked=!!m.grid;$('tighten').checked=!!m.tight;
      $('variants').value=m.terms||'';renderNotes();
    }
    set('checkResult','');set('refState',book?.refIssues?.join(' · ')||'');
    if($('model').open)model();
  }
  function init(api){
    app=api;$=api.$;txt=$('txt');
    const go=(tab,key)=>{document.body.classList.remove('writing');set('focusMode','专注');app.closeMenu();app.goSection(tab,key);$(key).open=true};
    const tools={审校:['file','revision'],精排:['text','masters'],设计:['copy','artDesk'],体检:['out','inspection'],实体书:['out','model']};
    for(const [id,key] of Object.entries({sideArt:'设计',sideInspect:'体检',sideModel:'实体书',revOpen:'审校'}))on(id,()=>go(...tools[key]));
    let pinned;
    try{pinned=localStorage.getItem('studioPin')}catch{}
    const pin=()=>{
      $('pinTool').textContent=pinned?'★ '+pinned:'＋ 快捷';
      $('pinTool').title='设置常用工具';
    };
    if(!Object.hasOwn(tools,pinned))pinned='';pin();
    const chooser=document.createElement('select');
    chooser.setAttribute('aria-label','自定义工具栏');chooser.add(new Option('自定义',''));
    for(const name of Object.keys(tools))chooser.add(new Option(name,name));
    chooser.add(new Option('取消固定','-'));
    chooser.onchange=()=>{pinned=chooser.value==='-'?'':chooser.value;pin();chooser.value='';try{localStorage.setItem('studioPin',pinned)}catch{}};
    $('editRail').append(chooser);
    $('pinTool').hidden=!pinned;
    chooser.addEventListener('change',()=>$('pinTool').hidden=!pinned);
    on('pinTool',()=>go(...tools[pinned]));
    const focus=()=>{
      const active=document.body.classList.toggle('writing');
      set('focusMode',active?'退出专注':'专注');if(active){app.showTab('file');app.edMode('all');txt.focus()}
    };
    on('focusMode',focus);
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&document.body.classList.contains('writing'))focus();
      if(!(e.ctrlKey||e.metaKey)||!e.shiftKey||e.isComposing)return;
      const key=e.key.toLowerCase();
      if(!['e','b','k'].includes(key))return;
      e.preventDefault();if(key==='e')focus();else if(key==='b')$('checkpoint').click();else go(...tools.体检);
    });
    selectionReset=()=>{selection=null;for(const id of ['txtNote','txtBold','txtIndex'])$(id).hidden=true};
    let selection;
    txt.addEventListener('input',selectionReset);
    txt.addEventListener('select',()=>{
      const a=txt.selectionStart,b=txt.selectionEnd;
      selection=[a,b,txt.value.slice(a,b)];
      for(const id of ['txtNote','txtBold','txtIndex'])$(id).hidden=a===b;
    });
    function chosen(fn){
      if(!selection||!selection[2]||txt.value.slice(...selection.slice(0,2))!==selection[2])throw Error('请重新选择文字');
      fn(...selection);
    }
    on('txtNote',()=>chosen((a,b,q)=>{
      const note=prompt('校对批注');
      if(note){save({notes:[...notes(),{start:a,quote:q,note}]});renderNotes();app.toast('批注已加入审校')}
    }));
    on('txtBold',()=>chosen((a,b,q)=>{txt.setRangeText('**'+q+'**',a,b,'select');replace(txt.value)}));
    on('txtIndex',()=>chosen((a,b,q)=>indexWord(q)));
    on('checkpoint',()=>{checkpoint();app.toast('已保存文字版本')});
    on('compare',compare);on('revert',()=>{
      const v=versions()[+val('versions')];if(v&&confirm('保存当前文字并恢复所选版本？')){checkpoint();replace(v.text)}
    });
    $('variants').oninput=()=>save({terms:val('variants')});
    on('verifyTerms',terms);on('keywordList',keywords);on('tryRegex',previewRegex);
    on('setMaster',()=>{
      if(val('masterLines').split('\n').some(s=>s.trim()&&s.split('|').length!==3))throw Error('母版每行需要两个 | 分隔符');
      save({rules:val('masterLines'),grid:$('baseGrid').checked,tight:$('tighten').checked});app.schedule(true);app.toast('已应用精排设置');
    });
    for(const [id,n] of [['expandType',1],['shrinkType',-1]])on(id,()=>{
      $('lh').value=(+val('lh')+.05*n).toFixed(2);$('lh').dispatchEvent(new Event('input'));app.toast('行距 '+val('lh')+' 倍');
    });
    on('toSpread',()=>app.goSection('text','cvgo'));on('barcodeSvg',barcode);
    $('artDesk').ontoggle=()=>{if($('artDesk').open)editor().catch(e=>set('artStatus',e.message))};
    for(const id of ['paper','flap','cvcolor','cvtitle','cvts','cvtc','padJob','signatureSize','printICC']){
      $(id).addEventListener('change',()=>{if($('model').open)model()});
    }
    on('scanBook',scan);
    on('saveCheck',async()=>download('出版体检.txt',await scan()));
    on('packAll',async()=>{
      $('packAll').disabled=true;set('packAll','打包中…');
      try{await pack()}finally{$('packAll').disabled=false;set('packAll','工程交付包 ZIP')}
    });
    $('model').ontoggle=()=>{if($('model').open)model()};
    $('angle').oninput=()=>$('volume').style.transform='rotateY('+val('angle')+'deg)';
    $('paperTint').oninput=$('gutter').oninput=model;
    on('showJacket',()=>{jacket=!jacket;model()});
    on('prevLeaf',()=>turn(-1));on('nextLeaf',()=>turn(1));on('softProof',proof);
  }
  return {init,scan,terms,keywords,editor,vectors,options,refresh,master,snap,layout,fees,pairs};
})();
