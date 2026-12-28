// One dialog owns the two capture modes. Switching modes preserves unfinished input.
let entry={},lookTimer,lookupVersion=0;
// A second meaning of the same word can occur even within a single
// conversation. Keep the exact source in the identity used for imports too.
function cardMatchKey(card){
  const id=cardGameId(card),game={id},ref=card.origin;
  let where=['place',card.place];
  if(ref&&!ref.unverified&&isText(ref.term)){
    const scene=Recall.sceneFor(game,ref);
    if(scene){
      const sentence=Recall.sentenceFor(game,ref,card.word);
      where=['line',scene.chapter,scene.line,sentence?.index??ref.sentenceIndex??0];
    }else if(ref.kind==='file')where=['file',ref.file,ref.line];
    else if(ref.kind==='clip'&&isText(ref.text))where=['clip',ref.chapter,tidy(ref.text)];
  }
  return JSON.stringify([tidy(card.word),id,...where]);
}
const same=(a,b)=>tidy(a.word)===tidy(b.word)&&cardMatchKey(a)===cardMatchKey(b);
function cardGameId(card){
  if(card.customGame)return card.customGame;
  const game=workForPlace(card.place);
  if(game)return game.id;
  if(readings.some(r=>r.place===card.place)||groups.some(g=>card.place===g[0]||card.place.startsWith(g[0]+' · ')))return 're7';
  return study.custom.find(g=>g.scenes.some(s=>s.customPlace===card.place))?.id||'';
}
function cardSource(card){
  const ref=card.origin;
  if(!ref||!isText(ref.term)||!['line','file','clip','cue','subtitle'].includes(ref.kind))return;
  const game=games().find(g=>g.id===cardGameId(card))||(!cardGameId(card)&&ref.kind==='clip'?{id:''}:null);
  if(!game||!(Number.isInteger(ref.chapter)&&game.chapters?.[ref.chapter]||ref.kind==='clip'&&ref.chapter===''))return;
  if(['who','text','title','file','sourceId'].some(k=>ref[k]!==undefined&&typeof ref[k]!=='string'))return;
  return {game,ref};
}
function cardChapter(card,game){
  if(!game?.chapters)return '';
  if(Number.isInteger(card.origin?.chapter)&&game.chapters[card.origin.chapter])return String(card.origin.chapter);
  const i=game.chapters.findIndex(c=>[c.label,game.title+' · '+c.label,chapterPlace(game,c)].some(p=>card.place===p||card.place.startsWith(p+' · ')));
  return i<0?'':String(i);
}
function bookScope(){
  const list=games(),work=$('workFilter'),chapter=$('placeFilter');
  const chosen=work.value,scope=chapter.value;
  const ids=new Map(cards.map(c=>[c,cardGameId(c)||'free']));
  const present=new Set(ids.values());
  work.replaceChildren(new Option('全部作品',''));
  for(const game of list)if(!game.free&&present.has(game.id))work.add(new Option(game.title,game.id));
  if(present.has('free'))work.add(new Option('自由记录','free'));
  if(Array.from(work.options).some(o=>o.value===chosen))work.value=chosen;
  const current=list.find(g=>g.id===work.value);
  const chapters=current?.chapters||[];
  chapter.disabled=!chapters.length;
  chapter.replaceChildren(new Option(work.value?'全部章节':'先选作品',''));
  if(chapters.length){
    const available=new Set(cards.filter(c=>ids.get(c)===current.id).map(c=>cardChapter(c,current)));
    chapters.forEach((ch,i)=>{if(available.has(String(i)))chapter.add(new Option(chapterTitle(ch),String(i)))});
    if(available.has(''))chapter.add(new Option('未指定章节','none'));
    if(Array.from(chapter.options).some(o=>o.value===scope))chapter.value=scope;
  }
  return c=>(!work.value||ids.get(c)===work.value)&&(!chapter.value||(cardChapter(c,current)||'none')===chapter.value);
}
function captureDraft(){
  return {game:entry.game,chapter:$('place').value,word:$('word').value,note:$('note').value,ipa:$('ipa').value,
    photoId:entry.photoId,photoData:entry.photoData,sceneName:$('customLocation').value,promptZh:$('customPrompt').value,
    sentenceZh:$('customSentence').value,autoNote:entry.autoNote,scene:entry.scene,passage:$('passage').value,ref:entry.matches?.[entry.cursor]};
}
function startEntry(game,chapter='',data={},card=null){
  edit=card;
  if(game?.free)game=null;
  entry={game,scene:data.scene,matches:[],cursor:0,photoId:data.photoId,photoData:data.photoData,autoNote:data.autoNote};
  ScenePhotos.picker($('entryPhoto'),entry);
  $('customLocation').value=data.sceneName||'';
  $('customPrompt').value=data.promptZh||'';
  $('customSentence').value=data.sentenceZh||'';
  $('personalize').open=false;
  const choices=game?.chapters||[];
  const free=!game?.series;
  const all=games().filter(g=>!g.free);
  $('entryGame').replaceChildren(...all.map(g=>new Option(g.title,g.id)),new Option('自由记录',''));
  $('entryGame').value=game?.id||'';
  $('entryChapterLabel').hidden=free;
  $('place').replaceChildren(new Option(free?'自由记录':'自动匹配 · 本作全部章节',''),
    ...choices.map((ch,i)=>new Option(chapterTitle(ch),String(i))));
  if(choices[chapter])$('place').value=String(chapter);
  $('formTitle').textContent=edit?'编辑词卡 '+serialLabel(edit):'记词';
  $('captureModes').hidden=!!edit;
  $('word').value=data.word||'';$('note').value=data.note||'';
  if(!data.note)autoMeaning();
  $('ipa').value=data.ipa||ipaFor($('word').value,edit?.ipa);
  $('notice').textContent='';
  $('passage').value=data.passage||'';$('subtitleFile').value='';
  $('addPassage').open=!!data.passage;
  $('sourcePrivacy').hidden=free;
  dict();
  const ref=data.ref||card&&cardSource(card)?.ref;
  searchEntry(ref&&ref.chapter!==''&&chapter!==''&&ref.chapter!==Number(chapter)?null:ref);
}
function captureMode(batch){
  $('batch').hidden=!batch;
  $('entryPanel').hidden=batch;
  $('singleTab').setAttribute('aria-pressed',String(!batch));
  $('batchTab').setAttribute('aria-pressed',String(batch));
  $('editor').classList.toggle('bulk',batch);
}
function openEditor(card,game,chapter='',word='',preset={}){
  if(card){
    game=games().find(g=>g.id===cardGameId(card));
    chapter=cardChapter(card,game);
  }
  captureMode(false);
  startEntry(game,chapter,card||{word,...preset},card);
  $('editor').showModal();
  $('editor').scrollTop=$('entryPanel').scrollTop=0;
  $('word').focus({preventScroll:true});
}
$('newCard').onclick=()=>{
  const inWork=!$('home').hidden||!$('practice').hidden;
  const filtered=viewBook()?$('workFilter').value:!$('queue').hidden?$('queueWork').value:'';
  const id=filtered||currentGame?.id;
  const game=games().find(g=>g.id===id)||games()[0];
  const chapter=inWork?(!$('home').hidden?$('chapter').value:currentScene?.chapter??''):viewBook()?$('placeFilter').value:'';
  openEditor(null,game,String(chapter));
};
$('batchTab').onclick=()=>{
  if(!$('batch').hidden||edit)return;
  captureMode(true);
  Batch.open(entry.game,$('place').value);
};
$('singleTab').onclick=()=>{
  if($('batch').hidden||!$('batchPreview').hidden)return;
  captureMode(false);
  const draft=captureDraft();
  if(!draft.word&&!draft.note&&!draft.ipa&&!draft.photoData&&!draft.passage&&!draft.sceneName&&!draft.promptZh&&!draft.sentenceZh){
    startEntry(games().find(g=>g.id===$('batchWork').value),$('batchChapter').value);
  }
  $('word').focus({preventScroll:true});
};
$('editor').addEventListener('close',()=>{
  if($('editor').open)return; // A new edit may already have opened before the queued close event.
  lookupVersion++;clearTimeout(lookTimer);
  edit=null;entry={};
  $('entryPhoto').replaceChildren();
});
$('entryGame').onchange=()=>{
  const game=games().find(g=>g.id===$('entryGame').value);
  const {word,ipa,note,autoNote,photoId,photoData,sceneName,promptZh,sentenceZh}=captureDraft();
  startEntry(game,'',{word,ipa,note:note===autoNote?'':note,photoId,photoData,sceneName,promptZh,sentenceZh},edit);
};
$('place').onchange=()=>{
  entry.scene=undefined;autoMeaning();
  $('notice').textContent='';
  searchEntry();
};
function autoMeaning(){
  const word=$('word').value.trim();
  const cue=Concordance.findCue(entry.game,$('place').value,word);
  const ref=entry.word===word&&entry.matches[entry.cursor];
  const meaning=Recall.contextGloss(ref,word,entry.game)||cue?.note.split('。')[0]||Lexicon.lookup(word).zh;
  if(!$('note').value||$('note').value===entry.autoNote){
    $('note').value=entry.autoNote=meaning;
  }
}
$('word').oninput=()=>{
  dict();entry.scene=undefined;autoMeaning();
  const w=$('word').value;
  $('ipa').value=ipaFor(w,edit&&tidy(edit.word)===tidy(w)?edit.ipa:'');
  $('notice').textContent='';
  searchEntry();
};
$('passage').oninput=()=>searchEntry();
$('subtitleFile').onchange=async e=>{
  const file=e.target.files[0],state=entry;if(!file)return;
  try{
    if(file.size>5000000)throw Error();
    const text=await file.text();
    if(entry!==state)return;
    $('passage').value=text;searchEntry();
  }catch{$('notice').textContent='请选取 5 MB 以内的文本、SRT 或 VTT 字幕。'}
};
function renderSource(host,game,ref,card){
  const ch=game?.chapters?.[ref.chapter];
  const box=create('div',undefined,'original');
  const head=create('div',undefined,'sourceHead');
  const img=ScenePhotos.picture(game,ref,card?.word||ref.term,card);
  if(img)head.append(zoomButton(img));
  const caption=create('div');
  caption.append(create('strong',ch?chapterTitle(ch):'本机补充'));
  const kind={line:ref.sourceId==='alternate'?'对白 · 备用稿':'对白',file:'档案',clip:'补充原文',cue:ch?.source||'场景线索',subtitle:ref.corrected?'字幕 · 自选章节':'字幕 · 按场景推定'}[ref.kind];
  const scene=Recall.sceneFor(game,ref);
  const name=ref.file?documentTitles[game.id]?.[ref.file]||ref.who:ref.who;
  if(scene)caption.append(create('small',scene.title,'sourceScene'));
  caption.append(create('small',[kind,name,ref.line&&!ref.sourceId?'第 '+ref.line+(ref.kind==='file'?' 段':' 行'):''].filter(Boolean).join(' · ')));
  head.append(caption);box.append(head);
  if(ref.text){
    const q=create('blockquote');q.lang='en';
    const span=Concordance.range(ref.text,Concordance.words(ref.term));
    if(!span)q.textContent=ref.text;
    else q.append(document.createTextNode(ref.text.slice(0,span[0])),create('mark',ref.text.slice(...span)),document.createTextNode(ref.text.slice(span[1])));
    q.append(speaker(ref.text,'line'));box.append(q);
  }else if(ref.title)box.append(create('p',ref.title,'sourceCaption'));
  const url=Concordance.href(game,ref);
  if(url)box.append(link(url,ref.kind==='file'?'查看档案原文 ↗':ref.kind==='cue'?'查看场景出处 ↗':'对照原文 ↗'));
  host.append(box);
}
// The picker is shared by single and batch entry. Keep very common words
// navigable without inserting thousands of options on every keystroke.
function sourcePicker(select,game,refs,index,onPick,page=index){
  const size=60,start=page-page%size,end=Math.min(start+size,refs.length);
  select.replaceChildren();
  function add(i){
    const ref=refs[i],ch=game?.chapters?.[ref.chapter];
    const scene=Recall.sceneFor(game,ref);
    const sentence=Recall.sentenceFor(game,ref,ref.term);
    const title=scene?.title||documentTitles[game?.id]?.[ref.file]||ref.title||ref.who;
    const preview=sentence?Recall.markedText(sentence):ref.text;
    const details=ref.unverified?'待核对短语':preview||ref.line&&'第 '+ref.line+' 行';
    const label=[title,ch&&chapterTitle(ch),details].filter(Boolean).join(' · ');
    select.add(new Option(label||'补充原文',String(i),false,i===index));
  }
  if(index<start||index>=end)add(index);
  if(start)select.add(new Option('↑ 前 '+size+' 处','prev'));
  for(let i=start;i<end;i++)add(i);
  if(end<refs.length)select.add(new Option('↓ 后 '+Math.min(size,refs.length-end)+' 处','next'));
  select.hidden=refs.length<2;
  select.onchange=()=>{
    const value=select.value;
    if(value==='prev'||value==='next'){
      sourcePicker(select,game,refs,index,onPick,value==='prev'?start-size:end);
      select.focus();return;
    }
    onPick(Number(value));
  };
}
function searchEntry(saved){
  const version=++lookupVersion;
  clearTimeout(lookTimer);
  const game=entry.game,word=$('word').value.trim(),scope=$('place').value;
  const passage=$('passage').value.trim();
  entry.word=word;entry.scope=scope;entry.cursor=0;entry.matches=[];entry.loading=false;
  entry.cue=Concordance.findCue(game,scope,word);
  const validSaved=saved&&!saved.unverified&&(!game||saved.chapter===''||game.chapters?.[saved.chapter]);
  if(passage&&word){
    const rows=OriginalText.pasted(passage,scope===''?'':Number(scope));
    entry.matches=Concordance.findLines(rows,scope,word,'clip');
    if(saved?.kind==='clip')entry.cursor=Math.max(0,entry.matches.findIndex(x=>x.text===saved.text));
  }else if(game?.series&&word){
    const row={word,refs:Concordance.occurrences(game,scope,word)};
    if(row.refs.some(r=>r.kind==='file'))Concordance.rankTogether(game,[row]);
    entry.matches=row.refs;
    if(validSaved){
      // Preserve an explicitly chosen occurrence, including a corrected
      // subtitle chapter. A later location in that chapter remains selectable.
      entry.matches=[saved,...row.refs.filter(x=>!sameOccurrence(game,saved,x))];
    }
    if(!entry.matches.length&&entry.cue)entry.matches.push(entry.cue);
    if(validSaved&&saved.text)entry.cursor=0;
  }else if(validSaved)entry.matches=[saved];
  showMatch(version);
}
function showMatch(version){
  const {game,matches,cursor,word,scope}=entry;
  const ref=matches[cursor],body=$('matchBody'),status=$('matchStatus');
  const active=!!word&&(game?.series||$('passage').value.trim()||ref);
  const clip=!!$('passage').value.trim();
  $('matchPanel').hidden=!active;
  $('matchNav').hidden=matches.length<2;
  $('matchNumber').textContent=(cursor+1)+' / '+matches.length;
  $('matchActions').replaceChildren();body.replaceChildren();
  if(matches.length>1){
    const pick=create('select');
    pick.setAttribute('aria-label',word+' 的出处');
    sourcePicker(pick,game,matches,cursor,i=>{
      clearTimeout(lookTimer);
      entry.cursor=i;showMatch(++lookupVersion);
    });
    body.append(pick);
  }
  $('save').textContent=edit?'保存修改':'存入生词本';
  autoMeaning();
  const sentence=Recall.sentenceFor(game,ref,word);
  $('customSentence').placeholder=sentence?Recall.markedText(sentence):'例如：你【手腕】上戴的是什么？';
  if(!active)return;
  if((ref?.kind==='line'||ref?.kind==='file'&&ref.readable)&&!ref.text&&!ref.tried){
    entry.loading=true;
    lookTimer=setTimeout(()=>resolveLine(version,ref),240);
  }else entry.loading=false;
  if(!ref){
    status.textContent=clip?'补充的原文里没找到这个词，请检查拼写或词形。':scope!==''?'本章没有匹配。':'当前资料未找到匹配的原文。';
    if(!clip&&scope!=='')$('matchActions').append(button('查本作全部章节',()=>{
      $('place').value='';$('place').onchange();
    },'tiny'));
    if(!clip){
      const chapter=game.chapters[scope];
      $('matchActions').append(link(chapter?sceneHref(chapter,word):jump(game.full||game.script,word),'到原文中查找 ↗'));
    }
  }else if(ref.unverified){
    status.textContent=entry.loading?'正在核对完整短语…':'无法核对完整短语。';
  }else{
    const partial=Concordance.words(ref.term).join(' ')!==Concordance.words(word).join(' ');
    status.textContent=(ref.kind==='file'?'已定位档案':ref.kind==='cue'?'找到场景线索，尚未核实原句':entry.loading?'已定位，正在读取原句…':ref.text?'已匹配原文':'已定位，点链接看原句')+(partial?' · 词形 '+ref.term:'')+(matches.length>1?' · 多处可选，请核对语境':'');
    renderSource(body,game,ref,{word,photoId:entry.photoId});
    if(sentence)body.append(PracticeTools.lineText(sentence,[],'span'));
  }
  if(!ref||ref.unverified||ref.kind==='cue'){
    if(!edit)$('save').textContent=entry.loading?'正在匹配…':'暂存待定位';
  }
  if(ref?.kind==='subtitle'&&ref.text){
    $('matchActions').append(button('更正章节',()=>{
      const pick=create('select');pick.setAttribute('aria-label','为这句字幕更正章节');
      game.chapters.forEach((c,i)=>pick.add(new Option(chapterTitle(c),i,false,i===ref.chapter)));
      pick.onchange=()=>{
        const i=Number(pick.value);
        $('place').value=String(i);entry.scene=undefined;entry.cue=null;
        entry.matches=[{...ref,chapter:i,corrected:true}];entry.cursor=0;
        showMatch(++lookupVersion);
      };
      $('matchActions').replaceChildren(pick);pick.focus();
    },'tiny'));
  }
  if(ref?.tried&&!ref.text)$('matchActions').append(button('重试读取',()=>{OriginalText.retry(game.id);delete ref.tried;showMatch(++lookupVersion)},'tiny'));
}
function sameOccurrence(game,a,b){
  if(a.kind==='file'||b.kind==='file')return a.kind===b.kind&&a.file===b.file&&a.line===b.line;
  if(!['line','subtitle'].includes(a.kind)||!['line','subtitle'].includes(b.kind))return false;
  const pos=ref=>Recall.sceneFor(game,ref)||ref;
  const left=pos(a),right=pos(b);
  if(left.chapter!==right.chapter||left.line!==right.line)return false;
  const index=ref=>ref.sourceId==='alternate'||ref.text&&!Number.isInteger(ref.sentenceIndex)
    ?Recall.sentenceFor(game,ref,ref.term)?.index:ref.sentenceIndex;
  const i=index(a),j=index(b);
  if(i===undefined||j===undefined)return a.sourceId!=='alternate'&&b.sourceId!=='alternate';
  return i===j;
}
async function readMatch(game,ref,word){
  const file=ref.kind==='file';
  const rows=await (file?OriginalText.fileText(game.id,ref):OriginalText.load(game.id,ref.chapter));
  const kind=file?'file':game.id==='tlou1'||game.id==='leftbehind'?'subtitle':'line';
  const found=Concordance.findLines(rows,ref.chapter,word,kind,undefined,true);
  const lines=file?found.map(line=>({...line,file:ref.file,readable:true})):found;
  const index=lines.findIndex(hit=>sameOccurrence(game,ref,hit));
  if(index>0)lines.unshift(...lines.splice(index,1));
  return {rows,lines,selected:index<0?undefined:lines[0]};
}
// Verify all candidate phrases in the chapter together. Co-occurrence in
// an unordered Chinese index is never proof that an English phrase occurs.
function updateMatches(game,refs,cursor,data){
  const ref=refs[cursor],{lines,selected}=data;
  if(ref.unverified){
    const pending=r=>r.unverified&&r.chapter===ref.chapter;
    const before=refs.slice(0,cursor).filter(r=>!pending(r));
    const after=refs.slice(cursor+1).filter(r=>!pending(r));
    refs.splice(0,refs.length,...before,...lines,...after);
    return Math.min(before.length,Math.max(0,refs.length-1));
  }
  if(ref.kind==='file'&&lines.length)refs.splice(cursor,1,...lines);
  else if(selected)refs[cursor]=selected;
  else refs[cursor]={...ref,tried:true};
  return cursor;
}
async function resolveLine(version,ref){
  const {game,word,matches,cursor}=entry;
  const data=await readMatch(game,ref,word).catch(()=>({lines:[]}));
  if(lookupVersion!==version||matches[cursor]!==ref)return;
  entry.cursor=updateMatches(game,matches,cursor,data);
  showMatch(version);
}
function moveMatch(step){
  clearTimeout(lookTimer);
  entry.cursor=(entry.cursor+step+entry.matches.length)%entry.matches.length;
  showMatch(++lookupVersion);
}
$('prevMatch').onclick=()=>moveMatch(-1);
$('nextMatch').onclick=()=>moveMatch(1);
async function attachTarget(card,game,scope){
  if(!game?.series)return;
  const candidates=Concordance.occurrences(game,scope,card.word);
  const checked=new Set();
  for(const ref of candidates){
    if(!cards.includes(card)||card.origin)return;
    if(ref.unverified&&checked.has(ref.chapter))continue;
    if(ref.unverified)checked.add(ref.chapter);
    if(ref.kind==='file'&&!ref.readable){card.origin=ref;saveLocal();return}
    const word=card.word,place=card.place;
    const {selected,lines}=await readMatch(game,ref,word);
    const line=selected||(ref.unverified||ref.kind==='file'?lines[0]:null);
    if(!cards.includes(card)||card.origin||card.word!==word||card.place!==place)return;
    if(line||!ref.unverified){
      card.origin=line||ref;saveLocal();
      return;
    }
  }
}
function applySavedLine(card,game,ref){
  // Saving while a publisher is still loading must not discard the later excerpt.
  if(!game||!ref||ref.text||ref.kind!=='line'&&!ref.readable)return;
  readMatch(game,ref,card.word).then(({selected:line})=>{
    if(!cards.includes(card)||card.origin!==ref)return;
    if(!line)return;
    card.origin=line;saveLocal();
    syncAfterSave();
  });
}
$('entry').onsubmit=async e=>{
  e.preventDefault();
  const state=entry,game=entry.game,word=$('word').value.trim(),scope=$('place').value;
  let ref=entry.matches[entry.cursor];
  const warn=msg=>{$('notice').textContent=msg};
  if(!word)return warn('请填写英文单词或短语。');
  if(ref?.unverified&&entry.loading){
    const version=lookupVersion;
    clearTimeout(lookTimer);
    do{
      await resolveLine(version,ref);
      if(entry!==state||lookupVersion!==version)return;
      ref=entry.matches[entry.cursor];
      clearTimeout(lookTimer);
    }while(ref?.unverified&&entry.loading);
    if(!ref||ref.unverified)return warn('没有核实到这个短语。请补充原句或暂存待定位。');
  }
  if(ref?.unverified)ref=null;
  const chapter=ref?.chapter??(scope===''?'':Number(scope));
  const ch=game?.chapters?.[chapter];
  const cue=entry.cue?.chapter===chapter?entry.cue:null;
  const detail=ref?.kind==='file'?ref.who:entry.scene||cue?.title;
  const sameSource=edit&&cardGameId(edit)===(game?.id||'')&&cardChapter(edit,game)===scope&&tidy(edit.word)===tidy(word);
  const place=sameSource&&(!ref||ref.chapter===Number(scope))?edit.place:[game?.title||'自由记录',ch&&chapterTitle(ch),detail].filter(Boolean).join(' · ');
  const note=$('note').value.trim()||cue?.note||Lexicon.lookup(word).zh||'待补充释义';
  const c={word,place,note};
  if(game)c.customGame=game.id;
  const sceneName=$('customLocation').value.trim(),promptZh=$('customPrompt').value.trim();
  if(sceneName)c.sceneName=sceneName;
  if(promptZh)c.promptZh=promptZh;
  const sentenceZh=$('customSentence').value.trim();
  if(sentenceZh){
    if(!Recall.readCorrection(sentenceZh))return warn('请用成对的【】圈出要加粗的部分，或清空以恢复预写译文。');
    c.sentenceZh=sentenceZh;
  }
  if(ref){
    const {tried,variant,...origin}=ref;
    c.origin=origin;
  }
  const ipa=ipaFor(word,$('ipa').value);
  if(ipa&&ipa!==ipaFor(word))c.ipa=ipa;
  if(cards.some(x=>x!==edit&&same(x,c)))return warn('这个场景的词已经存过了，可以在生词本中编辑。');
  const changed=!!edit;
  const before=edit&&{...edit};
  if($('save').disabled)return;
  $('save').disabled=true;
  let photoId;
  try{
    if(changed)await Vault.before('编辑词卡前');
    photoId=await ScenePhotos.stage(state);
    if(entry!==state||word!==$('word').value.trim()){ScenePhotos.discard(photoId);return}
    if(photoId)c.photoId=photoId;
  }catch(error){return warn(error.message)}
  finally{$('save').disabled=false}
  const card=edit||{level:0,due:day()};
  for(const key of ['ipa','customGame','origin','untouched','photoId','sceneName','promptZh','sentenceZh'])delete card[key];
  Object.assign(card,c);
  if(!edit)cards.unshift(card);
  assignSerials();
  if(!saveLocal()){
    if(!edit)cards.shift();else{for(const k in card)delete card[k];Object.assign(card,before)}
    ScenePhotos.discard(photoId);return warn('未保存。请导出备份，检查浏览器的可用空间。');
  }
  if(!edit){resetList();$('sortWords').value='latest'}
  ScenePhotos.discard(before?.photoId);syncAfterSave();applySavedLine(card,game,card.origin);
  $('editor').close();
  showSaved((changed?'已更新 ':'已收录 ')+c.word+(ref&&ref.kind!=='cue'?'，已关联原文。':game?.series?'，原句待定位。':'。'),findPractice(card));
};
