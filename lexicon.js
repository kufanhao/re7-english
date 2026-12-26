// Synchronous, offline lookup. The dataset contains no player data or saved cards.
// Values are [short Chinese gloss, American IPA without slashes, optional lemma].
const Lexicon=(()=>{
  const rows=englishWordData;
  const row=key=>Object.hasOwn(rows,key)?rows[key]:null;
  const normalize=value=>String(value??'').normalize('NFKC').toLowerCase()
    .replace(/[‘’`]/g,"'").replace(/[‐‑–—]/g,'-').replace(/\s+/g,' ').trim()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'');
  const weak={a:'ə',an:'ən',and:'ən',at:'ət',for:'fɚ',of:'əv',the:'ðə',to:'tə',from:'frəm'};
  function suffix(ipa,ending){
    if(!ipa)return '';
    if(ending==='ing')return ipa+'ɪŋ';
    if(ending==='ed')return ipa+(/[td]$/.test(ipa)?'ɪd':/(?:p|k|f|θ|s|ʃ|tʃ)$/.test(ipa)?'t':'d');
    return ipa+(/[szʃʒ]$/.test(ipa)?'ɪz':/[ptkfθ]$/.test(ipa)?'s':'z');
  }
  function single(word){
    const direct=row(word);
    if(direct?.[0])return {zh:direct[0],ipa:direct[1],lemma:direct[2]||word};
    const forms=[];
    if(word.endsWith("'s"))forms.push([word.slice(0,-2),'s']);
    if(/i(?:es|ed)$/.test(word))forms.push([word.slice(0,-3)+'y',word.endsWith('s')?'s':'ed']);
    if(/(?:ches|shes|sses|xes|zes|oes)$/.test(word))forms.push([word.slice(0,-2),'s']);
    if(/[^s]s$/.test(word)&&!/(?:is|us)$/.test(word))forms.push([word.slice(0,-1),'s']);
    const past=word.match(/^([a-z]{2,})(ed|ing)$/);
    if(past){
      const [,stem,end]=past;
      if(/([bdgklmnprst])\1$/.test(stem))forms.push([stem.slice(0,-1),end]);
      if(stem.endsWith('y')&&stem.length===2&&end==='ing')forms.push([stem[0]+'ie',end]);
      forms.push([stem+'e',end],[stem,end]);
    }
    for(const [stem,end]of forms){
      const base=row(stem);
      if(!base?.[0])continue;
      return {zh:base[0],ipa:direct?.[1]||suffix(base[1],end),lemma:base[2]||stem};
    }
    return {zh:'',ipa:direct?.[1]||'',lemma:word};
  }
  function lookup(input){
    const word=normalize(input);
    if(!word||word.length>180)return {zh:'',ipa:'',lemma:word};
    let info=single(word),{zh,ipa,lemma}=info;
    if(/[ -]/.test(word)){
      const tokens=word.split(/[ -]+/);
      const parts=tokens.map(single);
      if(!zh){
        // Only use an attested phrase, never concatenate word-for-word translations.
        const bases=tokens.slice();
        const keys=[tokens.join(' ')];
        for(const i of [0,tokens.length-1]){
          bases[i]=parts[i].lemma;
          keys.push(bases.join(' '));
        }
        for(const key of keys){
          const phrase=row(key);
          if(!phrase?.[0])continue;
          zh=phrase[0];lemma=phrase[2]||key;
          if(key===tokens.join(' '))ipa=phrase[1];
          break;
        }
      }
      if(!ipa&&parts.every(p=>p.ipa))ipa=parts.map((p,i)=>Object.hasOwn(weak,tokens[i])?weak[tokens[i]]:p.ipa).join(' ');
    }
    return {zh,ipa:ipa?'/'+ipa+'/':'',lemma};
  }
  return Object.freeze({lookup});
})();
globalThis.Lexicon=Lexicon;
