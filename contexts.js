// A practice round keeps its own temporary answers. It never writes cards,
// levels, due dates or the active story exercise.
const ContextPractice=(()=>{
  const normalize=text=>Concordance.words(text||'').join(' ');
  const keys=new WeakMap();
  function key(word){
    let value=normalize(word);
    for(let i=0;i<3&&value;i++){
      const base=normalize(Lexicon.lookup(value).lemma);
      if(!base||base===value)break;
      value=base;
    }
    return value;
  }
  function cardKey(card){
    const row=keys.get(card);
    if(row?.word===card.word)return row.key;
    const value=key(card.word);
    keys.set(card,{word:card.word,key:value});
    return value;
  }
  function itemFor(card,byGame){
    const game=byGame.get(cardGameId(card)||'free');
    if(!game)return;
    const ref=Recall.refFor(card,game);
    const authored=game.scenes?.find(s=>!s.auto&&s.targets.some(([word])=>
      tidy(word)===tidy(card.word)&&linkedCard(s,word)===card));
    return {game,ref,card,authored};
  }
  function sceneId({game,ref,card,authored}){
    const scene=Recall.sceneFor(game,ref);
    const source=scene?.key||ref?.file||authored?.id||card?.sceneName||normalize(ref?.text)||
      (ref?.line?ref.chapter+'/'+ref.line:card?.promptZh||card?.place);
    return game.id+'/'+source;
  }
  // Compare scene identity *and* original wording. A re-used line in a
  // different game or an alternate transcript does not make a new question.
  function distinct(items,excluded=[]){
    const scenes=new Set(),quotes=new Set(),cues=new Set(),out=[];
    for(const item of [...excluded,...items]){
      if(!item)continue;
      const id=sceneId(item),text=normalize(item.ref?.text||item.authored?.en);
      // New examples often have only a source position until "show answer".
      // Check the Chinese sentence too, so offline copies aren't repeated.
      const cue=Recall.sentenceFor(item.game,item.ref,item.card.word)?.text;
      const fresh=!scenes.has(id)&&(!text||!quotes.has(text))&&(!cue||!cues.has(cue));
      scenes.add(id);
      if(text)quotes.add(text);
      if(cue)cues.add(cue);
      if(fresh&&!excluded.includes(item))out.push(item);
    }
    return out;
  }
  const gameMap=()=>new Map(games().map(g=>[g.id,g]));
  function groups(list=cards){
    const sets=new Map(),byGame=gameMap();
    for(const c of list){
      const k=cardKey(c);
      if(!k)continue;
      if(!sets.has(k))sets.set(k,[]);
      sets.get(k).push(c);
    }
    return [...sets.values()].filter(row=>row.length>1)
      .map(row=>distinct(row.map(c=>itemFor(c,byGame))).map(item=>item.card))
      .filter(row=>row.length>1);
  }
  function related(card){
    const k=cardKey(card);
    if(!k)return [];
    const byGame=gameMap();
    const others=cards.filter(c=>c!==card&&cardKey(c)===k).map(c=>itemFor(c,byGame));
    return distinct(others,[itemFor(card,byGame)]).map(item=>item.card);
  }
  function catalog(card,exclude,firstOnly=false){
    const result=new Map(),word=cardKey(card);
    if(!word)return result;
    const skip=new Set(exclude.filter(Boolean).map(sceneId));
    // The chooser uses local index positions only. No transcript loads or
    // references to narrative details before the user selects a chapter.
    for(const game of works){
      const chapters=new Map();
      const queries=new Set([normalize(card.word),word]);
      const seen=new Set();
      for(const q of queries){
        const refs=Concordance.occurrences(game,'',q);
        for(const ref of refs){
          if(!game.chapters[ref.chapter]||key(ref.term)!==word)continue;
          const position=sceneId({game,ref:ref.unverified?{...ref,unverified:false}:ref});
          const id=ref.unverified?'phrase/'+ref.chapter:position;
          if(skip.has(position)||seen.has(id))continue;
          seen.add(id);
          if(!chapters.has(ref.chapter))chapters.set(ref.chapter,[]);
          chapters.get(ref.chapter).push({game,ref,q});
        }
      }
      if(chapters.size)result.set(game.id,{game,chapters});
      if(firstOnly&&result.size)break;
    }
    return result;
  }
  function available(card){
    if(!card)return false;
    if(related(card).length)return true;
    return !!catalog(card,[itemFor(card,gameMap())],true).size;
  }
  function meaning(item,part){
    const sentence=part.sentence;
    if(sentence?.ranges.length){
      return [...new Set(sentence.ranges.map(([a,b])=>sentence.text.slice(a,b)))].join(' / ');
    }
    return item.authored?.targets.find(([w])=>tidy(w)===tidy(item.card.word))?.[1]||
      Recall.contextGloss(item.ref,item.card.word,item.game)||part.meaning;
  }
  function accepts(text,word,term){
    const tokens=Concordance.words(text);
    const target=key(word);
    if(!target)return false;
    const n=target.split(' ').length;
    for(const value of [word,term])if(value&&normalize(value)&&Concordance.range(text,Concordance.words(value)))return true;
    for(let i=0;i+n<=tokens.length;i++)if(key(tokens.slice(i,i+n).join(' '))===target)return true;
    return false;
  }
  function material(item){
    const {game,card,ref,authored}=item;
    const part=Recall.partFor(game,card,ref);
    const title=authored?.title||Recall.titleFor(game,card,ref);
    const prompt=authored?.zh||part.prompt;
    const example=ref?.text||authored?.en;
    return {title,prompt,example,part,meaning:meaning(item,part)};
  }
  async function original({game,ref,card}){
    if(!ref||ref.text||(ref.kind==='file'&&!ref.readable)||!['line','file','subtitle'].includes(ref.kind))return;
    const loc=Recall.sceneFor(game,ref);
    if(!loc&&ref.kind!=='file')return;
    try{
      const current=Recall.sentenceFor(game,ref,card.word);
      const {lines}=await readMatch(game,ref,ref.term||card.word);
      return lines.find(hit=>{
        if(ref.kind==='file')return hit.file===ref.file&&hit.line===ref.line;
        const source=Recall.sceneFor(game,hit);
        if(source?.chapter!==loc.chapter||source.line!==loc.line)return false;
        return !current||Recall.sentenceFor(game,hit,card.word)?.index===current.index;
      })?.text;
    }catch{return undefined}
  }
  // Public multi-word candidates are unordered until the original publisher
  // confirms the words actually occur together.
  async function chapterItems(card,candidates,excluded){
    const items=[];
    const {game}=candidates[0];
    for(const {ref,q} of candidates){
      let hits=[ref];
      if(ref.unverified){
        try{hits=(await readMatch(game,ref,q)).lines}catch{hits=[]}
      }
      for(const hit of hits){
        if(hit.unverified||key(hit.term)!==cardKey(card))continue;
        const scene=Recall.sceneFor(game,hit);
        if(!scene&&hit.kind!=='file')continue;
        const note=Recall.contextGloss(hit,card.word,game)||Lexicon.lookup(card.word).zh;
        const fresh={word:card.word,customGame:game.id,origin:hit,place:game.title,note};
        items.push({game,ref:hit,card:fresh,temporary:true});
      }
    }
    return distinct(items,excluded);
  }

  function open(card){
    document.getElementById('contextPractice')?.close();
    const byGame=gameMap();
    const source=itemFor(card,byGame);
    const known=related(card).map(c=>itemFor(c,byGame)).filter(Boolean);
    const excluded=[source,...known];
    const choices=catalog(card,excluded);
    const dialog=create('dialog',undefined,'utility');
    dialog.id='contextPractice';dialog.setAttribute('aria-labelledby','contextHeading');
    const top=create('div',undefined,'row between'),title=create('h2','跨情景练习');
    title.id='contextHeading';
    const close=button('×',()=>dialog.close(),'contextClose');
    close.setAttribute('aria-label','关闭跨情景练习');
    const main=create('div',undefined,'contextMain');
    const note=create('small','仅本轮练习，不计入复习进度。','contextNotice');
    top.append(title,close);dialog.append(top,main,note);
    let version=0;
    function reset(){
      stopSpeech();main.replaceChildren();dialog.scrollTop=0;
      return ++version;
    }
    const current=t=>dialog.open&&version===t;
    const onNavigate=()=>dialog.close();
    window.addEventListener('hashchange',onNavigate);
    dialog.onclose=()=>{
      window.removeEventListener('hashchange',onNavigate);
      stopSpeech();dialog.remove();
    };
    function choose(){
      reset();
      main.append(create('h3','选择玩过的章节'));
      const hint=create('p','只会展示你选中章节的情节和译文，可能涉及剧情。','contextHint');
      if(choices.size){
        const game=create('select'),chapter=create('select');
        game.setAttribute('aria-label','选择玩过的作品');
        chapter.setAttribute('aria-label','选择玩过的章节');
        game.add(new Option('选择作品',''));
        for(const [id,c] of choices)game.add(new Option(c.game.title,id));
        const action=button('用这章练习',async()=>{
          const selected=choices.get(game.value);
          const refs=selected?.chapters.get(Number(chapter.value));
          if(!refs||!chapter.value)return;
          action.disabled=game.disabled=chapter.disabled=true;
          const token=++version;
          hint.textContent='正在核对所选章节的出处…';
          const items=await chapterItems(card,refs,excluded);
          if(!current(token))return;
          if(items.length){start(items);return}
          action.disabled=game.disabled=chapter.disabled=false;
          hint.textContent='暂时无法核实这章里的其他原句。可以重试或换一章。';
        },'primary');
        const update=()=>{
          action.disabled=true;chapter.disabled=!game.value;
          chapter.replaceChildren(new Option('选择章节',''));
          const selected=choices.get(game.value);
          if(!selected)return;
          for(const n of [...selected.chapters.keys()].sort((a,b)=>a-b)){
            const ch=selected.game.chapters[n];
            // Never put a plot summary, scene name or quotation in a menu.
            chapter.add(new Option(ch.label.replace(/^(第\s*\d+\s*章)\s*·.*$/,'$1'),n));
          }
        };
        game.onchange=update;
        chapter.onchange=()=>action.disabled=!chapter.value;
        update();
        main.append(hint,game,chapter,action);
        game.focus();
      }else main.append(create('p','目前没有更多可用的章节。以后记到新的用法，可以再来练。'));
      if(known.length)main.append(button('练已记录的情景',()=>start(known),'contextLink'));
    }
    function start(round){
      let index=0,errors=[];
      function show(){
        const token=reset(),item=round[index];
        const {game,card:c,ref}=item;
        const info=material(item);
        const target=[c.word,info.meaning,...new Set([card.word,ref?.term,cardKey(card)].filter(Boolean))];
        const safe=text=>Recall.safeZh(text,[target]);
        const meta=create('div',undefined,'row between contextMeta');
        const ch=game.chapters?.[ref?.chapter];
        meta.append(create('span',safe(game.title+(ch?' · '+chapterTitle(ch):''))),create('span',(index+1)+' / '+round.length));
        const story=create('div',undefined,'contextStory');
        story.append(meta);
        const image=ScenePhotos.picture(game,ref,c.word,c,'contextPicture',true);
        if(image)story.append(zoomButton(image));
        story.append(create('h3',safe(info.title)),create('p',safe(info.prompt)));
        const task=create('div',undefined,'contextTask');
        if(info.part.sentence)task.append(PracticeTools.lineText(info.part.sentence,[target]));
        if(!info.part.sentence?.ranges.length){
          task.append(create('small','试着用上　'),create('strong',safe(info.meaning)));
        }
        const answer=create('textarea');
        answer.rows=2;answer.lang='en';answer.autocomplete='off';answer.spellcheck=false;answer.maxLength=2000;
        answer.setAttribute('autocapitalize','none');answer.setAttribute('autocorrect','off');
        answer.placeholder='输入英文，或先口述再对照';
        answer.setAttribute('aria-label','本段英文回译');
        const controls=create('div',undefined,'row between contextControls');
        const result=create('div',undefined,'contextResult');
        result.setAttribute('aria-live','polite');
        const reveal=button('对照答案',check,'primary');
        if(choices.size)controls.append(button('换章节',choose,'contextLink'));
        controls.append(reveal);
        main.append(story,task,answer,result,controls);
        // Don't summon the keyboard on touch devices before an explicit tap.
        if(matchMedia('(pointer:fine)').matches)answer.focus({preventScroll:true});
        else close.focus({preventScroll:true});
        function check(){
          if(!current(token))return;
          answer.readOnly=true;
          const input=answer.value.trim();
          answer.hidden=!input;
          const used=accepts(input,c.word,ref?.term);
          const msg=input?(used?'用到了目标表达':'没找到目标表达，也可自行判断近义说法'):'对照后给自己打分';
          result.append(create('small',msg));
          const term=ref?.term||c.word;
          const heading=create('div',undefined,'row contextTerm');
          heading.append(create('strong',term),speaker(term),create('span',info.meaning));
          const compare=create('div',undefined,'contextOriginal');
          result.append(heading,compare);
          if(source){
            const first=material(source);
            result.append(create('small','原先在'+source.game.title+'「'+first.title+'」里　'+first.meaning,'contextCompare'));
          }
          const render=text=>{
            compare.replaceChildren();
            if(text){
              const line=create('p');line.lang='en';
              let pos=0;
              for(const hit of text.matchAll(targetPattern(target))){
                line.append(text.slice(pos,hit.index),create('mark',hit[0]));pos=hit.index+hit[0].length;
              }
              line.append(text.slice(pos),speaker(text,'line'));compare.append(line);
            }else{
              const url=ref&&Concordance.href(game,ref);
              compare.append(create('small','暂缺完整原句。'));
              if(url)compare.append(link(url,'查看出处 ↗'));
            }
          };
          if(info.example)render(info.example);
          else{
            compare.append(create('small','正在读取原句…'));
            original(item).then(text=>{if(current(token))render(text)});
          }
          function score(passed){
            if(!current(token))return;
            if(!passed)errors.push(item);
            if(++index<round.length)show();
            else finish();
          }
          controls.replaceChildren(button('还需练习',()=>score(false)),button('想起来了',()=>score(true),'primary'));
          if(item.temporary){
            const add=button('记到生词本',()=>{
              dialog.close();
              openEditor(null,game,String(ref.chapter),c.word,{ref,note:info.meaning==='暂缺释义'?'':info.meaning});
            },'contextLink');
            result.append(add);
          }
          controls.lastChild.focus({preventScroll:true});
          controls.scrollIntoView({block:'nearest'});
        }
      }
      function finish(){
        reset();
        main.append(create('h3','本轮完成'),create('p','共练习 '+round.length+' 个情景，想起 '+(round.length-errors.length)+' 个，仍需练习 '+errors.length+' 个。'));
        const actions=create('div',undefined,'row contextControls');
        if(errors.length)actions.append(button('再练这 '+errors.length+' 个',()=>start(errors),'primary'));
        if(choices.size)actions.append(button('换章节',choose,'contextLink'));
        actions.append(button('完成',()=>dialog.close(),errors.length?'':'primary'));
        main.append(actions);actions.firstChild.focus();
      }
      show();
    }
    document.body.append(dialog);dialog.showModal();
    if(known.length)start(known);else choose();
    return dialog;
  }
  return {open,related,groups,available,key,accepts};
})();
