// Keep all learner data under the original page origin. No answers leave the browser.
const sessionKey='anchor-english-v1';
const localLink=(url,text,cls)=>{const a=create('a',text,cls);a.href=url;return a};
const sceneURL=(game,scene)=>'#game/'+game.id+(scene?'/'+scene.id:'');
const sceneKey=(game,scene)=>game.id+'/'+scene.id;
const pad=n=>String(n).padStart(2,'0');
const safeID=s=>typeof s==='string'&&/^[a-z0-9-]{1,64}$/.test(s);
const isText=s=>typeof s==='string'&&!!s.trim();
const ratingNames=['独立想起','提示后想起','还需练习'];
let study={custom:[],rounds:{}},studyWritable=true;
let currentGame,currentScene,round,moreOpen=false,gameCache;
function invalidateGames(){gameCache=null}

const validScenes=list=>Array.isArray(list)&&list.every(s=>s&&!s.auto&&!s.members&&safeID(s.id)&&[s.title,s.zh,s.en,s.source].every(isText)&&
  Array.isArray(s.targets)&&s.targets.length&&s.targets.every(t=>Array.isArray(t)&&t.length>=2&&t.every(isText)));
function validMaterial(m){
  const lib=m?.library;
  const row=(items,n)=>Array.isArray(items)&&items.length===n&&items.every(v=>typeof v==='string');
  return lib&&validScenes(m.scenes)&&Array.isArray(lib.legacyWords)&&lib.legacyWords.every(isText)&&
    lib.extraIPA&&Object.values(lib.extraIPA).every(isText)&&
    Array.isArray(lib.groups)&&lib.groups.every(g=>Array.isArray(g)&&g.length===4&&g.slice(0,3).every(isText)&&
      Array.isArray(g[3])&&g[3].every(t=>row(t,5)))&&
    Array.isArray(lib.readings)&&lib.readings.every(r=>r&&isText(r.place)&&isText(r.file)&&
      Array.isArray(r.words)&&r.words.every(t=>row(t,3)&&t.every(isText)));
}
function validStudy(x){
  return x&&(x.material===undefined||validMaterial(x.material))&&
    (x.completions===undefined||Journey.validCompletions(x.completions))&&
    Array.isArray(x.custom)&&x.custom.every(g=>g&&safeID(g.id)&&isText(g.title)&&validScenes(g.scenes))&&
    x.rounds&&typeof x.rounds==='object'&&!Array.isArray(x.rounds)&&Object.entries(x.rounds).every(([k,r])=>
      /^[a-z0-9-]+\/[a-z0-9-]+$/.test(k)&&r&&typeof r.text==='string'&&['write','compare','done'].includes(r.phase)&&
      Array.isArray(r.hints)&&r.hints.every(v=>[0,1,2].includes(v))&&Array.isArray(r.ratings)&&
      r.ratings.every(v=>[-1,0,1,2].includes(v))&&(!r.last||Number.isSafeInteger(r.last))&&
      (r.members===undefined||Array.isArray(r.members)&&r.members.every(Number.isSafeInteger)));
}
try{
  const raw=localStorage.getItem(sessionKey);
  if(raw){const saved=JSON.parse(raw);if(!validStudy(saved))throw Error();study=saved}
}catch{studyWritable=false;$('warning').hidden=false}
function saveStudy(){
  if(!studyWritable||window.Vault?.stale())return false;
  try{localStorage.setItem(sessionKey,JSON.stringify(study));window.Vault?.changed();return true}
  catch{$('warning').hidden=false;return false}
}
function exportStudy(){return {version:3,cards,study}}
function importStudy(backup){
  if(![2,3].includes(backup.version)||!validStudy(backup.study)||
    (backup.kind==='material'&&!backup.study.material))throw Error();
  const previous=study;
  study=JSON.parse(JSON.stringify(previous));
  if(backup.study.completions)study.completions={...backup.study.completions,...study.completions};
  if(backup.study.material){
    const incoming=backup.study.material;
    if(!study.material)study.material=incoming;
    else{
      for(const s of incoming.scenes)if(!study.material.scenes.some(old=>old.id===s.id))study.material.scenes.push(s);
      const lib=study.material.library;
      for(const r of incoming.library.readings){
        const local=lib.readings.find(old=>old.place===r.place);
        if(!local)lib.readings.push(r);
        else for(const t of r.words)if(!local.words.some(w=>tidy(w[0])===tidy(t[0])))local.words.push(t);
      }
      for(const g of incoming.library.groups)if(!lib.groups.some(old=>old[2]===g[2]))lib.groups.push(g);
      lib.extraIPA={...incoming.library.extraIPA,...lib.extraIPA};
    }
  }
  for(const incoming of backup.study.custom){
    const local=study.custom.find(g=>g.id===incoming.id);
    if(!local)study.custom.push(incoming);
    else for(const s of incoming.scenes)if(!local.scenes.some(x=>x.id===s.id))local.scenes.push(s);
  }
  // Dynamic scene IDs must be remapped after serial numbers are assigned.
  for(const [key,value] of Object.entries(backup.study.rounds)){
    if(!study.rounds[key]&&!/\/auto-\d+$/.test(key))study.rounds[key]=value;
  }
  applyMaterial();
}
function games(){
  if(gameCache)return gameCache;
  const personal=new Map(study.custom.map(g=>[g.id,g]));
  // Removed catalog entries must not reappear as new custom games after a backup import.
  for(const id of ['uc1','uc2','uc3'])personal.delete(id);
  const builtIn=works.map(game=>{
    const saved=personal.get(game.id);
    personal.delete(game.id);
    const base=game.id==='re7'?study.material?.scenes||[]:[];
    return {...game,chapters:chaptersFor(game),scenes:base.concat(saved?.scenes||[])};
  });
  const result=builtIn.concat([...personal.values()].map(({id,title,scenes})=>({id,title,scenes})));
  const byGame=new Map();
  for(const c of cards){
    const id=cardGameId(c)||'free';
    if(!byGame.has(id))byGame.set(id,[]);
    byGame.get(id).push(c);
  }
  if(byGame.has('free'))result.push({id:'free',title:'自由记录',scenes:[],free:true});
  for(const g of result)Recall.build(g,byGame.get(g.id)||[]);
  return gameCache=result;
}
function workForPlace(place){
  return works.find(g=>place===g.title||place.startsWith(g.title+' · '));
}
function linkedCard(s,word){
  if(s.auto)return s.members.find(c=>tidy(c.word)===tidy(word));
  if(s.customPlace)return cards.find(c=>c.place===s.customPlace&&tidy(c.word)===tidy(word));
  const source=readings.find(r=>r.words.some(t=>tidy(t[0])===tidy(word)))?.place;
  // A removed legacy card must not transfer its grades to a new occurrence.
  if(source)return cards.find(c=>c.place===source&&tidy(c.word)===tidy(word));
  return cards.find(c=>cardGameId(c)==='re7'&&tidy(c.word)===tidy(word));
}
function findPractice(card){
  for(const g of games())for(const s of g.scenes){
    if(s.targets.some(([word])=>tidy(word)===tidy(card.word)&&linkedCard(s,word)===card))return sceneURL(g,s);
  }
}
function available(game,s){
  const r=study.rounds[sceneKey(game,s)];
  const linked=s.targets.map(t=>linkedCard(s,t[0])).filter(Boolean);
  const pending=r&&r.phase!=='done'&&(r.text||r.hints.some(Boolean)||r.phase==='compare');
  const due=linked.length?linked.some(c=>c.due<=day()):!r?.last;
  const label=pending?'继续练习':due?'待回译':r?.last===day()?'今日已练':'已排期';
  return {pending,due,label};
}
function suggested(game){
  const states=game.scenes.map(s=>available(game,s));
  const pending=states.findIndex(o=>o.pending);
  const index=pending>=0?pending:states.findIndex(o=>o.due);
  return game.scenes[Math.max(0,index)];
}
// Browsing and practice are separate destinations. Saving a word never changes
// where a series cover goes.
function renderTile(entry,members){
  const first=members[0],isSeries=!!first.series;
  const tile=localLink(isSeries?archiveURL(first):sceneURL(first),'','tile '+(entry.art?'featured':'personal'));
  const slot=create('div',undefined,'tileSlot');
  slot.append(tile);
  if(entry.art){
    tile.style.setProperty('--hero','url("./assets/'+entry.art+'-hero.jpg")');
    const cover=create('img',undefined,'cover');
    cover.src='./assets/'+entry.art+'-cover.jpg';cover.alt=entry.title+'封面';cover.width=300;cover.height=450;
    slot.append(zoomButton(cover));
  }
  const indexed=members.reduce((n,g)=>n+(scenePrompts[g.id]?.chapters||[]).reduce((c,rows)=>c+rows.length,0),0);
  const info=isSeries?members.length+' 部作品　·　'+indexed+' 段情节':first.scenes.length+' 段情节';
  tile.append(create('span',entry.subtitle||'个人游戏','subtitle'),create('strong',entry.title),create('span',info,'tileInfo'));
  const foot=create('div',undefined,'tileFoot');
  foot.append(create('span',isSeries?'查对白':'练习情节'),create('span','→','tileBtn'));
  tile.append(foot);$('gameTiles').append(slot);
}
function reviewRows(id=''){
  return games().filter(g=>!id||g.id===id).flatMap(g=>g.scenes.map(s=>({g,s,st:available(g,s)})));
}
function readyRows(rows){
  return rows.filter(({st})=>st.pending||st.due).sort((a,b)=>Number(!!b.st.pending)-Number(!!a.st.pending));
}
function updatePracticeLinks(){
  const rows=readyRows(reviewRows());
  const n=rows.length;
  $('dueBadge').hidden=!n;
  $('dueBadge').textContent=n;
  $('dueBadge').setAttribute('aria-label',n+' 段待练');
  $('resume').hidden=!n;
  if(n){
    const {g,s,st}=rows[0];
    $('resume').href=sceneURL(g,s);
    $('resumeTitle').textContent='今日待练 '+n+' 段情节';
    $('resumeCaption').textContent=g.title+' · '+s.title;
    $('resumeAction').textContent=(st.pending?'继续回译':'开始回译')+' →';
  }
  if(!$('home').hidden&&currentGame){
    const g=games().find(g=>g.id===currentGame.id);
    $('practiceLink').hidden=!g?.scenes.length;
    if(g?.scenes.length){
      $('practiceLink').href=sceneURL(g,suggested(g));
      $('practiceLink').textContent='本作回译 · '+g.scenes.length+' 段 →';
    }
  }
}
function renderShelf(){
  const list=games();
  $('gameTiles').replaceChildren();
  for(const series of seriesCatalog)renderTile({art:series.id,...series},list.filter(g=>g.series===series.id));
  for(const g of list)if(!g.series)renderTile(g,[g]);
  updatePracticeLinks();
}
let showAllScenes=false;
function renderQueue(){
  const select=$('queueWork'),chosen=select.value;
  const list=games().filter(g=>g.scenes.length);
  select.replaceChildren(new Option('全部作品',''),...list.map(g=>new Option(g.title,g.id,false,g.id===chosen)));
  select.hidden=list.length<2;
  if(select.hidden)select.value='';
  const all=reviewRows(select.value),ready=readyRows(all);
  $('queueDue').textContent='今日待练 '+ready.length;
  $('queueAll').textContent='全部情节 '+all.length;
  $('queueDue').setAttribute('aria-pressed',String(!showAllScenes));
  $('queueAll').setAttribute('aria-pressed',String(showAllScenes));
  document.querySelector('.queueTools').hidden=!list.length;
  const rows=showAllScenes?all:ready;
  $('queueRows').replaceChildren();
  for(const [i,{g,s,st}] of rows.slice(0,moreOpen?rows.length:10).entries()){
    const row=create('div',undefined,'queueLine');
    const name=create('strong');
    name.append(localLink(sceneURL(g,s),s.title));
    const image=Recall.image(g,s,'queueFrame');
    const status=st.pending?'继续练习':st.due?Recall.dueCount(s)+' 个表达':st.label;
    row.append(image?zoomButton(image):create('span',pad(i+1),'queueNo'),name,
      create('small',g.title+'　/　'+s.source),create('span',status,'qty'),create('span','→','arrow'));
    $('queueRows').append(row);
  }
  if(!rows.length){
    const empty=create('div',undefined,'emptyQueue');
    empty.append(create('h2',all.length?'今天的情节已练完':'从一个词开始'),
      create('p',all.length?'想再练一遍，可以切换到「全部情节」。':'点右上角「记词」，保存后这里就会出现对应的回译练习。','caption'));
    $('queueRows').append(empty);
  }
  $('moreScenes').hidden=rows.length<=10;
  $('moreScenes').textContent=moreOpen?'收起 ↑':'展开其余 '+(rows.length-10)+' 段 ↓';
}
$('addGame').onclick=()=>showComposer(true);
$('queueDue').onclick=()=>{showAllScenes=false;moreOpen=false;renderQueue()};
$('queueAll').onclick=()=>{showAllScenes=true;moreOpen=false;renderQueue()};
$('queueWork').onchange=()=>{moreOpen=false;renderQueue()};
$('moreScenes').onclick=()=>{moreOpen=!moreOpen;renderQueue()};

