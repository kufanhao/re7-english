// A reference stores an ID, chapter and passage, never a URL from a backup.
const Concordance=(()=>{
  const {words,normalize}=OriginalText;
  const noInflection=new Set('the this that these those there you your they their me he she her we us his it its in on at as of into to and or for if by with so not out from up over all who why when where how what can might shall will would could should yes no'.split(' '));
  function forms(word){
    if(noInflection.has(word))return [word];
    const list=[word,word+"'s"];
    if(!/^[a-z]{2,}$/.test(word))return list;
    const irregular={go:['went','gone'],take:['took','taken'],make:['made'],do:['did','done'],
      come:['came'],get:['got','gotten'],see:['saw','seen'],leave:['left'],find:['found'],know:['knew','known'],
      break:['broke','broken'],bring:['brought'],run:['ran'],give:['gave','given'],keep:['kept'],tell:['told'],
      hear:['heard'],write:['wrote','written'],think:['thought'],feel:['felt'],lose:['lost'],fight:['fought'],
      fall:['fell','fallen'],throw:['threw','thrown'],shoot:['shot'],hide:['hid','hidden'],hold:['held'],
      steal:['stole','stolen'],drive:['drove','driven'],bite:['bit','bitten'],catch:['caught'],dig:['dug'],
      blow:['blew','blown'],wear:['wore','worn'],eat:['ate','eaten'],say:['said'],die:['dying'],lie:['lying'],
      flee:['fled'],bleed:['bled'],strike:['struck'],sell:['sold']};
    for(const [v,arr] of Object.entries(irregular)){
      if(v===word)list.push(...arr);
      if(arr.includes(word))list.push(v);
    }
    if(word.length<3&&!irregular[word])return list;
    if(/ies$|ied$/.test(word))list.push(word.slice(0,-3)+'y');
    if(/s$/.test(word)&&!/(ss|us|is)$/.test(word))list.push(word.slice(0,-1));
    if(/(ches|shes|ses|xes|zes)$/.test(word))list.push(word.slice(0,-2));
    if(/(ing|ed)$/.test(word)){
      const stem=word.replace(/(ing|ed)$/,'');
      if(stem.length>=3)list.push(stem,stem+'e');
      if(/(.)\1$/.test(stem))list.push(stem.slice(0,-1));
    }
    if(/[^aeiou]y$/.test(word))list.push(word.slice(0,-1)+'ies',word.slice(0,-1)+'ied');
    list.push(word+(/(s|ch|sh|x|z)$/.test(word)||word==='go'||word==='do'?'es':'s'),
      word.replace(/(?<!e)e$/,'')+'ing',word+(/e$/.test(word)?'d':'ed'));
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
  function sentences(text){
    // Match the study translations' sentence boundaries, including titles
    // (Mr. Winters) and pauses within a sentence (I… I mean... well).
    const out=[];
    for(const part of text.split(/(?<=[.!?…])\s+/)){
      const prior=out.at(-1);
      if(prior&&(/(?:^|\s)(?:Mr|Ms|Mrs|Dr|St|Lt|Capt|Col|Sgt|Prof|Jr|Gen|Rev)\.$/i.test(prior)||
        (/(?:\.\.\.|…)$/.test(prior)&&/^[a-z]/.test(part))||!words(prior).length||!words(part).length)){
        out[out.length-1]+=' '+part;
      }else out.push(part);
    }
    return out;
  }
  function fileKey(tokens){
    if(tokens.length===1)return tokens[0];
    let h=0;
    for(const letter of tokens.join(' '))h=(Math.imul(h,31)+letter.charCodeAt(0))|0;
    return '~'+(h>>>0).toString(36);
  }
  const contains=(obj,key)=>Object.hasOwn(obj,key);
  // The original lookup table only knows the first hit for a word. The
  // translation file gives all sentence positions, but not English word
  // order. Build the inverse list lazily for chapters that contain a hit.
  const inverted=new WeakMap();
  function indexChapter(ch,lines){
    if(!inverted.has(lines)){
      const terms=Object.keys(ch.terms).sort();
      const byTerm=new Map(terms.map(t=>[t,[]]));
      const speakers=new Map(Object.values(ch.terms).map(code=>[code>>8,ch.cast[code&255]]));
      lines.forEach((row,i)=>row.forEach((segment,sentenceIndex)=>{
        const pos={line:i+1,sentenceIndex,who:speakers.get(i+1)||''};
        for(let k=1;k<segment.length;k+=3)byTerm.get(terms[segment[k]])?.push(pos);
      }));
      inverted.set(lines,byTerm);
    }
    return inverted.get(lines);
  }
  function occurrences(game,chapter,word){
    const idx=sourceIndex[game.id],sets=variants(word);
    if(!idx||!sets.length)return [];
    const base=candidates(game,chapter,word);
    const all=typeof lineTranslations==='undefined'?null:lineTranslations[game.id];
    if(!all)return base;
    const primary=[],other=[];
    for(const [i,ch] of idx.chapters.entries()){
      if(chapter!==''&&Number(chapter)!==i)continue;
      const found=new Set();
      for(const seq of sets){
        if(!seq.every(t=>contains(ch.terms,t)))continue;
        const positions=indexChapter(ch,all[i]);
        const lists=seq.map(t=>positions.get(t)).sort((a,b)=>a.length-b.length);
        const rest=lists.slice(1).map(values=>new Set(values));
        for(const pos of lists[0]){
          if(found.has(pos)||!rest.every(group=>group.has(pos)))continue;
          found.add(pos);
          const ref={kind:'line',chapter:i,term:seq.join(' '),...pos};
          if(seq.length>1)ref.unverified=true;
          if(seq!==sets[0])ref.variant=true;
          (ref.variant?other:primary).push(ref);
        }
      }
    }
    const files=base.filter(r=>r.kind==='file');
    return [...primary.filter(r=>!r.unverified),...files.filter(r=>!r.variant),...primary.filter(r=>r.unverified),...other,...files.filter(r=>r.variant)];
  }
  // A literal meaning supplied by the learner is stronger evidence than a
  // nearby word. Never rank by an automatically filled dictionary entry.
  function clues(game,r){
    const notes=r.edited?r.note.match(/[\u3400-\u9fff]{2,}/g)||[]:[];
    return r.refs.map(ref=>{
      const file=ref.kind==='file';
      // Tentative phrases may use known words to choose where to check
      // first. They do not vote for other words or become saved matches.
      const candidate=ref.unverified?{...ref,unverified:false}:ref;
      const scene=Recall.sceneFor(game,candidate);
      const keys=[];
      if(file)keys.push(['doc/'+ref.file,8]);
      if(scene){
        keys.push(['scene/'+scene.key,4],['line/'+scene.chapter+'/'+scene.line,3]);
        if(Number.isInteger(ref.sentenceIndex))keys.push(['sentence/'+scene.chapter+'/'+scene.line+'/'+ref.sentenceIndex,5]);
      }
      // An inflection can win through a direct gloss or shared sentence,
      // but mere proximity to a different sense should not beat exact text.
      let score=ref.variant?-7:0;
      if(notes.length){
        const sentence=Recall.sentenceFor(game,candidate,r.word);
        const exact=sentence?.ranges.some(([a,b])=>notes.includes(sentence.text.slice(a,b)));
        const text=sentence?.text||documentTitles[game.id]?.[ref.file]||'';
        if(exact)score+=30;
        else if(notes.some(t=>text.includes(t)))score+=18;
      }
      if(file&&ref.file.split('-').some(t=>t===ref.term||t===normalize(r.word)))score+=1;
      return {ref,keys,score};
    });
  }
  function rankTogether(game,rows){
    const votes=new Map();
    const groups=rows.map(r=>{
      const picks=clues(game,r);
      const verified=picks.filter(x=>!x.ref.unverified);
      const best=verified.reduce((n,p)=>Math.max(n,p.score),-Infinity);
      const sources=new Set();
      for(const p of verified)if(p.score===best)for(const [key] of p.keys)sources.add(key);
      // Common terms occurring all over the game should never drown out
      // one unique, unambiguous anchor. One vote per distinct location.
      const weight=1/Math.max(1,sources.size/3);
      for(const key of sources)votes.set(key,(votes.get(key)||0)+weight);
      return {r,picks,sources,weight};
    });
    for(const {r,picks,sources,weight} of groups){
      for(const p of picks){
        let support=0;
        for(const [key,value] of p.keys){
          const peers=(votes.get(key)||0)-(sources.has(key)?weight:0);
          if(peers>1e-9)support+=value*peers;
        }
        p.score+=Math.min(15,support);
      }
      r.refs=picks.sort((a,b)=>b.score-a.score).map(p=>p.ref);
    }
  }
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
  function findLines(rows,chapter,word,kind='line',sceneKey,preservePositions=false){
    const sets=variants(word);
    if(!sets.length)return [];
    const results=[],fallback=[],seen=new Set(),counts=new Map();
    for(const [id,who,speech,sourceId,slot] of rows){
      if(chapter!==''&&id!==Number(chapter))continue;
      const n=(counts.get(id)||0)+1;counts.set(id,n);
      const raw=' '+words(speech).join(' ')+' ';
      if(!sets.some(seq=>raw.includes(' '+seq.join(' ')+' ')))continue;
      for(const [sentenceIndex,s] of sentences(speech).entries()){
        let span;
        const tokens=sets.find(seq=>{span=range(s,seq);return span});
        if(!tokens)continue;
        const [a,b]=span,start=Math.max(a-180,0),end=Math.min(b+180,s.length);
        const text=(start?'…':'')+s.slice(start,end).trim()+(end<s.length?'…':'');
        const ref={kind,chapter:id,who,line:slot||n,sentenceIndex,text,term:s.slice(a,b),...(sourceId?{sourceId}:{})};
        // Whole-chapter searches can collapse repetitions. A positional
        // lookup needs the exact line and sentence selected by the learner.
        if(!preservePositions){
          const key=[id,sceneKey?.(ref),who,text].join('|');
          if(seen.has(key))continue;
          seen.add(key);
        }
        (tokens===sets[0]?results:fallback).push(ref);
      }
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
  return {candidates,occurrences,rankTogether,findLines,findCue,range,href,words,variants};
})();
