// Offline tests for occurrence-level lookup. Only synthetic English examples
// are used in place of a network or browser cache.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ui=new Map();
const scope=vm.createContext({
  isText:s=>typeof s==='string'&&!!s.trim(),tidy:s=>s.trim().toLowerCase(),
  $:id=>{
    if(!ui.has(id))ui.set(id,{addEventListener(){}});
    return ui.get(id);
  }
});
for(const name of ['dialogues','catalog','source-reader','line-index','concordance','lexicon-data','lexicon',
  'document-titles','scene-prompts','line-translations','idioms','recall','entry']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',name+'.js'),'utf8'),scope,{filename:name+'.js'});
}
const {works,OriginalText,Concordance,Recall,readMatch,updateMatches,cardMatchKey}=vm.runInContext(
  '({works,OriginalText,Concordance,Recall,readMatch,updateMatches,cardMatchKey})',scope);
const game=works.find(g=>g.id==='re7');
function rank(list,chapter=''){
  const rows=list.map(([word,note])=>({word,note,edited:!!note,refs:Concordance.occurrences(game,chapter,word)}));
  Concordance.rankTogether(game,rows);
  return Object.fromEntries(rows.map(r=>[r.word,r.refs[0]]));
}
test('all confirmed occurrences use the requested chapter and preserve multiple sentences per row',()=>{
  const refs=Concordance.occurrences(game,1,'deputy');
  assert.deepEqual(Array.from(refs,x=>x.line),[41,42,83]);
  assert.ok(refs.every(r=>r.chapter===1));
  const left=Concordance.occurrences(game,'4','left').filter(r=>r.line===23);
  assert.deepEqual(Array.from(left,r=>r.sentenceIndex),[0,1]);
  const key=origin=>cardMatchKey({word:'left',place:'舱外',customGame:'re7',origin});
  assert.notEqual(key(left[0]),key(left[1]));
  assert.equal(key(left[0]),key({...left[0],who:'Someone'}));
});
test('same-sentence evidence outranks earlier appearances without relying on paste order',()=>{
  const list=[['that'],['shut up'],['wrist'],['codex'],['deputy']];
  for(const input of [list,list.slice().reverse()]){
    const hits=rank(input);
    for(const word of ['that','wrist','codex']){
      assert.equal(hits[word].line,23);
      assert.equal(hits[word].sentenceIndex,3);
    }
    assert.equal(hits['shut up'].line,23);
    assert.equal(hits['shut up'].unverified,true);
    assert.equal(hits.deputy.line,41);
  }
  const docs=rank([['parish'],['shore up'],['interrogations'],['foul play']]);
  assert.equal(docs.parish.file,'jacks-journal');
  assert.equal(docs.interrogations.file,docs['foul play'].file);
  assert.equal(rank([['relief']]).relief.file,'memo-about-relief');
});
test('a pasted meaning distinguishes senses and inflections',()=>{
  const lens=rank([['shot','镜头']],'0').shot;
  const vaccine=rank([['shot','疫苗']],'0').shot;
  assert.notEqual(lens.line,vaccine.line);
  assert.equal(vaccine.term,'shots');
  assert.match(Recall.sentenceFor(game,vaccine,'shot').text,/疫苗/);
  assert.equal(Concordance.findLines([[0,'','The thing.']],0,'the').length,1);
  assert.equal(Concordance.findLines([[0,'','Thing.']],0,'the').length,0);
  assert.equal(Concordance.findLines([[0,'','They went.']],0,'go')[0].term,'went');
});
test('unverified phrases cannot span a sentence boundary or pass by co-occurrence alone',()=>{
  const rows=[[1,'A','Shut it up.'],[1,'B','Shut. Up.'],[1,'C','Shut up now!']];
  const hits=Concordance.findLines(rows,1,'shut up');
  assert.deepEqual(Array.from(hits,r=>r.line),[3]);
  const refs=Concordance.occurrences(game,1,'shut up');
  assert.ok(refs.length>1&&refs.every(r=>r.unverified));
  updateMatches(game,refs,0,{rows,lines:hits});
  assert.deepEqual(Array.from(refs,r=>r.text),['Shut up now!']);
});
test('resolve the selected later sentence, never substitute an earlier occurrence',async()=>{
  const ref=Concordance.occurrences(game,4,'left').find(x=>x.line===23&&x.sentenceIndex===1);
  const rows=Array.from({length:23},()=>[4,'Voice','Only one left.']);
  rows[22]=[4,'Voice','One left? Was anything left?'];
  const original=OriginalText.load;
  try{
    OriginalText.load=async()=>rows;
    const hits=await readMatch(game,ref,'left');
    assert.equal(hits.selected.text,'Was anything left?');
    const refs=[ref];
    updateMatches(game,refs,0,hits);
    assert.equal(refs[0].sentenceIndex,1);
    rows.pop();
    const missing=await readMatch(game,ref,'left');
    assert.equal(missing.selected,undefined);
    updateMatches(game,refs,0,missing);
    assert.equal(refs[0].line,23);
  }finally{OriginalText.load=original}
});
