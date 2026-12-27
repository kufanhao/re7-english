// Run with node --test tests/study.cjs. No network or personal material needed.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const names=['dialogues','catalog','source-reader','line-index','concordance','lexicon-data','lexicon','document-titles','scene-art','recall'];
const scope=vm.createContext({
  isText:s=>typeof s==='string'&&!!s.trim(),tidy:s=>s.trim().toLowerCase(),
  chapterTitle:ch=>ch.label,study:{rounds:{}},day:()=>5,
  sceneKey:(g,s)=>g.id+'/'+s.id,targetPattern:([word])=>new RegExp(word,'gi'),
});
for(const name of names)vm.runInContext(read(name+'.js'),scope,{filename:name+'.js'});
const {works,sourceIndex,Concordance,Lexicon,Recall,sceneArt,documentTitles}=vm.runInContext(
  '({works,sourceIndex,Concordance,Lexicon,Recall,sceneArt,documentTitles})',scope);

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
