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
let currentGame,currentScene,round,moreOpen=false;

const validScenes=list=>Array.isArray(list)&&list.every(s=>s&&safeID(s.id)&&[s.title,s.zh,s.en,s.source].every(isText)&&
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
    Array.isArray(x.custom)&&x.custom.every(g=>g&&safeID(g.id)&&isText(g.title)&&validScenes(g.scenes))&&
    x.rounds&&typeof x.rounds==='object'&&!Array.isArray(x.rounds)&&Object.entries(x.rounds).every(([k,r])=>
      /^[a-z0-9-]+\/[a-z0-9-]+$/.test(k)&&r&&typeof r.text==='string'&&['write','compare','done'].includes(r.phase)&&
      Array.isArray(r.hints)&&r.hints.every(v=>[0,1,2].includes(v))&&Array.isArray(r.ratings)&&
      r.ratings.every(v=>[-1,0,1,2].includes(v))&&(!r.last||Number.isSafeInteger(r.last)));
}
try{
  const raw=localStorage.getItem(sessionKey);
  if(raw){const saved=JSON.parse(raw);if(!validStudy(saved))throw Error();study=saved}
}catch{studyWritable=false;$('warning').hidden=false}
function saveStudy(){
  if(!studyWritable)return false;
  try{localStorage.setItem(sessionKey,JSON.stringify(study));return true}
  catch{$('warning').hidden=false;return false}
}
function exportStudy(){return {version:3,cards,study}}
function importStudy(backup){
  if(![2,3].includes(backup.version)||!validStudy(backup.study)||
    (backup.kind==='material'&&!backup.study.material))throw Error();
  const previous=study;
  study=JSON.parse(JSON.stringify(previous));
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
  for(const [key,value] of Object.entries(backup.study.rounds))if(!study.rounds[key])study.rounds[key]=value;
  if(!saveStudy()){study=previous;throw Error('storage')}
  applyMaterial();
}
function games(){
  const re7={id:'re7',title:'生化危机 7',subtitle:'RESIDENT EVIL 7',art:'re7'};
  const personal=new Map(study.custom.map(g=>[g.id,g]));
  const builtIn=[re7,...works].map(game=>{
    const saved=personal.get(game.id);
    personal.delete(game.id);
    const base=game.id==='re7'?study.material?.scenes||[]:[];
    return {...game,scenes:base.concat(saved?.scenes||[])};
  });
  return builtIn.concat([...personal.values()].map(({id,title,scenes})=>({id,title,scenes})));
}
function workForPlace(place){
  return works.find(g=>place===g.title||place.startsWith(g.title+' · '));
}
function linkedCard(s,word){
  if(s.customPlace)return cards.find(c=>c.place===s.customPlace&&tidy(c.word)===tidy(word));
  const source=readings.find(r=>r.words.some(t=>tidy(t[0])===tidy(word)))?.place;
  return cards.find(c=>c.place===source&&tidy(c.word)===tidy(word))||
    cards.find(c=>!c.customGame&&tidy(c.word)===tidy(word));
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
function renderTile(entry,members,queue){
  const scenes=members.flatMap(g=>g.scenes.map((s,i)=>({g,s,i,st:available(g,s)})));
  for(const item of scenes)if(item.st.pending||item.st.due)queue.push(item);
  const count=scenes.filter(({g,s})=>study.rounds[sceneKey(g,s)]?.last).length;
  const pending=scenes.find(({st})=>st.pending);
  const next=pending||scenes.find(({st})=>st.due)||scenes[0];
  const tile=localLink(sceneURL(next?.g||members[0]),'','tile '+(entry.art?'featured':'personal'));
  if(entry.art){
    tile.style.setProperty('--hero','url("./assets/'+entry.art+'-hero.jpg")');
    const cover=create('img',undefined,'cover');
    cover.src='./assets/'+entry.art+'-cover.jpg';cover.alt='';cover.width=300;cover.height=450;
    tile.append(cover);
  }
  const isSeries=members.length>1,number=$('gameTiles').childElementCount+1;
  const total=new Set(scenes.flatMap(({s})=>s.targets.map(t=>tidy(t[0])))).size;
  const info=isSeries?members.length+' 部作品　·　'+scenes.length+' 段情节':
    scenes.length?scenes.length+' 段情节　·　'+total+' 个目标词':'还没有回译情节';
  tile.append(create('span',(isSeries?'SERIES':'GAME')+'  /  '+pad(number),'tileNo'),
    create('strong',entry.title),create('span',entry.subtitle||'个人游戏','subtitle'),create('span',info,'tileInfo'));
  const foot=create('div',undefined,'tileFoot');
  const action=!scenes.length?(isSeries?'选择作品':'进入游戏'):count||pending?'继续回译':'开始回译';
  foot.append(create('span',action+'  →','tileBtn'));
  if(scenes.length)foot.append(create('span','已练 '+count+' / '+scenes.length+' 段'));
  tile.append(foot);$('gameTiles').append(tile);
}
function renderShelf(){
  const libraryGames=games(),queue=[];
  $('wordTotal').textContent=cards.length;
  $('gameTiles').replaceChildren();
  const [re7,...others]=libraryGames;
  renderTile(re7,[re7],queue);
  for(const series of seriesCatalog){
    renderTile({...series,art:series.id},others.filter(g=>g.series===series.id),queue);
  }
  for(const g of others)if(!g.series)renderTile(g,[g],queue);
  queue.sort((a,b)=>Number(!!b.st.pending)-Number(!!a.st.pending));
  $('queueCount').textContent=queue.length;
  $('resume').hidden=!queue.length;
  $('resume').onclick=()=>location.hash=sceneURL(queue[0].g,queue[0].s);
  $('queueRows').replaceChildren();
  for(const {g,s,i,st} of queue.slice(0,moreOpen?queue.length:4)){
    const a=localLink(sceneURL(g,s),'','queueLine');
    a.append(create('span',pad(i+1),'queueNo'),create('strong',s.title),create('small',g.title+'　/　'+s.source),
      create('span',st.pending?'继续练习':s.targets.length+' 个表达','qty'),create('span','→','arrow'));
    $('queueRows').append(a);
  }
  if(!queue.length)$('queueRows').append(create('p',libraryGames.some(g=>g.scenes.length)?
    '今天的情节已练完。仍可点开游戏，自选任意一段重练。':'进入游戏添加一段情节，或导入已有资料。待练习的情节会出现在这里。','caption'));
  $('moreScenes').hidden=queue.length<=4;
  $('moreScenes').textContent=moreOpen?'收起 ↑':'展开其余 '+(queue.length-4)+' 段 ↓';
}
$('addGame').onclick=()=>showComposer(true);
$('moreScenes').onclick=()=>{moreOpen=!moreOpen;renderShelf()};

function selectedChapter(){
  return currentGame.chapters?.[$('chapter').value];
}
function refreshLinks(){
  const chapter=selectedChapter();
  const {script,video,excerpt}=currentGame;
  $('scriptLink').href=script+(chapter?.fragment||'');
  $('scriptLink').textContent=excerpt?'官方对白节选 ↗':chapter?.fragment?'本章英文稿 ↗':'英文剧本 ↗';
  $('videoLink').href='https://www.youtube.com/watch?v='+video+(chapter?'&t='+chapter.seconds+'s':'');
  $('videoLink').textContent=chapter?'本章视频 ↗':'流程视频 ↗';
  $('scriptNote').textContent=excerpt?'官方访谈含游戏对白节选。选好章节后，可跳到视频核对原句。':
    '英文稿为玩家整理，可能有遗漏。用 ⌘ F 或 Ctrl F 搜关键词，选好章节可跳到对应视频。';
}
function renderSeries(game,scene){
  $('seriesPanel').hidden=!game.series;
  if(!game.series)return;
  const members=games().filter(g=>g.series===game.series);
  $('chooseWork').replaceChildren(...members.map(g=>new Option(g.title+' · '+g.scenes.length+' 段',sceneURL(g),false,g.id===game.id)));
  $('workTitle').textContent=game.title;
  $('workEnglish').textContent=game.subtitle;
  $('workCover').src='./assets/'+game.art+'-cover.jpg';
  $('seriesPanel').classList.toggle('trilogy',game.art==='trilogy');
  $('seriesPanel').style.setProperty('--hero','url("./assets/'+game.art+'-hero.jpg")');
  $('chapter').replaceChildren(new Option('选择章节',''),...game.chapters.map((ch,i)=>new Option(ch.label,String(i))));
  if(game.chapters[scene?.chapter])$('chapter').value=String(scene.chapter);
  refreshLinks();
}
$('chooseWork').onchange=e=>location.hash=e.target.value;
$('chapter').onchange=refreshLinks;
$('gameWord').onclick=()=>{
  const chapter=selectedChapter();
  const place=currentGame.title+(chapter?' · '+chapter.label:'');
  addPlaces([place]);
  openEditor(null);
  $('place').value=place;
};
function routePractice(visible){
  const [,gid,sid]=location.hash.split('/');
  const game=visible&&location.hash.startsWith('#game/')&&games().find(g=>g.id===gid);
  $('shelf').hidden=!visible||!!game;$('practice').hidden=!game;
  const section=viewBook()?'#vocabulary':game||!visible?'#game':'#games';
  for(const a of document.querySelectorAll('.topnav a')){
    const selected=a.hash.split('/')[0]===section;
    a.classList.toggle('selected',selected);
    if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  if($('composer').open)$('composer').close();
  if(!visible)return;
  if(!game){
    document.title='游戏库 · 锚点英语';renderShelf();return;
  }
  currentGame=game;
  currentScene=game.scenes.find(s=>s.id===sid)||suggested(game);
  const path=sceneURL(game,currentScene);
  if(location.hash!==path)history.replaceState(null,'',path);
  $('studyLink').href=path;
  $('archiveLink').hidden=game.id!=='re7';
  $('gameName').textContent=seriesCatalog.find(item=>item.id===game.series)?.title||game.title;
  renderSeries(game,currentScene);
  $('emptyGame').hidden=!!currentScene;
  document.querySelector('.practiceGrid').hidden=$('addScene').hidden=!currentScene;
  if(!currentScene){document.title=game.title+' · 锚点英语';return}
  document.title=currentScene.title+' · '+game.title+' · 锚点英语';
  const id=sceneKey(game,currentScene);
  round=study.rounds[id]||freshRound();
  // Never display yesterday's answers when starting another translation.
  if(round.phase==='done')round=freshRound(round.last);
  displayRound();
}
function freshRound(last=0){
  return {text:'',last,phase:'write',hints:currentScene.targets.map(()=>0),ratings:currentScene.targets.map(()=>-1)};
}
function keepRound(){
  $('pastRound').hidden=true;
  study.rounds[sceneKey(currentGame,currentScene)]=round;
  return saveStudy();
}
function sceneMenu(){
  const scenes=currentGame.scenes,idx=scenes.indexOf(currentScene);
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
  $('nextScene').textContent=idx===scenes.length-1?'返回游戏库 →':'下一段 →';
  $('nextScene').onclick=()=>location.hash=scenes[idx+1]?sceneURL(currentGame,scenes[idx+1]):'#games';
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
  $('translation').value=round.text;
  $('translation').readOnly=!writing;
  $('translation').placeholder=writing?'用自己的话写下来，或者先口述，再展开对照。':'本次为口述练习';
  $('translationLabel').textContent=writing?'你的英文回译':'你的原回答';
  $('beforeHint').hidden=writing||!isText(round.original)||round.original===round.text;
  $('beforeText').textContent=writing?'':round.original||'';
  $('pastRound').hidden=!writing||study.rounds[sceneKey(currentGame,currentScene)]?.phase!=='done';
  $('draftStatus').textContent=writing?(round.text?'已恢复草稿':'可输入，也可口述'):'';
  $('tryTools').hidden=!writing;$('hintBlock').hidden=true;
  $('comparison').hidden=writing;$('gradeActions').hidden=done;$('done').hidden=!done;
  if(writing)renderHints();else showComparison();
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
  $('hintBtn').textContent=index<0?'已用完提示':partial>=0?'再看首字母':round.hints.some(Boolean)?'下一处提示':'给我一点提示';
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
  const audio=speaker(en);audio.title='听参考译文';audio.setAttribute('aria-label',audio.title);
  $('refTools').replaceChildren(audio);
  const file=readings.find(r=>r.words.some(([w])=>w===targets[0][0]))?.file;
  if(currentGame.script&&!currentGame.excerpt)$('refTools').append(link(currentGame.script+(currentGame.chapters[currentScene.chapter]?.fragment||''),'查看英文剧本 ↗'));
  else if(file&&!currentScene.customPlace)$('refTools').append(link('https://www.evilresource.com/resident-evil-7/files/'+file,'查看游戏原文 ↗'));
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
  let changed=false;
  currentScene.targets.forEach(([word],i)=>{
    const c=linkedCard(currentScene,word);
    if(!c||c.due>now)return;
    delete c.untouched;
    if(round.ratings[i]===0){c.due=now+intervals[c.level];c.level=Math.min(c.level+1,intervals.length-1)}
    else{c.due=now+1;if(round.ratings[i]===2)c.level=0}
    changed=true;
  });
  round.phase='done';round.last=now;
  if(changed)persist();
  keepRound();displayRound();$('done').scrollIntoView({block:'nearest'});
};

// Additional games and scenes stay private. A single entry creates a usable first exercise.
const newID=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
let addingGame=false;
function showComposer(addGame){
  addingGame=addGame;$('addForm').reset();
  $('newTitle').hidden=!addGame;$('gameTitle').required=addGame;
  const chapter=!addGame&&selectedChapter();
  $('dialogTitle').textContent=addGame?'添加游戏和第一段情节':'添加情节'+(chapter?' · '+chapter.label:'');
  $('addError').textContent='';$('composer').showModal();
}
$('firstScene').onclick=$('addScene').onclick=()=>showComposer(false);
$('closeAdd').onclick=()=>$('composer').close();
$('addForm').onsubmit=e=>{
  e.preventDefault();
  const value=id=>$(id).value.trim();
  const warn=s=>{$('addError').textContent=s};
  const title=addingGame?value('gameTitle'):currentGame.title;
  if(!title||!value('customTitle')||!value('customZh')||!value('customEn'))return warn('请补全标题和中英文情节。');
  if(addingGame&&games().concat(seriesCatalog).some(g=>tidy(g.title)===tidy(title)))return warn('已有同名游戏，可以从游戏内添加情节。');
  const chapter=!addingGame&&selectedChapter();
  const place=[title,chapter?.label,value('customTitle')].filter(Boolean).join(' · ');
  if(!addingGame&&currentGame.scenes.some(s=>s.customPlace===place||(!s.customPlace&&tidy(s.title)===tidy(value('customTitle')))))return warn('请换一个不同的情节标题。');
  const targets=[];
  for(const line of value('customWords').split(/\r?\n/).filter(isText)){
    const pair=line.trim().match(/^(.+?)\s+([\u3400-\u9fff].*)$/);
    if(!pair||!/[a-z]/i.test(pair[1])||pair[1].length>150)return warn('目标词每行一组，英文和中文之间留一个空格，例如 take cover 寻找掩护。');
    const t=[pair[1].trim(),pair[2].trim()];
    if(!targetPattern(t).test(value('customEn')))return warn('请检查译文中的词形　'+t[0]);
    if(!targets.some(([word])=>tidy(t[0])===tidy(word)))targets.push(t);
  }
  if(!targets.length)return warn('至少添加一个目标词。');
  const gid=addingGame?newID():currentGame.id;
  const s={id:newID(),title:value('customTitle'),source:chapter?.label||'个人情节',zh:value('customZh'),en:value('customEn'),targets,customPlace:place};
  if(chapter)s.chapter=Number($('chapter').value);
  let g=study.custom.find(game=>game.id===gid);
  if(!g){g={id:gid,title,scenes:[]};study.custom.push(g)}
  g.scenes.push(s);
  if(!saveStudy()){
    g.scenes.pop();if(!g.scenes.length)study.custom=study.custom.filter(game=>game!==g);
    return warn('无法保存，请检查本地存储空间。');
  }
  addPlaces([s.customPlace]);
  for(const [word,note] of targets)cards.push({word,note,level:0,due:day(),place:s.customPlace,customGame:gid});
  persist();$('composer').close();location.hash=sceneURL(g,s);
};
