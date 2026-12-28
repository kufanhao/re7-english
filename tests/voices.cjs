// The speech tests run locally, without a browser profile or network access.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const zlib=require('node:zlib');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const nodes={};
const scope=vm.createContext({
  location:{protocol:"https:"},window:{addEventListener(){}},document:{addEventListener(){}},
  $:id=>nodes[id]??={checked:false,addEventListener(){}}
});
for(const file of ['dialogues','catalog','recall','voices/recordings','voices/quick','voices/pack','voices/kokoro','voices/playback']){
  vm.runInContext(read(file+'.js'),scope,{filename:file+'.js'});
}
const {works,Voice,Heart,Recall,americanRecordings,quickKokoro,heartPack}=vm.runInContext(
  '({works,Voice,Heart,Recall,americanRecordings,quickKokoro,heartPack})',scope);

test('US recordings match complete terms and exact inflections, never a dialogue line',()=>{
  const sources=(term,kind='word')=>Array.from(Voice.sources(term,kind),s=>s.path||s.label);
  const model=['Kokoro','本机备用语音'];
  assert.deepEqual(sources('  FOUL   play '),['./voices/recordings/foul_play.mp3',...model]);
  assert.deepEqual(sources('feast'),[americanRecordings.feast[0],quickKokoro.feast,...model]);
  assert.deepEqual(sources('feast','line'),model);
  assert.deepEqual(sources('There was a feast.','line'),model);
  assert.deepEqual(sources('axles'),[quickKokoro.axles,...model]);
  assert.ok(americanRecordings.hallucination);
  assert.ok(!sources('hallucinations').includes(americanRecordings.hallucination[0]));
  assert.deepEqual(sources('toString'),model);
  assert.deepEqual(sources('__proto__'),model);
});

test('local-only setting drops remote recordings while retaining site clips',()=>{
  const url=Voice.sources('test','word')[0].path;
  assert.match(url,/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//);
  nodes.localVoices.checked=true;
  try{
    assert.equal(Voice.sources('test','word')[0].model,true);
    assert.ok(Voice.sources('feast','word')[0].local);
  }finally{nodes.localVoices.checked=false}
});

test('mixed exercises play each distinct item once in the displayed order',()=>{
  const parts=[{en:'feast',original:false},{en:'Open the door.',original:true},
    {en:'Open the door.',original:true},{en:'Attention',original:true},{en:'Attention',original:false}];
  const queue=Recall.englishParts(parts);
  assert.equal(queue.map(p=>p.text).join('\n'),Recall.originals(parts));
  assert.equal(queue.map(p=>p.kind).join(','),'word,line,line');
  const long='The door opened. '.repeat(25).trim();
  const phrases=Heart.passages(long);
  assert.equal(phrases.join(' '),long);
  assert.ok(phrases.every(text=>text.length<=145));
});

test('public recommendations have Kokoro audio and every bundled recording has a credit',()=>{
  const terms=new Set(works.flatMap(g=>g.chapters.flatMap(c=>c.rows.map(r=>r[1].toLowerCase().trim()))));
  const credits=read('voices/credits.html');
  const check=file=>assert.ok(fs.statSync(path.join(root,file)).size>700,file);
  for(const term of terms){
    assert.ok(Object.hasOwn(quickKokoro,term),term);
    check(quickKokoro[term]);
  }
  const locals=[];
  for(const [term,[file,original]] of Object.entries(americanRecordings)){
    if(file.startsWith('./voices/recordings/')){
      locals.push(file);check(file);
      assert.ok(credits.includes('id="'+path.basename(file,'.mp3')+'"'),term);
      assert.ok(credits.includes(encodeURI(original))||credits.includes(original),original);
    }else assert.match(file,/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/.*\.mp3$/);
  }
  assert.equal(new Set(locals).size,fs.readdirSync(path.join(root,'voices/recordings')).filter(f=>f.endsWith('.mp3')).length);
});

test('the speech pack is complete, decompresses cleanly and fits the declared buffers',()=>{
  const {version,sizes,files}=heartPack;
  const offsets={model:0,voice:0,wasm:0};
  for(const [id,size,bytes] of files){
    const part=read('voices/'+version+'/'+id+'.js');
    const start='anchorVoicePart("'+id+'","';
    assert.equal(part.length,size,id);
    assert.ok(part.startsWith(start)&&part.endsWith('");\n'),id);
    const data=zlib.gunzipSync(Buffer.from(part.slice(start.length,-4),'base64'));
    assert.equal(data.length,bytes,id);
    const match=/^(model|voice|wasm)(\d+)$/.exec(id);
    if(!match)continue;
    const [,name,index]=match;
    assert.equal(offsets[name],Number(index)*4*1024*1024,id);
    offsets[name]+=bytes;
  }
  assert.deepEqual(offsets,{...sizes});
});
