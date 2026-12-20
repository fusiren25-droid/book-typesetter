const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const h=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const src=h.slice(h.indexOf("const errText=c=>"),h.indexOf('/* 自己写 PDF'))+'\n'+h.slice(h.indexOf('let resetBackupReminder='),h.indexOf('/* ---------- 插图'));
for(const mode of ['saved','declined','host_unavailable','unknown','started','click-error'])test(mode,async()=>{
  let click, reset=0, message, payload;
  const fixture={txt:'一份测试稿',f:{title:'试印',copy:'© 2026'},imgs:{a:'data:image/png;base64,iVBORw0KGgo='}};
  const c={Blob,S:{title:'试印'},DL: ['started','click-error'].includes(mode)?null:{save:async({data})=>{payload=data;if(mode!=='saved')throw {code:mode}}},msg:(_,m)=>message=m,$:id=>id==='txt'?{value:'稿件'}:{addEventListener:(_,f)=>click=f},makeBackup:()=>fixture,URL:{createObjectURL:b=>{payload=b;return 'blob:fixture'},revokeObjectURL(){}},document:{createElement:()=>({click:()=>{if(mode==='click-error')throw Error('test')},remove(){}}),body:{appendChild(){}}},setTimeout:fn=>fn(),onReset:()=>reset++};
  vm.runInNewContext(src+'\nresetBackupReminder=onReset;',c);
  await click();assert.deepEqual(JSON.parse(await payload.text()),fixture);
  assert.equal(reset,mode==='saved'?1:0);
  assert.match(message,{saved:/已备份/,declined:/已取消/,host_unavailable:/不能保存/,unknown:/下载失败/,started:/已开始下载.*请先确认/, 'click-error':/下载失败/}[mode]);
});
