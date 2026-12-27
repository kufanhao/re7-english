// Derive the journal from the same card objects and scene links used by practice.
// A completion snapshot contains counts only. It never affects scheduling.
const Journey=(()=>{
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
  function validCompletions(value){
    return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([id,x])=>
      safeID(id)&&x&&count(x.day)&&x.day<1000000&&
      ['total','independent','assisted','again','phrases','knownPhrases','scenes'].every(k=>count(x[k]))&&
      x.total>=x.independent+x.assisted+x.again&&x.knownPhrases<=x.phrases&&x.knownPhrases<=x.independent&&x.phrases<=x.total);
  }
  function metrics(data){
    const rated=data.independent+data.assisted+data.again;
    return {...data,rated,unrated:data.total-rated,needs:data.assisted+data.again,
      rate:rated?Math.round(1000*data.independent/rated)/10:null};
  }
  function snapshot(items,results,scenes,today){
    const x={day:today,total:items.length,independent:0,assisted:0,again:0,phrases:0,knownPhrases:0,scenes};
    for(const c of items){
      const rating=results.get(c.serial);
      const phrase=c.word.trim().split(/\s+/).length>1;
      if(phrase)x.phrases++;
      if(rating===0){x.independent++;if(phrase)x.knownPhrases++}
      if(rating===1)x.assisted++;
      if(rating===2)x.again++;
    }
    return x;
  }
  function scores(game,items,prior=new Map()){
    const results=new Map();
    const record=(id,rating,stamp)=>{
      if(![0,1,2].includes(rating)||!count(stamp)||prior.get(id)>stamp)return;
      prior.set(id,stamp);results.set(id,rating);
    };
    // Older backups have a completed round per exercise, sometimes grading
    // just a subset. Resolve those by serial even after regrouping.
    for(const [key,r] of Object.entries(study.rounds)){
      if(!key.startsWith(game.id+'/')||r.phase!=='done'||!r.last)continue;
      if(r.members){
        r.members.forEach((id,i)=>record(id,r.ratings[i],r.last));
      }else{
        const s=game.scenes.find(s=>!s.auto&&key===sceneKey(game,s));
        s?.targets.forEach(([w],i)=>{
          const c=linkedCard(s,w);
          if(c)record(c.serial,r.ratings[i],r.last);
        });
      }
    }
    for(const c of items)if(c.lastRecall)record(c.serial,c.lastRecall.rating,c.lastRecall.day);
    return results;
  }
  // Older backups stored the last grade only on the exercise. Preserve it
  // before a fresh draft replaces that exercise, including members not due.
  function preserveGrades(game){
    const items=cards.filter(c=>(cardGameId(c)||'free')===game.id);
    const dates=new Map(),results=scores(game,items,dates);
    const changed=items.filter(c=>results.has(c.serial)&&!c.lastRecall);
    if(!changed.length)return true;
    for(const c of changed)c.lastRecall={day:dates.get(c.serial),rating:results.get(c.serial)};
    if(saveLocal())return true;
    for(const c of changed)delete c.lastRecall;
    return false;
  }
  function summary(game,all=cards){
    const items=all.filter(c=>(cardGameId(c)||'free')===game.id);
    const results=scores(game,items);
    const chapters=(game.chapters||[]).map((ch,i)=>({index:i,title:chapterTitle(ch),entries:[],members:new Set()}));
    const loose={index:'',title:game.chapters?.length?'未指定章节':'个人情节',entries:[],members:new Set()};
    const topics=new Set();
    for(const s of game.scenes){
      const members=s.auto?s.members:s.targets.map(([w])=>linkedCard(s,w)).filter(Boolean);
      const refs=s.auto?s.refs:members.map(c=>Recall.refFor(c,game));
      const ref=refs.find(Boolean);
      const chapter=chapters[s.chapter]||chapters[ref?.chapter]||loose;
      const first=members[0];
      const row=Recall.sceneFor(game,ref);
      let identity;
      if(!s.auto)identity='authored/'+s.id;
      else if(first?.sceneName)identity='named/'+chapter.index+'/'+tidy(first.sceneName);
      else if(row)identity='scene/'+chapter.index+'/'+row.key;
      else if(ref?.file)identity='file/'+ref.file;
      else if(ref?.text)identity='clip/'+chapter.index+'/'+tidy(ref.text);
      else if(ref?.kind==='cue'&&ref.title)identity='cue/'+chapter.index+'/'+ref.title;
      if(identity&&members.length)topics.add(identity);
      for(const c of members)chapter.members.add(c);
      const line=Math.min(...refs.map(r=>Recall.sceneFor(game,r)?.line||Infinity));
      chapter.entries.push({s,members,line,st:available(game,s)});
    }
    if(loose.entries.length||!chapters.length)chapters.push(loose);
    for(const ch of chapters){
      ch.entries.sort((a,b)=>a.line-b.line||(a.members[0]?.serial||0)-(b.members[0]?.serial||0));
      ch.pending=ch.entries.filter(x=>x.st.pending||x.st.due).length;
    }
    return {game,items,results,chapters,counts:snapshot(items,results,topics.size,day())};
  }

  const titleBar=(title,detail)=>{
    const bar=create('div',undefined,'journalHeading row between'),name=create('div');
    name.append(create('h2',title),create('p',detail));
    bar.append(name);return bar;
  };
  const empty=(game,host)=>{
    const box=create('div',undefined,'journalEmpty');
    box.append(create('h3','还没有本作的词卡'),create('p','保存第一个表达后，这里会自动更新。'));
    if(game.series)box.append(localLink(archiveURL(game),'从推荐场景开始 →'));
    else box.append(button('记词',()=>$('newCard').click(),'tiny'));
    host.append(box);
  };
  const openChapters=new Map(),filtered=new Set();
  function trackScene(game,{s,members,st}){
    const row=create('div',undefined,'trackScene');
    const link=localLink(sceneURL(game,s),'','trackJump');
    const count=members.length||s.targets.length;
    const desc=create('span',undefined,'trackText');
    desc.append(create('strong',s.title),create('small',count+' 个表达'));
    const status=create('span',st.label+' →','trackStatus');
    if(st.due||st.pending)status.classList.add('ready');
    link.append(desc,status);row.append(link);
    if(members.length){
      const peek=create('details',undefined,'trackWords');
      const show=create('summary','查看表达');
      const list=create('div',undefined,'row');
      for(const card of members){
        const chip=button(card.word,()=>openWord(card),'tiny');
        chip.title='在生词本中查看 '+card.word;
        list.append(chip);
      }
      peek.append(show,list);row.append(peek);
    }
    return row;
  }
  function openWord(c){
    location.hash='#vocabulary';
    window.addEventListener('hashchange',()=>{
      resetList();$('filterWords').value='#'+c.serial;renderList();
      const btn=$('saved').querySelector('.wordtext');
      btn?.click();btn?.focus();
    },{once:true});
  }
  function timeline(data,index){
    const {game,items,chapters}=data,host=$('timeline');
    host.replaceChildren();
    const logged=chapters.filter(ch=>ch.members.size);
    const linked=logged.filter(ch=>ch.index!=='').length;
    const prefix=game.chapters?.length?'已记录 '+linked+' / '+game.chapters.length+' 章　·　':'';
    const top=titleBar('我的游戏时间轴',prefix+items.length+' 个表达');
    host.append(top);
    if(!items.length)filtered.delete(game.id);
    let chosen=chapters.find(ch=>ch.index!==''&&String(ch.index)===index);
    if(!chosen)chosen=chapters.find(ch=>ch.pending)||logged[0];
    const saved=openChapters.get(game.id)||new Set(chosen?[chosen.index]:[]);
    if(chosen&&(index!==undefined||!logged.some(ch=>saved.has(ch.index))))saved.add(chosen.index);
    openChapters.set(game.id,saved);
    if(logged.length&&logged.length<chapters.length){
      const label=create('label',undefined,'logOnly'),box=create('input');
      box.type='checkbox';box.checked=filtered.has(game.id);
      box.onchange=()=>{
        if(box.checked)filtered.add(game.id);else filtered.delete(game.id);
        for(const el of host.querySelectorAll('.trackChapter.isEmpty'))el.hidden=box.checked;
      };
      label.append(box,'只看有记录的章节');top.append(label);
    }
    const list=create('div',undefined,'track');host.append(list);
    for(const ch of chapters){
      const has=ch.entries.length>0;
      const node=create('details',undefined,'trackChapter'+(!has?' isEmpty':''));
      node.dataset.chapter=ch.index;
      const head=create('summary'),label=create('span',undefined,'trackLabel');
      label.append(create('strong',ch.title));
      if(has)label.append(create('small',ch.entries.length+' 段练习'+(ch.pending?' · '+ch.pending+' 段待练':'')));
      const qty=create('span',has?ch.members.size+' 个表达':'尚未记录','trackQty');
      head.append(label,qty);node.append(head);list.append(node);
      node.hidden=!has&&filtered.has(game.id);
      const show=()=>{
        if(!node.open||node.childElementCount>1)return;
        const area=create('div',undefined,'trackEntries');
        for(const row of ch.entries)area.append(trackScene(game,row));
        if(ch.index!=='')area.append(localLink(archiveURL(game,ch.index),has?'查本章对白 →':'去本章找对白、记词 →','chapterSource'));
        else if(!has)empty(game,area);
        node.append(area);
      };
      node.open=saved.has(ch.index);show();
      node.ontoggle=()=>{
        if(node.open){saved.add(ch.index);show()}else saved.delete(ch.index);
      };
    }
    if(index!==undefined)requestAnimationFrame(()=>{
      const node=Array.from(list.children).find(n=>n.dataset.chapter===index);
      if(node?.isConnected&&!node.hidden)node.scrollIntoView({block:'nearest'});
    });
  }

  const rateLabel=d=>d.rate===null?'—':d.rate+'%';
  function scorecard(d){
    const box=create('div',undefined,'scorecard');
    const left=create('div',undefined,'scoreFocus');
    const ring=create('div',undefined,'scoreRing');
    ring.style.setProperty('--angle',(d.rate||0)+'%');
    const value=create('span');
    value.append(create('b',rateLabel(d)),create('small','独立回忆率'));
    ring.append(value);
    left.append(ring,create('p',d.rated?'已自评 '+d.rated+' / '+d.total+' 个表达':'完成一次自评后显示回忆率'));
    const body=create('div',undefined,'scoreBody'),totals=create('div',undefined,'scoreTotals');
    for(const [label,n] of [['收录表达',d.total],['关联情节',d.scenes],['独立想起的词组',d.knownPhrases+' / '+d.phrases]]){
      const tile=create('div');tile.append(create('span',label),create('b',String(n)));totals.append(tile);
    }
    const strip=create('div',undefined,'scoreStrip'),keys=create('div',undefined,'scoreKeys');
    strip.setAttribute('aria-hidden','true');
    for(const [label,n,cls] of [['独立想起',d.independent,'mastered'],['提示后想起',d.assisted,'prompted'],['还需练习',d.again,'repeat'],['未自评',d.unrated,'unrated']]){
      const fill=create('i',undefined,cls);
      fill.style.width=(100*n/(d.total||1))+'%';strip.append(fill);
      const row=create('div');
      row.append(create('i',undefined,cls),create('span',label),create('b',n));
      keys.append(row);
    }
    body.append(totals,strip,keys);
    const note=create('p',undefined,'scoreFoot');
    note.append(create('strong','仍需巩固 '+d.needs+' 个'),document.createTextNode('　含提示后想起和还需练习的表达。'));
    body.append(note);box.append(left,body);
    return box;
  }
  function comparisons(data){
    const mine=data.game.id;
    const present=new Set(cards.map(c=>cardGameId(c)||'free'));
    const rows=games().filter(g=>present.has(g.id)).map(g=>g.id===mine?data:summary(g));
    if(rows.length<2)return;
    rows.sort((a,b)=>b.counts.total-a.counts.total);
    const list=create('section',undefined,'journalPanel workCompare');
    list.append(create('h3','各作学习进度'));
    const table=create('table'),header=create('tr');
    for(const label of ['作品','收录表达','独立想起','回忆率'])header.append(create('th',label));
    table.append(header);
    for(const {game,counts} of rows){
      const tr=create('tr'),title=create('td'),d=metrics(counts);
      const link=localLink('#report/'+game.id,game.title);
      if(game.id===mine)link.setAttribute('aria-current','page');
      title.append(link);
      const bar=create('td'),track=create('span',undefined,'compareTrack'),fill=create('i');
      fill.style.width=(100*d.total/rows[0].counts.total)+'%';track.append(fill);
      bar.append(track,document.createTextNode(String(d.total)));
      tr.append(title,bar,create('td',d.independent),create('td',rateLabel(d)));table.append(tr);
    }
    list.append(table);return list;
  }
  function practiceOptions(data){
    const {game,items,results}=data;
    const owned=new Set(items);
    const groups=ContextPractice.groups(cards).filter(g=>g.some(c=>owned.has(c)));
    const revisit=items.filter(c=>[1,2].includes(results.get(c.serial))).sort((a,b)=>b.serial-a.serial);
    const options=create('div',undefined,'reviewOptions');
    if(revisit.length){
      const list=create('section',undefined,'journalPanel');
      list.append(create('h3','再练一次'));
      const selected=new Set();
      for(const c of revisit){
        const target=findPractice(c);
        if(!target||selected.has(target))continue;
        const scene=game.scenes.find(s=>sceneURL(game,s)===target);
        if(!scene)continue;
        selected.add(target);
        const row=localLink(target,'','reportLink');
        row.append(create('strong',scene.title),create('span','回译 →'));list.append(row);
        if(selected.size>=4)break;
      }
      if(selected.size)options.append(list);
    }
    const list=create('section',undefined,'journalPanel');
    const repeated=groups.map(g=>({card:g.find(x=>owned.has(x)),n:g.length})).sort((a,b)=>b.n-a.n);
    const optionsForContext=repeated.slice(0,4);
    if(!optionsForContext.length){
      const single=items.slice().sort((a,b)=>b.serial-a.serial).slice(0,20).find(c=>ContextPractice.available(c));
      if(single)optionsForContext.push({card:single,n:1});
    }
    if(optionsForContext.length){
      list.append(create('h3','跨情景复习'));
      for(const {card,n} of optionsForContext){
        const r=button('',()=>ContextPractice.open(card),'reportLink');
        const title=create('strong',card.word);
        title.append(create('small',n>1?n+' 处记录':'选其他出处'));
        r.append(title,create('span','换个情景练 →'));list.append(r);
      }
      options.append(list);
    }
    return options;
  }
  function saveCompletion(game,counts){
    const old=study.completions;
    study.completions={...old};
    if(counts)study.completions[game.id]={...counts,day:day()};
    else delete study.completions[game.id];
    if(saveStudy())return true;
    study.completions=old;
    return false;
  }
  function report(data){
    const host=$('report'),{game,items,counts}=data;
    const saved=Object.hasOwn(study.completions||{},game.id)?study.completions[game.id]:undefined;
    host.replaceChildren();
    const bar=titleBar(saved?'通关学习报告':'学习报告',saved?'通关于 '+dateLabel(saved.day):'按本机词卡最近一次完成的自评统计');
    const actions=create('div',undefined,'row reportActions');
    bar.append(actions);host.append(bar);
    const status=create('p',undefined,'reportMessage');
    status.setAttribute('role','status');host.append(status);
    if(!items.length&&!saved){empty(game,host);const all=comparisons(data);if(all)host.append(all);return}
    let chosen=saved||counts;
    const display=create('div');
    const print=()=>display.replaceChildren(scorecard(metrics(chosen)));
    const stage=create('div',undefined,'segments row');
    if(saved){
      const picks=[['通关时',saved],['当前',counts]];
      for(const [label,values] of picks){
        const b=button(label,()=>{
          chosen=values;
          Array.from(stage.children).forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
          print();
        });
        b.setAttribute('aria-pressed',String(chosen===values));stage.append(b);
      }
      actions.append(stage);
    }else{
      const finish=button('生成通关报告',()=>{
        if(saveCompletion(game,counts))report(data);
        else status.textContent='通关记录未保存，请先检查本机存储。';
      },'start');
      finish.title='保存今天的学习统计，之后的复习仍会更新当前进度';actions.append(finish);
    }
    const download=button('保存为图片',()=>{
      try{saveImage(game,metrics(chosen),chosen===saved)}
      catch{status.textContent='无法生成图片，请检查当前浏览器的下载设置。'}
    });
    actions.append(download);print();host.append(display);
    const about=create('details',undefined,'scoreAbout');
    about.append(create('summary','统计说明'),create('p','每张词卡按最近一次完成的自评计一次。同一表达在不同出处单独记词时分开统计。独立回忆率为独立想起的词卡数除以已自评词卡数，未自评的词不计入分母。词组按含空格的多词表达统计。'),
      create('p','同一段对白拆成多次练习也只算一段关联情节。通关报告保存生成当天的数字，之后的复习会更新当前统计。跨情景复习是额外练习，不改变自评或排期。'));
    if(saved)about.append(button('撤销通关标记',()=>{
      if(!confirm('撤销本作的通关日期和这份通关统计？词卡和复习进度都会保留。'))return;
      if(saveCompletion(game,null))report(data);
      else status.textContent='撤销未保存，请检查本机存储。';
    },'tiny'));
    host.append(about);
    if(items.length)host.append(practiceOptions(data));
    const all=comparisons(data);if(all)host.append(all);
  }

  // A shareable local image contains aggregate numbers, no terms, notes or IDs.
  function saveImage(game,d,finished){
    const canvas=create('canvas'),ctx=canvas.getContext('2d');
    canvas.width=1200;canvas.height=1320;
    const dark='#112f27',cream='#fcf9ef',gold='#f0c27c',teal='#216750';
    function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
    function label(s,x,y,size,color,weight=500,align='left',limit=1030){
      ctx.font=weight+' '+size+'px "PingFang SC",system-ui,sans-serif';
      ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(s,x,y,limit);
    }
    rect(0,0,1200,1320,cream);rect(0,0,1200,336,dark);
    label('ANCHOR  ENGLISH',82,97,31,gold,700);
    label(dateLabel(d.day),1118,97,30,cream,500,'right');
    label(game.title,78,206,71,cream,700);
    label(finished?'通关学习报告':'学习报告',82,277,34,gold);
    label('独立回忆率',82,438,37,teal,600);
    label(rateLabel(d),78,568,122,dark,760);
    label('已自评 '+d.rated+' / '+d.total+' 个表达',1118,550,32,teal,500,'right',545);
    let offset=82;
    for(const [n,color] of [[d.independent,teal],[d.assisted,'#c48d36'],[d.again,'#bb6554'],[d.unrated,'#d9ded5']]){
      const width=1036*n/(d.total||1);rect(offset,622,width,23,color);offset+=width;
    }
    const rows=[['收录表达',d.total],['关联情节',d.scenes],['独立想起的词组',d.knownPhrases+' / '+d.phrases],
      ['独立想起',d.independent],['仍需巩固',d.needs],['未自评',d.unrated]];
    for(const [i,[name,n]] of rows.entries()){
      const x=82+i%3*358,y=759+Math.floor(i/3)*189;
      label(name,x,y,32,'#53685b');label(n,x,y+83,61,dark,670,'left',345);
    }
    rect(82,1111,1036,2,'#c9cec5');
    label('仍需巩固的表达中，'+d.assisted+' 个提示后想起，'+d.again+' 个还需练习。',82,1189,30,teal,560);
    label('按最近一次自评统计，未自评的表达不计入回忆率。',82,1244,27,'#53685b');
    const a=create('a');
    a.download=game.title+'-'+(finished?'通关学习报告':'学习报告')+'-'+dateLabel(d.day).replaceAll('/','-')+'.png';
    a.href=canvas.toDataURL('image/png');a.click();
  }
  function render(game,page,index){
    const data=summary(game);
    if(page==='#timeline')timeline(data,index);
    else report(data);
  }
  return {render,summary,metrics,snapshot,scores,validCompletions,preserveGrades};
})();
