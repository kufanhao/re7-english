// The form is shared by the chapter sidebar and the notebook dialog.
// Its chapter options are rebuilt from one work; old cards never become options.
const drafts=new Map();
let entry={},inlineDraft,lookTimer,lookupVersion=0;
const same=(a,b)=>tidy(a.word)===tidy(b.word)&&a.place===b.place;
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
  for(const game of list)if(present.has(game.id))work.add(new Option(game.title,game.id));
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
    scene:entry.scene,passage:$('passage').value,ref:entry.matches?.[entry.cursor]};
}
function switchEntry(game,chapter){
  if(entry.game?.id!==game.id){
    if(entry.game)drafts.set(entry.game.id,captureDraft());
    const prior=drafts.get(game.id);
    startEntry(game,chapter===''?prior?.chapter||'':chapter,prior||{});
  }else{
    const data=captureDraft();
    if(data.chapter!==chapter){delete data.ref;delete data.scene;delete data.passage}
    startEntry(game,chapter,data);
  }
}
function startEntry(game,chapter='',data={},card=null){
  edit=card;
  entry={game,scene:data.scene,matches:[],cursor:0};
  const choices=game?.chapters||[];
  const free=!game?.series;
  const all=games();
  const inBook=$('editor').open&&viewBook();
  $('entryGameLabel').hidden=!inBook;
  $('entryGame').replaceChildren();
  if(inBook){
    $('entryGame').add(new Option('自由记录',''));
    for(const g of all)$('entryGame').add(new Option(g.title,g.id));
    $('entryGame').value=game?.id||'';
  }
  $('entryChapterLabel').hidden=free;
  $('place').replaceChildren(new Option(free?'自由记录':'自动匹配 · 本作全部章节',''),
    ...choices.map((ch,i)=>new Option(chapterTitle(ch),String(i))));
  if(choices[chapter])$('place').value=String(chapter);
  $('formTitle').textContent=edit?'编辑词卡 '+serialLabel(edit):'记一个词';
  $('formTitle').nextElementSibling.textContent=game?.series&&!inBook?game.title:'输入英文词或短语，查找对应原文。';
  $('word').value=data.word||'';$('note').value=data.note||'';
  $('ipa').value=data.ipa||ipaFor($('word').value,edit?.ipa);
  $('notice').textContent='';
  $('passage').value=data.passage||'';$('subtitleFile').value='';
  $('addPassage').open=!!data.passage;
  $('sourcePrivacy').hidden=free;
  $('cancel').hidden=!edit;
  dict();
  const ref=data.ref||card&&cardSource(card)?.ref;
  searchEntry(ref&&ref.chapter!==''&&chapter!==''&&ref.chapter!==Number(chapter)?null:ref);
}
function openEditor(card,game,chapter='',word=''){
  inlineDraft=captureDraft();
  $('editor').append($('entryPanel'));$('editor').showModal();
  if(card){
    game=games().find(g=>g.id===cardGameId(card));
    chapter=cardChapter(card,game);
  }else if(!game)game=currentGame;
  startEntry(game,chapter,card||{word},card);
  $('editor').scrollTop=0;
  $('word').focus({preventScroll:true});
}
$('editor').onclose=()=>{
  $('review').after($('entryPanel'));
  const draft=inlineDraft||{};
  startEntry(draft.game,draft.chapter,draft);
  if(!$('home').hidden&&currentGame?.id!==entry.game?.id)syncPlace();
};
$('newCard').onclick=()=>openEditor(null);
$('cancel').onclick=$('closeEditor').onclick=()=>$('editor').close();
$('entryGame').onchange=()=>{
  const game=games().find(g=>g.id===$('entryGame').value);
  const {word,ipa,note}=captureDraft();
  startEntry(game,'',{word,ipa,note},edit);
};
$('place').onchange=()=>{
  entry.scene=undefined;
  $('notice').textContent='';
  searchEntry();
};
$('word').oninput=()=>{
  dict();entry.scene=undefined;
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
function renderSource(host,game,ref){
  const ch=game?.chapters?.[ref.chapter];
  const box=create('div',undefined,'original');
  const head=create('div',undefined,'sourceHead');
  if(ch)head.append(still(game,ref.chapter,'sourceStill'));
  const caption=create('div');
  caption.append(create('strong',ch?chapterTitle(ch):'本机补充'));
  const kind={line:ref.sourceId==='alternate'?'对白 · 备用稿':'对白',file:'档案',clip:'补充原文',cue:ch?.source||'场景线索',subtitle:ref.corrected?'字幕 · 自选章节':'字幕 · 按场景推定'}[ref.kind];
  caption.append(create('small',[kind,ref.who,ref.line&&!ref.sourceId?'第 '+ref.line+(ref.kind==='file'?' 段':' 行'):''].filter(Boolean).join(' · ')));
  head.append(caption);box.append(head);
  if(ref.text){
    const q=create('blockquote');q.lang='en';
    const span=Concordance.range(ref.text,Concordance.words(ref.term));
    if(!span)q.textContent=ref.text;
    else q.append(document.createTextNode(ref.text.slice(0,span[0])),create('mark',ref.text.slice(...span)),document.createTextNode(ref.text.slice(span[1])));
    q.append(speaker(ref.text));box.append(q);
  }else if(ref.title)box.append(create('p',ref.title,'sourceCaption'));
  const url=Concordance.href(game,ref);
  if(url)box.append(link(url,ref.kind==='file'?'查看档案原文 ↗':ref.kind==='cue'?'查看场景出处 ↗':'对照原文 ↗'));
  host.append(box);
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
    const refs=Concordance.candidates(game,scope,word);
    entry.matches=refs;
    if(validSaved){
      entry.matches=[saved,...refs.filter(x=>!(x.kind===saved.kind&&x.chapter===saved.chapter&&x.file===saved.file))];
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
  $('save').textContent=edit?'保存修改':'存入生词本';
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
      const url=game.chapters[scope]?.url||game.full||game.script;
      $('matchActions').append(link(jump(url,word),'到原文中查找 ↗'));
    }
  }else if(ref.unverified){
    status.textContent=entry.loading?'正在核对完整短语…':'无法核对完整短语。';
  }else{
    const partial=Concordance.words(ref.term).join(' ')!==Concordance.words(word).join(' ');
    status.textContent=(ref.kind==='file'?'已定位档案':ref.kind==='cue'?'找到场景线索，尚未核实原句':entry.loading?'已定位，正在读取原句…':ref.text?'已匹配原文':'已定位，点链接看原句')+(partial?' · 词形 '+ref.term:'');
    renderSource(body,game,ref);
  }
  if(!ref||ref.unverified||ref.kind==='cue'){
    if(!edit)$('save').textContent=entry.loading?'正在匹配…':'暂存待定位';
    if(!clip)$('matchActions').append(button('补充原文',()=>{
      $('addPassage').open=true;$('passage').focus();
    },'tiny'));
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
async function readMatch(game,ref,word){
  const file=ref.kind==='file';
  const rows=await (file?OriginalText.fileText(game.id,ref):OriginalText.load(game.id,ref.chapter));
  const kind=file?'file':game.id==='tlou1'||game.id==='leftbehind'?'subtitle':'line';
  const found=Concordance.findLines(rows,ref.chapter,word,kind);
  const lines=file?found.map(line=>({...line,file:ref.file,readable:true})):found;
  return {rows,lines};
}
async function resolveLine(version,ref){
  const {game,word,matches,cursor}=entry;
  const {rows,lines}=await readMatch(game,ref,word);
  if(lookupVersion!==version)return;
  if(lines.length){
    matches.splice(cursor,1,...lines);
  }else if(ref.unverified&&rows.length&&rows[0][3]!=='alternate'){
    matches.splice(cursor,1);
    entry.cursor=Math.max(0,Math.min(cursor,matches.length-1));
  }else ref.tried=true;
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
  const candidates=Concordance.candidates(game,scope,card.word);
  for(const ref of candidates){
    if(!cards.includes(card)||card.origin)return;
    if(ref.kind==='file'&&!ref.readable){card.origin=ref;saveLocal();return}
    const word=card.word,place=card.place;
    const {lines:[line]}=await readMatch(game,ref,word);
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
  readMatch(game,ref,card.word).then(({lines:[line]})=>{
    if(!cards.includes(card)||card.origin!==ref)return;
    if(!line)return;
    card.origin=line;saveLocal();
    if(viewBook())renderList();else if(!$('home').hidden)refresh();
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
  const note=$('note').value.trim()||cue?.note||(!ref?'待补充释义':detail||[ref.who,ch&&chapterTitle(ch)].filter(Boolean).join(' · ')||'补充原文');
  const c={word,place,note};
  if(game)c.customGame=game.id;
  if(ref){
    const {tried,variant,...origin}=ref;
    c.origin=origin;
  }
  const ipa=ipaFor(word,$('ipa').value);
  if(ipa&&ipa!==ipaFor(word))c.ipa=ipa;
  if(cards.some(x=>x!==edit&&same(x,c)))return warn('这个场景的词已经存过了，可以在生词本中编辑。');
  const changed=!!edit;
  const before=edit&&{...edit};
  const card=edit||{level:0,due:day()};
  for(const key of ['ipa','customGame','origin','untouched'])delete card[key];
  Object.assign(card,c);
  if(!edit)cards.unshift(card);
  assignSerials();
  if(!saveLocal()){
    if(!edit)cards.shift();else{for(const k in card)delete card[k];Object.assign(card,before)}
    return warn('未保存。请导出备份，检查浏览器的可用空间。');
  }
  if(!edit){resetList();$('sortWords').value='latest'}
  refresh();applySavedLine(card,game,card.origin);
  if($('editor').open)$('editor').close();
  else startEntry(game,scope);
  notifyBook((changed?'已更新 ':'已收录 ')+c.word+(ref&&ref.kind!=='cue'?'，已关联原文。':game?.series?'，原句待定位。':'。'));
};