// The original RE7 material can have a personal chapter index and its own place names.
const re7Index=works.find(g=>g.id==='re7').script;
function chaptersFor(work){
  if(work.id!=='re7'||!groups.length)return work.chapters;
  // Backups may have only a subset of chapters, or a different order.
  return work.chapters.map(ch=>{
    const saved=groups.find(g=>re7Index+g[2]+'/'===ch.url);
    if(!saved)return ch;
    const [label,subtitle,,items]=saved;
    return {...ch,label,subtitle,personal:true,
      rows:items.map(([title,word,note,aliases,ipa])=>[title,word,note,ipa,aliases])};
  });
}
function archiveURL(work,index=''){
  return '#resources/'+work.id+(index===''?'':'/'+index);
}
function sceneHref(chapter,word){
  // A real section ID remains the fallback where the browser ignores text fragments.
  const anchor=chapter.fragment?.startsWith('#ch')?chapter.fragment:'';
  return jump(chapter.url,word).replace('#:~:',anchor?anchor+':~:':'#:~:');
}
function chapterPlace(game,chapter){
  if(!chapter)return game.title;
  return chapter.personal?chapter.label:game.title+' · '+chapter.label;
}
function selectedChapter(){
  return currentGame.chapters?.[$('chapter').value];
}
function refreshLinks(){
  const chapter=selectedChapter();
  const {id,series,script,video,excerpt,full,files}=currentGame;
  const scriptLink=$('scriptLink');
  scriptLink.href=chapter?chapter.url+(chapter.fragment||''):script;
  let label=series==='resident'?'分章英文稿':excerpt?'官方对白节选':'英文剧本';
  if(chapter&&(chapter.fragment||chapter.url!==script))label='本章'+chapter.source;
  scriptLink.textContent=label+' ↗';
  $('videoLink').hidden=!video;
  if(video){
    $('videoLink').href='https://www.youtube.com/watch?v='+video+(chapter?'&t='+chapter.seconds+'s':'');
    $('videoLink').textContent=chapter?'本章视频 ↗':'流程视频 ↗';
  }
  $('ending').hidden=id!=='re7';
  $('all').hidden=!full;$('filesLink').hidden=!files;
  if(full)$('all').href=full;
  if(files)$('filesLink').href=files;
  $('scriptNote').hidden=!excerpt;
  $('scriptNote').textContent=excerpt?'记词时匹配游戏英文字幕，章节按场景推定。第 4、6 章另有官方访谈节选，其余章节提供攻略和实机视频。':'';
  $('sourceScope').textContent=currentGame.title+' · '+(chapter?chapterTitle(chapter):'全部章节');
}
function renderSeries(game,index,page){
  const members=games().filter(g=>g.series===game.series);
  const path=g=>page==='#resources'?archiveURL(g):page+'/'+g.id;
  $('chooseWork').replaceChildren(...members.map(g=>new Option(g.title,path(g),false,g.id===game.id)));
  $('chooseWork').parentElement.hidden=members.length<2;
  $('workTitle').textContent=game.title;
  $('workEnglish').textContent=game.subtitle||'本机学习记录';
  $('workCover').hidden=!game.art;
  if(game.art){
    $('workCover').src='./assets/'+game.art+'-cover.jpg';
    $('workCover').alt=game.title+'封面';
  }
  $('seriesPanel').style.setProperty('--hero',game.art?'url("./assets/'+game.art+'-hero.jpg")':'none');
  $('chapter').replaceChildren(new Option('全部章节',''),...(game.chapters||[]).map((ch,i)=>new Option(chapterTitle(ch),String(i))));
  if(game.chapters?.[index])$('chapter').value=String(index);
  if(game.series)refreshLinks();
  $('scenesTab').hidden=!game.series;
  for(const [id,route,section] of [['scenesTab','#resources','suggestions'],['timelineTab','#timeline','timeline'],['reportTab','#report','report']]){
    const link=$(id),active=route===page;
    link.href=route+'/'+game.id;
    if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    $(section).hidden=!active;
  }
}
function chapterTitle(ch){
  return ch.place?ch.label+' · '+ch.place:ch.label;
}
function still(game,i,cls='chapterShot'){
  const image=create('img',undefined,cls);
  image.loading='lazy';image.decoding='async';
  const source=game.chapters[i];
  image.src='./assets/chapters/'+game.id+'/'+i+'.jpg';
  image.alt=chapterTitle(source)+' · 实机画面';
  image.width=160;image.height=90;
  return image;
}
function renderScenes(){
  if($('home').hidden)return;
  const query=$('search').value.trim(),q=tidy(query);
  const selected=selectedChapter();
  const list=$('chapters');
  list.replaceChildren();
  const lookup=$('lookup');
  const url=selected?.url||currentGame.full||currentGame.script;
  $('clear').hidden=!query;
  lookup.hidden=!/[a-z]/i.test(query);
  $('lookupWord').textContent='查找「'+query+'」的原句并记词 →';
  $('lookupWord').hidden=!/[a-z]/i.test(query);
  lookup.href=jump(url,query);
  lookup.textContent='在英文资料中查找「'+query+'」 ↗';
  let matches=0;
  currentGame.chapters.forEach((ch,i)=>{
    if(selected&&selected!==ch)return;
    const rows=ch.rows.filter(r=>{
      const words=tidy([ch.label,ch.place,ch.subtitle,...r].join(' ')).replace(/第 (\d+) 章/g,'第$1章');
      return q.replace(/第 *(\d+) *章/g,'第$1章').split(' ').every(token=>words.includes(token));
    });
    if(!rows.length)return;
    matches+=rows.length;
    const details=create('details',undefined,'chapter'),head=create('summary');
    const title=create('strong',chapterTitle(ch).replace(/^(?:\d\d |(?:第 \d+ 章|DLC|序章|尾声) · )/,''));
    if(ch.subtitle)title.append(create('small',ch.subtitle));
    details.open=!!q||!!selected||i===0;
    const numbered=ch.label.match(/^(?:第 )?(\d+)(?: 章| )/);
    const badge=numbered?pad(numbered[1]):ch.label.startsWith('序章')?'序':
      ch.label==='尾声'?'终':ch.label.startsWith('DLC')?'DLC':
      ch.personal&&i>=7?'D'+(i-6):pad(i+1);
    const shot=zoomButton(still(currentGame,i));
    shot.classList.add('chapterArt');
    shot.append(create('span',badge,'num'));
    head.append(shot,title,create('small',rows.length+' 处','rowCount'));
    details.append(head);
    for(const [scene,key,note,ipa] of rows){
      const row=create('div',undefined,'scene'),desc=create('div'),p=create('p');
      p.append(create('span',key,'key'),speaker(key),ipaTag(ipaFor(key,ipa)),create('br'),document.createTextNode(note));
      desc.append(create('strong',scene,'sceneTitle'),p);
      const image=ScenePhotos.picture(currentGame,{chapter:i},key,null,'cueFrame',true);
      if(image)row.append(zoomButton(image,'放大场景画面 · '+scene));
      const add=button('记词',()=>openEditor(null,currentGame,String(i),key,{note,ipa:ipaFor(key,ipa),scene}),'tiny');
      add.setAttribute('aria-label','记词 '+key);
      row.append(desc,add);
      details.append(row);
    }
    list.append(details);
  });
  $('matchCount').textContent=matches+' 处';
  if(!matches)list.append(create('p',/[a-z]/i.test(query)?'推荐场景里没有这个词，仍可查找原句。':selected?'本章没有匹配的场景，试试选择「全部章节」。':'未找到匹配场景，可以换个关键词。','muted'));
}
$('search').oninput=renderScenes;
$('clear').onclick=()=>{$('search').value='';renderScenes();$('search').focus()};
$('searchForm').onsubmit=e=>{
  e.preventDefault();
  if(!$('lookupWord').hidden)$('lookupWord').click();
  else renderScenes();
};
$('chooseWork').onchange=e=>location.hash=e.target.value;
$('chapter').onchange=()=>{
  refreshLinks();
  history.replaceState(null,'',archiveURL(currentGame,$('chapter').value));
  renderScenes();
};
$('lookupWord').onclick=()=>openEditor(null,currentGame,$('chapter').value,$('search').value.trim());
function routePractice(visible){
  const [page,gid,sid]=location.hash.split('/');
  const isIndex=page==='#resources'||page==='#home';
  const journal=page==='#timeline'||page==='#report';
  const library=games();
  const game=visible&&(page==='#game'||isIndex||journal)&&library.find(g=>g.id===(gid||'re7'));
  const browsing=!!game&&(journal||!!game.series&&isIndex);
  const queue=visible&&page==='#review';
  $('home').hidden=!browsing;
  $('shelf').hidden=!visible||!!game||queue;
  $('queue').hidden=!queue;
  $('practice').hidden=!game||browsing;
  const section=viewBook()?'#vocabulary':queue||game&&!browsing?'#review':'#games';
  for(const a of document.querySelectorAll('.topnav a')){
    const active=a.hash===section;
    a.classList.toggle('selected',active);
    if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  for(const id of ['composer','resources','largeFrame'])if($(id).open)$(id).close();
  $('savedTip').hidden=true;
  if(!visible)return;
  if(queue){
    document.title='情节回译 · 锚点英语';
    renderQueue();return;
  }
  if(!game){
    document.title='游戏库 · 锚点英语';renderShelf();return;
  }
  const sameGame=game.id===currentGame?.id;
  currentGame=game;
  if(browsing){
    const tab=isIndex?'场景对白':page==='#timeline'?'游戏时间轴':'学习报告';
    document.title=game.title+' · '+tab+' · 锚点英语';
    if(!sameGame)$('search').value='';
    renderSeries(game,sid,isIndex?'#resources':page);
    if(isIndex)renderScenes();
    else Journey.render(game,page,sid);
    updatePracticeLinks();return;
  }
  currentScene=game.scenes.find(s=>s.id===sid)||suggested(game);
  const path=sceneURL(game,currentScene);
  if(location.hash!==path)history.replaceState(null,'',path);
  $('gameName').textContent=game.title;
  $('logLink').href='#timeline/'+game.id+(Number.isInteger(currentScene?.chapter)?'/'+currentScene.chapter:'');
  $('archiveLink').hidden=!game.series;
  $('archiveLink').href=archiveURL(game,currentScene?.chapter??'');
  $('emptyGame').hidden=!!currentScene;
  document.querySelector('.practiceGrid').hidden=!currentScene;
  if(!currentScene){document.title=game.title+' · 锚点英语';return}
  currentScene=Recall.exercise(game,currentScene);
  document.title=currentScene.title+' · '+game.title+' · 锚点英语';
  const id=sceneKey(game,currentScene);
  round=Recall.roundFor(currentScene,study.rounds[id]);
  displayRound();
}
function freshRound(last=0){
  return {text:'',last,phase:'write',...(currentScene.auto?{members:currentScene.members.map(c=>c.serial)}:{}),hints:currentScene.targets.map(()=>0),ratings:currentScene.targets.map(()=>-1)};
}
function keepRound(){
  $('pastRound').hidden=true;
  const key=sceneKey(currentGame,currentScene),prior=study.rounds[key];
  if(prior?.phase==='done'&&prior!==round&&!Journey.preserveGrades(currentGame))return false;
  study.rounds[key]=round;
  return saveStudy();
}
function sceneMenu(){
  const scenes=currentGame.scenes,idx=scenes.findIndex(s=>s.id===currentScene.id);
  $('sceneCount').textContent=(idx+1)+' / '+scenes.length;
  $('sceneList').replaceChildren();$('chooseScene').replaceChildren();
  scenes.forEach((s,i)=>{
    const state=available(currentGame,s);
    const a=localLink(sceneURL(currentGame,s),'','menuItem');
    if(i===idx)a.setAttribute('aria-current','page');
    a.append(create('span',pad(i+1)),create('strong',s.title),create('small',state.label));
    $('sceneList').append(a);
    $('chooseScene').add(new Option(pad(i+1)+'　'+s.title+' · '+state.label,a.hash,false,i===idx));
  });
  $('previousScene').disabled=!idx;
  $('previousScene').onclick=()=>location.hash=sceneURL(currentGame,scenes[idx-1]);
  $('nextScene').textContent=idx===scenes.length-1?'回到回译列表 →':'下一段 →';
  $('nextScene').onclick=()=>location.hash=scenes[idx+1]?sceneURL(currentGame,scenes[idx+1]):'#review';
}
$('chooseScene').onchange=e=>location.hash=e.target.value;
$('translation').oninput=e=>{
  round.text=e.target.value;
  $('draftStatus').textContent=keepRound()?'草稿已保存在本机':'保存失败';
};
function displayRound(){
  const writing=round.phase==='write',done=round.phase==='done';
  sceneMenu();
  $('origin').textContent=currentScene.source;
  $('storyTitle').textContent=currentScene.title;
  $('chinese').textContent=currentScene.zh;
  PracticeTools.guide(currentGame,currentScene,writing);
  $('translation').value=round.text;
  $('translation').readOnly=!writing;
  $('translation').placeholder=writing?'用自己的话写下来，或者先口述，再展开对照。':'本次为口述练习';
  $('translationLabel').textContent=writing?'你的英文回译':'你的原回答';
  $('beforeHint').hidden=writing||!isText(round.original)||round.original===round.text;
  $('beforeText').textContent=writing?'':round.original||'';
  const prior=study.rounds[sceneKey(currentGame,currentScene)];
  $('pastRound').hidden=!writing||prior?.phase!=='done'||(currentScene.auto&&prior?.members?.join(',')!==round.members.join(','));
  $('draftStatus').textContent=writing?(round.text?'已恢复草稿':'可输入，也可口述'):'';
  $('tryTools').hidden=!writing;$('hintBlock').hidden=true;
  $('comparison').hidden=writing;$('gradeActions').hidden=done;$('done').hidden=!done;
  if(writing){
    $('reference').replaceChildren();$('refTools').replaceChildren();$('sourceNotes').replaceChildren();$('wordChecks').replaceChildren();
    renderHints();
  }else showComparison();
}
$('pastRound').onclick=()=>{
  round=study.rounds[sceneKey(currentGame,currentScene)];
  displayRound();
};
function renderHints(){
  const area=$('hintBlock');
  area.replaceChildren();
  const partial=round.hints.findIndex(n=>n===1);
  const index=partial>=0?partial:round.hints.findIndex(n=>n===0);
  $('hintBtn').disabled=index<0;
  $('hintBtn').textContent=index<0?'已用完提示':partial>=0?'再看首字母':round.hints.some(Boolean)?'下一处提示':'提示';
  round.hints.forEach((level,i)=>{
    if(!level)return;
    const [word,clue]=currentScene.targets[i];
    const letters=word.split(/\s+/).map(w=>w[0]+'…').join(' ');
    area.append(create('p','提示 '+(i+1)+'　'+clue+(level===2?'　'+letters:'')));
  });
  area.hidden=!area.childElementCount;
}
$('hintBtn').onclick=()=>{
  let i=round.hints.indexOf(1);if(i<0)i=round.hints.indexOf(0);
  if(i<0)return;
  if(!round.hints.some(Boolean))round.original=round.text;
  round.hints[i]++;keepRound();renderHints();
};
$('compare').onclick=()=>{
  round.phase='compare';keepRound();displayRound();
  $('comparison').scrollIntoView({block:'start'});
};
function targetPattern([word,,...variants]){
  const pattern=[word,...variants].map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+').replace(/[’']/g,"['’]")).join('|');
  return new RegExp('(?<![a-z])(?:'+pattern+')(?![a-z])','gi');
}
function showReference(){
  const {en,targets}=currentScene;
  const text=$('reference');text.replaceChildren();
  const hits=targets.flatMap(t=>Array.from(en.matchAll(targetPattern(t)))).sort((a,b)=>a.index-b.index);
  let pos=0;
  for(const hit of hits){
    if(hit.index<pos)continue;
    text.append(en.slice(pos,hit.index),create('mark',hit[0]));pos=hit.index+hit[0].length;
  }
  text.append(en.slice(pos));
  const audio=speaker(PracticeTools.speechParts(currentScene));audio.title='听参考译文';audio.setAttribute('aria-label',audio.title);
  $('refTools').replaceChildren(audio);
  PracticeTools.reference(currentGame,currentScene);
  if(currentScene.auto)return;
  const file=readings.find(r=>r.words.some(([w])=>w===targets[0][0]))?.file;
  const ch=currentGame.chapters?.[currentScene.chapter];
  if(file&&currentGame.id==='re7'&&!currentScene.customPlace)$('refTools').append(link('https://www.evilresource.com/resident-evil-7/files/'+file,'查看游戏原文 ↗'));
  else if(currentGame.script)$('refTools').append(link(ch?ch.url+(ch.fragment||''):currentGame.script,'查看英文资料 ↗'));
}
function showComparison(){
  showReference();
  const done=round.phase==='done';
  $('wordChecks').replaceChildren();
  currentScene.targets.forEach((target,i)=>{
    const [word,clue]=target,card=linkedCard(currentScene,word);
    const original=readings.flatMap(r=>r.words).find(t=>t[0]===word);
    const line=create('div',undefined,'checkLine');
    const top=create('div',undefined,'row');
    top.append(create('strong',word),speaker(word),ipaTag(ipaFor(word,card?.ipa)));
    const found=targetPattern(target).test(round.text);
    const before=isText(round.original)&&targetPattern(target).test(round.original);
    const result=!round.text.trim()?'口述自评':before?'提示前已写出':found?'写出了这个表达':'未匹配到这个表达';
    top.append(create('small',result+(round.hints[i]&&!before?' · 看过提示':'')));
    line.append(top,create('p',card?.note||original?.[2]||clue));
    const choices=create('div',undefined,'row choices');
    if(done){
      choices.append(create('b',ratingNames[round.ratings[i]]));
      if(card)choices.append(create('small','下次复习　'+dateLabel(card.due)));
      if(card&&ContextPractice.available(card))choices.append(button('换个情景练',()=>ContextPractice.open(card),'tiny changeContext'));
    }else{
      choices.setAttribute('role','group');choices.setAttribute('aria-label',word+' 回忆情况');
      ratingNames.forEach((label,n)=>{
        const option=button(label,()=>{
          round.ratings[i]=n;
          for(const [k,btn] of Array.from(choices.children).entries())btn.setAttribute('aria-pressed',String(k===n));
          keepRound();gradeStatus();
        },'tiny');
        option.setAttribute('aria-pressed',String(round.ratings[i]===n));
        choices.append(option);
      });
    }
    line.append(choices);$('wordChecks').append(line);
  });
  if(done){
    const retry=button('重新回译',()=>{round=freshRound(round.last);keepRound();displayRound();window.scrollTo(0,0)});
    const message=studyWritable?'本段已完成　·　'+dateLabel(round.last):'本次记录仅在当前页面有效';
    $('done').replaceChildren(create('strong',message),retry);
  }else gradeStatus();
}
function gradeStatus(){
  const left=round.ratings.filter(n=>n<0).length;
  $('finish').disabled=left>0;
  $('gradeNote').textContent=left?'还有 '+left+' 个表达未自评':'只更新今天到期的词，提前练习不改变原排期。';
}
$('finish').onclick=()=>{
  if(round.phase!=='compare'||round.ratings.some(n=>n<0))return;
  const now=day();
  const previous=new Map();
  currentScene.targets.forEach(([word],i)=>{
    const c=linkedCard(currentScene,word);
    if(!c)return;
    previous.set(c,{...c});
    delete c.untouched;
    c.lastRecall={day:now,rating:round.ratings[i]};
    if(c.due>now)return;
    if(round.ratings[i]===0){c.due=now+intervals[c.level];c.level=Math.min(c.level+1,intervals.length-1)}
    else{c.due=now+1;if(round.ratings[i]===2)c.level=0}
  });
  const restore=()=>{
    for(const [card,snapshot] of previous){
      delete card.lastRecall;
      Object.assign(card,snapshot);
    }
  };
  if(previous.size&&!saveLocal()){
    restore();
    $('gradeNote').textContent='进度未保存。请检查浏览器存储空间或其他标签页的更改，再试一次。';
    return;
  }
  const last=round.last;
  round.phase='done';round.last=now;
  if(!keepRound()){
    restore();
    if(previous.size)saveLocal();
    round.phase='compare';round.last=last;
    $('gradeNote').textContent='进度未保存。请先导出备份，检查浏览器的可用空间。';
    return;
  }
  updatePracticeLinks();displayRound();$('done').scrollIntoView({block:'nearest'});
};

