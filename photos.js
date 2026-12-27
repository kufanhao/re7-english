// Screenshots are local assets. Only opaque IDs go into cards and localStorage.
const ScenePhotos=(()=>{
  let opening;
  const validId=id=>typeof id==='string'&&/^[a-z0-9-]{5,80}$/i.test(id);
  const validImage=url=>typeof url==='string'&&url.length<5500000&&/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(url);
  function database(){
    if(!opening)opening=new Promise((resolve,reject)=>{
      const r=indexedDB.open('anchor-personal-frames',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('frames');
      r.onerror=r.onblocked=()=>reject(Error('截图存储不可用'));
      r.onsuccess=()=>resolve(r.result);
    }).catch(e=>{opening=null;throw e});
    return opening;
  }
  async function transaction(mode,task){
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('frames',mode);
      const result=task(tx.objectStore('frames'));
      tx.oncomplete=()=>resolve(result?.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||Error('无法读写截图'));
    });
  }
  const get=id=>transaction('readonly',s=>s.get(id));
  async function exportAll(){
    const ids=[...new Set(cards.map(c=>c.photoId).filter(validId))];
    if(!ids.length)return {};
    const images=Object.create(null);
    await transaction('readonly',s=>{
      for(const id of ids){
        const r=s.get(id);
        r.onsuccess=()=>{if(validImage(r.result))images[id]=r.result};
      }
    });
    if(ids.some(id=>!images[id]))throw Error('备份中缺少截图');
    return images;
  }
  async function restore(data,{replace=false}={}){
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('截图格式错误');
    const items=Object.entries(data);
    for(const [id,url] of items)if(!validId(id)||!validImage(url))throw Error('截图格式错误');
    if(!items.length&&!replace)return;
    await transaction('readwrite',s=>{
      if(replace)s.clear();
      for(const [id,url] of items)s.put(url,id);
    });
  }
  async function stage(state){
    if(state.photoBusy)throw Error('截图正在处理，请稍候。');
    if(!state.photoData)return state.photoId;
    const id=newID();
    try{await restore({[id]:state.photoData})}
    catch{throw Error('无法保存截图，请检查浏览器空间，或移除截图后重试。')}
    return id;
  }
  function discard(id){
    if(validId(id)&&!cards.some(c=>c.photoId===id))transaction('readwrite',s=>s.delete(id)).catch(()=>{});
  }
  function imageUrl(img,card){
    if(!validId(card?.photoId))return;
    img.dataset.photo=card.photoId;
    get(card.photoId).then(url=>{
      if(validImage(url)&&img.dataset.photo===card.photoId){
        img.src=url;img.hidden=false;img.alt='我的场景截图';
        img.classList.add('ownFrame');
      }
    }).catch(()=>{});
  }
  // A readable title and passage are the cue for a document. Never substitute
  // an unrelated chapter still when there is no personal screenshot.
  const isDocument=ref=>ref.kind==='file'||!!ref.file;
  function art(game,ref={},word=''){
    if(isDocument(ref))return;
    const rows=sceneArt[game?.id]||[];
    const terms=[word,ref.term].filter(isText).map(tidy);
    const chapter=game?.chapters?.[ref.chapter];
    if(!chapter)return;
    const picks=rows.filter(r=>!r.archive&&r.chapter===ref.chapter);
    const direct=picks.find(r=>terms.includes(tidy(r.term)));
    if(direct)return direct;
    if(ref.text){
      const tokens=' '+OriginalText.words(ref.text).join(' ')+' ';
      return picks.find(r=>tokens.includes(' '+OriginalText.words(r.term).join(' ')+' '));
    }
  }
  function picture(game,ref,word,card,cls='sourceStill',fineOnly=false){
    ref=ref||{};
    const pick=art(game,ref,word);
    const chapter=!isDocument(ref)&&game?.chapters?.[ref.chapter];
    if(!pick&&!validId(card?.photoId)&&(fineOnly||!chapter))return null;
    const img=create('img',undefined,cls);
    img.loading='lazy';img.decoding='async';
    if(pick){
      img.src='./assets/scenes/'+game.id+'/'+pick.file+(game.id==='re7'?'?v=8':'');
      img.alt='场景实机画面';
    }else if(chapter){
      img.src='./assets/chapters/'+game.id+'/'+ref.chapter+'.jpg';img.alt=chapterTitle(chapter)+' · 章节画面';
    }else img.hidden=true;
    imageUrl(img,card);
    return img;
  }
  async function resize(file){
    if(!file||!/^image\/(jpe?g|png|webp|avif|bmp)$/i.test(file.type)||file.size>32000000)throw Error('请选择 32 MB 以内的 JPG、PNG 或 WebP 截图。');
    const temp=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=temp;await img.decode();
      const scale=Math.min(1,1440/img.naturalWidth,1000/img.naturalHeight);
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/jpeg',0.85);
      if(!validImage(url))throw Error();
      return url;
    }catch{throw Error('无法读取图片，请再试一张截图。')}
    finally{URL.revokeObjectURL(temp)}
  }
  const pickers=new Map();
  function picker(host,state){
    const controls=create('div',undefined,'row'),image=create('img',undefined,'pickPreview');
    const input=create('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/avif,image/bmp';input.hidden=true;
    const choose=button('＋ 添加截图',()=>input.click(),'tiny');
    const remove=button('移除',()=>{
      state.photoData=null;state.photoId=null;
      update();status.textContent='保存后将移除这张截图。';
    },'tiny');
    const status=create('small','可粘贴截图，仅存本机');
    function update(){
      remove.hidden=image.hidden=!(state.photoData||state.photoId);
      image.removeAttribute('src');delete image.dataset.photo;
      if(state.photoData)image.src=state.photoData;
      else imageUrl(image,state);
      choose.textContent=image.hidden?'＋ 添加截图':'更换截图';
    }
    async function load(file){
      if(state.photoBusy||!file)return;
      state.photoBusy=choose.disabled=remove.disabled=true;
      status.textContent='正在处理截图…';
      try{
        state.photoData=await resize(file);update();
        status.textContent='随词卡保存在本机';
      }catch(e){status.textContent=e.message}
      finally{state.photoBusy=choose.disabled=remove.disabled=false;input.value=''}
    }
    input.onchange=()=>load(input.files[0]);
    image.alt='我的场景截图';
    controls.append(choose,remove,status);host.replaceChildren(controls,zoomButton(image),input);
    pickers.set(host,load);update();
  }
  document.addEventListener('paste',e=>{
    if(document.getElementById('largeFrame')?.open)return;
    const image=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));
    if(!image)return;
    const dialog=document.querySelector('dialog[open]');
    for(const [host,load]of pickers){
      if((dialog&&!dialog.contains(host))||!host.getClientRects().length)continue;
      e.preventDefault();load(image);return;
    }
  });
  return {exportAll,restore,picture,picker,stage,discard,validImage,validId,art};
})();
window.ScenePhotos=ScenePhotos;
