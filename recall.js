// Derive the exercise from the current cards instead of duplicating their schedule
// in a second store. Authored scenes always keep their IDs, progress and wording.
const Recall=(()=>{
  const documents={
    'newspaper-article-over-20-missing':['主屋里的失踪案报道','报纸提到当地接连有人失踪，警方在追查这些人的去向。'],
    'newspaper-article-missing-people':['客房的旧报纸','一份旧报纸提到了路易斯安那州的失踪事件。'],
    'jacks-journal':['杰克记下的风暴','杰克在日记里记下了风暴、洪水和附近居民的反应。'],
    'memo-about-relief':['狗头浮雕的线索','伊森发现，一份备忘录可能藏着打开大门的线索。'],
    'doctors-letter':['医生寄来的信','一封信向贝克家解释了检查结果和下一步的医疗安排。'],
    'zoes-investigation-notes':['佐伊的调查记录','佐伊在调查感染的原因，想办法让一家人恢复正常。'],
    'infection-report':['感染记录','研究人员写下了感染后出现的变化。'],
    'wrenwood-city-guide':['鹪木市旅行指南','格蕾丝调查旅馆时拿到了当地的旅行指南。'],
    'notice-of-closure':['旅馆停业通知','格蕾丝在旅馆读到有关停业的通知。'],
    'alyssas-journal':['母亲留下的记录','格蕾丝重新读到母亲记下的事情。']
  };
  // Short situational prompts keyed by public document and paragraph number.
  // The learner only sees the paragraphs linked to this round's cards.
  const passages={
    'newspaper-article-over-20-missing':{
      2:'一名来路易斯安那州旅行的大学生失去了音讯。州警已经开始搜寻她。',
      3:'过去两年，南部各地接到的失踪报案急剧增多。',
      4:'失踪的多是游客和流浪者，人数可能已经超过二十。',
      5:'警方怀疑有人作案，几起失踪案或许还有关联。他们准备增派人手，在当地加强盘问。'
    },
    'jacks-journal':{
      2:'听说又要来暴风雨了。',
      3:'上回风暴过后，光收拾屋子就够我忙的了。这回得把窗户钉牢，叫卢卡斯来帮我加固屋顶。',
      5:'水总算退了。我们住的房子没事，老屋却损坏得很厉害。',
      6:'卢卡斯正为一艘冲进沼泽河汊的大船大惊小怪。真有这回事的话，我得向县里的当局报告。',
      7:'明天我得亲自去看一看。'
    },
    'memo-about-relief':{
      2:'要是再有客人想跑，就把那几块狗头浮雕藏起来，叫他们出不了门。',
      4:'客厅里那座落地钟可以藏一块。',
      5:'另一块可以夹在娱乐室的书里。',
      6:'最后一块就藏在地下室的解剖室。'
    },
    'doctors-letter':{
      2:'上次来做检查已经是很久以前了，最近身体怎么样？',
      3:'医生看完了片子，发现颅骨内的阴影像是真菌组织。',
      4:'贝克太太听见的怪声和出现的幻觉，可能都跟这些东西有关。',
      5:'如果病因是寄生真菌，就得尽快清除。医生很担心她的健康。',
      6:'医生强烈建议她一收到信就来医院，接受进一步检查。'
    },
    'infection-report':{
      5:'霉菌靠吸收宿主的养分繁殖，逐步侵占体内的细胞。',
      6:'感染的副作用之一，是人体获得了惊人的再生能力。',
      9:'一旦霉菌侵入大脑，受试者就会听到怪声、出现幻觉，逐渐失去自主控制。',
      10:'继续下去，宿主会完全失去自我意识。',
      12:'当全身细胞都被侵占，感染者会失去人形，力量也会大得惊人。'
    }
  };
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
    if(ref?.kind==='file')return documents[ref.file]?.[0]||documentTitles[game.id]?.[ref.file]||'阅读档案 · 第 '+(ref.line||1)+' 段';
    if(!ref)return c.place.includes(' · ')?c.place.split(' · ').at(-1):'自由记录';
    if(game.id==='re7'&&ref.chapter===1&&ref.line>=19&&ref.line<=25)return '佐伊打来的电话';
    const cue=matchCue(game,ref,c.word);
    if(cue)return cue[0];
    if(ref.kind==='clip')return '补充的原文';
    const who=people[ref.who]||ref.who;
    return who?who+' 的对白':'场景片段 '+(ref.line||'');
  }
  function partFor(game,c,ref){
    const cue=matchCue(game,ref,c.word);
    const meaning=(c.note===Lexicon.lookup(c.word).zh&&contextGloss(ref,c.word))||gloss(c.word,c.note);
    let prompt=isText(c.promptZh)?c.promptZh:'';
    if(!prompt&&game.id==='re9'&&ref?.chapter===0&&ref.who==='Hotel Manager'&&/\boutage\b/i.test(ref.text||''))prompt='旅馆突然断电，经理向客人道歉。请替他说一句「刚才停电了，实在抱歉。」';
    if(!prompt&&game.id==='re7'&&ref?.chapter===1&&/\bcodex\b/i.test(ref.text||''))prompt='电话里，佐伊告诉伊森，手腕上的东西叫生命体征仪。';
    if(!prompt&&cue){
      const detail=cue[2].split('。').slice(1).join('。').trim();
      prompt=detail||cue[0];
    }
    if(!prompt&&ref?.kind==='file')prompt=(game.id==='re7'&&passages[ref.file]?.[ref.line])||documents[ref.file]?.[1];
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
  function identity(c,ref){
    const chapter=ref?.chapter??'';
    if(isText(c.sceneName))return ['name',chapter,tidy(c.sceneName)].join('|');
    if(ref?.kind==='file')return 'file|'+ref.file;
    if(ref?.kind==='clip')return 'clip|'+chapter+'|'+tidy(ref.text||c.word);
    if(ref?.kind==='subtitle'||ref?.sourceId==='alternate')return 'passage|'+chapter+'|'+(ref.sourceId!=='alternate'&&ref.sourceId||ref.text||ref.line);
    if(ref?.kind==='line'&&Number.isInteger(ref.line))return 'dialogue|'+chapter;
    return 'card|'+c.serial;
  }
  function build(game,items){
    const authored=game.scenes,claimed=new Set();
    for(const s of authored)for(const [w]of s.targets){
      const c=linkedCard(s,w);if(c)claimed.add(c);
    }
    const buckets=new Map();
    for(const card of items){
      if(claimed.has(card))continue;
      const ref=refFor(card,game),key=identity(card,ref);
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push({card,ref});
    }
    const scenes=[];
    for(const [key,bucket] of buckets){
      bucket.sort((a,b)=>(a.ref?.line||0)-(b.ref?.line||0)||a.card.serial-b.card.serial);
      let band=[];
      for(const item of bucket){
        // A single conversation may cover several consecutive lines. Never
        // merge a chapter wholesale or treat subtitle-table row IDs as time.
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
  return {gloss,contextGloss,matchCue,titleFor,partFor,refFor,build,exercise,image,dueCount,roundFor,safeZh};
})();
