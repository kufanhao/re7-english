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
    return {key:chapter+'|'+row[0],title:row[1],prompt:row[2],line};
  }
  function contextGloss(ref,word){
    if(ref?.file==='jacks-journal'&&tidy(word)==='parish')return '路易斯安那州相当于县的行政区，这里指当地政府';
    if(ref?.who==='Zoe'&&tidy(word)==='codex')return '腕式生命体征监测器';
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
    const meaning=(c.note===Lexicon.lookup(c.word).zh&&contextGloss(ref,c.word))||gloss(c.word,c.note);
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
    return {prompt,promptSource,meaning:meaning||'暂缺释义',en:ref?.text||ref?.term||c.word,original:!!ref?.text};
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
    const clues=parts.map(p=>zhPart(p.meaning).split(/[，、]/)[0]).filter(w=>w&&w!=='暂缺释义');
    const context=prompts.join('\n');
    const missing=clues.filter(clue=>!context.includes(clue));
    const zh=context+(missing.length?'\n尝试用上「'+missing.join('」「')+'」。':clues.length?'':'\n暂缺释义，可以先看提示，稍后编辑词卡。');
    const en=[...new Set(parts.map(p=>p.en))].join('\n');
    const file=selected[0].ref?.file;
    const name=documentTitles[game.id]?.[file];
    let source=scene.source;
    if(name&&selected.every(t=>t.ref?.file===file)){
      const numbers=[...new Set(selected.map(t=>t.ref.line).filter(Number.isInteger))];
      if(name!==scene.title)source+=' · '+name;
      if(numbers.length)source+=' · 第 '+numbers.join('、')+' 段';
    }
    return {...scene,source:safeZh(source,targets),targets,parts,zh:safeZh(zh,targets),en,title:safeZh(scene.title,targets),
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
  return {gloss,contextGloss,matchCue,sceneFor,titleFor,partFor,refFor,build,exercise,image,dueCount,roundFor,safeZh};
})();