// Additional games and scenes stay private. A single entry creates a usable first exercise.
const newID=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
let addingGame=false;
function composerGame(){
  return games().find(g=>g.id===$('sceneGame').value);
}
function composerChapters(){
  const chapters=composerGame()?.chapters||[];
  $('sceneChapterLabel').hidden=!chapters.length;
  $('sceneChapter').replaceChildren(new Option('不指定章节',''),...chapters.map((ch,i)=>new Option(chapterTitle(ch),i)));
}
$('sceneGame').onchange=composerChapters;
function showComposer(addGame){
  addingGame=addGame;$('addForm').reset();
  $('newTitle').hidden=!addGame;$('gameTitle').required=addGame;
  $('sceneScope').hidden=addGame;
  if(!addGame){
    const chosen=$('queueWork').value||currentGame?.id;
    $('sceneGame').replaceChildren(...games().filter(g=>!g.free).map(g=>new Option(g.title,g.id,false,g.id===chosen)));
    composerChapters();
  }
  $('dialogTitle').textContent=addGame?'添加游戏和第一段情节':'自建回译情节';
  $('addError').textContent='';$('composer').showModal();
}
$('addScene').onclick=()=>showComposer(false);
$('closeAdd').onclick=()=>$('composer').close();
$('addForm').onsubmit=e=>{
  e.preventDefault();
  const value=id=>$(id).value.trim();
  const warn=s=>{$('addError').textContent=s};
  const work=composerGame();
  const title=addingGame?value('gameTitle'):work.title;
  if(!title||!value('customTitle')||!value('customZh')||!value('customEn'))return warn('请补全标题和中英文情节。');
  if(addingGame&&games().concat(seriesCatalog).some(g=>tidy(g.title)===tidy(title)))return warn('已有同名游戏，请在「情节回译」中选择「自建情节」。');
  const chapter=!addingGame&&work.chapters?.[$('sceneChapter').value];
  const place=[title,chapter?.label,value('customTitle')].filter(Boolean).join(' · ');
  if(!addingGame&&work.scenes.some(s=>s.customPlace===place||(!s.customPlace&&tidy(s.title)===tidy(value('customTitle')))))return warn('请换一个不同的情节标题。');
  const targets=[];
  for(const line of value('customWords').split(/\r?\n/).filter(isText)){
    const pair=line.trim().match(/^(.+?)\s+([\u3400-\u9fff].*)$/);
    if(!pair||!/[a-z]/i.test(pair[1])||pair[1].length>150)return warn('目标词每行一组，英文和中文之间留一个空格，例如 take cover 寻找掩护。');
    const t=[pair[1].trim(),pair[2].trim()];
    if(!targetPattern(t).test(value('customEn')))return warn('请检查译文中的词形　'+t[0]);
    if(!targets.some(([word])=>tidy(t[0])===tidy(word)))targets.push(t);
  }
  if(!targets.length)return warn('至少添加一个目标词。');
  const gid=addingGame?newID():work.id;
  const s={id:newID(),title:value('customTitle'),source:chapter?.label||'个人情节',zh:value('customZh'),en:value('customEn'),targets,customPlace:place};
  if(chapter)s.chapter=Number($('sceneChapter').value);
  let g=study.custom.find(game=>game.id===gid);
  if(!g){g={id:gid,title,scenes:[]};study.custom.push(g)}
  g.scenes.push(s);
  if(!saveStudy()){
    g.scenes.pop();if(!g.scenes.length)study.custom=study.custom.filter(game=>game!==g);
    return warn('无法保存，请检查本地存储空间。');
  }
  for(const [word,note] of targets){
    const card={word,note,level:0,due:day(),place:s.customPlace,customGame:gid};
    cards.push(card);
    if(!addingGame)attachTarget(card,work,$('sceneChapter').value);
  }
  invalidateGames();persist();$('composer').close();location.hash=sceneURL(g,s);
};
