// A reference stores an ID, chapter and passage, never a URL from a backup.
const Concordance=(()=>{
  const {words,normalize}=OriginalText;
  function forms(word){
    const list=[word,word+"'s"];
    if(!/^[a-z]{3,}$/.test(word))return list;
    const irregular={go:['went','gone'],take:['took','taken'],make:['made'],do:['did','done'],
      come:['came'],get:['got','gotten'],see:['saw','seen'],leave:['left'],find:['found'],know:['knew','known'],
      break:['broke','broken'],bring:['brought'],run:['ran'],give:['gave','given'],keep:['kept'],tell:['told'],
      hear:['heard'],write:['wrote','written'],think:['thought'],feel:['felt'],lose:['lost'],fight:['fought']};
    for(const [v,arr] of Object.entries(irregular)){
      if(v===word)list.push(...arr);
      if(arr.includes(word))list.push(v);
    }
    if(/ies$|ied$/.test(word))list.push(word.slice(0,-3)+'y');
    if(/s$/.test(word)&&!/(ss|us|is)$/.test(word))list.push(word.slice(0,-1));
    if(/(ches|shes|ses|xes|zes)$/.test(word))list.push(word.slice(0,-2));
    if(/(ing|ed)$/.test(word)){
      const stem=word.replace(/(ing|ed)$/,'');
      if(stem.length>=3)list.push(stem,stem+'e');
      if(/(.)\1$/.test(stem))list.push(stem.slice(0,-1));
    }
    if(/[^aeiou]y$/.test(word))list.push(word.slice(0,-1)+'ies',word.slice(0,-1)+'ied');
    list.push(word+(/(s|ch|sh|x|z)$/.test(word)?'es':'s'),word.replace(/e$/,'')+'ing',word+(/e$/.test(word)?'d':'ed'));
    if(/^[^aeiou]*[aeiou][bdgmnprt]$/.test(word))list.push(word+word.at(-1)+'ing',word+word.at(-1)+'ed');
    return [...new Set(list)];
  }
  function variants(query){
    const tokens=words(query);
    if(!tokens.length)return [];
    const out=[tokens];
    for(const i of new Set([0,tokens.length-1])){
      for(const variant of forms(tokens[i]).slice(1)){
        const form=tokens.slice();form[i]=variant;out.push(form);
      }
    }
    return out;
  }
  function range(text,tokens){
    const matches=Array.from(text.matchAll(/[a-z0-9]+(?:['’‘`][a-z0-9]+)*/gi));
    for(let i=0;i+tokens.length<=matches.length;i++){
      if(tokens.every((tok,k)=>normalize(matches[i+k][0])===tok)){
        const last=matches[i+tokens.length-1];return [matches[i].index,last.index+last[0].length];
      }
    }
  }
  function quote(text,tokens){
    const span=range(text,tokens);
    if(!span)return;
    const [a,b]=span;
    // Match the study translations' sentence boundaries, including titles
    // (Mr. Winters) and pauses within a sentence (I… I mean... well).
    let left=0,right=text.length,sentenceIndex=0;
    for(const gap of text.matchAll(/(?<=[.!?…])\s+/g)){
      const next=gap.index+gap[0].length,prior=text.slice(left,gap.index);
      if(/(?:^|\s)(?:Mr|Ms|Mrs|Dr|St|Lt|Capt|Col|Sgt|Prof|Jr|Gen|Rev)\.$/i.test(prior)||
        (/(?:\.\.\.|…)$/.test(prior)&&/[a-z]/.test(text[next]))||!words(prior).length)continue;
      if(next<=a){left=next;sentenceIndex++}
      else if(gap.index>=b){right=gap.index;break}
    }
    const start=Math.max(a-180,left),end=Math.min(b+180,right);
    return {text:(start>left?'…':'')+text.slice(start,end).trim()+(end<right?'…':''),term:text.slice(a,b),sentenceIndex};
  }
  function fileKey(tokens){
    if(tokens.length===1)return tokens[0];
    let h=0;
    for(const letter of tokens.join(' '))h=(Math.imul(h,31)+letter.charCodeAt(0))|0;
    return '~'+(h>>>0).toString(36);
  }
  const contains=(obj,key)=>Object.hasOwn(obj,key);
  // The on-disk concordance is unordered. Phrases in dialogue are confirmed
  // against a real line before they can become a saved match.
  function candidates(game,chapter,word){
    const idx=sourceIndex[game.id],sets=variants(word);
    if(!idx||!sets.length)return [];
    const within=i=>chapter===''||i===Number(chapter);
    const matches=[],fallback=[],files=[];
    for(const [i,ch] of idx.chapters.entries()){
      if(!within(i))continue;
      const tokens=sets.find(seq=>seq.every(t=>contains(ch.terms,t)));
      if(!tokens)continue;
      const first=ch.terms[tokens[0]];
      const ref={kind:'line',chapter:i,term:tokens.join(' '),line:first>>8,who:ch.cast[first&255]};
      if(tokens.length>1)ref.unverified=true;
      (tokens===sets[0]?matches:fallback).push(ref);
    }
    for(const f of idx.files){
      const i=f.ch.find(within);
      if(i===undefined)continue;
      const tokens=sets.find(seq=>seq.length<=4&&contains(f.terms,fileKey(seq)));
      if(tokens)files.push({kind:'file',chapter:i,term:tokens.join(' '),file:f.slug,readable:Number.isInteger(f.code),line:f.terms[fileKey(tokens)],who:f.title,variant:tokens!==sets[0]});
    }
    return [...matches.filter(m=>!m.unverified),...files.filter(f=>!f.variant),...matches.filter(m=>m.unverified),...fallback,...files.filter(f=>f.variant)];
  }
  function findLines(rows,chapter,word,kind='line',sceneKey){
    const sets=variants(word);
    if(!sets.length)return [];
    const results=[],fallback=[],seen=new Set(),counts=new Map();
    for(const [id,who,speech,sourceId,slot] of rows){
      if(chapter!==''&&id!==Number(chapter))continue;
      const n=(counts.get(id)||0)+1;counts.set(id,n);
      const raw=' '+words(speech).join(' ')+' ';
      const tokens=sets.find(seq=>raw.includes(' '+seq.join(' ')+' '));
      if(!tokens)continue;
      const excerpt=quote(speech,tokens);
      if(!excerpt)continue;
      const ref={kind,chapter:id,who,line:slot||n,...excerpt,...(sourceId?{sourceId}:{})};
      // A repeated line can occur in different scenes. Keep each distinct context.
      const key=[id,sceneKey?.(ref),who,excerpt.text].join('|');
      if(seen.has(key))continue;
      seen.add(key);
      (tokens===sets[0]?results:fallback).push(ref);
    }
    return results.concat(fallback);
  }
  function findCue(game,chapter,word){
    for(const [i,ch]of (game?.chapters||[]).entries()){
      if(chapter!==''&&i!==Number(chapter))continue;
      const r=ch.rows.find(row=>tidy(row[1])===tidy(word));
      if(r)return {chapter:i,title:r[0],note:r[2],term:r[1],kind:'cue'};
    }
  }
  function href(game,ref){
    const ch=game?.chapters?.[ref.chapter];
    if(!ch||ref.kind==='clip')return '';
    if(ref.kind==='file'){
      const file=sourceIndex[game.id].files.find(f=>f.slug===ref.file);
      if(file?.slug.startsWith('note-'))return jump(OriginalText.documentURL(game.id),ref.term);
      if(file?.slug.startsWith('ghost-'))return jump(ch.url,ref.term);
      return file&&game.files?jump(game.files+'/'+file.slug,ref.term):'';
    }
    if(ref.kind==='subtitle')return ref.sourceId&&/^0x[a-f0-9]{16}$/.test(ref.sourceId)?jump(OriginalText.subtitleURL,ref.sourceId):'';
    const needle=ref.text&&ref.kind==='line'?ref.text.replace(/^…|…$/g,'').trim():ref.term;
    return ref.sourceId==='alternate'&&game.full?jump(game.full,needle):sceneHref(ch,needle);
  }
  return {candidates,findLines,findCue,range,href,words,variants};
})();
