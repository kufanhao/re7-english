// Exact word forms use US recordings. A dialogue remains a complete utterance,
// even when it happens to consist of one word. No text goes to a speech API.
const Voice=(()=>{
  const remoteFlag='anchor-remote-audio',synth=window.speechSynthesis;
  const localOnly=$('localVoices'),prepare=$('prepareVoice'),status=$('voiceStatus');
  const hint=$('speechHint');
  const sounds=new Map(),maxSamples=24000*90;
  let context,current,timer,total=0,packLoading=false;
  try{localOnly.checked=localStorage.getItem(remoteFlag)==='off'}catch{}
  localOnly.onchange=()=>{
    stop();
    try{localStorage.setItem(remoteFlag,localOnly.checked?'off':'on')}catch{}
  };
  function key(term){
    return term.normalize('NFKC').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-')
      .toLowerCase().trim().replace(/\s+/g,' ');
  }
  function sources(text,kind){
    const id=key(text);
    const out=[];
    if(kind==='word'){
      const record=typeof americanRecordings!=='undefined'&&Object.hasOwn(americanRecordings,id)&&americanRecordings[id];
      if(record){
        const local=record[0].startsWith('./voices/recordings/');
        if(local||(!localOnly.checked&&record[0].startsWith('https://upload.wikimedia.org/wikipedia/commons/'))){
          out.push({label:'真人美音',path:record[0],file:record[1],local});
        }
      }
      if(typeof quickKokoro!=='undefined'&&Object.hasOwn(quickKokoro,id)){
        out.push({label:'Kokoro',path:quickKokoro[id],local:true});
      }
    }
    out.push({label:'Kokoro',model:true},{label:'本机备用语音'});
    return out;
  }
  function chooseVoice(){
    const list=(synth?.getVoices()||[]).filter(v=>v.localService&&/^en[-_]US\b/i.test(v.lang));
    return list.find(v=>/Samantha/i.test(v.name))||
      list.find(v=>/Ava\b|Allison|Alex\b|Zira|David|Aria|Jenny|Google US English/i.test(v.name))||
      list.find(v=>v.default)||list[0];
  }
  function dismiss(){
    clearTimeout(timer);
    if(hint.hidePopover&&hint.matches(':popover-open'))hint.hidePopover();
    hint.hidden=true;
  }
  function message(text,ms=5000,file){
    clearTimeout(timer);
    hint.textContent=text;
    if(file){
      const a=document.createElement('a');
      a.href='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file);
      a.textContent='录音来源 ↗';a.target='_blank';a.rel='noreferrer';hint.append(' · ',a);
    }
    hint.hidden=false;
    if(hint.showPopover&&!hint.matches(':popover-open')){
      try{hint.showPopover()}catch{}
    }
    if(ms)timer=setTimeout(dismiss,ms);
  }
  function active(job){
    return current===job&&!job.ctrl.signal.aborted&&job.btn.isConnected;
  }
  function stop(){
    if(!current)return;
    const job=current;current=null;
    job.ctrl.abort();
    clearTimeout(job.slow);
    job.btn.classList.remove('playing','voiceLoading');
    job.btn.removeAttribute('aria-busy');
    job.btn.title=job.title;
    job.end?.();
    dismiss();
  }
  function started(job,source){
    if(!active(job))return;
    clearTimeout(job.slow);
    job.btn.classList.remove('voiceLoading');
    job.btn.removeAttribute('aria-busy');
    job.btn.classList.add('playing');
    job.btn.title=source.label+' · 再点一次停止';
    job.btn.dataset.voice=source.label;
    message(source.label,source.file?2600:1450,source.file);
  }
  function audioContext(){
    try{
      if(!context||context.state==='closed')context=new (window.AudioContext||window.webkitAudioContext)();
      if(context.state!=='running')context.resume().catch(()=>{});
      return context;
    }catch{return null}
  }
  function remember(id,buffers){
    const size=buffers.reduce((n,b)=>n+b.length,0);
    if(!buffers.length||size>maxSamples||sounds.has(id))return;
    sounds.set(id,{buffers,size});total+=size;
    while(total>maxSamples){
      const first=sounds.keys().next().value;
      total-=sounds.get(first).size;sounds.delete(first);
    }
  }
  // Community recordings vary in volume. Use a fixed gain per clip so that
  // pauses stay quiet and quieter speakers are easier to hear without clipping.
  function volume(buffer){
    let sum=0,peak=0,count=0;
    for(let c=0;c<buffer.numberOfChannels;c++){
      const samples=buffer.getChannelData(c);
      for(let i=0;i<samples.length;i++){
        const v=Math.abs(samples[i]);
        if(v<.006)continue;
        peak=Math.max(peak,v);sum+=v*v;count++;
      }
    }
    return count?Math.min(4,.98/peak,Math.max(.6,.105/Math.sqrt(sum/count))):1;
  }
  function playBuffer(job,source,buffer){
    const ctx=job.ctx;
    return new Promise((resolve,reject)=>{
      if(!active(job))return resolve();
      if(ctx.state!=='running')return reject(Error('audio context is suspended'));
      const node=ctx.createBufferSource();
      node.buffer=buffer;
      const gain=ctx.createGain();
      gain.gain.value=volume(buffer);
      node.connect(gain);gain.connect(ctx.destination);
      const finish=()=>{node.disconnect();gain.disconnect();job.end=null;resolve()};
      node.onended=finish;
      job.end=()=>{node.onended=null;node.stop();finish()};
      node.start();
      if(!job.hasAudio)started(job,source);
      job.hasAudio=true;
    });
  }
  function playFile(job,source){
    return new Promise((resolve,reject)=>{
      const audio=new Audio();
      const timeout=setTimeout(()=>finish(true),source.local?9000:4200);
      function finish(failed=false){
        clearTimeout(timeout);
        audio.onerror=audio.onended=audio.onplaying=null;
        audio.pause();audio.removeAttribute('src');
        job.end=null;
        if(failed)reject(Error('recording unavailable'));else resolve();
      }
      job.end=()=>finish();
      audio.onerror=()=>finish(true);
      audio.onended=()=>finish();
      audio.onplaying=()=>{clearTimeout(timeout);job.hasAudio=true;started(job,source)};
      if(!source.local)audio.crossOrigin='anonymous';
      audio.src=source.path;
      audio.play().catch(()=>{if(audio.onerror)finish(true)});
    });
  }
  async function recording(job,source){
    // Browsers restrict fetch() for file://. Native media can still play a
    // checked-in MP3 there. HTTPS playback uses the unlocked Web Audio context.
    if(!job.ctx||location.protocol==='file:')return playFile(job,source);
    let cached=sounds.get(source.path);
    if(!cached){
      const controller=new AbortController(),abort=()=>controller.abort();
      job.ctrl.signal.addEventListener('abort',abort,{once:true});
      const timeout=setTimeout(abort,source.local?9000:4200);
      try{
        const res=await fetch(source.path,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if(!res.ok)throw Error('recording unavailable');
        const audio=await job.ctx.decodeAudioData(await res.arrayBuffer());
        if(!audio.length)throw Error('empty recording');
        remember(source.path,[audio]);
        return await playBuffer(job,source,audio);
      }finally{
        clearTimeout(timeout);job.ctrl.signal.removeEventListener('abort',abort);
      }
    }
    await playBuffer(job,source,cached.buffers[0]);
  }
  function system(job,text,source){
    return new Promise((resolve,reject)=>{
      const choice=chooseVoice();
      if(!choice||!window.SpeechSynthesisUtterance)return reject(Error('no US voice'));
      const say=new SpeechSynthesisUtterance(text);
      say.voice=choice;say.lang='en-US';say.rate=.9;
      const timer=setTimeout(()=>finish(true),Math.max(12000,text.length*450));
      function finish(failed=false){
        clearTimeout(timer);say.onerror=say.onend=null;job.end=null;
        if(failed)reject(Error('speech unavailable'));else resolve();
      }
      say.onend=()=>finish();say.onerror=()=>finish(true);
      job.end=()=>{finish();synth.cancel()};
      started(job,source);
      if(synth.paused)synth.resume();
      synth.speak(say);
    });
  }
  async function generate(job,text,source){
    if(!job.ctx||typeof Heart==='undefined')throw Error('no local inference');
    const id='kokoro:'+text,stored=sounds.get(id);
    if(stored){
      for(const buffer of stored.buffers)await playBuffer(job,source,buffer);
      return;
    }
    let ready=false;
    const show=n=>{
      if(!active(job)||n<0||job.hasAudio)return;
      ready=n===100;
      message(ready?'正在合成美式发音…':'正在准备 Kokoro · '+n+'%　首次约 '+Heart.size+' MB，点喇叭可停止',0);
    };
    const unsubscribe=Heart.subscribe(show);
    let playing,failed;
    const buffers=[];
    try{
      // Start listening as soon as the first passage is ready. Synthesize
      // one passage ahead and retain only a small in-memory replay cache.
      for await(const pcm of Heart.audio(text,job.ctrl.signal)){
        if(!active(job))return;
        const buffer=job.ctx.createBuffer(1,pcm.length,24000);
        buffer.copyToChannel(pcm,0);
        if(buffers.length<12)buffers.push(buffer);
        await playing;if(failed)throw failed;
        if(!active(job))return;
        playing=playBuffer(job,source,buffer).catch(e=>{failed=e});
      }
      await playing;if(failed)throw failed;
      if(!buffers.length)throw Error('no synthesized audio');
      if(active(job)&&buffers.length<12)remember(id,buffers);
    }finally{unsubscribe();if(failed||job.hasAudio)job.end?.()}
  }
  async function single(job,text,kind){
    for(const source of sources(text,kind)){
      if(!active(job))return;
      job.hasAudio=false;
      try{
        if(source.path)await recording(job,source);
        else if(source.model)await generate(job,text,source);
        else await system(job,text,source);
        return;
      }catch(e){
        if(!active(job))return;
        // Do not repeat the beginning of a partially played sentence.
        if(job.hasAudio)throw e;
      }
    }
    if(active(job))throw Error('no audio');
  }
  async function play(input,btn,kind='word'){
    const repeat=current?.btn===btn;
    stop();
    const parts=Array.isArray(input)?input:[{text:input,kind}];
    if(repeat||!parts.some(p=>p.text?.trim()))return;
    dismiss();
    const job={btn,ctrl:new AbortController(),title:btn.title,ctx:audioContext()};
    current=job;
    btn.classList.add('voiceLoading');btn.setAttribute('aria-busy','true');
    delete btn.dataset.voice;
    job.slow=setTimeout(()=>{
      if(active(job)&&hint.hidden)message('正在准备发音…　再点一次可停止',0);
    },400);
    try{
      for(const part of parts){
        if(!active(job))return;
        if(part.text?.trim())await single(job,part.text.trim(),part.kind);
      }
    }catch{
      if(active(job))message('未能播放。请检查网络或设备的美式语音，再试一次。');
    }finally{
      if(current===job){
        if(!btn.isConnected)dismiss();
        clearTimeout(job.slow);current=null;
        btn.classList.remove('voiceLoading','playing');btn.removeAttribute('aria-busy');btn.title=job.title;
      }
    }
  }
  function speaker(input,kind='word'){
    const btn=button('',event=>{event.stopPropagation();play(input,btn,kind)},'listen');
    const first=Array.isArray(input)?input[0]:{text:input,kind};
    const text=first?.text||'',source=sources(text,first?.kind)[0];
    btn.title='听美式发音 · '+source.label+' · '+text;
    btn.setAttribute('aria-label',btn.title);
    btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15.5 8.7a5 5 0 0 1 0 6.6"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
    return btn;
  }
  if(typeof Heart!=='undefined'){
    const packLabel=()=>location.protocol==='file:'?'准备本地语音':'提前下载 · 约 '+Heart.size+' MB';
    prepare.textContent=packLabel();
    Heart.subscribe(n=>{
      packLoading=n>=0&&n<100;
      prepare.disabled=packLoading||n===100;
      prepare.textContent=n===100?'已就绪':packLoading?'准备中 '+n+'%':packLabel();
      status.textContent=n===-2?'已暂停，下次会从已保存的部分继续。':n<0?'暂时无法加载，稍后可重试。':n===100?
        (Heart.persistent?'已保存到本机，清除网站数据后需重新准备。':'本次可用，浏览器未保留完整缓存。'):
        '首次准备需要一点时间，可以关闭设置继续学习。';
    });
    $('settingsBtn').addEventListener('click',async()=>{
      if(!prepare.disabled&&await Heart.stored()&&!prepare.disabled){
        prepare.disabled=true;prepare.textContent='已保存到本机';
        status.textContent='可直接朗读，清除网站数据后需重新准备。';
      }
    });
    prepare.onclick=()=>Heart.prepare().catch(()=>{});
  }else prepare.hidden=true;
  try{synth?.getVoices()}catch{}
  window.addEventListener('pagehide',stop);
  window.addEventListener('hashchange',stop);
  document.addEventListener('close',e=>{if(current&&e.target.contains(current.btn))stop()},true);
  return {play,stop,speaker,sources,message};
})();
const speaker=Voice.speaker,stopSpeech=Voice.stop,pronounce=Voice.play,speechHint=Voice.message;
