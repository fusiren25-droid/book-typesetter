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
  function parse(raw,cur){
    const t=raw.normalize('NFKC').replace(/\s+/g,'').replace(/([aAbB])([45])/g,(_,a,b)=>a.toUpperCase()+b).replace(/楷体/g,'文楷').replace(/两栏|二栏/g,'双栏').replace(/直排/g,'竖排');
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
    return validate(p);
  }
  function messages(text,cur){
    const schema={...choices,...Object.fromEntries(Object.entries(ranges).map(([k,[a,b]])=>[k,labels[k]+a+'~'+b])),tool:Object.keys(tools)};
    for(const k in flags)schema[k]=labels[k]+' boolean';
    return [{role:'system',content:'你是图书排版指令解析器。只输出一个 JSON 对象，只写明确要求修改的字段。不能处理时返回 {}。例如“宋体小四、行距1.8、不要页眉”返回 {"font":"宋体","fs":12,"lh":1.8,"hdr":false}。允许字段 '+JSON.stringify(schema)+'。当前参数 '+JSON.stringify(cur)},{role:'user',content:text}];
  }
  function decode(s){
    const clean=String(s).replace(/^\s*<think>[\s\S]*?<\/think>/,'').trim().replace(/^```(?:json)?\s*|\s*```$/gi,'');
    let data;try{data=JSON.parse(clean)}catch{throw Error('模型没有返回有效方案。请简化指令或切回离线指令。')}
    return validate(data);
  }
  // Optional runtime runs in a worker with no access to the document or API key.
  async function localWorker(){
    let engine;
    self.onmessage=async({data})=>{
      try{
        if(!engine){
          const adapter=await navigator.gpu?.requestAdapter();
          if(!adapter)throw Error();
          const type=adapter.features.has('shader-f16')?'f16':'f32';
          const {CreateMLCEngine}=await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.80/lib/index.js');
          engine=await CreateMLCEngine('Qwen3-0.6B-q4'+type+'_1-MLC',{initProgressCallback:r=>postMessage({progress:r.text})});
        }
        const answer=await engine.chat.completions.create({messages:data,max_tokens:180,temperature:0,extra_body:{enable_thinking:false}});
        postMessage({answer:answer.choices[0].message.content});
      }catch{postMessage({failed:true})}
    };
  }
  function init(app){
    const {$}=app,mode=$('aiEngine'),input=$('aiText'),status=$('aiStatus'),apply=$('aiApply'),run=$('aiRun'),cancel=$('aiCancel');
    const endpoint=$('aiEndpoint'),key=$('aiKey'),model=$('aiModel');
    let proposal,worker,controller,token=0,undoBase;
    const cur=()=>Object.fromEntries(Object.keys(ranges).map(k=>[k,+$(k).value]));
    function clear(){
      token++;controller?.abort();controller=null;
      if(run.disabled&&worker){worker.terminate();worker=null}
      proposal=null;apply.hidden=cancel.hidden=true;run.disabled=false;$('aiPlan').replaceChildren();status.textContent='';
    }
    function configure(){
      clear();key.value='';worker?.terminate();worker=null;
      const m=mode.value;
      $('aiMode').textContent=mode.selectedOptions[0].text;
      $('aiCloud').hidden=['rules','local'].includes(m);
      endpoint.readOnly=m==='deep';endpoint.value=m==='deep'?'https://api.deepseek.com/chat/completions':'';
      model.value=m==='deep'?'deepseek-flash':'';
      run.textContent=m==='local'?'加载并解析':m==='rules'?'生成方案':'发送指令';
      $('aiHint').textContent=m==='local'?'首次运行下载数百 MB 的 WebLLM 和 Qwen3-0.6B 权重，建议 Wi-Fi 和支持 WebGPU 的电脑。指令在本机处理。缓存可能被清除。':m==='rules'?'不联网，不下载模型。按常用排版词识别指令。':'仅向下方地址发送本条指令与数字版式参数。请勿粘贴原稿。可能收费，需要支持跨域的 HTTPS 接口。切换模式或刷新后清空密钥。';
      status.textContent=$('aiHint').textContent;
    }
    function preview(plan){
      const changes=[];
      for(const [k,v] of Object.entries(plan)){
        if(k==='tool')continue;
        const el=$(k),check=el.type==='checkbox';
        const opt=choices[k]&&Array.from(el.options).find(o=>k==='font'?o.text.includes(v)&&(v==='文楷'||o.text.includes(el.selectedOptions[0].text.includes('繁體')?'繁體':'简体')):o.text.split('（')[0]===v);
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
      if(!changes.length&&!plan.tool)throw Error('已是这些设置，无需修改。');
      for(const {k,desc} of changes){
        const row=document.createElement('div'),b=document.createElement('strong');b.textContent=desc;row.append(labels[k],b);$('aiPlan').append(row);
      }
      if(plan.tool)$('aiPlan').append('打开'+plan.tool+'工具');
      proposal={changes,tool:plan.tool,stamp:app.current()};
      status.textContent='请核对识别结果。只会执行下列操作，版式调整作用于全书。';
      apply.textContent=changes.length?'应用方案':'打开工具';apply.hidden=cancel.hidden=false;
    }
    async function cloud(msg){
      const url=new URL(endpoint.value.trim());
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!model.value.trim())throw Error('请填写可信的 HTTPS 接口和模型名');
      if(mode.value==='deep'&&(!key.value.trim()||url.href!=='https://api.deepseek.com/chat/completions'))throw Error('请填写个人 DeepSeek API 密钥');
      if(!confirm('发送当前指令和数字版式参数到 '+url.origin+'？可能产生 API 费用。'))return;
      controller=new AbortController();
      const ctl=controller,timer=setTimeout(()=>ctl.abort(),45000);
      try{
        const r=await fetch(url.href,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctl.signal,
          headers:{'Content-Type':'application/json',...(key.value.trim()?{Authorization:'Bearer '+key.value.trim()}:{})},
          body:JSON.stringify({model:model.value.trim(),messages:msg,max_tokens:320,temperature:0,...(mode.value==='deep'?{thinking:{type:'disabled'},response_format:{type:'json_object'}}:{})})});
        if(!r.ok)throw Error('接口返回 '+r.status+'，请核对模型、权限和余额。');
        return (await r.json()).choices?.[0]?.message?.content;
      }finally{clearTimeout(timer)}
    }
    function local(msg){
      if(!navigator.gpu||!window.Worker)throw Error('浏览器没有可用的 WebGPU，请切回离线指令。');
      if(!worker){
        const url=URL.createObjectURL(new Blob(['('+localWorker.toString()+')()'],{type:'text/javascript'}));
        try{worker=new Worker(url,{type:'module'})}finally{URL.revokeObjectURL(url)}
      }
      return new Promise((resolve,reject)=>{
        const fail=()=>reject(Error('本机模型加载或推理失败，请检查网络、WebGPU 和可用内存，或切回离线指令。'));
        worker.onerror=fail;
        worker.onmessage=({data})=>{if(data.failed)fail();else if(data.progress)status.textContent=data.progress;else resolve(data.answer)};
        worker.postMessage(msg);
      });
    }
    run.onclick=async()=>{
      clear();const text=input.value.trim(),id=token;
      if(!text){input.focus();status.textContent='请先输入排版指令';return}
      run.disabled=true;cancel.hidden=false;status.textContent='正在解析…';
      try{
        const nums=cur(),start=app.current();
        let plan;
        if(mode.value==='rules')plan=parse(text,nums);
        else{
          const msg=messages(text,nums);
          const answer=await(mode.value==='local'?local(msg):cloud(msg));
          if(token!==id)return;
          if(answer===undefined){clear();return}
          if(start.run!==app.current().run||start.IMGS!==app.current().IMGS)throw Error('书稿或版式已变化，请重新生成。');
          plan=decode(answer);
        }
        preview(plan);
      }catch(e){
        if(id!==token)return;
        clear();status.textContent=e.name==='AbortError'?'请求超时':e instanceof TypeError?'接口不可用，请核对地址及跨域设置。':e.message;
      }finally{if(id===token)run.disabled=false}
    };
    apply.onclick=()=>{
      if(!proposal)return;
      const {stamp,changes,tool}=proposal,now=app.current();
      if(now.exportBusy||now.run!==stamp.run||now.IMGS!==stamp.IMGS){clear();status.textContent='文稿已变化或正在导出，请重新生成。';return}
      clear();
      if(changes.length){
        app.U.settle();
        for(const c of changes)app.setVal(c.k,c.value);
        if(changes.some(c=>c.k==='size'))app.syncSize();
        app.syncOut();app.markPreset();app.sums();app.schedule(true);app.U.settle();
        undoBase=app.U.base;$('aiUndo').hidden=false;
        status.textContent='已应用 '+changes.length+' 项版式设置。';
      }
      if(tool==='预览'){if(!changes.length)app.openV();else status.textContent+=' 请点击右下角翻书预览。'}
      else if(tool){app.goSection(...tools[tool]);if(tool==='体检'&&!changes.length)$('scanBook').click()}
    };
    $('aiUndo').onclick=()=>{
      clear();$('aiUndo').hidden=true;
      if(app.U.base!==undoBase||!app.U.same(app.U.cap(),undoBase))return status.textContent='已有其他修改，请按顺序使用顶部撤销。';
      $('undo').click();app.markPreset();status.textContent='已撤销助手设置。';
    };
    for(const el of [input,key,model,endpoint])el.oninput=clear;
    endpoint.addEventListener('input',()=>key.value='');
    cancel.onclick=clear;mode.onchange=configure;
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();run.click()}};
    $('aiExamples').onclick=e=>{if(e.target.tagName==='BUTTON'){clear();input.value=e.target.textContent;input.focus()}};
    configure();
    window.addEventListener('pagehide',()=>{clear();key.value='';worker?.terminate();worker=null});
  }
  return {init,parse,validate,decode,messages};
})();
