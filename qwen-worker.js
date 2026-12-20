// Same-origin module worker. Only the model assets require an external download.
let engine;
self.onmessage=async({data})=>{
  let stage='gpu';
  const progress=text=>postMessage({progress:text});
  try{
    if(!engine){
      progress('正在检查本机 WebGPU…');
      const adapter=await navigator.gpu?.requestAdapter();
      if(!adapter)throw Error();
      const limits=adapter.limits;
      if(limits&&(limits.maxBufferSize<268435456||limits.maxStorageBufferBindingSize<134217728||
          limits.maxComputeWorkgroupStorageSize<32768||limits.maxStorageBuffersPerShaderStage<10)){
        postMessage({failed:'limits'});return;
      }
      const type=adapter.features.has('shader-f16')?'f16':'f32';
      stage='library';
      progress('正在启动本机运行库…');
      const {CreateMLCEngine,prebuiltAppConfig}=await import('./vendor/webllm-0.2.80.js');
      stage='weights';
      engine=await CreateMLCEngine('Qwen3-0.6B-q4'+type+'_1-MLC',{
        appConfig:{...prebuiltAppConfig,useIndexedDBCache:!self.caches},
        initProgressCallback:r=>progress('加载 Qwen3 · '+Math.round(100*r.progress)+'% '+r.text)
      },{context_window_size:2048});
    }
    stage='infer';
    progress('Qwen3 正在本机解析…');
    const result=await engine.chat.completions.create({messages:data,max_tokens:180,temperature:0,extra_body:{enable_thinking:false}});
    postMessage({answer:result.choices[0].message.content});
  }catch(e){
    const detail=String(e?.message||'');
    if(/exceeds limit|requestdevice|requestadapter/i.test(detail))stage='limits';
    else if(/shader|pipeline|wgsl/i.test(detail))stage='shader';
    else if(/webassembly|wasm/i.test(detail))stage='wasm';
    else if(/out of memory|allocation|device lost|buffer size|memory limit/i.test(detail))stage='memory';
    else if(/quota|storage/i.test(detail))stage='storage';
    else if(/fetch|network|download|HTTP [45]/i.test(detail)&&stage==='weights')stage='network';
    postMessage({failed:stage});
  }
};
