// Use a synthetic local library. No network or browser storage is required.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','journey.js'),'utf8');
const game={id:'work',chapters:['first','last'],scenes:[]};
function library(){
  const ctx=vm.createContext({
    day:()=>20,study:{rounds:{}},safeID:x=>/^[a-z0-9-]+$/.test(x),cards:[],
    sceneKey:(g,s)=>g.id+'/'+s.id,linkedCard:(s,w)=>s.cards.find(c=>c.word===w),
    cardGameId:c=>c.work,chapterTitle:x=>x,available:()=>({due:false}),
    Recall:{sceneFor:(g,ref)=>ref,refFor:c=>c.origin},saveLocal:()=>true
  });
  ctx.J=vm.runInContext(code+';Journey',ctx);
  ctx.cards=['look out','light','light','wait'].map((word,i)=>({serial:i+1,word,work:game.id,level:2,due:21}));
  return ctx;
}
test('reports count separate contexts, exclude unrated cards and keep completion totals frozen',()=>{
  const {J,cards}=library();
  const empty=J.metrics(J.snapshot(cards,new Map(),3,20));
  assert.equal(empty.rate,null);
  const grades=new Map([[1,0],[2,1],[3,2]]);
  const saved=J.snapshot(cards,grades,3,20);
  const m=J.metrics(saved);
  assert.deepEqual([m.total,m.rated,m.independent,m.needs,m.unrated,m.phrases,m.knownPhrases,m.rate],[4,3,1,2,1,1,1,33.3]);
  grades.set(2,0);
  assert.equal(J.metrics(J.snapshot(cards,grades,3,21)).rate,66.7);
  assert.equal(J.metrics(saved).rate,33.3);
  assert.ok(J.validCompletions({work:saved}));
  for(const wrong of [{total:1},{phrases:9},{day:-1},{again:'0'},{knownPhrases:2}]){
    assert.ok(!J.validCompletions({work:{...saved,...wrong}}));
  }
  assert.ok(!J.validCompletions({'/oops':saved}));
});
test('old completed ratings survive a new partial draft without changing due dates',()=>{
  const {J,cards,study}=library();
  const g={...game,scenes:[{id:'authored',targets:[['wait']],cards:[cards[3]]}]};
  study.rounds={
    'work/auto-1':{phase:'done',last:10,members:[1,2],ratings:[0,2]},
    'work/auto-2':{phase:'done',last:12,members:[2],ratings:[1]},
    'work/auto-3':{phase:'compare',last:14,members:[3],ratings:[0]},
    'work/authored':{phase:'done',last:11,ratings:[2]},
    'other/auto-1':{phase:'done',last:17,members:[1],ratings:[2]}
  };
  cards[1].lastRecall={day:13,rating:0};
  assert.equal(J.preserveGrades(g),true);
  study.rounds['work/auto-1']={phase:'write',last:10,members:[2],ratings:[-1]};
  const results=J.scores(g,cards);
  assert.deepEqual(cards.map(c=>results.get(c.serial)),[0,0,undefined,2]);
  assert.deepEqual(cards.map(c=>c.lastRecall?.day),[10,13,undefined,11]);
  assert.ok(cards.every(c=>c.due===21&&c.level===2));
});
test('if storing old grades fails, the old round remains the source of truth',()=>{
  const ctx=library(),{J,study,cards}=ctx;
  study.rounds['work/auto-1']={phase:'done',last:18,members:[1,2],ratings:[0,2]};
  ctx.saveLocal=()=>false;
  assert.equal(J.preserveGrades(game),false);
  assert.ok(cards.every(c=>!c.lastRecall));
  assert.equal(J.scores(game,cards).get(2),2);
});
test('timeline follows plot order, counts split scenes once and keeps unassigned records visible',()=>{
  const {J,cards}=library();
  const row=(i,chapter,line,key)=>({auto:true,members:[cards[i]],refs:[key?{chapter,line,key}:undefined],chapter});
  const g={...game,scenes:[row(0,1,90,'last'),row(1,1,4,'early'),row(2,1,7,'early'),row(3,'')]};
  const data=J.summary(g);
  assert.deepEqual(Array.from(data.chapters,ch=>ch.members.size),[0,3,1]);
  assert.equal(data.chapters[2].title,'未指定章节');
  assert.deepEqual(Array.from(data.chapters[1].entries,e=>e.line),[4,7,90]);
  assert.equal(data.counts.scenes,2);
});
