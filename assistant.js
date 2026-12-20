// All three engines return proposals. Only explicitly allowed controls can change.
window.PressAssistant=(()=>{
  const labels={size:'开本',theme:'风格',font:'字体',fs:'字号 pt',lh:'行距倍数',ls:'字距 %',ind:'首行缩进',mt:'上边距 mm',mb:'下边距 mm',mi:'内侧 mm',mo:'外侧 mm',cols:'分栏',vert:'方向',hdr:'页眉',pno:'页码',toc:'目录',odd:'章首单页',widow:'孤行控制',just:'两端对齐'};
  const choices={size:['A4','A5','B5','大32开','32开','小32开','16开','小16开','大16开','18开','文库本','正方形','新书版'],theme:['文学','简约','古典','商业'],font:['宋体','黑体','文楷'],cols:['单栏','双栏'],vert:['横排','竖排']};
  const ranges={fs:[7,16,.5],lh:[1.2,2.6,.05],ls:[-5,20,1],ind:[0,2,1],mt:[5,50,1],mb:[5,50,1],mi:[5,50,1],mo:[5,50,1]};
  const flags={hdr:'页眉',pno:'页码',toc:'目录',odd:'章首单页|奇数页起章|章节从奇数页开始',widow:'孤行|孤字',just:'两端对齐'};
  const tools={体检:['out','inspection'],预览:[],审校:['file','revision'],封面:['text','cvgo'],拼版:['out','saddle'],成本:['out','estimate'],矢量:['copy','artDesk'],导出:['out','printColors'],母版:['text','masters']};
  function validate(input){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('方案格式无效');
    const plan={};
    for(const [k,v] of Object.entries(input)){
      if(k==='tool'&&Object.hasOwn(tools,v)&&typeof v==='string'){plan.tool=v;continue}
      if(!Object.hasOwn(labels,k))throw Error('不支持这个操作，请换个说法。');
      if(ranges[k]){
        const [lo,hi,step]=ranges[k];
        if(!Number.isFinite(v)||v<lo||v>hi||Math.abs(v/step-Math.round(v/step))>1e-6)
          throw Error(labels[k]+' 需在 '+lo+' 至 '+hi+' 之间，步长 '+step);
      }else if(choices[k]?!choices[k].includes(v):typeof v!=='boolean')throw Error('请检查'+labels[k]+'的取值');
      plan[k]=v;
    }
    if(plan.vert==='竖排'&&plan.cols==='双栏')throw Error('双栏只支持横排');
    if(!Object.keys(plan).length)throw Error('暂未识别。试试「正文五号，双栏，关闭页眉」或「打开拼版」。');
    return plan;
  }
  function parse(raw,cur,traditional=false){
    const t=raw.normalize('NFKC').replace(/豎[版排]|竪[版排]|竖版/g,'竖排').replace(/橫排/g,'横排').replace(/直式/g,'竖排').replace(/\s+/g,'').replace(/([aAbB])([45])/g,(_,a,b)=>a.toUpperCase()+b).replace(/楷体/g,'文楷').replace(/两栏|二栏/g,'双栏').replace(/直排/g,'竖排');
    if(/第.{1,6}[章节页]|仅对|只改|替换|删除正文|改写/.test(t))throw Error('助手仅调整全书版式。局部修改请使用书稿或母版工具。');
    if(/(?:不要|不用|别|勿|保持|不改).{0,5}(?:字号|字体|行距|字距|边距|开本|排版|栏|宋体|黑体|横排|竖排|紧凑|宽松)/.test(t))throw Error('请只说明要调整的项目，其他设置默认保留。');
    const p={};
    if(/留白.{0,3}(多|大)|边距.{0,3}大/.test(t))Object.assign(p,{mt:24,mb:24,mi:23,mo:20});
    if(/小说|散文/.test(t))p.theme='文学';
    if(/紧凑|缩版|省纸/.test(t))Object.assign(p,{fs:10,lh:1.6,ls:0});
    if(/宽松|疏朗|撑版/.test(t))Object.assign(p,{lh:2,ls:3});
    for(const [k,values] of Object.entries(choices)){
      const re=new RegExp('('+values.slice().sort((a,b)=>b.length-a.length).join('|')+')','g');
      for(const m of t.matchAll(re))if(!/(?:不要|去掉|不用|取消|不是|别用)$/.test(t.slice(0,m.index)))p[k]=m[1];
    }
    const size=t.match(/小三|三号|小四|四号|小五|五号|小六|六号/);
    if(size)p.fs=({'小三':15,'三号':16,'小四':12,'四号':14,'小五':9,'五号':10.5,'小六':6.5,'六号':7.5})[size[0]];
    if(/字(号|体)?(再|调|放|变|稍微){0,3}大(?!\d)/.test(t))p.fs=cur.fs+.5;
    if(/字(号|体)?(再|调|变)?小(一点|一些|点|些)/.test(t))p.fs=cur.fs-.5;
    if(/行距(?:再|调|稍微)?(紧|小|窄)/.test(t))p.lh=+(cur.lh-.1).toFixed(2);
    if(/行距(?:再|调|稍微)?(松|大|宽)/.test(t))p.lh=+(cur.lh+.1).toFixed(2);
    const units={'字号':'fs','正文':'fs','行距':'lh','字距':'ls','缩进':'ind','上下边距':'mt mb','左右边距':'mi mo','上边距':'mt','下边距':'mb','内侧':'mi','外侧':'mo','订口':'mi','页边距':'mt mb mi mo'};
    for(const m of t.matchAll(/(上下边距|左右边距|上边距|下边距|页边距|内侧|外侧|订口|行距|字距|缩进|字号|正文)(?:边距)?(?:设为|设置为|调到|改成|用|改为|为|:)?(-?\d+(?:\.\d+)?)(厘米|cm)?/gi))
      for(const k of units[m[1]].split(' '))p[k]=+m[2]*(m[3]?10:1);
    const pt=t.match(/(\d+(?:\.\d+)?)(?:pt|磅)/i),lh=t.match(/(\d+(?:\.\d+)?)倍行距/);
    if(pt)p.fs=+pt[1];if(lh)p.lh=+lh[1];
    if(/不缩进|取消缩进/.test(t))p.ind=0;
    if(/缩进两|缩进二/.test(t))p.ind=2;
    for(const [k,term] of Object.entries(flags)){
      for(const m of t.matchAll(new RegExp('('+term+')','g'))){
        const clause=t.slice(0,m.index).split(/[，。,;；]/).pop();
        p[k]=!/(关闭|取消|不要|去掉|隐藏|删除|不显示|不用|不加|不需要|移除|无)(?!(开启|显示|加上|保留)).{0,6}$/.test(clause)&&!/^关闭/.test(t.slice(m.index+m[0].length));
      }
    }
    for(const [name,re] of Object.entries({体检:/印前|体检|检查.*(印刷|分辨率|插图|缺字|出血)/,审校:/校对|审校|错别字/,预览:/预览|翻书/,封面:/封面/,拼版:/拼版|骑马订|胶装|锁线/,成本:/成本|报价|纸价/,矢量:/矢量|转曲/,导出:/导出|生成PDF/i,母版:/母版/}))
      if(re.test(t)){p.tool=name;break}
    if(traditional&&p.vert==='竖排'&&!p.cols)p.cols='单栏';
    return traditional&&!Object.keys(p).length?{}:validate(p);
  }
  function isQuestion(text){
    return /[?？]$|^(你好|您好|嗨|哈囉|哈喽|你是|你能|你会|你會|请问|請問|为什么|為什麼|怎么|怎麼|如何|什么|什麼|介绍|介紹|解释|解釋|帮我分析|推荐|推薦|hello\b|hi\b|who\b|what\b|how\b)|(?:吗|嗎|呢|么|麼)[！!。]?$|是什么|是什麼|有什[么麼]|区别|區別/i.test(text.trim());
  }
  function offlineAnswer(text){
    if(/你是|你叫|你好|您好|嗨|你能|你会|你會|什么模型|什麼模型|hello\b|hi\b|who are you/i.test(text))
      return '我是这个排版器里的图书排版助手。可以帮你调整开本、字号和行距，转换繁体竖排，或打开印前检查。你可以试试「正文小四，行距 1.8」。';
    if(/印前|出版/.test(text))return '建议先确定开本、装订和出血，再检查字体、图片分辨率、页码及目录。输入「打开印前体检」可以检查当前书稿。';
    if(/竖排|豎排|繁体|繁體/.test(text))return '导入书稿后，发送「转为繁体竖排」，核对方案后再应用。转换后请校对专名、标点和数字。';
    if(/行距|字号|字號/.test(text))return '普通中文正文可先试五号（10.5 pt）和 1.6 至 1.8 倍行距，再按开本和读者年龄调整。';
    return '';
  }
  function conversation(text,model){
    return [{role:'system',content:'你是图书排版助手，当前模型为 '+model+'。用用户的语言简短回答问题。不要输出 JSON，不要声称已查看或修改书稿。'},{role:'user',content:text}];
  }
  function answerOnly(raw){
    const s=String(raw).replace(/^\s*<think>[\s\S]*?<\/think>/,'').trim().replace(/^```(?:json)?\s*|\s*```$/gi,'');
    if(!s||s.startsWith('<think>'))return '';
    if(s[0]!=='{')return s;
    try{const obj=JSON.parse(s);return typeof obj.reply==='string'?obj.reply.trim():''}catch{return ''}
  }
  const cpuUrl='https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf';
  function withHistory(msg,turns,source,limit=1800){
    const previous=[];
    for(const t of turns.slice(-4).reverse()){
      if(t.source!==source)break;
      limit-=t.text.length+t.reply.length;
      if(limit<0)break;
      previous.unshift({role:'user',content:t.text},{role:'assistant',content:t.reply});
    }
    return [msg[0],...previous,msg[1]];
  }
  function cpuPrompt(msg){
    return msg.map(m=>'<|im_start|>'+m.role+'\n'+m.content.replace(/<\|/g,'＜|')+(m.role==='user'?' /no_think':'')+'<|im_end|>\n').join('')+'<|im_start|>assistant\n<think>\n\n</think>\n\n';
  }
  function messages(text,cur){
    const schema={...choices,...Object.fromEntries(Object.entries(ranges).map(([k,[a,b]])=>[k,labels[k]+a+'~'+b])),tool:Object.keys(tools)};
    for(const k in flags)schema[k]=labels[k]+' boolean';
    return [{role:'system',content:'你是图书排版指令解析器。只输出一个 JSON 对象，只写明确要求修改的字段。如果用户在聊天或咨询，请只返回 {"reply":"简短的文字答复"}，不要同时返回排版字段。例如“宋体小四、行距1.8、不要页眉”返回 {"font":"宋体","fs":12,"lh":1.8,"hdr":false}。允许字段 '+JSON.stringify(schema)+'。当前参数 '+JSON.stringify(cur)},{role:'user',content:text}];
  }
  function decode(s){
    const clean=String(s).replace(/^\s*<think>[\s\S]*?<\/think>/,'').trim().replace(/^```(?:json)?\s*|\s*```$/gi,'');
    let data;try{data=JSON.parse(clean)}catch{throw Error('模型没有返回有效方案。请简化指令或切回离线指令。')}
    return validate(data);
  }
  const deepURL='https://api.deepseek.com/chat/completions';
  const presets={
    deep:[deepURL,'deepseek-flash'],deepPro:[deepURL,'deepseek-v4-pro'],
    qwen:['https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions','qwen3-8b'],
    custom:['',''],openai:['','']
  };
  function connection(p){
    if(!Object.hasOwn(presets,p.service))throw Error('请选择服务。');
    const fixed=presets[p.service][0];
    const auth=p.key.trim();
    if(fixed&&p.endpoint!==fixed)throw Error('服务与地址不匹配。');
    if(fixed&&!auth)throw Error('请补填该接口的密钥。');
    if(/\s/.test(auth)||/^sk-(proj-|svcacct-)/i.test(auth))throw Error('请核对密钥，OpenAI 项目密钥只能保存在网关服务器。');
    const cfg=apiConfig(p.endpoint,p.model,p.protocol,p.service==='openai'?auth:'');
    if((fixed&&cfg.protocol!=='chat')||(p.service==='openai'&&cfg.protocol!=='responses'))throw Error('接口格式不匹配。');
    return {...cfg,auth,isDeep:fixed===deepURL};
  }
  function profileStore(storage,session){
    const slot='press-apis-v1';
    const secret=p=>'press-session-'+p.id;
    function read(){
      const data=JSON.parse(storage.getItem(slot)||'[]');
      return data.map(p=>{
        if(p.remember)return p;
        const cached=JSON.parse(session.getItem(secret(p))||'null');
        return {...p,key:cached?.endpoint===p.endpoint&&cached?.revision===p.revision?cached.key:''};
      });
    }
    function write(profile,remove=false){
      const list=read().filter(p=>p.id!==profile.id);
      if(!remove){
        connection(profile);
        if(list.some(p=>p.name===profile.name))throw Error('名称已使用，请换个名称或编辑原接口。');
        list.push(profile);
      }
      const prev=session.getItem(secret(profile));
      if(remove||profile.remember||!profile.key)session.removeItem(secret(profile));
      else session.setItem(secret(profile),JSON.stringify({endpoint:profile.endpoint,revision:profile.revision,key:profile.key}));
      try{storage.setItem(slot,JSON.stringify(list.map(p=>({...p,key:p.remember?p.key:''}))))}
      catch(e){if(prev===null)session.removeItem(secret(profile));else session.setItem(secret(profile),prev);throw e}
      return list;
    }
    return {read,write};
  }
  async function request(p,msg,ctl,chat=false){
    const {url,model,protocol,auth,isDeep}=connection(p);
    const timer=setTimeout(()=>ctl.abort(),45000);
    try{
      const body=requestBody({model,protocol},msg,isDeep,chat);
      if(p.service==='qwen')body.enable_thinking=false;
      const r=await fetch(url.href,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctl.signal,
        headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});
      if(!r.ok)throw Error('HTTP '+r.status+' · '+({401:'密钥无效或已过期',403:'没有访问权限',404:'核对完整接口路径与模型名',429:'请求过多或额度不足'}[r.status]||'请核对模型、参数和余额'));
      const answer=answerText(await r.json(),protocol);
      if(typeof answer!=='string'||!answer.trim())throw Error('没有收到有效回复，请核对接口格式。');
      return answer;
    }finally{clearTimeout(timer)}
  }
  function failure(e){
    if(e.name==='AbortError')return '请求超时，请检查网络。';
    if(e.name==='TypeError')return '连接失败，请核对 HTTPS 地址、网络和跨域许可。';
    if(e.name==='SyntaxError')return '接口没有返回 JSON，请检查完整路径。';
    if(['SecurityError','QuotaExceededError'].includes(e.name))return '浏览器存储不可用或已满，未保存。';
    return e.message;
  }
  function apiConfig(endpoint,model,protocol,key=''){
    let url;try{url=new URL(endpoint.trim())}catch{throw Error('请填写有效的 HTTPS 接口地址')}
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!/^\S{1,100}$/.test(model.trim()))throw Error('请使用可信的 HTTPS 接口和模型名；不要把密钥写进地址。');
    if(/(^|\.)openai\.com$/i.test(url.hostname)||/(?:^|[=\s])sk-[A-Za-z0-9_-]{10,}/.test(key)||/sk-(?:proj-|svcacct-)/.test(endpoint))
      throw Error('OpenAI 密钥只能配置在自己的服务端，请填写私有网关地址，不要在网页输入 OpenAI 密钥。');
    if(!['chat','responses'].includes(protocol))throw Error('请选择支持的接口格式。');
    return {url,model:model.trim(),protocol};
  }
  function importApi(raw){
    let d;try{d=JSON.parse(raw)}catch{throw Error('配置不是有效的 JSON。')}
    if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['endpoint','model','protocol'].includes(k))||
      typeof d.endpoint!=='string'||typeof d.model!=='string'||d.endpoint.length>300)throw Error('配置仅接受 endpoint、model 和可选 protocol，不接受任何密钥。');
    return apiConfig(d.endpoint,d.model,d.protocol??'chat');
  }
  function requestBody(cfg,msg,isDeep,chat=false){
    if(cfg.protocol==='responses')return {model:cfg.model,instructions:msg[0].content,input:msg.length===2?msg[1].content:msg.slice(1),max_output_tokens:640,store:false};
    return {model:cfg.model,messages:msg,max_tokens:320,temperature:0,
      ...(isDeep?{thinking:{type:'disabled'}}:{}),...(isDeep&&!chat?{response_format:{type:'json_object'}}:{})};
  }
  function answerText(d,protocol){
    if(protocol==='chat')return d?.choices?.[0]?.message?.content;
    return d?.output_text||d?.output?.flatMap(item=>item.type==='message'?item.content??[]:[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');
  }
  function init(app){
    const {$}=app,mode=$('aiEngine'),input=$('aiText'),status=$('aiStatus'),apply=$('aiApply'),run=$('aiRun'),cancel=$('aiCancel');
    const endpoint=$('aiEndpoint'),key=$('aiKey'),model=$('aiModel'),protocol=$('aiProtocol');
    let proposal,worker,controller,token=0,undoBase;
    const cur=()=>Object.fromEntries(Object.keys(ranges).map(k=>[k,+$(k).value]));
    const settings=$('aiOptions'),settingsButton=$('aiOpenSettings'),service=$('aiService');
    const list=$('aiProfiles'),editor=$('aiEditor'),remember=$('aiRemember'),name=$('aiName');
    let profiles=[],db,dirty=false,testing,revision=0;
    const find=id=>profiles.find(p=>p.id===id);
    function feedback(message='',error=false){
      const f=$('aiFeedback');f.dataset.error=String(error);f.textContent=message;
    }
    function renderProfiles(id){
      $('aiSaved').replaceChildren(...profiles.map(p=>new Option(p.name,p.id)));
      $('aiSaved').hidden=!profiles.length;
      list.replaceChildren(new Option('新接口',''),...profiles.map(p=>new Option(p.name,p.id)));
      mode.value=id==='cpu'?'local':(find(id)||id==='local')?id:'rules';
      displayMode();
    }
    function displayMode(){
      const p=find(mode.value);
      $('aiMode').textContent=mode.selectedOptions[0].text;
      $('aiSettingsMode').textContent=profiles.length?'已保存 '+profiles.length+' 个':'未添加';
      $('aiPrivacy').textContent=p?p.model+' · 同一接口最多携带 4 轮问答，调用可能收费':mode.value==='local'?'千问 3 · 本机处理，首次使用需下载模型':'本机规则识别 · 无需联网';
    }
    function stopTest(){
      revision++;testing?.abort();testing=null;$('aiTest').disabled=false;
    }
    function explainEndpoint(){
      const responses=protocol.value==='responses';
      const example='https://api.example.com/v1/'+(responses?'responses':'chat/completions');
      endpoint.placeholder=example;
      $('aiPathHint').textContent=endpoint.readOnly?endpoint.value:example;
      $('aiSample').textContent=JSON.stringify({endpoint:example,model:'model-id',protocol:protocol.value},null,2);
    }
    protocol.onchange=explainEndpoint;
    function edit(p,kind=p?.service||'deep'){
      stopTest();dirty=false;feedback();
      list.value=p?.id||'';service.value=kind;
      const [url,defaultModel]=presets[kind];
      endpoint.value=p?.endpoint??url;endpoint.readOnly=!!url;
      key.value=p?.key||'';remember.checked=!!p?.remember;
      name.value=p?.name||'';model.value=p?.model??defaultModel;
      protocol.value=p?.protocol||(kind==='openai'?'responses':'chat');
      $('aiProtocolRow').hidden=kind!=='custom';
      $('aiImportHelp').hidden=!!url;
      $('aiProviderHelp').textContent=kind==='qwen'?'在阿里云百炼北京地域创建 API Key。使用其他地域时请选择自定义 API，并填写对应地域的地址。':url?'在 DeepSeek 开放平台的 API Keys 页面创建密钥。这里已为你填好模型名和接口地址。':kind==='openai'?'填写你管理的 Responses 网关地址和网关令牌。OpenAI 项目密钥只放在服务器。':'复制服务商的模型 ID，选择接口格式，填写完整请求地址。下方示例会随格式切换。';
      model.placeholder='服务商控制台中的模型 ID';
      key.placeholder=url?'粘贴个人 API Key':'仅在接口要求鉴权时填写';
      explainEndpoint();
      $('aiKeyLabel').textContent=url?'API 密钥':'访问令牌（可选）';
      $('aiImportConfig').hidden=!!url;$('aiDelete').hidden=!p;
      $('aiHint').textContent=(url?'':'仅用可信接口，OpenAI 项目密钥只放在网关服务器。')+'默认密钥只在当前标签页保留，刷新不丢失。勾选后会明文存入此浏览器，请勿在共用设备上使用。';
      $('aiSetupStatus').textContent=p?(p.needsKey&&!p.key?'已保存地址和模型，请补填密钥。':'已保存 · '+p.model+(p.id===mode.value?' · 当前使用':'')):'填写后点「保存并启用」，可继续新增其他接口。';
    }
    function draft(){
      const label=name.value.trim()||model.value.trim();
      if(!label||!model.value.trim())throw Error('请填写模型名。');
      if(/sk-[\w-]{8,}/i.test(label+' '+model.value+' '+endpoint.value))throw Error('请只在密钥框中填写密钥。');
      const id=list.value||'api-'+crypto.randomUUID();
      const p={id,revision:crypto.randomUUID(),name:label,service:service.value,endpoint:endpoint.value.trim(),protocol:protocol.value,
        model:model.value.trim(),key:key.value.trim(),needsKey:!!key.value.trim(),remember:remember.checked};
      connection(p);
      return p;
    }
    function changed(){
      dirty=true;stopTest();feedback('尚未保存');$('aiSetupStatus').textContent='编辑中 · 保存后生效';
    }
    function discard(){return !dirty||confirm('放弃未保存的接口修改？')}
    let editing='';
    function selectProfile(p){editing=p?.id||'';edit(p)}
    list.onchange=()=>{if(discard())selectProfile(find(list.value));else list.value=editing};
    $('aiNew').onclick=()=>{if(discard()){selectProfile();settings.scrollTop=0;service.focus()}};
    service.onchange=()=>{
      const p=find(editing),kind=service.value;
      edit(p?{id:p.id,name:p.name}:null,kind);changed();
    };
    for(const el of [name,key,model,endpoint,protocol,remember])el.oninput=changed;
    endpoint.addEventListener('input',()=>key.value='');
    $('aiImportConfig').onclick=()=>$('aiConfigFile').click();
    $('aiConfigFile').onchange=async()=>{
      const file=$('aiConfigFile').files?.[0];$('aiConfigFile').value='';if(!file)return;
      const stamp=revision;
      try{
        if(file.size>4096)throw Error('配置文件须小于 4 KB。');
        const d=importApi(await file.text());
        if(stamp!==revision)return;
        if(service.value==='openai'&&d.protocol!=='responses')throw Error('网关模式仅接受 Responses，请选择自定义 API。');
        endpoint.value=d.url.href;model.value=d.model;protocol.value=d.protocol;key.value='';explainEndpoint();changed();
        feedback('已导入地址和模型，填写令牌后请保存。');
      }catch(e){if(stamp===revision)feedback(e.message,true)}
    };
    editor.onsubmit=e=>{
      e.preventDefault();
      try{
        const p=draft();
        if(!db)throw Error('浏览器存储不可用，未保存。');
        profiles=db.write(p);
        renderProfiles(p.id);configure();dirty=false;
        stopTest();key.value='';settings.close();
        app.closeMenu();
        app.toast('✓ 已保存并启用「'+p.name+'」');
      }catch(e){feedback(failure(e),true)}
    };
    $('aiDelete').onclick=()=>{
      const p=find(editing);
      if(!p||!confirm('删除「'+p.name+'」及其保存的密钥？'))return;
      try{
        const active=mode.value;profiles=db.write(p,true);
        renderProfiles(active);configure();selectProfile(find(mode.value)||profiles[0]);feedback('已删除接口和密钥。');
      }catch(e){feedback(failure(e),true)}
    };
    $('aiTest').onclick=async()=>{
      stopTest();const stamp=revision;
      try{
        const p=draft();
        if(!confirm('向 '+new URL(p.endpoint).origin+' 发送一条测试消息？不含书稿，可能收费。'))return;
        testing=new AbortController();$('aiTest').disabled=true;feedback('正在验证连接…');
        await request(p,[{role:'system',content:'Return JSON.'},{role:'user',content:'Return {"ok":true}'}],testing);
        if(stamp===revision)feedback('✓ 连接成功 · '+p.model+(dirty||!editing?' · 请保存后使用':''));
      }catch(e){if(stamp===revision)feedback(failure(e),true)}
      finally{if(stamp===revision)stopTest()}
    };
    settingsButton.onclick=()=>{selectProfile(find(mode.value)||profiles[0]);settings.showModal();settings.scrollTop=0};
    $('aiClose').onclick=()=>{if(discard())settings.close()};
    settings.oncancel=e=>{if(!discard())e.preventDefault()};
    settings.addEventListener('close',()=>{stopTest();key.value='';if(!$('menu').hidden)settingsButton.focus({preventScroll:true})});
    try{db=profileStore(window.localStorage,window.sessionStorage);profiles=db.read()}catch{db=null}
    window.addEventListener('storage',e=>{
      if(!db||(e.key!==null&&e.key!=='press-apis-v1'))return;
      const current=mode.value;
      try{profiles=db.read()}catch{return}
      renderProfiles(current);
      if(mode.value!==current||find(current))configure();
      if(settings.open){
        selectProfile(find(mode.value)||profiles[0]);
        feedback('另一页面已修改接口，已重新载入，请核对后再编辑。');
      }
    });
    let initial='rules';
    try{initial=localStorage.getItem('press-mode')||initial}catch{}
    renderProfiles(initial);
    const transcript=$('aiTranscript'),historyBox=$('aiHistory'),question=$('aiQuestion');
    const turns=[];
    let activeTurn=null,follow=true,scrollFrame;
    function scrollEnd(force=false){
      if(force)follow=true;
      if(!follow||scrollFrame)return;
      scrollFrame=requestAnimationFrame(()=>{
        scrollFrame=0;
        if(follow)transcript.scrollTop=transcript.scrollHeight;
      });
    }
    transcript.addEventListener('scroll',()=>{
      follow=transcript.scrollHeight-transcript.scrollTop-transcript.clientHeight<72;
    },{passive:true});
    new MutationObserver(()=>scrollEnd()).observe($('aiResult'),{childList:true,subtree:true,characterData:true});
    function archive(){
      if(!activeTurn)return;
      const box=document.createElement('article');
      const q=document.createElement('div'),a=document.createElement('div');
      q.className='userBubble';a.className='botBubble';
      q.textContent=activeTurn.text;
      const details=Array.from($('aiPlan').childNodes,n=>n.textContent);
      a.textContent=run.disabled?'已停止生成。':[status.textContent,...details].filter(Boolean).join('\n');
      if(proposal)a.textContent+='\n此方案未应用。';
      box.append(q,a);historyBox.append(box);
      if(activeTurn.reply)turns.push(activeTurn);
      if(turns.length>8)turns.shift();
      activeTurn=null;
    }
    function showQuestion(){
      question.textContent=activeTurn?.text||'';
      question.hidden=!activeTurn;
      scrollEnd(true);
    }
    function restoreDraft(){
      if(!input.value&&activeTurn){input.value=activeTurn.text;fitInput()}
    }
    const viewport=window.visualViewport;
    const compact=()=>navigator.maxTouchPoints>0||window.matchMedia('(max-width:899px), (pointer:coarse)').matches;
    let typing=false,keyboardFrame;
    function sizeChat(){
      keyboardFrame=0;
      const on=typing&&compact()&&!$('p-ai').hidden;
      document.body.classList.toggle('aiKeyboard',on);
      if(on){
        const style=$('p-ai').style;
        style.setProperty('--chat-top',(viewport?.offsetTop||0)+'px');
        style.setProperty('--chat-height',(viewport?.height||window.innerHeight)+'px');
      }
      scrollEnd();
    }
    function resizeChat(){
      if(!keyboardFrame)keyboardFrame=requestAnimationFrame(sizeChat);
    }
    input.addEventListener('focus',()=>{typing=true;sizeChat();scrollEnd(true)});
    input.addEventListener('blur',()=>{typing=false;resizeChat()});
    viewport?.addEventListener('resize',resizeChat);
    viewport?.addEventListener('scroll',resizeChat);
    window.addEventListener('resize',resizeChat);
    new MutationObserver(()=>{
      if($('p-ai').hidden){
        typing=false;input.blur();
        if(mobile&&!cpuPending)unloadCPU();
      }
      sizeChat();
    }).observe($('p-ai'),{attributes:true,attributeFilter:['hidden']});
    run.addEventListener('pointerdown',e=>{if(document.activeElement===input)e.preventDefault()});
    function fitInput(){
      input.style.height='auto';
      input.style.height=Math.min(128,Math.max(40,input.scrollHeight))+'px';
    }
    function clear(){
      activeTurn=null;$('aiModelHelp').hidden=true;
      token++;controller?.abort();controller=null;
      if(run.disabled&&worker)worker.cancel?.();
      $('aiQuestion').hidden=true;$('aiQuestion').textContent='';
      proposal=null;apply.hidden=cancel.hidden=true;run.disabled=false;$('aiPlan').replaceChildren();status.textContent='';
    }
    function configure(){
      archive();$('aiUndo').hidden=true;clear();worker?.terminate();worker=null;unloadCPU();
      displayMode();
      try{localStorage.setItem('press-mode',mode.value)}catch{}
    }
    function preview(plan,traditional=false){
      const changes=[];
      for(const [k,v] of Object.entries(plan)){
        if(k==='tool')continue;
        const el=$(k),check=el.type==='checkbox';
        // The displayed text can be translated even when the model emits Simplified Chinese.
        const opt=choices[k]&&Array.from(el.options).find(o=>{
          if(k==='font')return o.value.includes(v)&&(v==='文楷'||o.value.includes(el.value.includes('繁體')?'繁體':'简体'));
          return (o.firstChild?._o||o.text).split('（')[0]===v;
        });
        if(choices[k]&&!opt)throw Error('当前不支持该版式');
        const value=opt?opt.value:check?v:String(v);
        const before=check?el.checked:el.value;
        if(value===before)continue;
        const str=x=>typeof x==='boolean'?(x?'开':'关'):x;
        changes.push({k,value,desc:str(el.selectedOptions?.[0]?.text??before)+' → '+str(opt?.text??value)});
      }
      if(plan.size||['mt','mb','mi','mo'].some(k=>k in plan)){
        const [w,h]=app.SIZES[changes.find(c=>c.k==='size')?.value]||[+u('pw'),+u('ph')];
        function u(k){return plan[k]??$(k).value}
        if(w-u('mi')-u('mo')<30||h-u('mt')-u('mb')<40)throw Error('开本与边距组合使版心过小，请减小页边距。');
      }
      if(plan.cols==='双栏'&&!plan.vert&&$('vert').value==='v')throw Error('请先切换至横排，或输入「横排双栏」。');
      if(traditional){
        const font=changes.find(c=>c.k==='font');
        const before=font?.value||$('font').value;
        if(before.includes('简体')){
          const value=before.replace('简体','繁體');
          if(font){font.value=value;font.desc=$('font').value+' → '+value}
          else changes.push({k:'font',value,desc:before+' → '+value});
        }
        $('aiPlan').append('全书正文及书名、作者等信息转繁体。请校对专名和标点，出版前仍需印前检查。');
      }
      if(!traditional&&!changes.length&&!plan.tool)throw Error('已是这些设置，无需修改。');
      for(const {k,desc} of changes){
        const row=document.createElement('div'),b=document.createElement('strong');b.textContent=desc;row.append(labels[k],b);$('aiPlan').append(row);
      }
      if(plan.tool)$('aiPlan').append('打开'+plan.tool+'工具');
      proposal={changes,traditional,tool:plan.tool,stamp:app.current()};
      status.textContent='请核对识别结果。只会执行下列操作，版式调整作用于全书。';
      apply.textContent=traditional?'确认转换并应用':changes.length?'应用方案':'打开工具';apply.hidden=cancel.hidden=false;
    }
    const mobile=navigator.maxTouchPoints>0||/iPhone|iPad|Android/i.test(navigator.userAgent)||navigator.deviceMemory<=4;
    let preferCPU=mobile||!navigator.gpu;
    const weightURL=mobile?cpuUrl.replace('Q4_K_M','Q3_K_S'):cpuUrl;
    const weightSize=mobile?323075776:396705472;
    const size=Math.round(weightSize/1e6);
    let localFile;
    $('aiWeightLink').href=weightURL;
    $('aiWeightLink').textContent='下载模型 · '+size+' MB';
    $('aiUseFile').onclick=()=>$('aiWeightFile').click();
    $('aiWeightFile').onchange=async()=>{
      const file=$('aiWeightFile').files[0],turn=activeTurn;
      $('aiWeightFile').value='';
      if(!file||!turn)return;
      try{
        if(file.size!==weightSize||await file.slice(0,4).text()!=='GGUF')throw Error();
        if(turn!==activeTurn||mode.value!=='local')return;
        if(input.value&&input.value!==turn.text&&!confirm('用原问题重新尝试？当前草稿将被替换。'))return;
        localFile=file;preferCPU=true;
        input.value=turn.text;clear();run.click();
      }catch{if(turn===activeTurn)status.textContent='请选择上方链接下载的完整 '+size+' MB GGUF 文件。'}
    };
    const guard='press-qwen-running';
    let interrupted=false;
    try{interrupted=!!sessionStorage.getItem(guard)}catch{}
    function guardRun(on){
      try{if(on)sessionStorage.setItem(guard,'1');else sessionStorage.removeItem(guard)}catch{}
    }
    async function qwen(msg,chat,id){
      if(interrupted){
        if(!confirm('上次千问运行意外中断，可能是内存不足。建议先保存书稿并关闭其他网页。仍要重试吗？'))return;
        interrupted=false;preferCPU=true;
      }
      guardRun(true);
      try{
        if(!preferCPU){
          try{return await local(msg)}catch(e){
            if(token!==id)return;
            preferCPU=true;
            status.textContent='本机加速不可用，正在切换到兼容运行方式…';
          }
        }
        return await cpu(msg,chat);
      }finally{guardRun(false)}
    }
    let cpuEngine,cpuPending;
    function unloadCPU(){
      const engine=cpuEngine;
      cpuEngine=null;
      localFile=null;
      if(engine)engine.exit().catch(()=>{});
    }
    async function cpu(msg,chat){
      if(cpuPending)throw Error('上一次 CPU 任务正在结束，请稍后重试。');
      const ctl=controller=new AbortController(),signal=ctl.signal;
      let instance=cpuEngine;
      cpuPending=true;
      try{
        if(!instance){
          if(!localFile&&!confirm('在本机运行千问 3？首次加载或缓存失效时需下载约 '+size+' MB，建议连接 Wi-Fi。'))return;
          status.textContent='正在启动千问 3…';
          const {Wllama}=await import('./vendor/wllama-2.4.0.js');
          if(signal.aborted)return;
          instance=new Wllama({'single-thread/wllama.wasm':'./vendor/wllama-2.4.0.wasm'},{suppressNativeLog:true});
          const options={n_threads:1,n_ctx:mobile?768:1536,n_batch:mobile?24:64,signal,
            progressCallback:({loaded,total})=>{
              if(!signal.aborted)status.textContent=loaded>=total&&total>0?'正在载入本机模型…':'正在下载千问 · '+Math.floor(loaded/1e6)+' / '+size+' MB';
            }};
          if(localFile)await instance.loadModel([localFile],options);
          else await instance.loadModelFromUrl(weightURL,options);
          if(signal.aborted){await instance.exit();return}
          cpuEngine=instance;
        }
        status.textContent='千问 3 正在本机处理，可能需要几分钟…';
        return await instance.createCompletion(cpuPrompt(msg),{
          nPredict:mobile?128:192,sampling:{temp:0},abortSignal:signal,
          onNewToken:(_token,_piece,text)=>{
            if(chat&&!signal.aborted&&text&&!text.trimStart().startsWith('<'))status.textContent=text;
          }
        });
      }catch(e){
        if(instance===cpuEngine)cpuEngine=null;
        if(instance)instance.exit().catch(()=>{});
        if(signal.aborted)return;
        if(!localFile&&/network|download|fetch|HTTP|storage|quota|OPFS|cache|file/i.test(e.message))$('aiModelHelp').hidden=false;
        localFile=null;
        if(/quota|storage|OPFS/i.test(e.message))throw Error('CPU 模型缓存不可用，请检查设备剩余空间和浏览器存储权限。');
        if(/network|download|fetch|HTTP/i.test(e.message))throw Error('CPU 模型下载失败，请检查到 Hugging Face 的连接。');
        throw Error('无法运行 CPU 模型，请检查浏览器是否支持 WebAssembly 和可用内存。');
      }finally{
        cpuPending=false;
        if(mobile&&$('p-ai').hidden)unloadCPU();
      }
    }
    async function cloud(msg,chat){
      const profile=find(mode.value);
      if(!profile)throw Error('请选择已保存的接口。');
      if(profile.needsKey&&!profile.key)throw Error('接口已保存，当前标签页没有密钥。请到 ☰ → 设置 → AI 接口设置补填。');
      const {url}=connection(profile);
      if(!confirm((msg.length>2?'发送当前问题和最近 '+((msg.length-2)/2)+' 轮问答到 ':chat?'仅发送此问题到 ':'发送当前指令和数字版式参数到 ')+url.origin+'？可能产生 API 费用。'))return;
      controller=new AbortController();
      return request(profile,msg,controller,chat);
    }
    function local(msg){
      if(!navigator.gpu||!window.Worker)throw Error('本浏览器未开放 WebGPU。');
      const reason={limits:'设备的 WebGPU 计算上限低于模型要求，可改用 CPU。',wasm:'浏览器无法加载 WebAssembly 模块，可尝试 CPU 兼容模式。',shader:'设备无法编译模型着色器，可改用 CPU。',gpu:'当前设备不能在后台使用 WebGPU。',library:'无法加载本机运行库，请刷新网站。',weights:'模型资源加载失败，请检查网络和可用显存。',network:'模型下载失败，请检查到 Hugging Face 和 GitHub 的连接。',storage:'本机缓存空间不足。',memory:'GPU 内存不足，请关闭其他标签页。',infer:'本机推理失败，请缩短指令。',timeout:'模型加载超时。'};
      try{worker??=new Worker('qwen-worker.js?v=1.8.0',{type:'module'})}
      catch{throw Error('无法启动本机模型，请在 HTTPS 网页中打开。')}
      return new Promise((resolve,reject)=>{
        const job=worker;
        let timer;
        function finish(err,result){
          clearTimeout(timer);job.onerror=job.onmessage=job.cancel=null;
          if(err){job.terminate();if(worker===job)worker=null;reject(Error(reason[err]||'Qwen3 已停止。'))}
          else resolve(result);
        }
        const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>finish('timeout'),120000)};
        job.cancel=()=>finish('cancel');
        job.onerror=()=>finish('library');
        job.onmessage=({data})=>{
          if(data.failed)finish(data.failed);
          else if(data.progress){reset();status.textContent=data.progress}
          else finish(null,data.answer);
        };
        reset();job.postMessage(msg);
      });
    }
    run.onclick=async()=>{
      if(run.disabled)return;
      const text=input.value.trim();
      if(!text){input.focus();return}
      archive();clear();
      const id=token;
      const source=find(mode.value)?.revision||mode.value;
      activeTurn={text,source};
      input.value='';fitInput();showQuestion();
      $('aiUndo').hidden=true;
      run.disabled=true;cancel.hidden=false;status.textContent='正在解析…';
      try{
        const nums=cur(),start=app.current();
        let plan,note='';
        const localMode=mode.value==='local';
        const chat=isQuestion(text)||(/^(那|继续|繼續|再说|再說|举个|舉個|还有|還有|详细|詳細|比如|然后|然後)/.test(text)&&turns.at(-1)?.source===source);
        const fallback=chat?offlineAnswer(text):'';
        const traditional=/(?:转|轉|改|换|換|用|排).{0,5}繁[体體]/.test(text)&&!/(?:不|别|勿|無需|无需|仅|只|不要|保持|取消|第.{0,5}[章頁页])/.test(text);
        if(chat&&mode.value==='rules'){
          status.textContent=fallback||'当前使用离线指令。可以切换至千问或已保存的 API 继续提问。';
          cancel.hidden=true;return;
        }
        if(localMode&&!chat&&!traditional){
          // Avoid running a long prompt for deterministic settings on slow phones.
          try{plan=parse(text,nums)}catch{}
        }
        if(plan)note='已用本机规则识别。';
        else if(traditional&&!chat){
          if(!$('txt').value.trim())throw Error('请先导入书稿，再转换繁体。');
          plan=parse(text+' ',nums,true);
          note='由本机简繁词库处理，不发送书稿。';
        }else if(mode.value==='rules')plan=parse(text,nums);
        else{
          const msg=chat?withHistory(conversation(text,find(mode.value)?.model||'Qwen3-0.6B'),turns,source,localMode?160:1800):messages(text,nums);
          try{
            const answer=await(localMode?qwen(msg,chat,id):cloud(msg,chat));
            if(token!==id)return;
            if(answer===undefined){restoreDraft();clear();return}
            const reply=answerOnly(answer);
            if(chat||reply){
              if(!reply&&!fallback)throw Error('模型没有返回文字答复，请换个说法。');
              activeTurn.reply=reply;
              status.textContent=reply||'模型没有返回文字答复。离线帮助 · '+fallback;
              cancel.hidden=true;return;
            }
            plan=decode(answer);
          }catch(e){
            if(token!==id)return;
            if(!localMode)throw e;
            note='Qwen3 · '+e.message;

            if(chat){
              status.textContent=(fallback?'离线帮助 · '+fallback+'\n\n':'')+note;
              cancel.hidden=true;return;
            }
            try{plan=parse(text,nums)}catch{throw Error(note+' 离线指令也未识别，请简化要求或选用已配置的 API。')}
            note+=' 已改用离线指令生成本次方案。';
          }
          if(start.run!==app.current().run||start.IMGS!==app.current().IMGS)throw Error('书稿或版式已变化，请重新生成。');
        }
        preview(plan,traditional);
        if(note)status.textContent=note+' '+status.textContent;
      }catch(e){
        if(id!==token)return;
        cancel.hidden=true;status.textContent=failure(e);restoreDraft();
      }finally{if(id===token){run.disabled=false;scrollEnd()}}
    };
    apply.onclick=async()=>{
      if(!proposal)return;
      const {stamp,changes,tool,traditional}=proposal,now=app.current();
      if(now.exportBusy||now.run!==stamp.run||now.IMGS!==stamp.IMGS){clear();status.textContent='文稿已变化或正在导出，请重新生成。';return}
      let converted;
      if(traditional){
        const pending=proposal,base=app.U.cap();
        apply.disabled=true;
        try{
          const fn=await app.loadConverter();
          if(proposal!==pending)return;
          converted={};
          for(const k of ['txt','title','author','sub','series','pub','copy']){
            const parts=[],source=$(k).value;
            for(let i=0;i<source.length;){
              const nl=source.indexOf('\n',i+40000),end=nl<0?source.length:nl+1;
              parts.push(fn(source.slice(i,end)));i=end;
              if(i<source.length){await new Promise(r=>setTimeout(r,0));if(proposal!==pending)return}
            }
            converted[k]=parts.join('');
          }
          if(!app.U.same(app.U.cap(),base)||app.current().exportBusy||app.current().run!==stamp.run)throw Error();
        }catch{if(proposal===pending)status.textContent='词库不可用或书稿有变动，未转换。请重新生成。';return}
        finally{apply.disabled=false}
      }
      const turn=activeTurn;clear();activeTurn=turn;showQuestion();
      if(changes.length||traditional){
        app.U.settle();
        if(converted)for(const [k,v] of Object.entries(converted))$(k).value=v;
        for(const c of changes)app.setVal(c.k,c.value);
        if(changes.some(c=>c.k==='size'))app.syncSize();
        app.syncOut();app.markPreset();app.sums();app.schedule(true);app.U.settle();
        undoBase=app.U.base;$('aiUndo').hidden=false;

        status.textContent=(traditional?'繁体转换完成。':'')+'已应用 '+changes.length+' 项版式设置。';
      }
      if(tool==='预览'){if(!changes.length)app.openV();else status.textContent+=' 请点击右上角翻书预览。'}
      else if(tool){app.goSection(...tools[tool]);if(tool==='体检'&&!changes.length)$('scanBook').click()}
    };
    $('aiUndo').onclick=()=>{
      const turn=activeTurn;clear();activeTurn=turn;showQuestion();$('aiUndo').hidden=true;
      if(app.U.base!==undoBase||!app.U.same(app.U.cap(),undoBase))return status.textContent='已有其他修改，请按顺序使用顶部撤销。';
      $('undo').click();app.markPreset();status.textContent='已撤销助手设置。';
    };
    cancel.onclick=()=>{
      const turn=activeTurn;
      restoreDraft();clear();activeTurn=turn;showQuestion();status.textContent='已取消。';
    };
    mode.onchange=configure;
    input.addEventListener('input',fitInput);
    $('aiReset').onclick=()=>{
      clear();turns.length=0;historyBox.replaceChildren();$('aiUndo').hidden=true;
      input.value='';fitInput();input.focus();
    };
    input.onkeydown=e=>{
      if(e.key==='Escape')input.blur();
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!compact()){e.preventDefault();run.click()}
    };
    $('aiExamples').onclick=e=>{const b=e.target.closest('button');if(b){input.value=b.textContent;fitInput();input.focus()}};
    $('aiDismiss').onpointerdown=e=>e.preventDefault();
    $('aiDismiss').onclick=()=>input.blur();
    configure();
    window.addEventListener('pagehide',()=>{stopTest();clear();unloadCPU();key.value='';worker?.terminate();worker=null});
  }
  return {init,withHistory,isQuestion,offlineAnswer,conversation,answerOnly,cpuPrompt,profileStore,connection,parse,validate,decode,messages,apiConfig,importApi,requestBody,answerText};
})();
