// Derive the exercise from the current cards instead of duplicating their schedule
// in a second store. Authored scenes always keep their IDs, progress and wording.
const Recall=(()=>{
  // A quoted sentence is only part of a line. Match the original reference
  // rather than guessing from its vocabulary, speaker or nearest scene.
  const subtitles=new Map();
  function sceneFor(game,ref){
    if(!game||!ref||ref.unverified||!['line','subtitle'].includes(ref.kind))return;
    const data=scenePrompts[game.id];
    if(!data?.chapters)return;
    let {chapter,line,sourceId}=ref;
    if(sourceId==='alternate'){
      // Secondary transcript rows follow backup.matches order, not story order.
      line=data.alternate?.[chapter]?.[line-1];
    }else if(sourceId&&ref.kind==='subtitle'){
      if(!subtitles.has(game.id)){
        const byId=new Map();
        data.subtitleIds?.forEach((ids,i)=>ids.forEach((id,j)=>byId.set(id,[i,j+1])));
        subtitles.set(game.id,byId);
      }
      const found=subtitles.get(game.id).get(sourceId);
      if(!found)return;
      [chapter,line]=found;
    }
    const rows=data.chapters[chapter];
    if(!rows||!Number.isInteger(line)||line<1)return;
    const row=rows.find(([last])=>line<=last);
    if(!row)return;
    return {key:chapter+'|'+row[0],title:row[1],prompt:row[2],chapter,line};
  }
  // Each dialogue row may contain several sentences. Resolve by its original
  // position, then by the selected expression and the words in its excerpt.
  const vocabularies=new WeakMap();
  // Look for a whole expression only after the source has been confirmed.
  // For ambiguous individual words, constrain the search to the actual
  // translation of this occurrence, never a different game or chapter.
  const senses={
    relief:['浮雕','松了一口气','松了口气','松口气','如释重负','欣慰','缓解','救济'],
    steroids:['强化版','加强版','类固醇','激素'],whistle:['揭发','哨子','口哨'],
    shot:['试一试','试试看','试试','开枪','枪声','射击','镜头','疫苗','中枪'],
    shots:['枪声','射击','镜头','疫苗'],crank:['开大','发动','曲柄','摇把'],
    watch:['手表','当心','小心','留意','看守'],outage:['停电','断电'],
    charge:['冲锋','充电','收费','指控','负责'],cover:['掩护','掩体','掩盖','封面','盖子'],
    capital:['首都','资本','大写'],seal:['海豹','封印','封锁','密封'],arms:['武器','双臂','手臂'],
    current:['水流','电流','当前'],spare:['备用','饶了','饶命','多余'],mine:['地雷','矿井','我的'],
    mines:['地雷','水雷','矿井'],lock:['锁住','门锁','锁定'],cell:['牢房','细胞','手机'],
    plant:['工厂','发电厂','植物','安放'],company:['公司','陪伴','同伴'],host:['宿主','主人','主持人']
  };
  function contextualRange(ref,word,text,ranges){
    const term=OriginalText.words(ref.term||word).join(' ');
    const base=OriginalText.words(word||ref.term).join(' ');
    const idiom=typeof idiomMeanings==='undefined'?undefined:idiomMeanings[term]||idiomMeanings[base];
    const forms=idiom||senses[term]||senses[base];
    if(!Array.isArray(forms))return;
    const options=forms.flatMap(s=>{
      const a=text.indexOf(s);
      return a>=0&&a===text.lastIndexOf(s)?[[a,a+s.length]]:[];
    });
    if(!idiom&&ranges.length){
      return ranges.find(([x,y])=>options.some(([a,b])=>x<b&&y>a));
    }
    const touched=options.filter(([a,b])=>ranges.some(([x,y])=>x<b&&y>a));
    if(touched.length)return touched.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
    if(options.length===1)return options[0];
  }
  function sentenceFor(game,ref,word){
    const scene=sceneFor(game,ref);
    if(!scene||typeof lineTranslations==='undefined')return;
    const {chapter,line}=scene;
    const sentences=lineTranslations[game.id]?.[chapter]?.[line-1];
    if(!sentences)return;
    const terms=sourceIndex[game.id].chapters[chapter].terms;
    if(!vocabularies.has(terms)){
      vocabularies.set(terms,new Map(Object.keys(terms).sort().map((term,id)=>[term,id])));
    }
    const ids=vocabularies.get(terms);
    const indices=text=>OriginalText.words(text).map(t=>ids.get(t));
    const target=indices(ref.term||word);
    if(!target.length||target.includes(undefined))return;
    const excerpt=new Set(indices(ref.text||''));
    let best,score=-1;
    for(const [index,row] of sentences.entries()){
      const spans=new Map();
      for(let k=1;k<row.length;k+=3)spans.set(row[k],[row[k+1],row[k+2]]);
      if(!target.every(id=>spans.has(id)))continue;
      let overlap=0;
      for(const id of excerpt)if(spans.has(id))overlap++;
      // A changed transcript can put the same word in an unrelated line.
      if(excerpt.size>=4&&overlap<Math.min(2,spans.size))continue;
      // Old cards have no sentence number. The alternative transcript also
      // uses its own boundaries, so use the excerpt to break ties there.
      const sameIndex=ref.sourceId!=='alternate'&&ref.sentenceIndex===index;
      const value=overlap/(excerpt.size+spans.size)+(sameIndex?1:0);
      if(value<=score)continue;
      score=value;
      const ranges=target.map(id=>spans.get(id)).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
      best={chapter,line,index,text:row[0],ranges};
    }
    if(best){
      const span=contextualRange(ref,word,best.text,best.ranges);
      if(span){
        best.ranges=[span];
        best.gloss=best.text.slice(...span);
      }else if(best.ranges.length>1){
        // A phrase can have adjacent or repeated token spans, e.g. "shut up".
        const joined=[];
        for(const [a,b] of best.ranges){
          const last=joined.at(-1);
          if(last&&a<=last[1])last[1]=Math.max(last[1],b);
          else joined.push([a,b]);
        }
        best.ranges=joined;
      }
    }
    return best;
  }
  function orderLines(a,b){
    return a.chapter-b.chapter||a.line-b.line||a.index-b.index;
  }
  function markedText({text,ranges}){
    let out='',pos=0;
    for(const [a,b] of ranges){
      if(a<pos)continue;
      out+=text.slice(pos,a)+'【'+text.slice(a,b)+'】';pos=b;
    }
    return out+text.slice(pos);
  }
  function readCorrection(value){
    if(!isText(value))return;
    const ranges=[];
    let text='',pos=0;
    for(const match of value.matchAll(/【([^【】]+)】/gu)){
      if(!match[1].trim())return;
      text+=value.slice(pos,match.index);
      ranges.push([text.length,text.length+match[1].length]);
      text+=match[1];pos=match.index+match[0].length;
    }
    text+=value.slice(pos);
    if(ranges.length&&!/[【】]/.test(text))return {text,ranges};
  }
  function englishParts(parts){
    // Match the order of the Chinese prompts, even when cards were saved
    // in reverse order or grading still follows a previous draft.
    const rows=parts.slice().sort((a,b)=>a.sentence&&b.sentence?orderLines(a.sentence,b.sentence):
      Number(!!b.sentence)-Number(!!a.sentence));
    const lines=new Set(rows.filter(p=>p.original).map(p=>p.en));
    return [...new Set(rows.map(p=>p.en))].map(text=>({text,kind:lines.has(text)?'line':'word'}));
  }
  function originals(parts){
    return englishParts(parts).map(p=>p.text).join('\n');
  }
  function mergeSentences(parts){
    const groups=new Map();
    // If one card corrects the shared sentence, move the other highlights
    // only when their original meaning still occurs unambiguously.
    const corrections=parts.map(p=>p.sentence).filter(s=>s?.corrected);
    for(const {sentence} of parts){
      if(!sentence)continue;
      const {chapter,line,index}=sentence;
      let {text,ranges}=sentence;
      if(!sentence.corrected&&ranges.length){
        for(const other of corrections){
          if(orderLines(sentence,other)!==0||text===other.text)continue;
          const moved=ranges.map(([a,b])=>{
            const term=text.slice(a,b),pos=other.text.indexOf(term);
            if(pos>=0&&pos===other.text.lastIndexOf(term))return [pos,pos+term.length];
          });
          if(moved.every(Boolean)){text=other.text;ranges=moved;break}
        }
      }
      const id=[chapter,line,index,text].join('/');
      if(!groups.has(id))groups.set(id,{chapter,line,index,text,ranges:[]});
      groups.get(id).ranges.push(...ranges);
    }
    const ordered=[...groups.values()].sort(orderLines);
    for(const item of ordered){
      const merged=[];
      for(const [a,b] of item.ranges.sort((x,y)=>x[0]-y[0])){
        const last=merged.at(-1);
        if(last&&a<last[1])last[1]=Math.max(last[1],b);
        else merged.push([a,b]);
      }
      item.ranges=merged;
    }
    return ordered;
  }
  function contextGloss(ref,word,game,sentence){
    if(ref?.file==='jacks-journal'&&tidy(word)==='parish')return '路易斯安那州相当于县的行政区，这里指当地政府';
    if(['travis-memo-front','memo-about-relief'].includes(ref?.file)&&tidy(word)==='relief')return '浮雕';
    if(ref?.who==='Zoe'&&tidy(word)==='codex')return '腕式生命体征监测器';
    return (sentence||sentenceFor(game,ref,word))?.gloss;
  }
  const people={Zoe:'佐伊',Jack:'杰克',Ethan:'伊森',Mia:'米娅',Grace:'格蕾丝',Leon:'里昂',Claire:'克莱尔',
    Jill:'吉尔',Sherry:'雪莉',Luis:'路易斯',Alyssa:'艾莉莎',Nate:'内森',Sam:'山姆',Sully:'苏利',Ada:'艾达',
    Ellie:'艾莉',Joel:'乔尔',Abby:'艾比',Dina:'蒂娜',Chloe:'克洛伊',Riley:'莱莉','Hotel Manager':'旅馆经理'};
  function gloss(word,note=''){
    const first=note.split(/[。；\n]/)[0].trim();
    const meaning=/[\u3400-\u9fff]/.test(first)&&!/^待补充|^未定位| · /.test(first)?first:Lexicon.lookup(word).zh;
    return (meaning||'').replace(/^[a-z]+\.\s*/i,'').split(/[;；]/)[0].slice(0,70);
  }
  function safeZh(s,targets){
    let text=s||'';
    for(const t of targets)text=text.replace(targetPattern(t),'…');
    return text;
  }
  const zhPart=s=>(s||'').replace(/\b[A-Za-z][A-Za-z0-9'’_-]*\b/g,'').replace(/\s+/g,' ').trim();
  function matchCue(game,ref,word){
    const ch=game?.chapters?.[ref?.chapter];
    if(!ch||ref.kind==='file')return;
    const rows=ch.personal?ch.rows.concat(works.find(g=>g.id===game.id).chapters[ref.chapter].rows):ch.rows;
    const tokens=' '+OriginalText.words(ref.text||'').join(' ')+' ';
    return rows.find(([,key])=>[word,ref.term].filter(Boolean).some(v=>tidy(v)===tidy(key)))||
      rows.find(([,key])=>tokens.includes(' '+OriginalText.words(key).join(' ')+' '));
  }
  function titleFor(game,c,ref){
    if(isText(c.sceneName))return c.sceneName;
    if(ref?.kind==='file')return scenePrompts[game.id]?.fileTitles?.[ref.file]||documentTitles[game.id]?.[ref.file]||'阅读档案 · 第 '+(ref.line||1)+' 段';
    if(!ref)return c.place.includes(' · ')?c.place.split(' · ').at(-1):'自由记录';
    const scene=sceneFor(game,ref);
    if(scene)return scene.title;
    const cue=matchCue(game,ref,c.word);
    if(cue)return cue[0];
    if(ref.kind==='clip')return '补充的原文';
    const who=people[ref.who]||ref.who;
    return who?who+' 的对白':'场景片段 '+(ref.line||'');
  }
  function partFor(game,c,ref){
    let sentence=sentenceFor(game,ref,c.word);
    const contextual=contextGloss(ref,c.word,game,sentence);
    const meaning=(!c.note||c.note===Lexicon.lookup(c.word).zh||/^待补充/.test(c.note))&&contextual||gloss(c.word,c.note);
    const data=scenePrompts[game.id];
    let prompt=isText(c.promptZh)?c.promptZh:sceneFor(game,ref)?.prompt;
    if(!prompt&&ref?.kind==='file')prompt=data?.passages?.[ref.file]?.[ref.line]||data?.files?.[ref.file];
    const cue=!prompt&&ref?.kind!=='clip'&&matchCue(game,ref,c.word);
    if(cue){
      const detail=cue[2].split('。').slice(1).join('。').trim();
      prompt=detail||cue[0];
    }
    const promptSource=isText(c.promptZh)?'自定义提示':prompt?'预写情境':'词义提示';
    if(!prompt&&ref?.kind==='file'){
      prompt='翻到《'+titleFor(game,c,ref)+'》'+(ref.line?'的第 '+ref.line+' 段':'')+'，试着说出里面的关键信息。';
    }
    if(!prompt&&ref?.text){
      const speaker=people[ref.who]||'角色';
      const line=ref.text;
      const action=/\?$/.test(line)?'问出这个问题':/\b(don.t|stop|watch out|careful)\b/i.test(line)?'发出提醒':/!$/.test(line)?'喊出这句话':'说一句符合这一幕的台词';
      prompt=(ref.kind==='clip'?'根据你补充的片段，':'结合画面，')+'试着替'+speaker+action+'。';
    }
    if(!prompt)prompt=ref?'回想这一幕中出现的表达。':'试着用英文说出下面的意思。';
    const correction=readCorrection(c.sentenceZh);
    if(correction){
      const position=sentence||{chapter:ref?.chapter??0,line:ref?.line??0,index:0};
      sentence={...position,...correction,corrected:true};
    }
    return {prompt,promptSource,sentence,meaning:meaning||'暂缺释义',en:ref?.text||ref?.term||c.word,original:!!ref?.text};
  }
  function refFor(c,game){
    if(c.origin&&isText(c.origin.term)&&['line','file','clip','subtitle','cue'].includes(c.origin.kind)&&
       [c.origin.who,c.origin.text,c.origin.file].every(s=>s===undefined||typeof s==='string'))return c.origin;
    if(game.id==='re7'){
      const r=readings.find(x=>x.place===c.place);
      const file=r&&sourceIndex.re7.files.find(f=>f.slug===r.file);
      if(r?.file)return {kind:'file',file:r.file,who:file?.title||r.place,chapter:file?.ch[0],term:c.word};
    }
    const ch=cardChapter(c,game);
    if(ch!=='')return {kind:'cue',chapter:Number(ch),term:c.word};
  }
  function identity(c,ref,scene){
    const chapter=ref?.chapter??'';
    if(isText(c.sceneName))return ['name',chapter,tidy(c.sceneName)].join('|');
    if(ref?.kind==='file')return 'file|'+ref.file;
    if(ref?.kind==='clip')return 'clip|'+chapter+'|'+tidy(ref.text||c.word);
    if(scene)return 'scene|'+chapter+'|'+scene.key;
    if(ref?.kind==='subtitle'||ref?.sourceId==='alternate')return 'passage|'+chapter+'|'+(ref.sourceId!=='alternate'&&ref.sourceId||ref.text||ref.line);
    if(ref?.kind==='line'&&Number.isInteger(ref.line))return 'dialogue|'+chapter;
    return 'card|'+c.serial;
  }
  function build(game,items){
    const authored=game.scenes,claimed=new Set();
    for(const s of authored)for(const [w]of s.targets){
      const c=linkedCard(s,w);if(c)claimed.add(c);
    }
    // Cards from a partially answered exercise keep their membership and
    // order even when an update introduces more accurate scene boundaries.
    const remaining=new Map(items.filter(c=>!claimed.has(c)).map(c=>[c.serial,c]));
    const buckets=new Map();
    for(const [key,r] of Object.entries(study.rounds)){
      if(!key.startsWith(game.id+'/auto-')||r.phase==='done'||!r.members?.length)continue;
      if(r.phase==='write'&&!r.text&&!r.hints.some(Boolean))continue;
      if(!r.members.every(n=>remaining.has(n))||r.members.length>8)continue;
      if(key!==game.id+'/auto-'+Math.min(...r.members))continue;
      const band=r.members.map(n=>remaining.get(n)).map((card,order)=>({card,order,ref:refFor(card,game)}));
      buckets.set('draft|'+key,band);
      for(const n of r.members)remaining.delete(n);
    }
    for(const card of remaining.values()){
      const ref=refFor(card,game),scene=sceneFor(game,ref);
      const key=identity(card,ref,scene);
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push({card,ref,order:scene?.line||ref?.line||0});
    }
    const scenes=[];
    for(const [key,bucket] of buckets){
      bucket.sort((a,b)=>a.order-b.order||a.card.serial-b.card.serial);
      let band=[];
      for(const item of bucket){
        // Keep the distance rule only for legacy, unindexed dialogue.
        const far=key.startsWith('dialogue|')&&band.length&&item.ref.line-band[0].ref.line>4;
        if(far||band.length>=8||band.some(t=>tidy(item.card.word)===tidy(t.card.word))){
          scenes.push(make(game,band));band=[];
        }
        band.push(item);
      }
      if(band.length)scenes.push(make(game,band));
    }
    game.scenes=authored.concat(scenes.sort((a,b)=>b.recent-a.recent));
  }
  function make(game,band){
    const members=band.map(t=>t.card),refs=band.map(t=>t.ref);
    const first=refs[0],chapter=first?.chapter??'',ch=game.chapters?.[chapter];
    const source=ch?chapterTitle(ch):'个人记录';
    const id='auto-'+Math.min(...members.map(c=>c.serial));
    const titles=band.map(({card,ref})=>titleFor(game,card,ref));
    const title=titles.find(t=>!t.includes(' 的对白')&&!t.startsWith('场景片段'))||titles[0];
    return {id,auto:true,title,chapter,source,recent:Math.max(...members.map(c=>c.serial)),
      members,refs,targets:members.map(c=>[c.word])};
  }
  function exercise(game,scene,all=false){
    if(!scene.auto)return scene;
    let selected=scene.members.map((c,i)=>({card:c,ref:scene.refs[i]}));
    const pending=study.rounds[sceneKey(game,scene)];
    const due=selected.filter(t=>t.card.due<=day());
    if(!all&&due.length)selected=due;
    if(!all&&pending?.phase!=='done'&&Array.isArray(pending?.members)){
      const included=scene.members.map((c,i)=>({card:c,ref:scene.refs[i]})).filter(t=>pending.members.includes(t.card.serial));
      if(included.length===pending.members.length&&included.length)selected=included;
    }
    const parts=selected.map(({card,ref})=>partFor(game,card,ref));
    const targets=selected.map(({card:c,ref},i)=>{
      const term=ref?.term;
      const aliases=term&&tidy(term)!==tidy(c.word)?[term]:[];
      return [c.word,parts[i].meaning,...aliases];
    });
    const prompts=[...new Set(parts.map(p=>p.prompt))];
    const sentences=mergeSentences(parts);
    const clues=parts.map(p=>zhPart(p.meaning).split(/[，、]/)[0]).filter(w=>w&&w!=='暂缺释义');
    const context=prompts.join('\n');
    const missing=clues.filter(clue=>!context.includes(clue));
    const zh=sentences.length?context:context+(missing.length?'\n尝试用上「'+missing.join('」「')+'」。':clues.length?'':'\n暂缺释义，可以先看提示，稍后编辑词卡。');
    const en=originals(parts);
    const file=selected[0].ref?.file;
    const name=documentTitles[game.id]?.[file];
    let source=scene.source;
    if(name&&selected.every(t=>t.ref?.file===file)){
      const numbers=[...new Set(selected.map(t=>t.ref.line).filter(Number.isInteger))];
      if(name!==scene.title)source+=' · '+name;
      if(numbers.length)source+=' · 第 '+numbers.join('、')+' 段';
    }
    return {...scene,source:safeZh(source,targets),targets,parts,sentences,zh:safeZh(zh,targets),en,title:safeZh(scene.title,targets),
      refs:selected.map(t=>t.ref),members:selected.map(t=>t.card)};
  }
  function image(game,scene,cls){
    const group=scene.members||scene.targets.map(([w])=>linkedCard(scene,w)).filter(Boolean);
    const refs=scene.refs||group.map(c=>refFor(c,game));
    let i=group.findIndex(c=>c.photoId);
    if(i<0)i=group.findIndex((c,j)=>ScenePhotos.art(game,refs[j],c.word));
    if(i<0)i=0;
    return ScenePhotos.picture(game,refs[i]||{chapter:scene.chapter},group[i]?.word,group[i],cls);
  }
  function dueCount(s){
    const linked=s.members||s.targets.map(([w])=>linkedCard(s,w)).filter(Boolean);
    return linked.length?linked.filter(c=>c.due<=day()).length:s.targets.length;
  }
  function roundFor(scene,saved){
    if(!saved||saved.phase==='done')return freshRound(saved?.last);
    if(!scene.auto)return saved;
    const ids=scene.members.map(c=>c.serial);
    if(saved.members?.join(',')===ids.join(',')&&saved.ratings.length===ids.length)return saved;
    const r=freshRound(saved.last);
    if(saved.members?.some(id=>ids.includes(id))){r.text=saved.text;r.original=saved.original}
    return r;
  }
  return {gloss,contextGloss,matchCue,sceneFor,sentenceFor,markedText,readCorrection,originals,englishParts,titleFor,partFor,refFor,build,exercise,image,dueCount,roundFor,safeZh};
})();
