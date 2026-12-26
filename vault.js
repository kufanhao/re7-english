// Snapshots are separate from the live stores. Keep images once across versions.
// The study payload uses the same format as a portable JSON export.
window.Vault=(()=>{
  const limit=20;
  const stores=['history','payloads','pictures'];
  let dbPromise,dialog,status,list,pending,started=0,initialized=false,restoring=false,foreign=false;
  let queue=Promise.resolve();
  const stamp=n=>new Date(n).toLocaleString('zh-CN',{month:'numeric',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const serialize=job=>{
    const work=queue.then(job);
    queue=work.catch(()=>{});
    return work;
  };
  function report(text,error=false){
    for(const el of document.querySelectorAll('[data-vault-status]')){
      el.textContent=text;
      el.classList.toggle('vaultWarn',error);
    }
  }
  function available(){
    if(foreign)throw Error('其他标签页更改了资料，请刷新页面后重试。');
    if(!canSave||!studyWritable)throw Error('当前资料无法安全读写，请先导出本机资料。');
  }
  function message(error){
    if(error?.name==='QuotaExceededError')return '本机空间不足，请先导出资料，再清理旧备份。';
    if(error?.name==='Error'&&/[\u4e00-\u9fff]/.test(error.message))return error.message;
    return '备份历史暂不可用，请导出 JSON 文件保管。';
  }

  function database(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('anchor-local-history',1);
      req.onupgradeneeded=()=>stores.forEach(name=>req.result.createObjectStore(name));
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>{db.close();dbPromise=null};
        resolve(db);
      };
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(Error('请关闭其他打开游戏库的标签页后重试。'));
    }).catch(e=>{dbPromise=null;throw e});
    return dbPromise;
  }
  function request(req){
    return new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function transaction(mode,job){
    const db=await database();
    const tx=db.transaction(stores,mode);
    const complete=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error||Error());
    });
    const result=job(...stores.map(k=>tx.objectStore(k)));
    try{return (await Promise.all([result,complete]))[0]}
    catch(error){try{tx.abort()}catch{}throw error}
  }
  function metadata(){
    return {serial:localStorage.getItem(serialKey),seen:localStorage.getItem(seenKey),batch:localStorage.getItem(batchKey)};
  }
  // Freeze the word list before waiting for asynchronous image reads.
  async function current(){
    let local={};
    try{local=metadata()}catch{}
    const data=JSON.parse(JSON.stringify({...exportStudy(),local}));
    const ids=new Set(data.cards.map(c=>c.photoId).filter(Boolean));
    const photos={};
    if(ids.size){
      const all=await ScenePhotos.exportAll();
      for(const id of ids){
        if(!Object.hasOwn(all,id)||typeof all[id]!=='string')throw Error('部分截图未读到，请稍后重试。');
        Object.defineProperty(photos,id,{value:all[id],enumerable:true});
      }
    }
    return {data,photos};
  }
  async function pictureKeys(photos){
    // In secure contexts identify the actual bytes, even when an imported
    // photo has reused an ID. In other contexts compare the values in storage.
    return Promise.all(Object.entries(photos).map(async([id,url])=>{
      if(!globalThis.crypto?.subtle)return [id,null];
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));
      return [id,Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')];
    }));
  }
  function nonempty({cards,study}){
    return !!(cards.length||study.material||study.custom.length||Object.keys(study.rounds).length);
  }
  function discard(versions,removed,history,payloads,pictures){
    const kept=new Set(versions.flatMap(v=>v.images.map(pair=>pair[1])));
    for(const old of removed){
      history.delete(old.id);payloads.delete(old.id);
      for(const [,key]of old.images)if(!kept.has(key))pictures.delete(key);
    }
  }
  async function saveSnapshot(label,mode='manual',capture){
    available();
    const {data,photos}=capture||await current();
    if(!nonempty(data)&&mode!=='restore'){
      report('添加学习资料后会自动备份。');
      return;
    }
    if(!data.cards.every(valid)||!validStudy(data.study))throw Error('资料格式异常，已保留之前的备份。');
    const body=JSON.stringify(data),images=await pictureKeys(photos);
    const saved=await transaction('readwrite',async(history,payloads,pictures)=>{
      const versions=await request(history.getAll()),last=versions.at(-1),now=Date.now();
      const id=Math.max(now,(last?.id||0)+1);
      const existing=new Set(await request(pictures.getAllKeys()));
      for(let n=0;n<images.length;n++){
        const [photoId,hash]=images[n];
        let key=hash;
        if(!key){
          const previous=last?.images.find(pair=>pair[0]===photoId)?.[1];
          key=previous&&await request(pictures.get(previous))===photos[photoId]?previous:'image-'+id+'-'+n;
          images[n][1]=key;
        }
        if(!existing.has(key)){pictures.put(photos[photoId],key);existing.add(key)}
      }
      const previous=last&&await request(payloads.get(last.id));
      const samePhotos=last&&JSON.stringify(images)===JSON.stringify(last.images);
      const identical=previous===body&&samePhotos;
      if(identical&&(mode==='init'||mode==='auto'))return last;
      const rounds=Object.values(data.study.rounds).filter(r=>r.phase==='done'||r.last).length;
      const auto=mode==='auto';
      // A new card, a new image or a completed review is always a new point.
      // Draft keystrokes in a five-minute interval share one point.
      const merge=auto&&last?.auto&&samePhotos&&now-last.start<300000&&rounds===last.rounds&&
        previous&&JSON.stringify(data.cards)===JSON.stringify(JSON.parse(previous).cards);
      const item={id,time:now,start:merge?last.start:now,label,auto,rounds,images,
        count:data.cards.length,sample:data.cards.slice(0,5).map(c=>c.word)};
      const removed=merge||identical&&last.auto?[versions.pop()]:[];
      versions.push(item);
      removed.push(...versions.splice(0,Math.max(0,versions.length-limit)));
      history.put(item,id);payloads.put(body,id);
      discard(versions,removed,history,payloads,pictures);
      return item;
    });
    report('最近备份　'+stamp(saved.time));
    return saved;
  }
  async function readVersion(id){
    return transaction('readonly',async(history,payloads,pictures)=>{
      const item=await request(history.get(id));
      if(!item)throw Error('这份备份已失效，请重新打开备份历史。');
      const data=JSON.parse(await request(payloads.get(id)));
      if(!data?.cards?.every(valid)||!validStudy(data.study))throw Error('这份备份不完整，当前资料没有更改。');
      const pairs=await Promise.all(item.images.map(async([key,value])=>{
        const image=await request(pictures.get(value));
        if(typeof image!=='string')throw Error('备份中的截图未完整读取，当前资料没有更改。');
        return [key,image];
      }));
      return {data,photos:Object.fromEntries(pairs)};
    });
  }
  function download({data,photos},time=Date.now()){
    const url=URL.createObjectURL(new Blob([JSON.stringify({...data,photos},null,2)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='Anchor-English-'+new Date(time).toISOString().slice(0,19).replace(/[T:]/g,'-')+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  async function exportCurrent(){
    try{download(await current());return true}
    catch(e){
      const text='导出失败。'+message(e);
      report(text,true);
      if(typeof notifyBook==='function')notifyBook(text);
      return false;
    }
  }

  function liveValues(data){
    return new Map([[storage,JSON.stringify(data.cards)],[sessionKey,JSON.stringify(data.study)],
      [serialKey,data.local.serial],[seenKey,data.local.seen],[batchKey,data.local.batch]]);
  }
  // Release space before growing other keys, including during rollback.
  function writeValues(values){
    const cost=([key,v])=>(v?.length||0)-(localStorage.getItem(key)?.length||0);
    const ordered=[...values].sort((a,b)=>cost(a)-cost(b));
    for(const [key,value] of ordered){
      if(value==null)localStorage.removeItem(key);
      else localStorage.setItem(key,value);
    }
  }
  async function restore(item){
    const target=await readVersion(item.id);
    if(!confirm('恢复 '+stamp(item.time)+' 的版本？\n这会替换当前词卡、截图、回译和进度。替换前会自动备份当前版本。'))return;
    available();cancelPending();restoring=true;
    try{
      const previous=await current();
      const oldValues=new Map([...liveValues(previous.data).keys()].map(key=>[key,localStorage.getItem(key)]));
      await saveSnapshot('恢复前','restore',previous);
      const switchPhotos=Object.keys(previous.photos).length||Object.keys(target.photos).length;
      let writing=false;
      try{
        if(switchPhotos)await ScenePhotos.restore(target.photos,{replace:true});
        available();
        if([...oldValues].some(([k,v])=>localStorage.getItem(k)!==v))throw Error('资料刚有变化，请重试。');
        writing=true;writeValues(liveValues(target.data));
      }catch(error){
        try{
          if(writing)writeValues(oldValues);
          if(switchPhotos)await ScenePhotos.restore(previous.photos,{replace:true});
        }catch{throw Error('还原中断，请从「恢复前」备份导出完整资料。')}
        throw error;
      }
      status.textContent='已恢复，正在重新打开。';
      location.reload();
    }catch(error){restoring=false;throw error}
  }

  // Status is available outside the dialog too, including when IndexedDB
  // cannot be opened and the normal JSON export is the only option.
  function cancelPending(){clearTimeout(pending);pending=null;started=0}
  function record(label,mode){
    cancelPending();
    return serialize(async()=>{
      try{await saveSnapshot(label,mode);return true}
      catch(e){report(message(e),true);return false}
    });
  }
  function before(label){return record(label,'before')}
  function flush(){if(pending&&!restoring)return record('自动备份','auto')}
  function changed(){
    if(!initialized||restoring||foreign)return;
    if(!started)started=Date.now();
    clearTimeout(pending);
    pending=setTimeout(flush,Math.max(0,Math.min(1200,started+8000-Date.now())));
    report('正在等待自动备份…');
  }
  function init(){
    if(initialized)return;
    initialized=true;
    for(const trigger of document.querySelectorAll('[data-vault-open]'))trigger.addEventListener('click',open);
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
    window.addEventListener('storage',event=>{
      if(event.key===null||[storage,sessionKey].includes(event.key)){
        foreign=true;cancelPending();
        report('其他标签页修改了资料，请刷新后继续。',true);
      }
    });
    return record('打开时备份','init');
  }

  function controls(disabled){
    for(const btn of dialog.querySelectorAll('button'))btn.disabled=disabled;
    dialog.setAttribute('aria-busy',String(disabled));
  }
  function run(action){
    controls(true);status.textContent='';
    serialize(action).catch(e=>{status.textContent=message(e)}).finally(()=>{if(!restoring)controls(false)});
  }
  async function render(){
    const versions=await transaction('readonly',history=>request(history.getAll()));
    list.replaceChildren();
    if(!versions.length){
      list.append(create('p','暂时没有备份。添加词卡或保存回译后，这里会自动出现新版本。','vaultEmpty'));
      return;
    }
    for(const item of versions.reverse()){
      const box=create('details'),summary=create('summary'),title=create('div');
      title.append(create('strong',stamp(item.time)),create('small',item.label));
      summary.append(title,create('span',item.count+' 词'));
      const links=create('div',undefined,'row');
      links.append(
        button('恢复此版本',()=>run(()=>restore(item)),'tiny primary'),
        button('导出文件',()=>run(async()=>{
          download(await readVersion(item.id),item.time);
          status.textContent='已生成备份文件，请在下载列表中查看。';
        }),'tiny'),
        button('删除',()=>run(async()=>{
          if(!confirm('删除 '+stamp(item.time)+' 的历史备份？当前学习资料不会改变。'))return;
          const latest=await transaction('readwrite',async(history,payloads,pictures)=>{
            const versions=await request(history.getAll()),kept=versions.filter(v=>v.id!==item.id);
            discard(kept,versions.filter(v=>v.id===item.id),history,payloads,pictures);
            return kept.at(-1);
          });
          report(latest?'最近备份　'+stamp(latest.time):'已清空历史。下次修改后会自动备份。');
          await render();status.textContent='已删除这份备份。';
        }),'tiny danger')
      );
      box.append(summary,create('p',item.rounds+' 段已练习　·　'+item.images.length+' 张截图'));
      if(item.sample.length)box.append(create('p',item.sample.join('　·　')+(item.count>item.sample.length?' …':''),'vaultExamples'));
      box.append(links);list.append(box);
    }
  }
  function open(){
    if(!dialog){
      dialog=create('dialog');dialog.id='vaultDialog';dialog.setAttribute('aria-labelledby','vaultTitle');
      const heading=create('div',undefined,'row between'),title=create('h2','备份历史');title.id='vaultTitle';
      const close=button('×',()=>dialog.close(),'tiny');close.setAttribute('aria-label','关闭备份历史');
      heading.append(title,close);
      const actions=create('div',undefined,'row');
      actions.append(
        button('立即备份',()=>run(async()=>{
          cancelPending();
          const saved=await saveSnapshot('手动备份');
          await render();
          status.textContent=saved?'已在本机备份。':'还没有可备份的资料。';
        }),'tiny primary'),
        button('导出当前资料',()=>run(async()=>{
          download(await current());
          status.textContent='已生成备份文件，请在下载列表中查看。';
        }),'tiny')
      );
      status=create('p');status.setAttribute('role','status');
      list=create('div',undefined,'vaultList');
      dialog.append(heading,create('p','最近 '+limit+' 份备份保存在这个浏览器中，包含截图和进度。清除网站数据会同时清除备份，请定期导出文件。'),actions,status,list);
      dialog.oncancel=e=>{if(dialog.getAttribute('aria-busy')==='true')e.preventDefault()};
      document.body.append(dialog);
    }
    dialog.showModal();dialog.scrollTop=0;
    flush();run(render);
  }
  return {init,changed,before,exportCurrent,open,stale:()=>foreign};
})();
