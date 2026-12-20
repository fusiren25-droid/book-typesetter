/* 矢量 PDF：字用嵌入的字体轮廓来画（只带用到的字），线条是矢量线，插图按原图嵌入。
   放大多少倍字都是锐利的，印刷厂要的就是这种。
   字体：思源宋体、思源黑体（CFF 轮廓）、霞鹜文楷（TrueType 轮廓），都是随网页附带的那几个文件。 */
(()=>{
'use strict';
const u16=(u,p)=>u[p]<<8|u[p+1],i16=(u,p)=>{const v=u16(u,p);return v>32767?v-65536:v},u32=(u,p)=>(u[p]<<24|u[p+1]<<16|u[p+2]<<8|u[p+3])>>>0,i32=(u,p)=>u[p]<<24|u[p+1]<<16|u[p+2]<<8|u[p+3];
const tagOf=(u,p)=>String.fromCharCode(u[p],u[p+1],u[p+2],u[p+3]);
const cat=arr=>{let n=0;for(const a of arr)n+=a.length;const o=new Uint8Array(n);let p=0;for(const a of arr){o.set(a,p);p+=a.length}return o};
const be16=v=>[v>>8&255,v&255],be32=v=>[v>>>24&255,v>>>16&255,v>>>8&255,v&255];
async function inflate(u){const ds=new DecompressionStream('deflate'),w=ds.writable.getWriter();w.write(u);w.close();return new Uint8Array(await new Response(ds.readable).arrayBuffer())}
async function deflateB(u){const zs=new CompressionStream('deflate'),w=zs.writable.getWriter();w.write(typeof u==='string'?new TextEncoder().encode(u):u);w.close();return new Uint8Array(await new Response(zs.readable).arrayBuffer())}

/* ---------- 读字体文件（woff 或 otf/ttf） ---------- */
async function tables(b){const T={},sig=u32(b,0);
  if(sig===0x774F4646){const n=u16(b,12);for(let i=0;i<n;i++){const e=44+i*20,off=u32(b,e+4),cl=u32(b,e+8),ol=u32(b,e+12);let d=b.subarray(off,off+cl);if(cl<ol)d=await inflate(d);T[tagOf(b,e)]=d}}
  else{const n=u16(b,4);for(let i=0;i<n;i++){const e=12+i*16;T[tagOf(b,e)]=b.subarray(u32(b,e+8),u32(b,e+8)+u32(b,e+12))}}
  return T}
function cmapOf(c){const n=u16(c,2);let best=null,bs=-1;
  for(let i=0;i<n;i++){const pid=u16(c,4+i*8),eid=u16(c,6+i*8),off=u32(c,8+i*8),fmt=u16(c,off);
    const sc=fmt===12&&(pid===3&&eid===10||pid===0)?3:fmt===4&&(pid===3&&eid===1||pid===0)?2:0;if(sc>bs){bs=sc;best=off}}
  const m=new Map();if(best===null)return m;const f=u16(c,best);
  if(f===4){const sx=u16(c,best+6)/2,e0=best+14,s0=e0+sx*2+2,d0=s0+sx*2,r0=d0+sx*2;
    for(let i=0;i<sx;i++){const end=u16(c,e0+i*2),st=u16(c,s0+i*2),dl=u16(c,d0+i*2),ro=u16(c,r0+i*2);if(st===0xFFFF)continue;
      for(let ch=st;ch<=end;ch++){let g;if(!ro)g=(ch+dl)&0xFFFF;else{const p=r0+i*2+ro+(ch-st)*2;g=u16(c,p);if(g)g=(g+dl)&0xFFFF}if(g)m.set(ch,g)}}}
  else if(f===12){const ng=u32(c,best+12);for(let i=0;i<ng;i++){const p=best+16+i*12,a=u32(c,p),z=u32(c,p+4),g=u32(c,p+8);for(let ch=a;ch<=z;ch++)m.set(ch,g+ch-a)}}
  return m}
function psName(T){const t=T.name;if(!t)return'Font';const n=u16(t,2),so=u16(t,4);
  for(let i=0;i<n;i++){const r=6+i*12;if(u16(t,r+6)!==6)continue;const pid=u16(t,r),len=u16(t,r+8),off=so+u16(t,r+10);let s='';
    if(pid===3||pid===0){for(let k=0;k<len;k+=2)s+=String.fromCharCode(u16(t,off+k))}else{for(let k=0;k<len;k++)s+=String.fromCharCode(t[off+k])}
    s=s.replace(/[^\x21-\x7E]|[()<>\[\]{}\/%#]/g,'');if(s)return s}
  return'Font'}
async function loadFont(bytes){const T=await tables(bytes),h=T.head,hh=T.hhea;
  const F={T,upm:u16(h,18),bbox:[i16(h,36),i16(h,38),i16(h,40),i16(h,42)],asc:i16(hh,4),desc:i16(hh,6),nh:u16(hh,34),ng:u16(T.maxp,4),cmap:cmapOf(T.cmap),name:psName(T)};
  const os2=T['OS/2'];F.cap=os2&&u16(os2,0)>=2&&os2.length>90?i16(os2,88):F.asc;
  F.adv=g=>u16(T.hmtx,(g<F.nh?g:F.nh-1)*4);
  if(T['CFF ']){F.cff=parseCFF(T['CFF ']);F.cid=g=>F.cff.cid[g]}else F.cid=g=>g;
  return F}

/* ---------- CFF：读结构，换掉没用到的字形 ---------- */
function index(u,p){const c=u16(u,p);if(!c)return{c:0,s:p,e:p+2,it:[]};const os=u[p+2],o0=p+3,base=o0+(c+1)*os-1;
  const off=i=>{let v=0;for(let k=0;k<os;k++)v=v*256+u[o0+i*os+k];return v};const it=new Array(c);for(let i=0;i<c;i++)it[i]=[base+off(i),base+off(i+1)];return{c,s:p,e:base+off(c),it}}
function dict(u,s,e){const out=[];let v=[],os=s,p=s;
  while(p<e){const b=u[p];
    if(b<=21){const at=p;let op=b;p++;if(b===12){op=1200+u[p];p++}out.push({op,v,raw:u.subarray(os,at)});v=[];os=p}
    else if(b===28){v.push(i16(u,p+1));p+=3}else if(b===29){v.push(i32(u,p+1));p+=5}
    else if(b===30){p++;for(;;){const x=u[p++];if((x&15)===15||(x>>4)===15)break}v.push(0)}
    else if(b>=32&&b<=246){v.push(b-139);p++}else if(b<=250){v.push((b-247)*256+u[p+1]+108);p+=2}else if(b<=254){v.push(-(b-251)*256-u[p+1]-108);p+=2}else p++}
  return out}
const int5=v=>[29,...be32(v|0)];
function encDict(ents,rep){const o=[];for(const e of ents){if(rep&&e.op in rep){for(const x of rep[e.op])o.push(...int5(x))}else o.push(...e.raw);if(e.op>=1200)o.push(12,e.op-1200);else o.push(e.op)}return new Uint8Array(o)}
function buildIndex(items){const c=items.length;if(!c)return new Uint8Array([0,0]);let tot=1;for(const x of items)tot+=x.length;
  const head=[...be16(c),4];const offs=[];let o=1;offs.push(...be32(o));for(const x of items){o+=x.length;offs.push(...be32(o))}return cat([new Uint8Array(head),new Uint8Array(offs),...items])}
function parseCFF(u){const hs=u[2];const name=index(u,hs),top=index(u,name.e),str=index(u,top.e),gs=index(u,str.e);
  const td=dict(u,...top.it[0]),get=op=>{const e=td.find(x=>x.op===op);return e?e.v:null};
  const cs=index(u,get(17)[0]),n=cs.c,cid=new Uint32Array(n);for(let g=0;g<n;g++)cid[g]=g;
  const csOff=get(15)?get(15)[0]:0;let csEnd=csOff;
  if(csOff>2){const f=u[csOff];let p=csOff+1,g=1;
    if(f===0){for(;g<n;g++){cid[g]=u16(u,p);p+=2}}
    else{while(g<n){const first=u16(u,p),left=f===1?u[p+2]:u16(u,p+2);p+=f===1?3:4;for(let k=0;k<=left&&g<n;k++)cid[g++]=first+k}}
    csEnd=p}
  return{u,hs,name,top,str,gs,td,get,cs,n,cid,csOff,csEnd,isCID:!!get(1230)}}
function fdSelectLen(u,p,n){const f=u[p];if(f===0)return 1+n;if(f===3){const nr=u16(u,p+1);return 3+nr*3+2}throw new Error('fdselect')}
function privBlock(u,size,off){const pd=dict(u,off,off+size),sub=pd.find(x=>x.op===19);
  let subs=null;if(sub){const si=index(u,off+sub.v[0]);subs=u.subarray(si.s,si.e)}
  const len0=encDict(pd,sub?{19:[0]}:null).length,pdNew=encDict(pd,sub?{19:[len0]}:null);
  return subs?cat([pdNew,subs]):pdNew}
function subsetCFF(C,keep){const u=C.u,END=new Uint8Array([14]);
  const items=new Array(C.n);for(let g=0;g<C.n;g++){const [s,e]=C.cs.it[g];items[g]=g===0||keep.has(g)?u.subarray(s,e):END}
  const csIdx=buildIndex(items);
  const charset=C.csOff>2?u.subarray(C.csOff,C.csEnd):null;
  const fdsOff=C.get(1237)?C.get(1237)[0]:0,fdsel=fdsOff?u.subarray(fdsOff,fdsOff+fdSelectLen(u,fdsOff,C.n)):null;
  let fdArr=null,privs=[],priv=null;
  if(C.get(1236)){const fa=index(u,C.get(1236)[0]);fdArr=fa.it.map(([s,e])=>{const fd=dict(u,s,e),pe=fd.find(x=>x.op===18);return{fd,pv:pe?privBlock(u,pe.v[0],pe.v[1]):null,psz:pe?encDict(dict(u,pe.v[1],pe.v[1]+pe.v[0]),null).length:0,pe}})}
  else if(C.get(18)){const [sz,off]=C.get(18);priv=privBlock(u,sz,off)}
  const pd0=C.get(18)?dict(u,C.get(18)[1],C.get(18)[1]+C.get(18)[0]):null;
  /* 先用占位数算出各块长度，再填真正的位置 */
  const topRep=v=>{const r={17:[v.cs]};if(charset)r[15]=[v.chs];if(fdsel)r[1237]=[v.fds];if(fdArr)r[1236]=[v.fda];if(priv)r[18]=[v.psz,v.pv];return r};
  const z={cs:0,chs:0,fds:0,fda:0,psz:0,pv:0};
  const head=u.subarray(0,C.hs),nameB=u.subarray(C.name.s,C.name.e),strB=u.subarray(C.str.s,C.str.e),gsB=u.subarray(C.gs.s,C.gs.e);
  const topLen=buildIndex([encDict(C.td,topRep(z))]).length;
  let p=head.length+nameB.length+topLen+strB.length+gsB.length;const v={};
  if(charset){v.chs=p;p+=charset.length}if(fdsel){v.fds=p;p+=fdsel.length}v.cs=p;p+=csIdx.length;
  let fdaB=null,privBs=[];
  if(fdArr){v.fda=p;const mk=offs=>buildIndex(fdArr.map((f,i)=>encDict(f.fd,f.pe?{18:[privLen(f),offs[i]]}:null)));
    const privLen=f=>{/* Private DICT 本身的长度（不含后面的 Subrs） */const pd=dict(u,f.pe.v[1],f.pe.v[1]+f.pe.v[0]),sub=pd.find(x=>x.op===19);return encDict(pd,sub?{19:[0]}:null).length};
    const l=mk(fdArr.map(()=>0)).length;let q=p+l;const offs=fdArr.map(f=>{const o=q;q+=f.pv?f.pv.length:0;return o});fdaB=mk(offs);p+=fdaB.length;privBs=fdArr.map(f=>f.pv).filter(Boolean)}
  else if(priv){v.pv=p;const sub=pd0.find(x=>x.op===19);v.psz=encDict(pd0,sub?{19:[0]}:null).length;privBs=[priv];p+=priv.length}
  const topB=buildIndex([encDict(C.td,topRep(v))]);
  return cat([head,nameB,topB,strB,gsB,charset||new Uint8Array(0),fdsel||new Uint8Array(0),csIdx,fdaB||new Uint8Array(0),...privBs])}

/* ---------- TrueType：只留用到的字形（包括组合字形引用的部件） ---------- */
function subsetTTF(F,keep){const T=F.T,lf=i16(T.head,50),lo=T.loca,gl=T.glyf,n=F.ng;
  const off=g=>lf?u32(lo,g*4):u16(lo,g*2)*2;const set=new Set([0,...keep]);const st=[...set];
  while(st.length){const g=st.pop();const s=off(g),e=off(g+1);if(e-s<10||i16(gl,s)>=0)continue;let p=s+10;
    for(;;){const fl=u16(gl,p),c=u16(gl,p+2);if(!set.has(c)){set.add(c);st.push(c)}p+=4+(fl&1?4:2)+(fl&8?2:fl&0x40?4:fl&0x80?8:0);if(!(fl&0x20))break}}
  const parts=[],loca=new Uint8Array((n+1)*4);let q=0;
  for(let g=0;g<n;g++){loca.set(be32(q),g*4);if(set.has(g)){const s=off(g),e=off(g+1);if(e>s){let d=gl.subarray(s,e);parts.push(d);q+=d.length;if(d.length&3){const pad=4-(d.length&3);parts.push(new Uint8Array(pad));q+=pad}}}}
  loca.set(be32(q),n*4);
  const head=new Uint8Array(T.head);head.set([0,0,0,0],8);head.set([0,1],50);
  const tb={head,hhea:T.hhea,hmtx:T.hmtx,maxp:T.maxp,loca,glyf:cat(parts)};for(const k of ['cvt ','fpgm','prep'])if(T[k])tb[k]=T[k];
  return sfnt(tb)}
function sfnt(tb){const tags=Object.keys(tb).sort(),n=tags.length;let es=0;while(1<<(es+1)<=n)es++;
  const dir=[0,1,0,0,...be16(n),...be16(16<<es),...be16(es),...be16(n*16-(16<<es))];let off=12+n*16;const body=[];
  const ck=d=>{let s=0;for(let i=0;i<d.length;i+=4)s=(s+((d[i]<<24)|(d[i+1]<<16)|(d[i+2]<<8)|(d[i+3]|0)))>>>0;return s};
  for(const t of tags){let d=tb[t];const pad=(4-(d.length&3))&3,dp=pad?cat([d,new Uint8Array(pad)]):d;
    dir.push(...[...t].map(c=>c.charCodeAt(0)),...be32(ck(dp)),...be32(off),...be32(d.length));body.push(dp);off+=dp.length}
  return cat([new Uint8Array(dir),...body])}

/* ---------- 字体从哪来 ---------- */
const FONTS={};
async function getFont(key){if(FONTS[key])return FONTS[key];
  FONTS[key]=(async()=>{const [fam,wt]=key.split('/');let bytes;
    if(window.pressFonts?.[key])bytes=window.pressFonts[key];else if(fam==='kai'){const r=await fetch(`fonts/lxgw-wenkai-tc-${wt}.woff`);if(!r.ok)throw new Error('font');bytes=new Uint8Array(await r.arrayBuffer())}
    else{const r=await fetch(`fonts/noto-${fam==='sans'?'sans':'serif'}-sc-${wt}.js`);if(!r.ok)throw new Error('font');const t=await r.text();
      const a=t.indexOf("'",t.indexOf(','+wt+',')),b=t.indexOf("'",a+1);const bin=atob(t.slice(a+1,b));bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i)}
    return loadFont(bytes)})();FONTS[key].catch(()=>{delete FONTS[key]});return FONTS[key]}
const famOf=f=>{const st=f.slice(f.indexOf('px')+2);const first=(st.match(/"([^"]+)"|([^,]+)/)||[])[0]||'';const s=first+' '+st;return /Kai|WenKai/.test(first)?'kai':/Sans/.test(first)?'sans':/Serif/.test(first)?'serif':/Kai|WenKai/.test(s)?'kai':/Sans/.test(s)?'sans':'serif'};
const wtOf=f=>{const m=f.match(/^\s*(\d{3})/);const w=m?+m[1]:/bold/.test(f)?700:400;return w>=600?700:400};

/* ---------- 生成 PDF ---------- */
async function make(o){const {pages,PW,PH,pr,set,adv,IMGS,STACK,hex16,MM,imgDpi,vert,onp,alive}=o;const m=pr?pr.m:0,bl=pr?pr.b:0,MW=PW+2*m,MH=PH+2*m;
  const f=v=>{const r=Math.round(v*1000)/1000;return(Object.is(r,-0)?0:r).toString()};
  const parts=[],xref=[];let off=0,nid=5;
  const put=x=>{parts.push(x);off+=x.length!==undefined&&typeof x!=='string'?x.length:typeof x==='string'?x.length:x.size};
  const putS=s=>put(s);/* 只放 ASCII */
  let leaves=0,invalidObject=false;
  const obj=(id,body)=>{
    if(x1a||x4){
      if(body.includes('/Type /Page ')){
        leaves++;
        if(!body.includes('/TrimBox [')||!body.includes('/BleedBox ['))invalidObject=true;
      }
      if(body.includes('/Type /Catalog ')&&(!body.includes('/DestOutputProfile ')||(x4&&!body.includes('/Metadata '))))invalidObject=true;
      if(body.includes('/Type /FontDescriptor ')&&!/\/FontFile[23] /.test(body))invalidObject=true;
    }
    xref[id]=off;putS(`${id} 0 obj\n${body}\nendobj\n`)};
  const sobj=(id,dict,data)=>{
    if((x1a||x4)&&dict.includes('/ColorSpace /DeviceRGB'))invalidObject=true;
    xref[id]=off;putS(`${id} 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n`);put(data);putS('\nendstream\nendobj\n')};
  const color=o.color,x1a=color?.x1a,x4=color?.mode==='x4';
  if((x1a||x4)&&(!color.profile||!pr||!pr.b||pr.m<pr.b||pages.some(p=>p.spread)))
    throw PressColor.failure('PDF/X 需有效的印厂配置和出血，不能用于拼版试样。');

  putS(x1a?'%PDF-1.3\n':'%PDF-1.6\n');put(new Uint8Array([37,226,227,207,211,10]));
  const RES=4,used={},xobjs={},kids=[];
  const fontRec=async(fs)=>{const key=famOf(fs)+'/'+wtOf(fs);if(!used[key]){const F=await getFont(key);used[key]={F,key,nm:'F'+Object.keys(used).length,id:nid,gids:new Set(),uni:new Map()};nid+=5}return used[key]};
  /* 画布上 textBaseline=middle 时，基线在中线下面多远（按 100px 量一次） */
  const mc=document.createElement('canvas').getContext('2d'),BD={};
  const base=fs=>{const k=fs.replace(/([\d.]+)px/,'100px');if(BD[k]===undefined){mc.font=k;mc.textBaseline='middle';const a=mc.measureText('中').fontBoundingBoxAscent;mc.textBaseline='alphabetic';const b=mc.measureText('中').fontBoundingBoxAscent;BD[k]=(a!==undefined&&b!==undefined&&isFinite(b-a))?(b-a)/100:.35}return BD[k]*parseFloat(fs.match(/([\d.]+)px/)[1])};
  const col=c=>{mc.fillStyle='#000';mc.fillStyle=c||'#111';const s=mc.fillStyle;if(s[0]==='#'){const n=parseInt(s.slice(1),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]}const v=s.match(/[\d.]+/g).map(Number);return[v[0]/255,v[1]/255,v[2]/255]};
  const paints=new Map();
  function paint(c,stroke=false,solid=false){
    const key=[c,stroke,solid].join('/');
    if(!paints.has(key))paints.set(key,PressColor.paint(color,col(c),stroke,f,solid));
    return paints.get(key);
  }
  function artwork(box,shapes){
    // Project coordinates have a top-left origin, in a 720 × 360 artboard.
    const x=t=>f(box.x+m+t*box.w/720),y=t=>f(PH+m-box.y-t*box.h/360);
    let out='q '+x(0)+' '+y(360)+' '+f(box.w)+' '+f(box.h)+' re W n\n';
    for(const shape of shapes){
      if(shape.fill)out+=paint(shape.fill)+'\n';
      if(shape.stroke)out+=paint(shape.stroke,true)+' '+f(Math.min(24,Math.max(0,+shape.width||1))*box.w/720)+' w\n';
      for(const {points,closed} of shape.paths){
        if(!points.length)continue;
        if(!points.every(pt=>Array.isArray(pt)&&pt.length===6&&pt.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)))
          throw PressColor.failure('矢量插图节点无效，请重新插入');
        out+=x(points[0][0])+' '+y(points[0][1])+' m\n';
        for(let j=1;j<points.length+Number(closed);j++){
          const a=points[j-1],b=points[j%points.length];
          out+=[x(a[4]),y(a[5]),x(b[2]),y(b[3]),x(b[0]),y(b[1])].join(' ')+' c\n';
        }
        if(closed)out+='h\n';
      }
      out+=shape.fill?(shape.stroke?'B\n':'f\n'):(shape.stroke?'S\n':'n\n');
    }
    return out+'Q\n';
  }
  /* 字体里没有的字（极少）：画成一个很清晰的小图贴上去 */
  const fallback=async(fs,ch)=>{const k='G:'+fs.replace(/([\d.]+)px/,'100px')+ch;if(xobjs[k])return xobjs[k];
    const px=parseFloat(fs.match(/([\d.]+)px/)[1]),K=600/72,w=Math.max(1,Math.ceil(adv(fs,ch)*K)),h=Math.ceil(px*1.5*K);
    const cv=document.createElement('canvas');cv.width=w;cv.height=h;const c=cv.getContext('2d');c.font=fs.replace(/([\d.]+)px/,(px*K).toFixed(2)+'px');c.textBaseline='middle';c.fillText(ch,0,h/2);
    const d=c.getImageData(0,0,w,h).data,rb=(w+7)>>3,bits=new Uint8Array(rb*h).fill(255);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]>110)bits[y*rb+(x>>3)]&=~(128>>(x&7));
    const id=nid++,z=await deflateB(bits);sobj(id,`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ImageMask true /BitsPerComponent 1 /Filter /FlateDecode`,z);
    return xobjs[k]={nm:'G'+id,id,wpt:w/K,hpt:h/K}};
  const image=async(key,el,wpt,hpt)=>{key+=':'+wpt+':'+hpt;if(xobjs[key])return xobjs[key];const iw=el.naturalWidth||el.width,ih=el.naturalHeight||el.height;
    const s=Math.min(1,Math.max(wpt,1)*imgDpi/72/iw,Math.max(hpt,1)*imgDpi/72/ih),W=Math.max(1,Math.round(iw*s)),H=Math.max(1,Math.round(ih*s));
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,W,H);c.drawImage(el,0,0,W,H);
    if(color){
      const pixels=new Uint8Array(W*H*color.channels);
      const rows=Math.max(1,Math.floor(262144/W));
      for(let y=0;y<H;y+=rows){
        if(alive&&!alive())throw Error('changed');
        const rgba=c.getImageData(0,y,W,Math.min(rows,H-y)).data;
        const rgb=new Uint8Array(rgba.length/4*3);
        for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
        pixels.set(color.convert(rgb),y*W*color.channels);
        if(y% (rows*4)===0)await new Promise(r=>setTimeout(r,0));
      }
      cv.width=cv.height=1;
      const id=nid++;
      sobj(id,`/Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /${color.channels===4?'DeviceCMYK':'DeviceGray'} /BitsPerComponent 8 /Filter /FlateDecode`,await deflateB(pixels));
      return xobjs[key]={nm:'I'+id,id};
    }
    const b=await new Promise((res,rej)=>cv.toBlob(x=>x?res(x):rej(new Error('mem')),'image/jpeg',.92));const data=new Uint8Array(await b.arrayBuffer());cv.width=cv.height=1;
    const id=nid++;sobj(id,`/Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,data);return xobjs[key]={nm:'I'+id,id}};
  /* 一串字：fr 是这串字的坐标系（画布坐标，y 向下）：原点 (ox,oy) 在中线上，沿 (ux,uy) 前进，字头朝 (vx,vy) 的反方向；sx 是横向压扁 */
  const run=async(fs,color,text,us,fr)=>{const R=await fontRec(fs),F=R.F,px=parseFloat(fs.match(/([\d.]+)px/)[1]),d=base(fs),sc=1000/F.upm;
    const ch=[...text];let out='',seg=null;
    const P=(u,v)=>{/* 画布坐标 → PDF 坐标 */const x=fr.ox+fr.ux*u*fr.sx-fr.uy*v,y=fr.oy+fr.uy*u*fr.sx+fr.ux*v;return[x+m,PH+m-y]};
    const a=f(fr.ux*fr.sx),b=f(-fr.uy*fr.sx),c=f(fr.uy),dd=f(fr.ux);
    const flush=()=>{if(seg){out+=`BT /${R.nm} ${f(px)} Tf ${seg.tm} Tm [${seg.tj}] TJ ET\n`;seg=null}};
    for(let i=0;i<ch.length;i++){const cp=ch[i].codePointAt(0);if(/\s/.test(ch[i]))continue;const g=F.cmap.get(cp);
      if(!g){o.onFallback?.(ch[i]);flush();const G=await fallback(fs,ch[i]);const [X,Y]=P(us[i],0);/* 图的中线对齐文字中线 */
        const A=fr.ux*fr.sx,B=-fr.uy*fr.sx,C=fr.uy,D=fr.ux;/* u 轴、字头方向 */
        out+=`q ${f(A*G.wpt)} ${f(B*G.wpt)} ${f(C*G.hpt)} ${f(D*G.hpt)} ${f(X-C*G.hpt/2)} ${f(Y-D*G.hpt/2)} cm /${G.nm} Do Q\n`;continue}
      R.gids.add(g);const cid=F.cid(g);if(!R.uni.has(cid))R.uni.set(cid,ch[i]);const hex=cid.toString(16).padStart(4,'0'),w=F.adv(g)*sc;
      if(!seg){const [X,Y]=P(us[i],d);seg={tm:`${a} ${b} ${c} ${dd} ${f(X)} ${f(Y)}`,tj:'',last:i,lw:w}}
      else{const gap=us[i]-us[seg.last],adj=-(gap-seg.lw*px/1000)*1000/px;seg.tj+=Math.abs(adj)>.05?f(adj):'';seg.last=i;seg.lw=w}
      seg.tj+=`<${hex}>`}
    flush();return`${paint(color,false,true)}\n`+out};
  const vectors=o.vectors||{};
  const H={ox:0,oy:0,ux:1,uy:0,sx:1};
  for(let i=0;i<pages.length;i++){if(alive&&!alive())throw new Error('changed');const p=pages[i];let cs='';
    // Clip each half at trim size, preserving vector text, rules and images.
    const panels=p.spread||[p];
    for(let side=0;side<panels.length;side++){
      const panel=panels[side];
      if(!panel)continue;
      if(p.spread)cs+='q 1 0 0 1 '+f(side*PW)+' 0 cm 0 0 '+f(PW)+' '+f(PH)+' re W n\n';
    if(panel.kind==='pan')cs+='q '+f(m)+' '+f(m)+' '+f(PW)+' '+f(PH)+' re W n\n';
    for(const o of panel.ops){
      if(o.k==='t'){if(!o.s)continue;const ch=[...o.s],ws=ch.map(x=>adv(o.f,x)),tot=ws.reduce((a,b)=>a+b,0);
        if(o.r){/* 竖排里横躺的字：顺时针转 90 度 */let u=-tot/2;const us=ws.map(w=>{const x=u;u+=w;return x});cs+=await run(o.f,o.c,o.s,us,{ox:o.x,oy:o.y,ux:0,uy:1,sx:1})}
        else if(o.ts){const us=[];let p0=0;for(let j=0;j<o.ts.length;j++){let x=o.ts[j];for(let q=0;q<o.tl[j];){const c=o.s.codePointAt(p0+q),z=String.fromCodePoint(c);us.push(x);x+=adv(o.f,z);q+=z.length}p0+=o.tl[j]}
          cs+=await run(o.f,o.c,o.s,us,{...H,ox:o.x,oy:o.y})}
        else if(ch.length<2&&o.s.charCodeAt(0)>=0xE000&&o.s.charCodeAt(0)<0xF000){cs+=await mark(o)}
        else if(o.sx){let u=-tot/2;const us=ws.map(w=>{const x=u;u+=w;return x});cs+=await run(o.f,o.c,o.s,us,{ox:o.x,oy:o.y,ux:1,uy:0,sx:o.sx})}
        else{let u=o.a==='c'?-tot/2:o.a==='r'?-tot:0;const us=ws.map(w=>{const x=u;u+=w;return x});cs+=await run(o.f,o.c,o.s,us,{...H,ox:o.x,oy:o.y})}}
      else if(o.k==='rect'){
        cs+=`q ${paint(o.c,!!o.stroke)} ${o.stroke?f(o.stroke)+' w ':''}${f(o.x+m)} ${f(PH+m-o.y-o.h)} ${f(o.w)} ${f(o.h)} re ${o.stroke?'S':'f'} Q\n`;
      }else if(o.k==='rule'){
        cs+=`q ${paint(o.c,true)} ${f(o.w)} w ${f(o.x+m)} ${f(PH+m-o.y)} m ${f(o.end.x+m)} ${f(PH+m-o.end.y)} l S Q\n`;
      }else if(o.k==='photo'){
        const clip=o.clip,im=await image('cover'+nid,o.img,o.w,o.h);
        cs+=`q ${f(clip.x+m)} ${f(PH+m-clip.y-clip.h)} ${f(clip.w)} ${f(clip.h)} re W n ${f(o.w)} 0 0 ${f(o.h)} ${f(o.x+m)} ${f(PH+m-o.y-o.h)} cm /${im.nm} Do Q\n`;
      }
      else if(o.k==='img'&&o.id&&Array.isArray(vectors[o.id]))cs+=artwork(o,vectors[o.id]);
      else if(o.k==='img'&&o.id){const im=IMGS[o.id]&&IMGS[o.id].el;
        if(im&&(im.naturalWidth||im.width)){const X=await image('i'+o.id,im,o.w,o.h);cs+=`q ${f(o.w)} 0 0 ${f(o.h)} ${f(o.x+m)} ${f(PH+m-o.y-o.h)} cm /${X.nm} Do Q\n`}
        else throw PressColor.failure('发现无法读取的插图，请重新导入图片。')}
      else if(o.k==='img'){const im=o.img,iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
        if(iw&&ih){const s=Math.max((PW+2*bl)/iw,(PH+2*bl)/ih),w=iw*s,h=ih*s,x=(PW-w)/2,y=(PH-h)/2;if(!im._vk)im._vk='p'+(nid+Math.random());const X=await image(im._vk,im,w,h);cs+=`q ${f(w)} 0 0 ${f(h)} ${f(x+m)} ${f(PH+m-y-h)} cm /${X.nm} Do Q\n`}}
      else if(o.k==='lv'||o.k==='dv'){const dot=o.k==='dv';cs+=`${paint(o.c||(dot?'#777':'#222'),true)} ${f(dot?.7:o.w||.5)} w ${dot?'1 J [0.01 2.6] 0 d':'0 J [] 0 d'} ${f(o.x+m)} ${f(PH+m-o.y1)} m ${f(o.x+m)} ${f(PH+m-o.y2)} l S\n`}
      else{const dot=o.k==='d';cs+=`${paint(o.c||'#777',true)} ${f(dot?.7:o.w||.5)} w ${dot?'1 J [0.01 2.6] 0 d':'0 J [] 0 d'} ${f(o.x1+m)} ${f(PH+m-o.y)} m ${f(o.x2+m)} ${f(PH+m-o.y)} l S\n`}}
      if(panel.kind==='pan')cs+='Q\n';
      if(p.spread)cs+='Q\n';
    }
    if(pr&&pr.marks){/* 裁切线 */const g=bl+1.5*MM,len=m-g-.5*MM;let s=paint('#000',true)+' 0.3 w 0 J [] 0 d\n';
      for(const x of [m,m+PW])for(const y of [m,m+PH]){const sx=x===m?-1:1,sy=y===m?-1:1,Y=v=>f(MH-v);
        s+=`${f(x+sx*g)} ${Y(y)} m ${f(x+sx*(g+len))} ${Y(y)} l ${f(x)} ${Y(y+sy*g)} m ${f(x)} ${Y(y+sy*(g+len))} l\n`}
      cs+=s+'S\n'}
    const z=await deflateB(cs),cid=nid++,pid=nid++;sobj(cid,'/Filter /FlateDecode',z);
    const boxes=pr?` /TrimBox [${f(m)} ${f(m)} ${f(m+PW)} ${f(m+PH)}] /BleedBox [${f(m-bl)} ${f(m-bl)} ${f(m+PW+bl)} ${f(m+PH+bl)}]`:'';
    obj(pid,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(MW*panels.length)} ${f(MH)}]${boxes} /Resources ${RES} 0 R /Contents ${cid} 0 R >>`);kids.push(pid+' 0 R');
    if(onp)onp(i+1,pages.length);if(i%3===2)await new Promise(r=>setTimeout(r,0));
    if(parts.length>400){const bl2=new Blob(parts);parts.length=0;parts.push(bl2)}}
  /* 注释编号的小圆圈 */
  async function mark(o){const code=o.s.charCodeAt(0),sup=code<0xE800,nstr=String(code&0x7FF),px=parseFloat(o.f.match(/([\d.]+)px/)[1]),r=px*(sup?.25:.4);let cx,cy;
    if(o.v){cx=o.x+(sup?px*.28:0);cy=o.y}else{cx=o.x+(sup?px*.31:px*.5);cy=o.y-(sup?px*.3:0)}
    const K=.5523*r,X=cx+m,Y=PH+m-cy;let s=`${paint(o.c,true)} ${f(Math.max(.25,px*.05))} w 0 J [] 0 d ${f(X+r)} ${f(Y)} m ${f(X+r)} ${f(Y+K)} ${f(X+K)} ${f(Y+r)} ${f(X)} ${f(Y+r)} c ${f(X-K)} ${f(Y+r)} ${f(X-r)} ${f(Y+K)} ${f(X-r)} ${f(Y)} c ${f(X-r)} ${f(Y-K)} ${f(X-K)} ${f(Y-r)} ${f(X)} ${f(Y-r)} c ${f(X+K)} ${f(Y-r)} ${f(X+r)} ${f(Y-K)} ${f(X+r)} ${f(Y)} c S\n`;
    const fs=`600 ${(r*(nstr.length>1?1.05:1.3)).toFixed(2)}px ${STACK('Noto Sans SC')}`,ws=[...nstr].map(c=>adv(fs,c)),tot=ws.reduce((a,b)=>a+b,0);let u=-tot/2;const us=ws.map(w=>{const x=u;u+=w;return x});
    return s+await run(fs,o.c,nstr,us,{...H,ox:cx,oy:cy+r*.06})}
  /* 字体：只带用到的字形 */
  const fdict=[];
  for(const R of Object.values(used)){const F=R.F,sc=1000/F.upm;let tag='';for(let i=0;i<6;i++)tag+=String.fromCharCode(65+Math.floor(Math.random()*26));const bn=`/${tag}+${F.name}`;
    const data=F.cff?subsetCFF(F.cff,R.gids):subsetTTF(F,R.gids),z=await deflateB(data);
    const id0=R.id,cidf=id0+1,fd=id0+2,ff=id0+3,tu=id0+4;
    const cids=[...R.gids].map(g=>[F.cid(g),Math.round(F.adv(g)*sc)]).sort((a,b)=>a[0]-b[0]);let W='';for(const [c,w] of cids)if(w!==1000)W+=`${c} [${w}] `;
    obj(id0,`<< /Type /Font /Subtype /Type0 /BaseFont ${bn} /Encoding /Identity-H /DescendantFonts [${cidf} 0 R] /ToUnicode ${tu} 0 R >>`);
    obj(cidf,`<< /Type /Font /Subtype /${F.cff?'CIDFontType0':'CIDFontType2'} /BaseFont ${bn} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fd} 0 R /DW 1000${W?` /W [${W}]`:''}${F.cff?'':' /CIDToGIDMap /Identity'} >>`);
    const bb=F.bbox.map(v=>Math.round(v*sc)).join(' ');
    obj(fd,`<< /Type /FontDescriptor /FontName ${bn} /Flags 4 /FontBBox [${bb}] /ItalicAngle 0 /Ascent ${Math.round(F.asc*sc)} /Descent ${Math.round(F.desc*sc)} /CapHeight ${Math.round(F.cap*sc)} /StemV 80 /${F.cff?'FontFile3':'FontFile2'} ${ff} 0 R >>`);
    sobj(ff,F.cff?'/Subtype /CIDFontType0C /Filter /FlateDecode':`/Length1 ${data.length} /Filter /FlateDecode`,z);
    let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
    const ent=[...R.uni].map(([c,s])=>{let h='';for(let k=0;k<s.length;k++)h+=s.charCodeAt(k).toString(16).padStart(4,'0');return`<${c.toString(16).padStart(4,'0')}> <${h}>`});
    for(let k=0;k<ent.length;k+=100){const ch=ent.slice(k,k+100);cm+=`${ch.length} beginbfchar\n${ch.join('\n')}\nendbfchar\n`}
    cm+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';sobj(tu,'/Filter /FlateDecode',await deflateB(cm));
    fdict.push(`/${R.nm} ${id0} 0 R`)}
  obj(RES,`<< /ProcSet [/PDF /Text /ImageB /ImageC] /Font << ${fdict.join(' ')} >> /XObject << ${Object.values(xobjs).map(x=>`/${x.nm} ${x.id} 0 R`).join(' ')} >> >>`);
  let intent='',extra='',fileID='';
  if(color?.profile){
    const icc=nid++;
    sobj(icc,'/N 4 /Alternate /DeviceCMYK /Filter /FlateDecode',await deflateB(color.profile));
    intent=` /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (Custom) /Info ${hex16(color.name)} /OutputCondition ${hex16(color.name)} /DestOutputProfile ${icc} 0 R >>]`;
  }
  if(x1a||x4){
    const now=new Date().toISOString().slice(0,19).replace(/[^0-9]/g,'')+'Z';
    extra=` /GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001) /Trapped /False /CreationDate (D:${now}) /ModDate (D:${now})`;
    if(x4){
      const stamp=now.replace(/(....)(..)(..)(..)(..)(..)/,'$1-$2-$3T$4:$5:$6');
      const xml=t=>String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const xmp=`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(set.title||'图书')}</rdf:li></rdf:Alt></dc:title>
<dc:creator><rdf:Seq><rdf:li>${xml(set.author||'')}</rdf:li></rdf:Seq></dc:creator>
<pdf:Producer>Book typesetter, vector</pdf:Producer><pdf:Trapped>False</pdf:Trapped>
<xmp:CreateDate>${stamp}</xmp:CreateDate><xmp:ModifyDate>${stamp}</xmp:ModifyDate>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
      const id=nid++;
      sobj(id,'/Type /Metadata /Subtype /XML',new TextEncoder().encode(xmp));
      intent+=' /Metadata '+id+' 0 R';
      extra=' /GTS_PDFXVersion (PDF/X-4) /Trapped /False /CreationDate (D:'+now+') /ModDate (D:'+now+')';
    }
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    fileID=` /ID [<${id}><${id}>]`;
  }
  obj(1,`<< /Type /Catalog /Pages 2 0 R${intent}${vert?' /ViewerPreferences << /Direction /R2L >>':''} >>`);
  obj(2,`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`);
  obj(3,`<< /Title ${hex16(set.title||'图书')} /Author ${hex16(set.author||'')} /Producer (Book typesetter, vector)${extra} >>`);
  // Structural checks for our own PDF writer. These do not replace ISO preflight.
  if(x1a||x4){
    const invalid=leaves!==pages.length||!leaves||invalidObject||
      !fileID||!extra.includes('/Trapped /False');
    if(invalid)throw PressColor.failure('PDF/X 文件结构检查未通过，请核对输出配置。');
  }
  const size=nid,xo=off;let x=`xref\n0 ${size}\n0000000000 65535 f \n`;for(let i=1;i<size;i++)x+=xref[i]!==undefined?String(xref[i]).padStart(10,'0')+' 00000 n \n':'0000000000 65535 f \n';
  putS(x+`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R${fileID} >>\nstartxref\n${xo}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'})}

window.VEC={make,fontFor:f=>getFont(famOf(f)+"/"+wtOf(f)),ok:!!(window.DecompressionStream&&window.CompressionStream),_t:{loadFont,subsetCFF,subsetTTF,getFont}};
})();
