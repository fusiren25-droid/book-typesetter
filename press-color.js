/* ICC profile data stays in this tab. Little CMS runs locally in WebAssembly. */
window.PressColor=(()=>{
  const failure=message=>Object.assign(new Error(message),{press:true});
  function validate(data,x1a){
    const tag=offset=>String.fromCharCode(...data.subarray(offset,offset+4));
    if(data.length<132||new DataView(data.buffer,data.byteOffset).getUint32(0)!==data.length||
       tag(36)!=='acsp'||tag(12)!=='prtr'||tag(16)!=='CMYK'||![2,4].includes(data[8]))
      throw failure('请选择印厂提供的 CMYK 输出 ICC 文件（v2 或 v4）。');
    if(x1a&&data[8]!==2)throw failure('PDF/X-1a:2001 需要 ICC v2，请换用 v2 文件或选普通 CMYK。');
  }

  async function create(mode,file,load){
    const x1a=mode==='x1a';
    if(mode==='rgb')return null;
    if(mode==='mono')return {mode,channels:1,convert(rgb){
      const result=new Uint8Array(rgb.length/3);
      for(let i=0,j=0;i<rgb.length;i+=3)result[j++]=Math.round(.299*rgb[i]+.587*rgb[i+1]+.114*rgb[i+2]);
      return result;
    }};
    if(!file||file.size>16*1024*1024)throw failure('请在「导出」中选择印厂的 CMYK ICC 文件（最大 16 MB）。');
    const profile=new Uint8Array(await file.arrayBuffer());
    validate(profile,x1a);
    let cms,mem,src,dst,transform,reverse,input,output;
    function close(){
      if(reverse)cms.cmsDeleteTransform(reverse);
      if(transform)cms.cmsDeleteTransform(transform);
      if(src)cms.cmsCloseProfile(src);
      if(dst)cms.cmsCloseProfile(dst);
      for(const ptr of [mem,input,output])if(ptr)cms._free(ptr);
    }
    try{
      if(!window.localCMS)await load('vendor/lcms-local.js');
      cms=await window.localCMS.open();
      const block=32768;
      mem=cms._malloc(profile.length);input=cms._malloc(block*3);output=cms._malloc(block*4);
      if(!mem||!input||!output)throw Error('memory');
      cms.HEAPU8.set(profile,mem);
      dst=cms._cmsOpenProfileFromMem(mem,profile.length);
      src=cms.cmsCreate_sRGBProfile();
      if(!src||!dst)throw Error('profile');
      transform=cms.cmsCreateTransform(src,window.localCMS.TYPE_RGB_8,dst,window.localCMS.TYPE_CMYK_8,1,0x2000);
      if(!transform)throw Error('transform');
      const name=cms.cmsGetProfileInfoASCII(dst,0,'en','US')||file.name;
      return {mode,x1a,profile,name,channels:4,close,proof(rgb){
        reverse ||= cms.cmsCreateTransform(dst,window.localCMS.TYPE_CMYK_8,src,window.localCMS.TYPE_RGB_8,1,0x2000);
        if(!reverse)throw failure('此 ICC 不支持反向打样');
        const result=new Uint8Array(rgb.length);
        for(let i=0;i<rgb.length/3;i+=block){
          const n=Math.min(block,rgb.length/3-i);
          cms.HEAPU8.set(rgb.subarray(i*3,(i+n)*3),input);
          cms._cmsDoTransform(transform,input,output,n);
          cms._cmsDoTransform(reverse,output,input,n);
          result.set(cms.HEAPU8.subarray(input,input+n*3),i*3);
        }
        return result;
      },convert(rgb){
        const result=new Uint8Array(rgb.length/3*4);
        for(let i=0;i<rgb.length/3;i+=block){
          const n=Math.min(block,rgb.length/3-i);
          cms.HEAPU8.set(rgb.subarray(i*3,(i+n)*3),input);
          cms._cmsDoTransform(transform,input,output,n);
          result.set(cms.HEAPU8.subarray(output,output+n*4),i*4);
        }
        return result;
      }};
    }catch(e){
      close();throw failure('无法建立 ICC 分色，请检查配置文件是否支持 RGB 转 CMYK，以及浏览器能否运行 WebAssembly。');
    }
  }

  // Keep neutral type and rules on the black plate. Images follow the supplied profile.
  function paint(color,rgb,stroke,format,solid=false){
    const [r,g,b]=rgb;
    let v=rgb,op='rg';
    if(color?.channels===4){
      op='k';
      v=r===g&&g===b?[0,0,0,solid&&r<.15?1:1-r]:
        Array.from(color.convert(Uint8Array.from(rgb,x=>Math.round(x*255))),x=>x/255);
    }else if(color?.channels===1){
      op='g';v=[solid&&Math.max(r,g,b)<.15?0:.299*r+.587*g+.114*b];
    }
    return v.map(format).join(' ')+' '+(stroke?op.toUpperCase():op);
  }

  // Capture template primitives alongside the existing canvas preview.
  function record(ctx,ops,k,m){
    let clip,point;
    return new Proxy(ctx,{get(c,key){
      if(typeof c[key]!=='function')return c[key];
      return (...args)=>{
        const t=c.getTransform();
        const xy=(x,y)=>({x:(t.a*x+t.c*y+t.e)/k-m,y:(t.b*x+t.d*y+t.f)/k-m});
        const [a,b,d,e]=args;
        if(key==='fillText'){
          ops.push({k:'t',s:String(a),f:c.font,c:c.fillStyle,...xy(b,d),
            a:c.textAlign==='center'?'c':'l',r:Math.abs(t.b)>k*.9});
        }else if(key==='fillRect'||key==='strokeRect'){
          ops.push({k:'rect',...xy(a,b),w:d,h:e,c:key==='fillRect'?c.fillStyle:c.strokeStyle,
            stroke:key==='strokeRect'?c.lineWidth:0});
        }else if(key==='rect')clip={...xy(a,b),w:d,h:e};
        else if(key==='drawImage'){
          ops.push({k:'photo',img:a,...xy(b,d),w:e,h:args[4],clip});clip=null;
        }else if(key==='moveTo')point=xy(a,b);
        else if(key==='lineTo'&&point){
          const end=xy(a,b);
          ops.push({k:'rule',...point,end,c:c.strokeStyle,w:c.lineWidth});
          point=end;
        }
        return c[key](...args);
      };
    },set(c,key,value){c[key]=value;return true}});
  }
  return {create,paint,record,validate,failure};
})();
