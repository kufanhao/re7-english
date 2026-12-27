let tipTimer;
function showSaved(text,url){
  const host=$('savedTip');
  host.replaceChildren(create('span',text));
  const onShelf=!$('shelf').hidden&&!$('resume').hidden&&$('resume').hash===url;
  if(url&&!onShelf&&location.hash!==url)host.append(localLink(url,'去回译 →'));
  const close=button('×',()=>host.hidden=true,'tiny');
  close.setAttribute('aria-label','关闭通知');host.append(close);
  host.hidden=false;
  clearTimeout(tipTimer);tipTimer=setTimeout(()=>host.hidden=true,6000);
}
function syncAfterSave(){
  if(!$('shelf').hidden)renderShelf();
  if(!$('queue').hidden)renderQueue();
  if(!$('home').hidden)currentGame=games().find(g=>g.id===currentGame.id);
  else if(!$('practice').hidden)routePractice(true);
  refresh();
}

// Normal JSON imports merge. Replacing the entire browser library is a
// separate, confirmed operation in the history dialog.
async function mergeBackup(backup){
  const legacy=Array.isArray(backup),incoming=legacy?backup:backup.cards;
  if(!Array.isArray(incoming)||!incoming.every(valid))throw Error();
  if(!legacy&&(![2,3].includes(backup.version)||!validStudy(backup.study)))throw Error();
  if(!canSave||!studyWritable||Vault.stale())throw Error('storage');
  await Vault.before('导入前');
  const values=new Map([storage,serialKey,batchKey,seenKey,sessionKey].map(k=>[k,localStorage.getItem(k)]));
  const old={cards,study,lastSerial};
  const staged=Object.create(null);
  const photoIds=new Map();
  const oldIds=new Set(cards.map(c=>c.photoId).filter(Boolean));
  for(const c of incoming){
    if(!c.photoId)continue;
    const id=c.photoId,url=backup.photos?.[id];
    if(!ScenePhotos.validId(id)||!ScenePhotos.validImage(url))throw Error();
    if(!photoIds.has(id))photoIds.set(id,oldIds.has(id)?newID():id);
    c.photoId=photoIds.get(id);
  }
  const before=cards.length;
  let restored=0;
  try{
    if(!legacy)importStudy(backup);
    if(backup.kind==='material')loadBook(true);
    cards=cards.slice();
    const byPlace=c=>JSON.stringify([tidy(c.word),c.place,cardGameId(c)]);
    const seen=new Map(cards.map((c,i)=>[byPlace(c),i]));
    const defaults=new Map(cards.flatMap((c,i)=>c.untouched?[[tidy(c.word),i]]:[]));
    const accepted=[],numberMap=new Map();
    for(const c of incoming){
      const k=byPlace(c),word=tidy(c.word),serial=c.serial;
      let idx=seen.get(k)??(!c.customGame?defaults.get(word):undefined);
      const existing=cards[idx];
      if(!existing){idx=cards.length;seen.set(k,idx);cards.push(c);accepted.push(c)}
      else if(existing.untouched&&!c.untouched){
        seen.delete(byPlace(existing));defaults.delete(word);
        seen.set(k,idx);cards[idx]={...c,serial:existing.serial};accepted.push(c);restored++;
      }
      if(Number.isSafeInteger(serial))numberMap.set(serial,cards[idx]);
    }
    const names=new Set(accepted.map(c=>c.photoId).filter(Boolean));
    for(const [from,to] of photoIds)if(names.has(to))staged[to]=backup.photos[from];
    await ScenePhotos.restore(staged);
    const high=Number(backup.local?.serial);
    if(Number.isSafeInteger(high)&&high>0&&high<1e9)lastSerial=Math.max(lastSerial,high);
    assignSerials();
    if(!legacy){
      // Imported cards may receive new serials when two browsers used the same
      // numbers. Preserve existing rounds and move only the incoming card links.
      for(const [key,r]of Object.entries(backup.study.rounds)){
        const m=key.match(/^([a-z0-9-]+)\/auto-(\d+)$/);
        if(!m)continue;
        const root=numberMap.get(Number(m[2]));
        if(!root)continue;
        const newKey=m[1]+'/auto-'+root.serial;
        if(!study.rounds[newKey])study.rounds[newKey]={...r,members:r.members?.map(id=>numberMap.get(id)?.serial||id)};
      }
      const raw=backup.local?.seen;
      if(raw){
        const imported=JSON.parse(raw);
        if(!Array.isArray(imported)||!imported.every(isText))throw Error();
        const seenWords=JSON.parse(localStorage.getItem(seenKey)||'[]');
        localStorage.setItem(seenKey,JSON.stringify([...new Set([...seenWords,...imported])]));
      }
      if(!saveStudy())throw Error('storage');
    }
    if(!saveLocal())throw Error('storage');
  }catch(error){
    cards=old.cards;study=old.study;lastSerial=old.lastSerial;
    for(const id of Object.keys(staged))ScenePhotos.discard(id);
    for(const [k,v]of values)if(localStorage.getItem(k)!==v){
      if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v);
    }
    applyMaterial();
    throw error;
  }
  resetList();refresh();showView();
  notifyBook('已导入本机，新增 '+(cards.length-before)+' 个词'+(restored?'，恢复 '+restored+' 张词卡':'')+'。');
}
