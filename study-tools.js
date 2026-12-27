// No text is sent to a translation service. Prefer the browser's local engine
// for full lines if installed. Guided Chinese recall works without a model.
const PracticeTools=(()=>{
  const options={sourceLanguage:'en',targetLanguage:'zh'};
  let engine,loading,version=0;
  const viewer=$('largeFrame');
  $('scenePicture').onclick=()=>{
    const img=$('scenePicture').querySelector('img');
    if(!img?.src)return;
    const full=viewer.querySelector('img');full.src=img.src;full.alt=img.alt;
    viewer.showModal();
  };
  viewer.onclick=()=>viewer.close();
  viewer.onclose=()=>viewer.querySelector('img').removeAttribute('src');
  $('hearLine').onclick=()=>pronounce(currentScene.en,$('hearLine'));
  function matchKey(word){
    return tidy(Lexicon.lookup(word).lemma||word).replace(/[- ]+/g,' ');
  }
  function connectionList(c){
    const key=matchKey(c.word);
    return cards.filter(x=>x!==c&&cardGameId(x)&&cardGameId(x)!==cardGameId(c)&&matchKey(x.word)===key);
  }
  function connections(c,host){
    const gameId=cardGameId(c);
    if(!gameId)return;
    const box=create('section',undefined,'connections');
    const existing=connectionList(c);
    const seen=new Set([gameId]);
    const head=create('div',undefined,'row between');
    const caption=create('small','已收录的场景');
    head.append(create('strong','跨游戏联想'),caption);box.append(head);
    const gamesById=new Map(games().map(g=>[g.id,g]));
    const own=existing.filter(x=>gamesById.has(cardGameId(x)));
    for(const x of own){
      const id=cardGameId(x),game=gamesById.get(id);
      seen.add(id);
      const row=create('div',undefined,'relatedFrame');
      const ref=Recall.refFor(x,game);
      const img=ScenePhotos.picture(game,ref,x.word,x);
      if(img)row.append(img);
      const body=create('div');
      const title=create('strong',game.title+' · '+serialLabel(x));
      const quote=create('p',x.origin?.text||x.note);
      body.append(title,create('small',x.word+'　'+(x.sceneName||x.place)),quote);
      const actions=create('div',undefined,'row');
      actions.append(button('打开这张词卡',()=>{
        resetList();$('filterWords').value='#'+x.serial;renderList();
        const btn=$('saved').querySelector('.wordtext');btn?.click();btn?.focus();
      },'tiny'));
      const practice=findPractice(x);if(practice)actions.append(localLink(practice,'回译 →'));
      body.append(actions);row.append(body);box.append(row);
    }
    const elsewhere=works.filter(g=>!seen.has(g.id)).map(g=>{
      const ref=Concordance.candidates(g,'',c.word).find(r=>!r.unverified);
      return ref&&{g,ref};
    }).filter(Boolean);
    if(!own.length&&!elsewhere.length)return;
    caption.textContent=own.length?'另有 '+(seen.size-1)+' 部已学作品':'其他作品里的用法';
    if(elsewhere.length){
      const picks=create('details',undefined,'alsoFound');
      picks.append(create('summary','在另外 '+elsewhere.length+' 部作品找到线索'));
      picks.ontoggle=()=>{
        if(!picks.open||picks.childElementCount>1)return;
        for(const {g,ref} of elsewhere){
          const item=create('div',undefined,'row between');
          const info=create('div');info.append(create('strong',g.title),create('small',chapterTitle(g.chapters[ref.chapter])));
          const open=button('看出处',async()=>{
            open.disabled=true;
            try{
              const actual=ref.kind==='line'||ref.readable?(await readMatch(g,ref,c.word)).lines[0]:null;
              renderSource(item,g,actual||ref);
              item.append(localLink(archiveURL(g,ref.chapter),'打开本章 →'),
                button('也记在这部作品',()=>openEditor(null,g,String(ref.chapter),c.word),'tiny'));
              open.remove();
            }finally{open.disabled=false}
          },'tiny');
          item.append(info,open);picks.append(item);
        }
      };
      box.append(picks);
    }
    host.append(box);
  }
  function guide(game,scene,writing){
    const token=++version;
    const bar=$('translationMode');
    bar.replaceChildren();bar.hidden=true;
    $('scenePicture').replaceChildren();
    const img=Recall.image(game,scene,'storyFrame');
    if(img)$('scenePicture').append(img);
    $('hearLine').textContent=scene.auto&&!scene.parts.some(p=>p.original)?'听目标词朗读':'听英文朗读';
    if(!scene.auto)return;
    const hasLines=scene.parts.some(p=>p.original);
    bar.hidden=false;
    const sources=[...new Set(scene.parts.map(p=>p.promptSource))].join('、');
    const caption=sources+' · '+(hasLines?'试着回译整句，也可以只写目标表达。':'写出目标表达，再展开核对出处。');
    const msg=create('small',caption);
    bar.append(msg);
    const tool=globalThis.Translator;
    if(!writing||!tool||!scene.parts.some((p,i)=>p.original&&!isText(scene.members[i].promptZh)))return;
    async function translate(){
      try{
        if(!engine){
          if(!loading)loading=tool.create({...options,monitor:m=>m.addEventListener('downloadprogress',e=>{
            if(token===version)msg.textContent='下载本机翻译包 '+Math.round(e.loaded*100)+'%';
          })});
          engine=await loading;
        }
        const lines=[];
        for(const [i,part] of scene.parts.entries()){
          if(token!==version)return;
          const c=scene.members[i];
          const result=c.promptZh||(!part.original?'':await engine.translate(part.en));
          lines.push(result&&/[\u3400-\u9fff]/.test(result)?result:part.prompt+'（'+part.meaning+'）');
        }
        if(token!==version||round.text.trim())return;
        const chinese=Recall.safeZh([...new Set(lines)].join('\n'),scene.targets);
        const original=scene.zh;
        $('chinese').textContent=chinese;
        let full=true;
        const translated='本机翻译 · 可对照原句校正';
        msg.textContent=translated;
        const toggle=button('看情节提示',()=>{
          full=!full;
          $('chinese').textContent=full?chinese:original;
          msg.textContent=full?translated:caption;
          toggle.textContent=full?'看情节提示':'看整句翻译';
        },'tiny');
        bar.replaceChildren(msg,toggle);
      }catch{
        loading=null;
        if(token===version)msg.textContent='本机翻译暂不可用，仍可按照中文情境回译。';
      }
    }
    Promise.resolve().then(()=>tool.availability(options)).then(state=>{
      if(token!==version)return;
      if(engine||state==='available')translate();
      else if(state==='downloadable'||state==='downloading'){
        const activate=button('启用本机整句翻译',()=>{activate.remove();translate()},'tiny');
        activate.title='首次使用可能需要下载浏览器语言包，不会上传台词。';
        bar.append(activate);
      }
    }).catch(()=>{});
  }
  function reference(game,scene){
    $('sourceNotes').replaceChildren();
    $('refTitle').textContent='参考译文';
    $('refCaption').textContent='根据游戏内容改写。标记只检查目标词和常见词形，同义表达也可以成立。';
    if(!scene.auto)return;
    const n=scene.parts.filter(p=>p.original).length;
    $('refTitle').textContent=n===scene.parts.length?'原句对照':n?'原句与目标表达':'目标表达';
    $('refCaption').textContent=n===scene.parts.length?'高亮的是这一幕里的目标表达。不同说法也可以成立。':'部分资料只有定位线索，单独列出的词是目标表达。可在词卡补充完整原句。';
    const seen=new Set();
    scene.refs.forEach((ref,i)=>{
      if(!ref)return;
      const url=Concordance.href(game,ref);
      const label=documentTitles[game.id]?.[ref.file]||ref.who||'查看出处';
      const source=ref.file||url;
      if(url&&!seen.has(source)){
        $('sourceNotes').append(link(url,label+' ↗'));seen.add(source);
      }
      if(!isText(ref.text)&&ref.kind!=='cue'&&(ref.kind==='line'||ref.readable)){
        const card=scene.members[i];
        const reload=button('读取第 '+(i+1)+' 处原句',async()=>{
          reload.disabled=true;
          const hit=(await readMatch(game,ref,card.word)).lines[0];
          reload.disabled=false;
          if(!hit){reload.textContent='暂无原文，再试一次';return}
          if(card.origin!==ref||!cards.includes(card))return;
          card.origin=hit;saveLocal();
          if(currentScene!==scene)return;
          scene.refs[i]=hit;
          scene.parts[i]=Recall.partFor(game,card,hit);
          scene.en=[...new Set(scene.parts.map(p=>p.en))].join('\n');
          showReference();
        },'tiny');
        $('sourceNotes').append(reload);
      }
    });
    if(Number.isInteger(scene.chapter)&&game.video){
      $('sourceNotes').append(link('https://www.youtube.com/watch?v='+game.video+'&t='+game.chapters[scene.chapter].seconds+'s','听本章实机对白 ↗'));
    }
  }
  return {guide,reference,connections,matchKey};
})();
