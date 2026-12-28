// Kokoro-82M Heart runs in a CPU worker. The pronunciation service receives
// English text only. The inference worker receives phonemes, never URLs.
const Heart=(()=>{
  const {version,files,sizes,vocab}=heartPack;
  const bytes=files.reduce((n,[,size])=>n+size,0);
  const activeParts=new Map(),listeners=new Set(),requests=new Set();
  const wanted=()=>Array.from(requests).some(signal=>!signal?.aborted);
  let storage,preparing,engine,phones,progress=0,persistent=false,releaseTimer;

  function database(){
    if(!storage)storage=new Promise((resolve,reject)=>{
      const req=indexedDB.open('anchor-voice-pack',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('parts');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=req.onblocked=()=>reject(Error('voice cache'));
    }).catch(()=>null);
    return storage;
  }
  async function cached(task,write=false){
    try{
      const db=await database();
      if(!db)return;
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('parts',write?'readwrite':'readonly');
        const result=task(tx.objectStore('parts'));
        tx.oncomplete=()=>resolve(result.result);
        tx.onerror=tx.onabort=()=>reject(Error('voice cache'));
      });
    }catch{return}
  }
  const key=id=>version+'/'+id;
  async function stored(){
    const parts=await cached(s=>s.getAllKeys())||[];
    return files.every(([id])=>parts.includes(key(id)));
  }
  function report(n){
    progress=n;
    for(const notify of listeners)notify(n);
  }
  window.anchorVoicePart=(id,encoded)=>activeParts.get(id)?.(encoded);
  function load(id){
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const done=value=>{
        script.remove();activeParts.delete(id);clearTimeout(timer);
        if(value)resolve(value);else reject(Error('voice data '+id));
      };
      const timer=setTimeout(()=>done(null),45000);
      script.src='./voices/'+version+'/'+id+'.js';
      script.onerror=()=>done(null);
      activeParts.set(id,done);
      document.head.append(script);
    });
  }
  async function read([id,,length]){
    const data=await cached(s=>s.get(key(id)));
    if(data?.byteLength===length)return data;
    const text=await load(id);
    const gzip=Uint8Array.fromBase64?Uint8Array.fromBase64(text):decode(text);
    const stream=new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip'));
    const part=new Uint8Array(await new Response(stream).arrayBuffer());
    if(part.length!==length)throw Error('incomplete voice data');
    await cached(s=>s.put(part,key(id)),true);
    return part;
  }
  function decode(text){
    const raw=atob(text),data=new Uint8Array(raw.length);
    for(let i=0;i<data.length;i++)data[i]=raw.charCodeAt(i);
    return data;
  }
  // Only one inference in flight per worker. A newer click never runs in
  // parallel with a stale invocation on the same ONNX session.
  function service(source){
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const worker=new Worker(url);
    URL.revokeObjectURL(url);
    let sequence=0,chain=Promise.resolve(),failed=false,abort;
    function run(input,transfer=[]){
      return new Promise((resolve,reject)=>{
        if(failed)return reject(Error('voice worker unavailable'));
        const id=++sequence;
        const timer=setTimeout(()=>abort(),45000);
        abort=()=>{
          clearTimeout(timer);failed=true;worker.terminate();
          reject(Error('voice worker stopped'));
        };
        worker.onerror=worker.onmessageerror=abort;
        worker.onmessage=({data})=>{
          if(id!==data.id)return;
          clearTimeout(timer);
          if(data.error)reject(Error(data.error));else resolve(data.out);
        };
        worker.postMessage({...input,id},transfer);
      });
    }
    return {send(input,transfer){
      const next=chain.then(()=>run(input,transfer));
      chain=next.catch(()=>{});
      return next;
    },get failed(){return failed},close(){worker.terminate();failed=true}};
  }
  function language(){
    let us;
    self.onmessage=async({data})=>{
      const {id,dict,text}=data;
      try{
        if(dict){
          const loader=misaki.createEnglishG2P({
            json:name=>JSON.parse(new TextDecoder().decode(dict[name])),
            binary:name=>dict[name].buffer
          });
          us=await loader('us');
          self.postMessage({id,out:true});
        }else{
          // Disambiguate recurring names with the game's American reading.
          const input=text.replace(/\bZoe\b/gi,'Zoey').replace(/\bMia\b/gi,'Meeya');
          const out=us(input).replace(/mˈIə/g,'mˈiə');
          self.postMessage({id,out});
        }
      }catch{self.postMessage({id,error:'English pronunciation failed'})}
    };
  }
  // Serialized into the inference worker after the bundled ORT runtime.
  function inference(){
    let session,styles;
    self.onmessage=async({data})=>{
      const {id,wasm,voice,model,tokens}=data;
      try{
        if(model){
          ort.env.wasm.numThreads=1;
          ort.env.wasm.proxy=false;
          ort.env.wasm.wasmBinary=wasm;
          styles=new Float32Array(voice.buffer);
          session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false});
          ort.env.wasm.wasmBinary=undefined;
          self.postMessage({id,out:true});
          return;
        }
        const n=tokens.length;
        const feeds={
          input_ids:new ort.Tensor('int64',BigInt64Array.from([0,...tokens,0],BigInt),[1,n+2]),
          style:new ort.Tensor('float32',styles.slice(n*256,(n+1)*256),[1,256]),
          speed:new ort.Tensor('float32',new Float32Array([1]),[1])
        };
        const result=await session.run(feeds);
        const out=result[session.outputNames[0]].data.slice();
        for(const tensor of [...Object.values(feeds),...Object.values(result)])tensor.dispose?.();
        self.postMessage({id,out},[out.buffer]);
      }catch(e){self.postMessage({id,error:String(e.message||e).slice(0,240)})}
    };
  }
  function release(){
    clearTimeout(releaseTimer);
    engine?.close();phones?.close();
    engine=phones=preparing=undefined;
  }
  function idle(){
    clearTimeout(releaseTimer);
    releaseTimer=setTimeout(release,5*60*1000);
  }
  async function build(){
    if(!window.Worker||!window.WebAssembly||!window.DecompressionStream)throw Error('unsupported device');
    report(0);
    const dict={};
    const data=Object.fromEntries(Object.entries(sizes).map(([k,n])=>[k,new Uint8Array(n)]));
    let loaded=0,cursor=0,error;
    async function next(){
      while(!error&&wanted()&&cursor<files.length){
        const file=files[cursor++],id=file[0];
        try{
          const block=await read(file);
          if(id==='runtime'||id==='phonemes')data[id]=new TextDecoder().decode(block);
          else if(id.startsWith('dict'))dict[heartPack.dictionaries[Number(id.slice(4))]]=block;
          else{
            const [,name,i]=id.match(/^([a-z]+)(\d+)$/);
            data[name].set(block,Number(i)*4*1024*1024);
          }
          loaded+=file[1];report(Math.min(99,Math.floor(100*loaded/bytes)));
        }catch(e){error=e}
      }
    }
    await Promise.all([next(),next(),next()]);
    if(error)throw error;
    // A second click stops automatic downloads after the current pieces.
    // A manual preload or a new listener can keep the same download alive.
    if(!wanted()||cursor<files.length)throw new DOMException('Paused','AbortError');
    const {runtime,phonemes,wasm,voice,model}=data;
    phones=service(phonemes+'\n;('+language.toString()+')();');
    engine=service(runtime+'\n;('+inference.toString()+')();');
    await Promise.all([phones.send({dict},Object.values(dict).map(d=>d.buffer)),
      engine.send({wasm,voice,model},[wasm.buffer,voice.buffer,model.buffer])]);
    persistent=await stored();report(100);idle();
  }
  async function prepare(signal){
    requests.add(signal);
    try{
      if(!preparing)preparing=build().catch(e=>{
        release();report(e.name==='AbortError'?-2:-1);throw e;
      });
      return await preparing;
    }finally{requests.delete(signal)}
  }
  function subscribe(fn){
    listeners.add(fn);
    if(preparing)fn(progress);
    return ()=>listeners.delete(fn);
  }
  // Preserve punctuation for intonation. Keep passages short enough to
  // stream on phones without generating a long silence before the first line.
  function passages(input){
    const text=input.normalize('NFKC').replace(/[’‘]/g,"'").replace(/[“”"]/g,'')
      .replace(/…/g,'...').replace(/\bMr\./g,'Mister').replace(/\bDr\./g,'Doctor')
      .replace(/\bMrs\./g,'Misses').replace(/\bMs\./g,'Miss');
    const lines=[];
    for(const line of text.split(/\n+/)){
      let rest=line.trim().replace(/\s+/g,' ');
      while(rest.length>145){
        const head=rest.slice(0,145);
        const pause=[...head.matchAll(/[.!?;,:]\s/g)].at(-1)?.index;
        const cut=pause>=45?pause+1:head.lastIndexOf(' ')>0?head.lastIndexOf(' '):145;
        lines.push(rest.slice(0,cut));rest=rest.slice(cut).trim();
      }
      if(rest)lines.push(rest);
    }
    return lines;
  }
  async function tokens(text){
    const ipa=await phones.send({text});
    return Array.from(ipa,ch=>vocab[ch]).filter(Number.isInteger);
  }
  async function* audio(text,signal){
    await prepare(signal);
    try{
      for(const line of passages(text)){
        if(signal.aborted)return;
        const ids=await tokens(line);
        while(ids.length&&!signal.aborted){
          let n=ids.length;
          if(n>230)n=ids.lastIndexOf(vocab[' '],230)>90?ids.lastIndexOf(vocab[' '],230):230;
          idle();
          const pcm=await engine.send({tokens:ids.splice(0,n)});
          if(!pcm?.length)throw Error('empty audio');
          yield pcm;
        }
      }
    }finally{
      if(engine?.failed||phones?.failed){release();report(-1)}
      else idle();
    }
  }
  return {prepare,subscribe,stored,audio,passages,get size(){return Math.ceil(bytes/1e6)},get persistent(){return persistent}};
})();
