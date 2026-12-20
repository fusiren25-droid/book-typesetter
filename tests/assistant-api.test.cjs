const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const c={window:{},URL};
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
 assert.ok(html.indexOf('id="aiInput"')<html.indexOf('id="aiEngine"'));
 const css=fs.readFileSync('publication.css','utf8');
 assert.match(css,/body\.aiKeyboard \.dock,[^{]+\{display:none!important/);
});
