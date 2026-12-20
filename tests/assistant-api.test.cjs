const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const c={window:{},URL,TextDecoder};
vm.runInNewContext(fs.readFileSync('assistant.js','utf8'),c);
const api=c.window.PressAssistant;
test('API 配置导入支持两种协议，拒绝秘密和外部 OpenAI URL',()=>{
 const setup=JSON.stringify({endpoint:'https://relay.example/v1/responses',model:'demo',protocol:'responses'});
 assert.equal(api.importApi(setup).protocol,'responses');
 assert.throws(()=>api.importApi(setup.replace('responses","model','responses","key":"secret","model')),/仅接受/);
 assert.throws(()=>api.apiConfig('https://api.openai.com/v1/responses','demo','responses'),/私有网关/);
 assert.throws(()=>api.apiConfig('https://relay.example/v1/responses','demo','responses','sk-proj-synthetic123456'),/私有网关/);
 assert.throws(()=>api.apiConfig('http://relay.example','demo','chat'),/HTTPS/);
 assert.throws(()=>api.apiConfig('https://u:p@relay.example','demo','chat'),/HTTPS/);
});
test('Responses 与 Chat Completions 请求和输出兼容，同一白名单',()=>{
 const m=api.messages('字号 11',{fs:10});
 const rsp=api.requestBody({model:'demo',protocol:'responses'},m,false);
 assert.equal(rsp.input,'字号 11');
 assert.equal(rsp.store,false);
 assert.ok(!('messages' in rsp));
 assert.equal(api.answerText({output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text:'{"fs":11}'}]}]},'responses'),'{"fs":11}');
 const chat=api.requestBody({model:'demo',protocol:'chat'},m,true);
 assert.equal(chat.messages.length,2);
 assert.equal(chat.thinking.type,'disabled');
 assert.equal(api.decode(api.answerText({choices:[{message:{content:'{"fs":11}'}}]},'chat')).fs,11);
});
function storage(){
 const data=new Map();
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const demo={id:'api-1',service:'custom',name:'one',revision:'1',endpoint:'https://example.org/v1/chat/completions',model:'test',protocol:'chat',key:'test-token',needsKey:true};
test('多接口独立保存，同页刷新恢复，明文密钥需主动选择长期保存',()=>{
 const local=storage(),tab=storage(),store=api.profileStore(local,tab);
 store.write(demo);
 assert.ok(!local.getItem('press-apis-v1').includes(demo.key));
 const two={...demo,id:'api-2',name:'two',key:'other-token',remember:true};
 store.write(two);
 const saved=api.profileStore(local,tab).read();
 assert.equal(saved.length,2);
 assert.equal(saved[0].key,demo.key);
 assert.equal(saved[1].key,two.key);
 const fresh=api.profileStore(local,storage()).read();
 assert.equal(fresh[0].key,'');
 assert.equal(fresh[1].key,two.key);
 assert.throws(()=>store.write({...two,name:'one'}),/名称/);
 store.write(demo,true);
 assert.equal(store.read().length,1);
 assert.equal(tab.getItem('press-session-api-1'),null);
 store.write(two,true);
 assert.equal(store.read().length,0);
});
test('替换接口地址后旧标签页密钥不会被发往新地址',()=>{
 const local=storage(),a=api.profileStore(local,storage()),b=api.profileStore(local,storage());
 a.write(demo);
 b.write({...demo,endpoint:'https://other.example/v1',revision:'2',key:'other'});
 assert.equal(a.read()[0].key,'');
 assert.equal(b.read()[0].key,'other');
});
test('直连服务要求匹配的 HTTPS 地址和独立密钥',()=>{
 const p={...demo,service:'deep',endpoint:'https://api.deepseek.com/chat/completions'};
 assert.equal(api.connection(p).isDeep,true);
 assert.throws(()=>api.connection({...p,endpoint:demo.endpoint}),/不匹配/);
 assert.throws(()=>api.connection({...p,key:''}),/密钥/);
 assert.throws(()=>api.connection({...demo,key:'sk-proj-synthetic123'}),/密钥/);
 assert.equal(api.connection({...demo,key:'sk-other-provider'}).auth,'sk-other-provider');
});
test('千问在 Worker 中识别 WebGPU 不可用和显存不足',async()=>{
 const src=fs.readFileSync('qwen-worker.js','utf8').replace("await import('./vendor/webllm-0.2.80.js')",'runtime');
 const states=[],self={};
 const ctx={self,navigator:{},postMessage:d=>states.push(d),runtime:{CreateMLCEngine:async()=>{throw Error('out of memory')}}};
 vm.runInNewContext(src,ctx);
 await self.onmessage({data:[]});assert.equal(states.at(-1).failed,'gpu');
 ctx.navigator.gpu={requestAdapter:async()=>({features:new Set()})};
 await self.onmessage({data:[]});assert.equal(states.at(-1).failed,'memory');
 for(const type of ['f16','f32']){
   ctx.navigator.gpu.requestAdapter=async()=>({features:new Set(type==='f16'?['shader-f16']:[])});
   ctx.runtime.CreateMLCEngine=async id=>{
     assert.equal(id,'Qwen3-0.6B-q4'+type+'_1-MLC');
     return {chat:{completions:{create:async()=>({choices:[{message:{content:'{"fs":14}'}}]})}}};
   };
   vm.runInNewContext(src,{...ctx});
   await self.onmessage({data:[]});assert.equal(states.at(-1).answer,'{"fs":14}');
 }
});
test('截图中的繁体竖版指令和五等分导航',()=>{
 assert.deepEqual({...api.parse('转化成繁体竖版的，到达能出版的要求',{},true)},{vert:'竖排',cols:'单栏'});
 assert.deepEqual({...api.parse('轉成繁體豎排',{},true)},{vert:'竖排',cols:'单栏'});
 const html=fs.readFileSync('index.html','utf8');
 assert.equal(html.match(/id="aiEngine"/g)?.length,1);
 assert.ok(html.indexOf('id="aiOpenSettings"')>html.indexOf('id="sideSettings"'));
 assert.match(fs.readFileSync('publication.css','utf8'),/\.dock \.tabs\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});
test('问答与版式方案隔离，DeepSeek 普通问答无需 JSON 格式',()=>{
  for(const text of ['你是谁？','你是誰','你能做什么','如何设置页码？','怎么转成繁体竖排'])assert.equal(api.isQuestion(text),true);
  assert.equal(api.isQuestion('正文小四，行距1.8'),false);
  const m=api.conversation('你是谁？','deepseek-flash');
  const chat=api.requestBody({protocol:'chat',model:'deepseek-flash'},m,true,true);
  assert.equal(chat.response_format,undefined);
  assert.equal(chat.messages[1].content,'你是谁？');
  assert.equal(api.requestBody({protocol:'chat',model:'deepseek-flash'},m,true).response_format.type,'json_object');
  assert.equal(api.answerOnly('<think>思考</think>我是助手。'),'我是助手。');
  assert.equal(api.answerOnly('{"reply":"你好"}'),'你好');
  assert.equal(api.answerOnly('{"fs":12}'),'');
  assert.equal(api.answerOnly('{}'),'');
  assert.match(api.offlineAnswer('你是誰？'),/图书排版助手/);
  assert.match(api.cpuPrompt(m),/你是谁？ \/no_think/);
});
test('WebGPU 硬件不满足模型限制时在下载前停止',async()=>{
 const src=fs.readFileSync('qwen-worker.js','utf8'),states=[],self={};
 const adapter={limits:{maxStorageBuffersPerShaderStage:8},features:new Set()};
 vm.runInNewContext(src,{self,navigator:{gpu:{requestAdapter:async()=>adapter}},postMessage:d=>states.push(d)});
 await self.onmessage({data:[]});
 assert.equal(states.at(-1).failed,'limits');
});
test('CPU 模式的本地运行库可编译，离线清单含匹配的版本',async()=>{
 const sw=fs.readFileSync('sw.js','utf8');
 const version=JSON.parse(fs.readFileSync('version.json','utf8')).version;
 assert.ok(fs.readFileSync('assistant.js','utf8').includes('qwen-worker.js?v='+version));
 for(const ext of ['js','wasm']){
   const file='vendor/wllama-2.4.0.'+ext;
   assert.ok(sw.includes(file));
   assert.ok(fs.existsSync(file));
   if(ext==='wasm')await WebAssembly.compile(fs.readFileSync(file));
 }
});
test('上下文限制为同一接口最近四轮，切换接口后不携带之前的问答',()=>{
 const m=api.conversation('继续讲','demo');
 const turns=Array.from({length:6},(_,i)=>({source:'a',text:'Q'+i,reply:'A'+i}));
 const history=api.withHistory(m,turns,'a');
 assert.equal(history.length,10);
 assert.equal(history[1].content,'Q2');
 assert.equal(history.at(-2).content,'A5');
 assert.equal(history.at(-1).content,'继续讲');
 assert.equal(api.withHistory(m,turns,'b').length,2);
 assert.equal(api.withHistory(m,turns,'a',4).length,4);
 assert.equal(api.requestBody({model:'demo',protocol:'responses'},history,false,true).input.length,9);
});
test('千问只有一个本机选项，输入框和工具栏独立于消息列表',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const select=html.match(/<select id="aiEngine"[\s\S]*?<\/select>/)[0];
 assert.equal((select.match(/千问 3/g)||[]).length,1);
 assert.doesNotMatch(select,/CPU|GPU/);
 assert.ok(html.indexOf('id="aiTranscript"')<html.indexOf('id="aiHistory"'));
 assert.ok(html.indexOf('class="aiToolbar"')<html.indexOf('id="aiEngine"'));
 assert.ok(html.indexOf('id="aiEngine"')<html.indexOf('id="aiTranscript"'));
 assert.ok(html.indexOf('id="aiTranscript"')<html.indexOf('id="aiInput"'));
 const css=fs.readFileSync('publication.css','utf8');
 assert.match(css,/body\.aiKeyboard:has.*\.dock,/);
});
test('本地权重命中不联网；空缓存、损坏、拒绝存储均不视为命中',async()=>{
 const file=new Blob(['GGUFtest']),bad=new Blob(['FAKEtest']);
 const valid={url:'test.gguf',size:file.size,validate:()=> 'valid',open:async()=>[file]};
 const empty={read:async()=>null};
 assert.deepEqual(Array.from(await api.findCPUWeight({getModels:async()=>[valid]},empty,valid.url,file.size)),[file]);
 for(const cache of [[],[{...valid,size:999}],[{...valid,url:'other.gguf'}],[{...valid,validate:()=> 'invalid'}],[{...valid,open:async()=>[bad]}]]){
   assert.equal(await api.findCPUWeight({getModels:async()=>cache},empty,valid.url,file.size),null);
 }
 assert.equal(await api.findCPUWeight({getModels:async()=>{throw Error('blocked')}},empty,valid.url,file.size),null);
 assert.deepEqual(Array.from(await api.findCPUWeight(undefined,{read:async()=>file},valid.url,file.size)),[file]);
});
test('验证通过的手动权重持久保存，可在新会话读取；失败不假报保存',async()=>{
 const file=new Blob(['GGUFtest']);
 let entry, pending, aborted=0;
 const handle={getFile:async()=>entry,createWritable:async()=>({
   write:async f=>{pending=f},close:async()=>{entry=pending},abort:async()=>{aborted++}
 })};
 const store={getDirectory:async()=>({getDirectoryHandle:async name=>{
   assert.equal(name,'press-local-models');
   return {getFileHandle:async name=>{assert.equal(name,'test.gguf');return handle}};
 }})};
 assert.equal(await api.weightStorage(store,'test.gguf').write(file),true);
 assert.equal(await api.weightStorage(store,'test.gguf').read(file.size),file);
 assert.equal(await api.weightStorage(store,'test.gguf').read(999),null);
 handle.createWritable=async()=>({write:async()=>{throw Error('quota')},abort:async()=>{aborted++}});
 assert.equal(await api.weightStorage(store,'test.gguf').write(file),false);
 assert.equal(aborted,1);
 assert.equal(await api.weightStorage(undefined,'test.gguf').read(file.size),null);
});
test('iOS 只在真实键盘占用空间后改布局，收起过渡结束即恢复统一坐标',()=>{
 const mobile={layout:844,height:844,baseline:844,offset:0,scale:1,compact:true,visible:true,focused:true,wasOpen:false};
 const calc=delta=>JSON.parse(JSON.stringify(api.keyboardGeometry({...mobile,...delta})));
 assert.deepEqual(calc({}),{keyboard:false,top:0,bottom:0});
 assert.deepEqual(calc({height:490,offset:42}),{keyboard:true,top:42,bottom:312});
 assert.deepEqual(calc({height:490,offset:42,focused:false,wasOpen:true}),{keyboard:true,top:42,bottom:312});
 assert.deepEqual(calc({focused:false,wasOpen:true}),{keyboard:false,top:0,bottom:0});
 assert.deepEqual(calc({height:450,visible:false}),{keyboard:false,top:0,bottom:0});
 assert.deepEqual(calc({height:450,scale:2}),{keyboard:false,top:0,bottom:0});
 assert.deepEqual(calc({layout:490,height:490}),{keyboard:true,top:0,bottom:0});
});
test('流式问答跨数据块保留 UTF-8，忽略 thinking 字段，不等待整条才回调',async()=>{
 const raw=': keep-alive\r\ndata: {"choices":[{"delta":{"reasoning_content":"隐藏"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"你好"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"，世界"}}]}\n\ndata: [DONE]\n\n';
 const bytes=new TextEncoder().encode(raw);
 const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}});
 const result=[];
 assert.equal(await api.readChatStream(stream,v=>result.push(v)),'你好，世界');
 assert.deepEqual(result,['你好','你好，世界']);
 const incomplete=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"未完"}}]}\n\n'));c.close()}});
 await assert.rejects(api.readChatStream(incomplete,()=>{}),/未完整/);
});
test('Gemini 快速档只接受可信自有网关',()=>{
 const profile={service:'gemini',endpoint:'https://relay.example/v1/chat/completions',key:'relay-access-token',model:'gemini-3.5-flash-lite',protocol:'chat'};
 assert.equal(api.connection(profile).model,profile.model);
 assert.throws(()=>api.connection({...profile,key:'AIzaTestKey'}),/私有网关/);
 assert.throws(()=>api.connection({...profile,endpoint:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'}),/私有网关/);
});
test('浏览器首次自动下载、重开只读缓存、离线命中不发网络请求',async()=>{
 const url='https://files.example/model.gguf',file=new Blob(['GGUFexample']);
 let saved=null,downloads=0;
 const manager={
   getModels:async()=>saved?[saved]:[],
   downloadModel:async name=>{
     assert.equal(name,url);downloads++;
     saved={url,size:file.size,validate:()=> 'valid',open:async()=>[file]};
     return saved;
   }
 };
 const imported={read:async()=>null},options={signal:new AbortController().signal},states=[];
 const args={manager,imported,url,size:file.size,options,onState:s=>states.push(s)};
 assert.deepEqual(Array.from(await api.acquireCPUWeight(args)),[file]);
 assert.deepEqual(states,['checking','download']);
 states.length=0;
 manager.downloadModel=async()=>assert.fail('cached model attempted download');
 assert.deepEqual(Array.from(await api.acquireCPUWeight({...args})),[file]);
 assert.deepEqual(states,['checking','cached']);
 assert.equal(downloads,1);
});
test('两个页面共用下载锁；取消不启动网络，损坏文件不能用于推理',async()=>{
 const file=new Blob(['GGUFweights']),url='https://files.example/model.gguf';
 let cached=null,downloads=0,queued=Promise.resolve();
 const manager={getModels:async()=>cached?[cached]:[],downloadModel:async()=>{
   downloads++;
   return cached={url,size:file.size,validate:()=> 'valid',open:async()=>[file]};
 }};
 const locks={request(name,{mode},fn){assert.ok(name.endsWith(url));assert.equal(mode,'exclusive');const job=queued.then(fn);queued=job.catch(()=>{});return job}};
 const options={signal:new AbortController().signal};
 const args={manager,locks,imported:{read:async()=>null},url,size:file.size,options};
 await Promise.all([api.acquireCPUWeight(args),api.acquireCPUWeight(args)]);
 assert.equal(downloads,1);
 const cancelled=new AbortController();cancelled.abort();
 await assert.rejects(api.acquireCPUWeight({...args,options:{signal:cancelled.signal}}));
 await assert.rejects(api.acquireCPUWeight({...args,manager:{getModels:async()=>[],downloadModel:async()=>({open:async()=>[new Blob(['invalid'])]})}}),/invalid model file/);
});
test('截图中的语病请求和确认由书稿审校接管，使用说明仍是普通提问',()=>{
 assert.equal(api.isProofRequest('自己检查一下我的这本书有没有语病'),true);
 assert.equal(api.isProofRequest('請審校一下這本書'),true);
 assert.equal(api.isProofRequest('你自己调用就行了',true),true);
 assert.equal(api.isProofRequest('你自己调用就行了',false),false);
 assert.equal(api.isProofRequest('怎麼使用審校？'),false);
 assert.equal(api.isProofRequest('正文小四，行距1.9'),false);
});
test('语病复核有明确片段边界，识别真实引文、拒绝捏造和含糊定位',()=>{
 const manuscript='很久以前。'.repeat(155)+'原因是山洪造成的。他们又回到了岸边。'+'然后，他们回家了。'.repeat(90);
 const first=api.proofSlice(manuscript,0);
 const next=api.proofSlice(manuscript,first.end);
 assert.equal(first.end,next.start);
 assert.ok(first.text.length<=1000);
 assert.equal(first.text+next.text,manuscript.slice(0,next.end));
 assert.notEqual(api.proofStamp(manuscript),api.proofStamp(manuscript.replace('山洪','水灾')));
 const chunk={text:'原因是山洪造成的。后文继续。',start:90};
 const issue={quote:'原因是山洪造成的',reason:'句式杂糅',rewrite:'原因是山洪'};
 assert.equal(api.proofFindings(JSON.stringify({issues:[issue]}),chunk)[0].offset,90);
 assert.throws(()=>api.proofFindings(JSON.stringify({issues:[{...issue,quote:'捏造的原文'}]}),chunk),/无法在本段定位/);
 assert.throws(()=>api.proofFindings(JSON.stringify({issues:[issue]}),{...chunk,text:chunk.text.repeat(2)}),/无法在本段定位/);
 assert.throws(()=>api.proofFindings('裸文本',chunk),/未记为完成/);
});
test('每本书的会话只存最近八轮，不保存审校段落或额外字段',()=>{
 const raw=Array.from({length:12},(_,i)=>({question:'提问'+i,display:'回答',source:'local',proof:true,excerpt:'私密书稿'}));
 const rows=api.keepConversation(raw);
 assert.equal(rows.length,8);
 assert.equal(rows[0].question,'提问4');
 assert.equal(rows[7].question,'提问11');
 assert.equal(rows[0].proof,true);
 assert.equal(Object.hasOwn(rows[0],'excerpt'),false);
});
test('空间不足时不重复拉取大文件，但明知命中缓存则仍可尝试载入',async()=>{
 const file=new Blob(['GGUFtest']),url='https://files.example/model.gguf';
 const storage={estimate:async()=>({quota:100,usage:99})};
 const manager={getModels:async()=>[],downloadModel:async()=>assert.fail('storage is too low')};
 const args={manager,imported:{read:async()=>null},url,size:file.size,options:{},storage};
 await assert.rejects(api.acquireCPUWeight(args),/No space available/);
 assert.deepEqual(Array.from(await api.acquireCPUWeight({...args,imported:{read:async()=>file}})),[file]);
});

test('书稿请求覆盖语病、标点、分段和开放式创作',()=>{
 for(const t of ['检查一下这个书有没有语病','看一下标点符号有没有问题的','看一眼我的书的分段有没有问题','為這本書寫一段簡介','帮我统一术语'])assert.equal(api.needsBook(t),true);
 assert.equal(api.needsBook('你是谁？'),false);
});
test('长稿按段切开，保留换行、字符和编辑位置',()=>{
 const raw='风吹过\n'+('日月🌙星辰\n').repeat(25)+'终章';
 const chunks=api.bookParts(raw,13);
 assert.equal(chunks.map(c=>c.text).join(''),raw);
 for(const c of chunks){assert.ok(raw.startsWith(c.text,c.start));assert.doesNotMatch(c.text,/[\uD800-\uDBFF]$/)}
 const changes=api.verifiedEdits(chunks.at(-1),[{before:'终章',after:'尾声'}]);
 assert.equal(api.rewrite(raw,changes),raw.replace('终章','尾声'));
 assert.throws(()=>api.rewrite(raw+'x', [{at:0,before:'错',after:'a'}]));
});
test('模型提出的改稿拒绝含糊或重叠引文，保留字面内容',()=>{
 const part={text:'春天来了。春天很美。',start:0};
 for(const a of [['春天'],['冬天'],['春天来了','来了。']])assert.throws(()=>api.verifiedEdits(part,a.map(before=>({before,after:''}))));
 const d=api.modelData('{"reply":"试读","edits":[{"before":"春天来了。","after":"$&\\n<书>"}]}');
 assert.equal(api.rewrite(part.text,api.verifiedEdits(part,d.edits)),'$&\n<书>春天很美。');
 assert.throws(()=>api.modelData('{"edits":['));
});
test('自动范围覆盖截图原话、繁体与无关键词追问，问候不送稿',()=>{
  for(const q of ['我书里的主角是谁？','我書裡的主角是誰？','他后来为什么搬家','她有没有说谎','把上一次说的整理成表'])assert.equal(api.needsBook(q),true);
  assert.equal(api.needsBook('你是谁？'),false);
  const part={text:'主角陆遥是一名修书匠。'};
  for(const local of [true,false]){
    const msg=api.readerMessages('我书里的主角是谁？',part,local,[]);
    assert.match(msg.at(-1).content,/陆遥/);
    assert.match(msg.at(-1).content,/我书里的主角是谁/);
  }
});
test('操作名称受限，不能让模型访问密钥、清空书稿、运行脚本或请求任意链接',()=>{
  for(const id of ['aiKey','aiSave','clr','reset','revert','fetch','eval','__proto__','constructor']) {
    assert.throws(()=>api.commandList([id]));
    assert.throws(()=>api.controlChanges(()=>({}),{[id]:'x'}));
  }
  assert.throws(()=>api.commandList(new Array(13).fill('pdf')));
  assert.equal(api.commandList(['cost','preflight','pdf']).join(),'cost,preflight,pdf');
  assert.equal(api.directCommands('先印前检查，然后生成 PDF').join(),'preflight,pdf');
  assert.equal(api.directCommands('不要生成 PDF').length,0);
  assert.equal(api.directCommands('检查语病').length,0);
});
test('工具参数都有对应控件，页面未向模型提供密码字段',()=>{
  const html=fs.readFileSync('index.html','utf8');
  for(const key of Object.keys(api.taskSettings)){
    assert.ok(html.includes('id="'+key+'"'),key);
    assert.ok(!key.startsWith('ai'));
  }
});
test('成本工具须使用用户给出的印量，不接受无关参数',()=>{
  const task=api.estimateData('{"reply":"林南星","cost":500}','按500册试算成本');
  assert.equal(task.steps[0],'cost');assert.equal(task.config.printCopies,500);
  assert.throws(()=>api.estimateData('{"cost":5000}','按500册试算成本'));
  assert.throws(()=>api.estimateData('{"cost":-1}','按500册试算成本'));
});
test('组合任务由模型决定工具，印量直接读取用户原文',()=>{
 const d=api.estimateData('{"reply":"林南星","tool":"cost"}','我书里的主角是谁？按500册试算成本。');
 assert.equal(d.config.printCopies,500);
 assert.equal(d.steps[0],'cost');
 assert.equal(d.reply,'林南星');
 assert.throws(()=>api.estimateData('{"tool":"cost"}','分别印100册和500册'));
});
