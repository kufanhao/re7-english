// Run with node --test tests/study.cjs. No network or personal material needed.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const names=['dialogues','catalog','source-reader','line-index','concordance','lexicon-data','lexicon','document-titles','scene-art','scene-prompts','line-translations','idioms','recall'];
const scope=vm.createContext({
  isText:s=>typeof s==='string'&&!!s.trim(),tidy:s=>s.trim().toLowerCase(),
  chapterTitle:ch=>ch.label,study:{rounds:{}},day:()=>5,
  sceneKey:(g,s)=>g.id+'/'+s.id,targetPattern:([word])=>new RegExp(word,'gi'),
});
for(const name of names)vm.runInContext(read(name+'.js'),scope,{filename:name+'.js'});
const {works,sourceIndex,Concordance,Lexicon,Recall,sceneArt,documentTitles,scenePrompts}=vm.runInContext(
  '({works,sourceIndex,Concordance,Lexicon,Recall,sceneArt,documentTitles,scenePrompts})',scope);
const translations=vm.runInContext('lineTranslations',scope);

test('page controls are unique and shared navigation has no missing targets',()=>{
  const html=read('RE7 英文对白复习.html');
  const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
  const all=new Set(ids);
  assert.equal(all.size,ids.length);
  for(const [,id] of html.matchAll(/\b(?:for|aria-controls|aria-labelledby)="([^"]+)"/g))assert.ok(all.has(id),id);
  for(const script of [html,...['anchor','entry','batch','library','study-tools','photos','vault','journey','contexts','viewer','voices/playback'].map(n=>read(n+'.js'))]){
    for(const [,id] of script.matchAll(/\$\('([^']+)'\)/g))assert.ok(all.has(id),id);
  }
});

test('a deleted legacy source cannot change the grade of a different occurrence',()=>{
  const older={word:'term',place:'Archive'},other={word:'term',place:'Call'};
  const ui=vm.createContext({
    works,localStorage:{getItem:()=>null},$:()=>({}),tidy:scope.tidy,
    readings:[{place:'Archive',words:[['term']]}],cards:[other,older],cardGameId:()=>'re7'
  });
  vm.runInContext(read('anchor.js'),ui);
  assert.equal(ui.linkedCard({},'term'),older);
  ui.cards.pop();
  assert.equal(ui.linkedCard({},'term'),undefined);
});

test('the selected occurrence controls the highlighted sense and idiom',()=>{
  for(const [id,term,chapter,line,meaning] of [
    ['uc4','relief',6,138,'松了口气'],['ucll','relief',4,144,'浮雕'],['re3','on steroids',0,26,'强化版']
  ]){
    const game=works.find(g=>g.id===id);
    const hit=Concordance.occurrences(game,chapter,term).find(r=>r.line===line);
    assert.ok(hit);
    if(hit.unverified)assert.equal(Recall.sentenceFor(game,hit,term),undefined);
    const verified={...hit,unverified:false};
    assert.equal(Recall.contextGloss(verified,term,game),meaning);
    assert.ok(Recall.markedText(Recall.sentenceFor(game,verified,term)).includes('【'+meaning+'】'));
  }
});

test('the series link stays separate from the cover preview and still opens the script after practice',()=>{
  const links=[];
  const ui=vm.createContext({
    works,scenePrompts,
    localStorage:{getItem:()=>null},
    create:()=>({children:[],style:{setProperty(){}},append(...nodes){this.children.push(...nodes)}}),
    zoomButton:image=>({image}),
    $:id=>id==='gameTiles'?{append:slot=>{
      const [link,preview]=slot.children;
      if(preview)assert.ok(preview.image.src.endsWith('-cover.jpg'));
      links.push(link.href);
    }}:{}
  });
  vm.runInContext(read('anchor.js'),ui);
  const groups=new Map();
  for(const work of works){
    if(!groups.has(work.series))groups.set(work.series,[]);
    groups.get(work.series).push({...work,scenes:[]});
  }
  for(const members of groups.values()){
    const first=members[0],cover={title:first.title,art:first.art};
    ui.renderTile(cover,members);
    first.scenes.push({id:'test'});
    ui.renderTile(cover,members);
    const destination='#resources/'+first.id;
    assert.deepEqual(links.splice(0),[destination,destination]);
  }
  ui.renderTile({title:'Local'},[{id:'custom',scenes:[{id:'test'}]}]);
  assert.deepEqual(links,['#game/custom']);
});

test('each suggested expression has a gloss, pronunciation and a source candidate',()=>{
  for(const g of works){
    for(const [i,ch] of g.chapters.entries()){
      for(const [,word] of ch.rows){
        const entry=Lexicon.lookup(word);
        assert.ok(entry.zh,word);
        assert.match(entry.ipa,/^\/.+\/$/,word);
        assert.ok(Concordance.candidates(g,String(i),word).length,g.id+' '+word);
      }
    }
  }
});
test('file names and scene images resolve within their game',()=>{
  for(const g of works){
    for(const f of sourceIndex[g.id].files)assert.ok(documentTitles[g.id]?.[f.slug],f.slug);
    for(const shot of sceneArt[g.id]){
      assert.ok(g.chapters[shot.chapter]);
      if(shot.archive)assert.ok(documentTitles[g.id]?.[shot.term],shot.term);
      assert.match(shot.page,/^https:\/\//);
      assert.match(shot.image,/^https:\/\//);
      const bytes=fs.readFileSync(path.join(__dirname,'..','assets','scenes',g.id,shot.file));
      assert.equal(bytes.readUInt16BE(0),0xffd8,shot.file);
    }
  }
});
test('documents never use archive thumbnails or fallback chapter stills',()=>{
  const photos=vm.runInContext(read('photos.js')+';ScenePhotos',vm.createContext({
    window:{},document:{addEventListener(){}},sceneArt,
    isText:scope.isText,tidy:scope.tidy,create:()=>({})
  }));
  for(const g of works){
    for(const file of sourceIndex[g.id].files){
      const ref={kind:'file',chapter:file.ch[0],file:file.slug};
      assert.equal(photos.art(g,ref),undefined);
      assert.equal(photos.picture(g,ref),null);
    }
  }
  const g=works.find(game=>game.id==='re7');
  assert.equal(photos.picture(g,{kind:'file',chapter:1},'feast'),null);
  assert.equal(photos.picture(g,{file:'unknown',chapter:1},'feast'),null);
  assert.match(photos.picture(g,{kind:'line',chapter:1},'feast').src,/1-feast\.jpg/);
});
test('nearby lines form one exercise while distant lines and other chapters stay separate',()=>{
  const g={...works[0],scenes:[]};
  const cards=['dark','light','river','rain'].map((word,i)=>({
    word,place:g.title,serial:i+1,due:i===1?6:5,note:Lexicon.lookup(word).zh,
    origin:{kind:'line',chapter:i===3?1:0,line:[22,24,38,22][i],term:word,who:'Test'}
  }));
  Recall.build(g,cards);
  assert.equal(g.scenes.length,3);
  const pair=g.scenes.find(s=>s.members.length===2);
  assert.equal(Recall.dueCount(pair),1);
  const round=Recall.exercise(g,pair);
  assert.equal(round.targets.length,1);
  assert.equal(round.targets[0][0],'dark');
  assert.ok(!round.zh.includes('dark'));
  assert.equal(Recall.exercise(g,pair,true).targets.length,2);
});
test('matching personal scene names group only within a chapter',()=>{
  const g={...works[0],scenes:[]};
  const cards=['sky','wind','rain'].map((word,i)=>({
    word,place:g.title,sceneName:'天气',serial:i+1,due:5,note:Lexicon.lookup(word).zh,
    origin:{kind:'clip',chapter:i===2?1:0,term:word,text:word}
  }));
  Recall.build(g,cards);
  assert.equal(g.scenes.length,2);
  assert.equal(g.scenes.find(s=>s.id==='auto-1').targets.length,2);
});

// Counts come from the input used to build line-index.js. The vocabulary
// index stores only the first occurrence, so max(term position) is insufficient.
const chapterLengths={
  re7:[80,98,45,20,38,94,18,184,126,73],
  re2:[38,89,94,107,114,12,24,105,96,127,39,99,105,96,117,14,22,94,107,123,23,0],
  re3:[93,63,19,49,54,20,68,22,68],
  re8:[61,169,59,39,30,67,13,78,206,358,10],
  re4:[47,26,20,27,59,69,79,40,80,43,108,35,21,100,33,63,300,64,39],
  re9:[96,34,4,48,90,25,34,58,19,35,88,69,33,40,123],
  uc4:[52,158,269,95,222,168,301,152,266,285,345,371,196,72,94,180,288,211,194,157,221,23,252,68],
  ucll:[49,111,180,93,383,278,76,304,336,208],
  tlou1:[127,262,79,273,152,148,235,94,207,45,112,32],
  leftbehind:[16,219,37,209,77,29],
  tlou2:[843,995,526,236,130,918,348,403,154,207,23],
};
test('every original line and subtitle resolves to its own chapter and scene',()=>{
  let total=0,segments=0;
  for(const g of works){
    const data=scenePrompts[g.id],lengths=chapterLengths[g.id];
    assert.equal(data.chapters.length,g.chapters.length);
    assert.equal(lengths.length,g.chapters.length);
    for(const [i,rows] of data.chapters.entries()){
      let previous=0;const n=lengths[i],idx=sourceIndex[g.id].chapters[i];
      if(idx.ids)assert.equal(data.subtitleIds[i].length,idx.ids.length);
      for(const [end,title,zh] of rows){
        assert.ok(Number.isInteger(end)&&end>previous&&end<=n,g.id+'/'+i);
        assert.match(title,/[\u3400-\u9fff]/);
        assert.match(zh,/[\u3400-\u9fff]{2}/);
        for(let line=previous+1;line<=end;line++){
          const ref={chapter:i,line,kind:idx.ids?'subtitle':'line',sourceId:data.subtitleIds?.[i][line-1]};
          const scene=Recall.sceneFor(g,ref);
          assert.equal(scene.title,title);assert.equal(scene.line,line);
          assert.equal(scene.prompt,zh);total++;
        }
        segments++;previous=end;
      }
      assert.equal(previous,n,g.id+'/'+i+' end');
      assert.equal(Recall.sceneFor(g,{chapter:i,line:n+1,kind:'line'}),undefined);
      // A hit in the offline vocabulary index should work without a text request.
      for(const encoded of Object.values(idx.terms))assert.ok(Recall.sceneFor(g,{chapter:i,line:encoded>>8,kind:'line'}));
      if(data.alternate){
        assert.equal(data.alternate[i].length,sourceIndex[g.id].backup.matches[i].length);
        for(const [j,line] of data.alternate[i].entries()){
          const mapped=Recall.sceneFor(g,{chapter:i,line:j+1,kind:'line',sourceId:'alternate'});
          if(!line)assert.equal(mapped,undefined);else assert.equal(mapped.line,line);
        }
      }
    }
  }
  assert.equal(total,19810);assert.equal(segments,1783);
});
test('every dialogue row has Chinese sentences with valid in-chapter word IDs and offsets',()=>{
  let rows=0,count=0;
  for(const g of works){
    const chapters=translations[g.id];
    assert.deepEqual(Array.from(chapters,ch=>ch.length),chapterLengths[g.id]);
    for(const [chapter,lines] of chapters.entries()){
      const terms=sourceIndex[g.id].chapters[chapter].terms;
      const vocabulary=Object.keys(terms).sort();
      const firstHit=new Map();
      for(const [j,line] of lines.entries()){
        assert.ok(line.length);rows++;
        for(const [index,s] of line.entries()){
          const text=s[0];count++;
          assert.match(text,/[\u3400-\u9fff]/);
          assert.equal(s.length%3,1);
          let previous=-1,marked=false;
          for(let i=1;i<s.length;i+=3){
            const id=s[i],a=s[i+1],b=s[i+2];
            assert.ok(id>previous&&id<vocabulary.length&&Number.isInteger(id));
            previous=id;
            if(!firstHit.has(id))firstHit.set(id,j+1);
            assert.ok(Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b<=text.length);
            if(!b){assert.equal(a,0);continue}
            assert.ok(b>a);
            if(!marked){
              const hit=Recall.sentenceFor(g,{kind:'line',chapter,line:j+1,term:vocabulary[id],sentenceIndex:index});
              assert.equal(hit.text,text);
              assert.equal(hit.text.slice(...hit.ranges[0]),text.slice(a,b));
              marked=true;
            }
          }
          assert.ok(marked,g.id+' '+chapter+'/'+(j+1)+' · '+text);
        }
      }
      for(const [id,t] of vocabulary.entries())assert.equal(firstHit.get(id),terms[t]>>8,g.id+' '+t);
    }
  }
  assert.deepEqual([rows,count],[19810,38262]);
});
test('translate the selected sentence, merge shared meanings and keep reference order',()=>{
  const g={...works.find(w=>w.id==='re7'),scenes:[]};
  const cards=['codex','wrist','shut up','stay alive'].map((word,i)=>({
    word,note:'词义',place:'主屋',serial:i+1,due:5,
    origin:{kind:'line',chapter:1,line:23,term:word,who:'Zoe',
      text:i<2?'wrist and codex':'shut up and stay alive'}
  }));
  Recall.build(g,cards);
  const call=Recall.exercise(g,g.scenes[0]);
  assert.equal(call.sentences.length,2);
  const bold=row=>Array.from(row.ranges,span=>row.text.slice(...span));
  assert.deepEqual(bold(call.sentences[0]),['活命','闭嘴']);
  assert.deepEqual(bold(call.sentences[1]),['手腕','腕式生命体征监测器']);
  assert.doesNotMatch(call.zh,/尝试用上/);
  assert.match(call.en,/^shut up.*\nwrist/);
  cards[0].due=9;
  const due=Recall.exercise(g,g.scenes[0]);
  assert.deepEqual(bold(due.sentences[1]),['手腕']);
  assert.equal(call.sentences[1].ranges.length,2);
});
test('resolve subtitle IDs and alternative rows, guard unknown clips and untranslated words',()=>{
  const g=works.find(w=>w.id==='re7');
  const ref={kind:'line',chapter:1,line:23,term:'codex'};
  const alt=scenePrompts.re7.alternate[1].indexOf(23)+1;
  assert.ok(alt);
  const get=r=>Recall.sentenceFor(g,{...ref,...r});
  assert.equal(get({sourceId:'alternate',line:alt}).text,get({}).text);
  assert.equal(get({kind:'clip'}),undefined);
  assert.equal(get({unverified:true}),undefined);
  assert.equal(get({term:'otherword'}),undefined);
  assert.equal(get({term:'the'}).ranges.length,0);
  const first=works.find(w=>w.id==='tlou1');
  const raw=Concordance.candidates(first,'','contractor')[0];
  const sourceId=scenePrompts.tlou1.subtitleIds[raw.chapter][raw.line-1];
  const hit=Recall.sentenceFor(first,{...raw,kind:'subtitle',chapter:7,sourceId});
  assert.equal(hit.text.slice(...hit.ranges[0]),'承包商');
  assert.equal(hit.chapter,raw.chapter);
  const rows=[[0,'A','Okay. Mr. North… please come back. Okay!']];
  const [match]=Concordance.findLines(rows,0,'North');
  assert.equal(match.text,'Mr. North… please come back.');
  assert.equal(match.sentenceIndex,1);
});
test('local corrections merge with other cards and never mutate the shared translation',()=>{
  const game={...works.find(w=>w.id==='re7'),scenes:[]};
  const items=['wrist','codex'].map((word,i)=>({
    serial:20+i,due:4,word,place:'主屋',note:'提示',
    origin:{kind:'line',chapter:1,line:23,term:word}
  }));
  items[1].sentenceZh='你手腕上的是【生命体征仪】。';
  Recall.build(game,items);
  const edited=Recall.exercise(game,game.scenes[0]);
  assert.equal(edited.sentences.length,1);
  assert.equal(Recall.markedText(edited.sentences[0]),'你【手腕】上的是【生命体征仪】。');
  delete items[1].sentenceZh;
  const source=Recall.exercise(game,game.scenes[0]);
  assert.match(Recall.markedText(source.sentences[0]),/【腕式生命体征监测器】/);
  for(const invalid of ['词句','一【二','【】','【一【二】','【一】二】'])assert.equal(Recall.readCorrection(invalid),undefined);
});
test('all indexed documents have a summary, with detailed paragraph overrides',()=>{
  let count=0;
  for(const g of works){
    for(const f of sourceIndex[g.id].files){
      const ref={kind:'file',file:f.slug,chapter:f.ch[0],line:1,term:'test'};
      const part=Recall.partFor(g,{word:'test',note:'测试'},ref);
      assert.equal(part.promptSource,'预写情境',g.id+'/'+f.slug);
      assert.match(part.prompt,/[\u3400-\u9fff]{2}/);count++;
    }
  }
  assert.equal(count,438);
  const g=works.find(w=>w.id==='re7'),card={word:'shore up',note:'加固'};
  const ref=Concordance.candidates(g,'',card.word).find(x=>x.file==='jacks-journal');
  assert.match(Recall.partFor(g,card,ref).prompt,/屋顶/);
});
test('group actual conversations across gaps, split neighboring scenes and preserve drafts',()=>{
  const game=()=>({...works.find(w=>w.id==='re7'),scenes:[]});
  const cards=['codex','deputy','wrist','officer'].map((word,i)=>({
    word,serial:i+1,level:2,due:5,place:'主屋',note:'提示',
    origin:{kind:'line',term:word,chapter:1,line:[23,41,23,25][i]}
  }));
  const g=game();Recall.build(g,cards);
  assert.equal(g.scenes.length,3);
  const call=Recall.exercise(g,g.scenes.find(s=>s.id==='auto-1'));
  assert.equal(call.members.length,2);assert.match(call.title,/佐伊/);
  assert.equal((call.zh.match(/佐伊/g)||[]).length,1);
  assert.match(call.zh,/手腕/);
  assert.equal(Recall.partFor(g,{...cards[0],promptZh:'自己的场景'},cards[0].origin).prompt,'自己的场景');
  const a=game();
  Recall.build(a,[15,24].map((line,i)=>({...cards[i],origin:{kind:'line',chapter:0,line,term:cards[i].word}})));
  assert.equal(a.scenes.length,1);
  const draft={members:[4,1],phase:'write',text:'partial',hints:[0,1],ratings:[-1,-1]};
  scope.study.rounds['re7/auto-1']=draft;
  try{
    const b=game();Recall.build(b,cards);
    const round=Recall.exercise(b,b.scenes.find(s=>s.id==='auto-1'));
    assert.deepEqual(Array.from(round.members,c=>c.serial),[4,1]);
    assert.equal(Recall.roundFor(round,draft),draft);
  }finally{delete scope.study.rounds['re7/auto-1']}
});
test('distinct occurrences, fallback transcript slots and unknown clips stay separate',()=>{
  const g=works.find(w=>w.id==='re7');
  const rows=Array.from({length:27},()=>[1,'Voice','word']);
  const lines=Concordance.findLines(rows,1,'word','line',r=>Recall.sceneFor(g,r)?.key);
  assert.ok(lines.some(r=>r.line===21)&&lines.some(r=>r.line===25));
  const [alt]=Concordance.findLines([[1,'Voice','word','alternate',8]],1,'word');
  assert.equal(alt.line,8);
  assert.equal(Recall.sceneFor(g,{...alt,unverified:true}),undefined);
  assert.equal(Recall.sceneFor(g,{...alt,kind:'clip'}),undefined);
  const first=works.find(w=>w.id==='tlou1');
  const sub={kind:'subtitle',chapter:1,line:1,corrected:true,sourceId:scenePrompts.tlou1.subtitleIds[0][30]};
  assert.match(Recall.sceneFor(first,sub).title,/手表/);
  assert.equal(Recall.sceneFor(first,{...sub,sourceId:'unknown'}),undefined);
});
