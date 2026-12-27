// Offline behavioural checks for cross-context practice. Uses an isolated
// in-memory collection, including entries that share a game or source.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file+'.js'),'utf8');
const state=vm.createContext({
  cards:[],cardGameId:c=>c.customGame,isText:x=>typeof x==='string'&&!!x.trim(),
  tidy:x=>x.toLowerCase().trim(),readings:[],cardChapter:()=>'',
});
for(const name of ['dialogues','catalog','source-reader','line-index','concordance','lexicon-data','lexicon',
    'document-titles','scene-prompts','line-translations','idioms','recall','contexts']){
  vm.runInContext(read(name),state,{filename:name+'.js'});
}
const {works,Recall,Concordance,practice}=vm.runInContext(
  'function games(){return works};({works,Recall,Concordance,practice:ContextPractice})',state);
const game=id=>works.find(w=>w.id===id);
const line=(term,chapter,n)=>({kind:'line',chapter,line:n,term});
const make=(word,id,origin)=>({word,customGame:id,place:game(id).title,origin,level:2,due:24,note:'测试'});
test('the same term in different scenes is grouped across and within games',()=>{
  const shared=Concordance.occurrences(game('re7'),1,'shut up');
  const first=make('shut up','re7',{...shared[0],unverified:false});
  const second=make('shut up','re7',{...shared.find(x=>x.line===23),unverified:false});
  const duplicate={...second};
  const elsewhere=make('shut up','uc4',{kind:'clip',chapter:0,text:'Hey, shut up!',term:'shut up'});
  const repeated=make('shut up','uc4',{kind:'clip',chapter:1,text:'Hey, shut up.',term:'shut up'});
  state.cards=[first,second,duplicate,elsewhere,repeated,make('shut','uc4',line('shut',1,3))];
  const before=JSON.stringify(state.cards);
  assert.deepEqual(Array.from(practice.related(first)),[second,elsewhere]);
  const grouped=practice.groups();
  assert.equal(grouped.length,1);
  assert.deepEqual(Array.from(grouped[0]),[first,second,elsewhere]);
  assert.deepEqual(Array.from(practice.groups([second,duplicate])),[]);
  assert.equal(JSON.stringify(state.cards),before);
});
test('common inflections and phrase variants are accepted only as whole tokens',()=>{
  const p=practice;
  assert.equal(p.key('Hiding'),p.key('hidden'));
  assert.equal(p.key('running'),p.key('ran'));
  assert.equal(p.key('got out'),p.key('get out'));
  assert.ok(p.accepts('We got out just in time.','get out'));
  assert.ok(p.accepts('We ran home.','running'));
  assert.ok(p.accepts('Will you shut up?','shut up'));
  assert.ok(!p.accepts('Please shut the door.','shut up'));
  assert.ok(!p.accepts('It was warm.','arm'));
  assert.ok(!p.accepts('They had a wristwatch.','wrist'));
  assert.ok(!p.accepts('','wrist'));
});
test('no local copy required to offer new contexts, no empty practice for a single occurrence',()=>{
  const c=make('relief','re7',Concordance.candidates(game('re7'),'','relief')[0]);
  state.cards=[c];
  assert.equal(practice.related(c).length,0);
  assert.equal(practice.available(c),true);
  const card=make('backdrop','re7',line('backdrop',0,39));
  state.cards=[card];
  assert.equal(practice.available(card),false);
  assert.equal(practice.available(make('zzznosuchword','re7')),false);
});
test('a re-used quote and a duplicate scene via the fallback script are excluded',()=>{
  const g=game('re7');
  const chapter=1;
  const scene=Recall.sceneFor(g,line('wrist',chapter,23));
  const altIndex=vm.runInContext('scenePrompts.re7.alternate[1].indexOf(23)',state);
  const source=make('wrist','re7',line('wrist',chapter,scene.line));
  const copy=make('wrist','re7',{...line('wrist',chapter,altIndex+1),sourceId:'alternate'});
  state.cards=[source,copy];
  assert.equal(practice.related(source).length,0);
  const variation=make('wrists','uc4',{kind:'clip',chapter:1,text:'Both wrists hurt.',term:'wrists'});
  state.cards.push(variation);
  assert.deepEqual(Array.from(practice.related(source)),[variation]);
  variation.word='other';
  assert.equal(practice.related(source).length,0);
});
