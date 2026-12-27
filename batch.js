// One pasted list belongs to one work. Never send it to a dictionary or a translator.
const Batch=(()=>{
  const dialog=$('editor'),list=$('batchRows');
  let rows=[],game,scope,run=0,picture={},saving=false;
  function split(text){
    const parts=text.replace(/\r/g,'').replace(/\\?\n/g,'\n').replace(/(^|\s)\d{1,4}\\?[.)、]\s*/g,'\n').split(/\n|[;；]+/);
    return parts.flatMap(s=>{
      if(!/[\u3400-\u9fff]/.test(s))return s.split(/[,，]+/);
      // Only start the next headword after a gloss. Whitespace inside a
      // multi-word expression (e.g. "power outage") belongs to the term.
      return s.split(/(?<=[\u3400-\u9fff。，！、）)])\s+(?=[a-zA-Z][A-Za-z '’.-]{0,60}\s*[:：])/);
    }).map(line=>{
      line=line.trim().replace(/^[*•·-]\s+/,'').replace(/\\$/,'').trim();
      if(!line)return;
      const ipa=line.match(/\/([^/]{1,100})\//)?.[0];
      if(ipa)line=line.replace(ipa,' ');
      const split=line.search(/[:：=\t]|\s+[—–-]\s+|[\u3400-\u9fff]/);
      const word=(split<0?line:line.slice(0,split)).replace(/\s+/g,' ').replace(/^[“”"]|[“”"]$/g,'').trim();
      const note=split<0?'':line.slice(split).replace(/^[\s:：=—–-]+/,'').trim();
      return {word,note,ipa};
    }).filter(Boolean);
  }
  function setGame(id,chapter=''){
    game=games().find(g=>g.id===id&&!g.free)||games()[0];
    $('batchWork').value=game.id;
    $('batchChapter').replaceChildren(new Option('自动匹配 · 全部章节',''),...(game.chapters||[]).map((ch,i)=>new Option(chapterTitle(ch),i)));
    $('batchChapterLabel').hidden=!game.chapters;
    if(game.chapters?.[chapter])$('batchChapter').value=String(chapter);
    scope=$('batchChapter').value;
  }
  function open(g,chapter=''){
    const options=games().filter(g=>!g.free);
    if(game&&$('batchText').value.trim())scope=$('batchChapter').value;
    $('batchWork').replaceChildren(...options.map(g=>new Option(g.title,g.id)));
    if(!$('batchText').value.trim()||!game)setGame(g?.id,chapter);
    else setGame(game.id,scope);
    $('batchPreview').hidden=true;$('batchInput').hidden=false;
    $('batchMessage').textContent='';$('batchSubmit').hidden=true;$('batchAnalyze').hidden=false;
    $('batchBack').hidden=true;$('batchInfo').textContent='每行一个单词或短语，可带编号、音标和中文释义。';
    $('captureModes').hidden=false;
    $('batchBody').scrollTop=0;$('batchText').focus({preventScroll:true});
  }
  function back(){
    if(saving)return;
    run++;
    $('batchInput').hidden=false;$('batchPreview').hidden=true;
    $('batchSubmit').hidden=$('batchBack').hidden=true;$('batchAnalyze').hidden=false;
    $('batchMessage').textContent='';$('formTitle').textContent='记词';$('captureModes').hidden=false;
    $('batchInfo').textContent='返回后可重新选择作品、修改词表。';
    $('batchBody').scrollTop=0;
  }
  function locationKey(ref){
    if(!ref)return '';
    if(ref.kind==='file')return 'doc:'+ref.file;
    const scene=Recall.sceneFor(game,ref);
    return scene?'scene:'+scene.key:'chapter:'+ref.chapter;
  }
  function rank(){
    const popularity=new Map();
    for(const r of rows){
      if(r.skip)continue;
      for(const k of new Set(r.refs.map(locationKey)))popularity.set(k,(popularity.get(k)||0)+1);
    }
    const weight=r=>Math.min(6,popularity.get(locationKey(r))||0)*(r.file?2:1)-(r.variant?1:0);
    for(const r of rows)if(!r.skip)r.refs.sort((a,b)=>weight(b)-weight(a));
  }
  function normalizeRef(ref){
    if(!ref||ref.unverified)return;
    const {tried,variant,unverified,...data}=ref;
    return data;
  }
  function previewCard(r){
    const origin=normalizeRef(r.refs[r.index]);
    const chapter=origin?.chapter??(scope===''?'':Number(scope));
    const ch=game.chapters?.[chapter];
    const word=r.word;
    const cue=Concordance.findCue(game,chapter,word);
    const detail=origin?.file?origin.who:cue?.title;
    const place=[game.title,ch&&chapterTitle(ch),detail].filter(Boolean).join(' · ');
    const note=r.note.trim()||cue?.note||Lexicon.lookup(word).zh||'待补充释义';
    const c={word,note,place,level:0,due:day(),customGame:game.id};
    if(origin)c.origin=origin;
    if(r.ipa.trim())c.ipa=ipaFor(word,r.ipa);
    if(r.sceneName?.trim())c.sceneName=r.sceneName.trim();
    if(r.promptZh?.trim())c.promptZh=r.promptZh.trim();
    return c;
  }
  function update(){
    const picked=rows.filter(r=>r.keep&&!r.skip);
    const fixed=picked.filter(r=>r.refs[r.index]&&!r.refs[r.index].unverified).length;
    const total=picked.filter(r=>!r.note.trim()).length;
    const pending=picked.some(r=>r.loading);
    $('batchMessage').textContent='选中 '+picked.length+' 个 · 已定位 '+fixed+' 个'+(pending?' · 读取原句中…':'')+(total?' · 缺释义 '+total+' 个':'');
    $('batchSubmit').textContent='保存 '+picked.length+' 个词';
    $('batchSubmit').disabled=saving||!picked.length||pending;
  }
  function renderMatch(r){
    const slot=r.ui,ref=r.refs[r.index];
    if(!r.edited){
      r.note=Recall.contextGloss(ref,r.word)||r.gloss;
      slot.note.value=r.note;
    }
    slot.detail.replaceChildren();slot.choose.replaceChildren();
    r.refs.forEach((x,i)=>{
      const ch=game.chapters?.[x.chapter];
      const where=[ch&&chapterTitle(ch),Recall.sceneFor(game,x)?.title,documentTitles[game.id]?.[x.file]||x.who||x.title,x.line&&!x.sourceId?'#'+x.line:''].filter(Boolean).join(' · ');
      slot.choose.add(new Option(where||'补充原文',String(i),false,i===r.index));
    });
    slot.choose.hidden=r.refs.length<2;
    slot.count.textContent=r.loading?'正在核对…':!ref||ref.unverified?'待定位':ref.text?'已匹配原句':ref.kind==='file'?'档案定位':ref.kind==='cue'?'场景线索':'章节定位';
    slot.count.classList.toggle('unresolved',!ref||ref.unverified);
    if(ref&&!ref.unverified)renderSource(slot.detail,game,ref);
    else slot.detail.append(create('small',r.loading?'正在核对英文原文。':'可以补充原句或先按释义练习。'));
    const c=previewCard(r);
    const example=Recall.partFor(game,c,c.origin);
    slot.prompt.placeholder=example.prompt;
    slot.preview.textContent=example.prompt;
    if(example.sentence)slot.preview.append(PracticeTools.lineText(example.sentence,[],'span'));
    else slot.preview.append('　'+example.meaning);
    update();
  }
  async function choose(r,i,session){
    const ticket=++r.turn;
    r.index=i;
    for(;;){
      const ref=r.refs[r.index];
      if(!ref||ref.text||ref.kind!=='line'&&!ref.readable){r.loading=false;renderMatch(r);return}
      r.loading=true;renderMatch(r);
      let data;
      try{data=await readMatch(game,ref,r.word)}catch{data={lines:[]}}
      if(session!==run||ticket!==r.turn)return;
      if(data.lines.length){
        // When several speakers use a phrase, favour the scene containing
        // other entries in this batch. Never override a manual choice.
        if(ticket===1&&data.lines.length>1){
          const others=rows.filter(x=>x!==r&&x.keep).map(x=>Recall.sceneFor(game,x.refs[x.index])?.key).filter(Boolean);
          const score=ref=>{
            const key=Recall.sceneFor(game,ref)?.key;
            return others.filter(k=>k===key).length;
          };
          data.lines.sort((a,b)=>score(b)-score(a));
        }
        r.refs.splice(r.index,1,...data.lines);
        r.loading=false;renderMatch(r);return;
      }
      if(!ref.unverified){r.loading=false;renderMatch(r);return}
      r.refs.splice(r.index,1);
      r.index=Math.min(r.index,Math.max(0,r.refs.length-1));
    }
  }
  function field(name,val,max){
    const input=create('input');
    input.type='text';input.maxLength=max;input.value=val||'';input.placeholder=name;input.setAttribute('aria-label',name);
    return input;
  }
  function render(r,session){
    const node=create('article',undefined,'batchItem');
    const top=create('div',undefined,'row');
    const checked=create('input');checked.type='checkbox';checked.checked=r.keep;checked.disabled=!!r.skip;
    checked.setAttribute('aria-label','保存 '+r.word);
    const count=create('small',r.skip||'','matchBadge');
    top.append(checked,create('strong',r.word),speaker(r.word),count);
    node.append(top);list.append(node);
    if(r.skip){node.classList.add('skipped');return}
    const fields=create('div',undefined,'batchFields');
    const note=field('中文释义',r.note,1500),ipa=field('美式音标',r.ipa,260);
    fields.append(note,ipa);
    const chooseRef=create('select');chooseRef.setAttribute('aria-label',r.word+' 的出处');
    const detail=create('div',undefined,'rowDetail');
    const extra=create('details',undefined,'batchMore');
    const prompt=field('回译提示',r.promptZh,1000),name=field('场景名',r.sceneName,80);
    const preview=create('p',undefined,'caption');
    const clip=create('textarea');clip.rows=2;clip.placeholder='补充英文原文，自动查找含这个词的句子';clip.setAttribute('aria-label','补充英文原文');
    extra.append(create('summary','调整场景与回译提示'),preview,create('small','同一章节下使用相同场景名可合并复习。'),name,create('small','自定义中文回译提示'),prompt,clip);
    node.append(fields,chooseRef,detail,extra);
    r.ui={detail,choose:chooseRef,count,prompt,preview,checked,note};
    checked.onchange=()=>{r.keep=checked.checked;node.classList.toggle('unchecked',!r.keep);update()};
    note.oninput=()=>{r.edited=true;r.note=note.value;update()};
    ipa.oninput=()=>r.ipa=ipa.value;
    prompt.oninput=()=>r.promptZh=prompt.value;
    name.oninput=()=>r.sceneName=name.value;
    chooseRef.onchange=()=>choose(r,Number(chooseRef.value),session);
    clip.oninput=()=>{
      const original=OriginalText.pasted(clip.value,scope===''?'':Number(scope));
      r.refs=clip.value.trim()?Concordance.findLines(original,scope,r.word,'clip'):r.initial.slice();
      choose(r,0,session);
    };
    renderMatch(r);
  }
  async function analyze(){
    const session=++run;
    const seen=new Set();
    const input=split($('batchText').value);
    if(!input.length){$('batchMessage').textContent='请粘贴要记录的英文词。';return}
    scope=$('batchChapter').value;
    const existing=new Set(cards.filter(c=>cardGameId(c)===game.id).map(c=>tidy(c.word)));
    rows=input.map(({word,note,ipa})=>{
      const k=tidy(word);
      const skip=(!/[a-z]/i.test(word)||word.length>150)?'请检查英文':seen.has(k)?'本次重复':existing.has(k)?'本作已收录':'';
      seen.add(k);
      if(skip)return {word,skip};
      const cue=Concordance.findCue(game,scope,word);
      const refs=Concordance.candidates(game,scope,word);
      if(!refs.length&&cue)refs.push(cue);
      const gloss=cue?cue.note.split('。')[0]:Lexicon.lookup(word).zh;
      return {word,edited:!!note,gloss,note:(note||gloss||'').slice(0,1500),ipa:ipaFor(word,ipa||'').slice(0,260),refs,keep:true,index:0,turn:0,loading:true};
    });
    rank();
    const skipped=rows.filter(r=>r.skip).length;
    $('batchInfo').textContent=game.title+' · '+(scope===''?'全部章节':chapterTitle(game.chapters[scope]))+' · 识别 '+rows.length+' 行，跳过 '+skipped+' 行';
    $('formTitle').textContent='核对场景和释义';$('captureModes').hidden=true;
    $('batchPreview').hidden=false;$('batchInput').hidden=true;
    $('batchSubmit').hidden=$('batchBack').hidden=false;$('batchAnalyze').hidden=true;
    picture={};ScenePhotos.picker($('batchPhoto'),picture);
    list.replaceChildren();$('batchBody').scrollTop=0;
    for(const r of rows){
      if(!r.skip)r.initial=r.refs.slice();
      render(r,session);
    }
    update();
    const pending=rows.filter(r=>!r.skip);
    async function process(){
      while(session===run&&pending.length){
        const r=pending.shift();
        if(r.turn===0)await choose(r,0,session);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    await Promise.all([process(),process(),process(),process()]);
  }
  async function save(){
    if(saving)return;
    const chosen=rows.filter(r=>!r.skip&&r.keep);
    if(!chosen.length||chosen.some(r=>r.loading))return;
    saving=true;$('batchSubmit').disabled=true;
    $('batchBody').inert=true;
    let id;
    try{
      const add=chosen.map(previewCard);
      if(add.some(c=>cards.some(old=>same(c,old))))throw Error('词库已更新，请返回后重新核对。');
      if(add.some(c=>!valid(c)))throw Error('请检查词条后重试。');
      await Vault.before('批量记词前');
      id=await ScenePhotos.stage(picture);
      if(id)add.forEach(c=>c.photoId=id);
      const old=cards;
      cards=add.concat(cards);assignSerials();
      if(!saveLocal()){cards=old;ScenePhotos.discard(id);throw Error('本机空间不足，没有写入这批词。')}
      resetList();$('sortWords').value='latest';
      const target=games().find(g=>g.id===game.id);
      const newScenes=target.scenes.filter(s=>s.auto&&s.members.some(c=>add.includes(c)));
      $('batchText').value='';
      dialog.close();
      syncAfterSave();
      const message='已保存 '+add.length+' 个词，生成 '+newScenes.length+' 段回译。';
      showSaved(message,newScenes[0]&&sceneURL(target,newScenes[0]));
    }catch(e){$('batchMessage').textContent=e.message}
    finally{saving=false;$('batchBody').inert=false;$('batchSubmit').disabled=false}
  }
  $('batchAnalyze').onclick=analyze;$('batchSubmit').onclick=save;
  $('batchWork').onchange=()=>setGame($('batchWork').value);
  $('batchBack').onclick=back;
  $('closeEditor').onclick=()=>{if(!saving&&!$('save').disabled)dialog.close()};
  dialog.oncancel=e=>{if(saving||$('save').disabled)e.preventDefault()};
  dialog.addEventListener('close',()=>{
    run++;rows=[];list.replaceChildren();picture={};$('batchPhoto').replaceChildren();
  });
  return {open,split};
})();
