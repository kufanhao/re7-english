// Original passages stay with the publisher or in this browser. Never send a search term.
const OriginalText=(()=>{
  const normalize=s=>s.toLowerCase().normalize('NFKC').replace(/[’‘`]/g,"'");
  const words=s=>normalize(s).match(/[a-z0-9]+(?:'[a-z0-9]+)*/g)||[];
  const clean=s=>s.replace(/\s+/g,' ').trim();
  // Use an inert template: no embedded scripts, styles, media or links enter the page.
  function parse(html,game,chapter=0){
    const t=document.createElement('template');
    t.innerHTML=html;
    const root=t.content.querySelector('.post-body, .entry-content')||t.content;
    const lines=[];
    let jackson=true;
    for(const el of root.querySelectorAll('h2,h3,b,strong,p')){
      const name=clean(el.textContent);
      if(el.tagName==='P'){
        // The Duke's cooking lines continue in an unlabelled paragraph.
        if(game==='resident'&&lines.at(-1)?.[1]==='The Duke'&&name&&!el.querySelector('strong,b,a'))lines.push([chapter,'The Duke',name]);
        continue;
      }
      if(el.tagName==='H2'){
        if(game==='tlou2'){
          if(!jackson)chapter++;
          jackson=false;
        }else if(/^chapter\s+\d+/i.test(name))chapter=Number(name.match(/\d+/)[0]);
        else if(/^epilogue/i.test(name))chapter=23;
        continue;
      }
      if(el.tagName==='H3'){
        if(game==='tlou2'&&/^4 years earlier$/i.test(name))chapter=4;
        continue;
      }
      if(!/[:;]$/.test(name)||name.length>90)continue;
      let text='';
      for(let n=el.nextSibling;n&&!/^(BR|P|B|STRONG|H2|H3|DIV)$/.test(n.nodeName);n=n.nextSibling)text+=n.textContent;
      text=clean(text);
      if(text)lines.push([chapter,name.slice(0,-1),text]);
    }
    return lines;
  }
  function pasted(text,chapter){
    return text.replace(/\r/g,'').replace(/<[^>]{1,100}>/g,'').split('\n').map(clean)
      .filter(s=>s&&!/^(?:\d+|WEBVTT.*|.*-->.*)$/.test(s)).flatMap(s=>{
        const m=s.match(/^([\p{L}0-9 .‘’'()_-]{1,50})[:：]\s*(.+)$/u);
        return [[chapter,m?m[1]:'',m?m[2]:s]];
      });
  }
  const subtitleURL='https://cdn.jsdelivr.net/gh/Rokinas14/tlou-part1-translation@0cd980d27597c61a34307a2712bf497659c19257/data/tlou_part1_text_english.tsv';
  async function read(url){
    const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache',
      signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error();
    return r;
  }
  // A single request per work avoids disclosing which word or chapter was searched.
  async function wordpress(index){
    const ids=index.chapters.map(c=>c.id).filter(Number.isSafeInteger);
    if(!ids.length)throw Error();
    const url='https://www.dawnborn.com/wp-json/wp/v2/pages?include='+ids.join(',')+'&per_page='+ids.length+'&_fields=id,content';
    const pages=await (await read(url)).json();
    return pages.flatMap(p=>{
      const i=index.chapters.findIndex(ch=>ch.id===p.id);
      return i<0?[]:parse(p.content.rendered,'resident',i);
    });
  }
  let table;
  async function subtitles(index){
    if(!table)table=read(subtitleURL).then(r=>r.text()).then(s=>s.split('\n')).catch(e=>{table=null;throw e});
    const data=await table;
    return index.chapters.flatMap((c,i)=>c.ids.map(n=>{
      const [id,type,original]=data[n].split('\t');
      if(type!=='subtitles')throw Error();
      return [i,'',clean(original.replace(/\|[^|]*\||\\[nt]|<[^>]*>/g,' ')),id];
    }));
  }
  // Blogger offers a public callback feed. Run it in a temporary frame with an
  // opaque origin. It cannot access the learner's page, storage or query.
  function blogger(post,game){
    if(!/^\d{15,21}$/.test(post))return Promise.reject();
    return new Promise((resolve,reject)=>{
      const frame=document.createElement('iframe');
      frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
      const timer=setTimeout(()=>finish(),12500);
      function finish(html){
        clearTimeout(timer);window.removeEventListener('message',receive);frame.remove();
        if(typeof html!=='string'||html.length>2000000)return reject(Error());
        try{resolve(parse(html,game))}catch(e){reject(e)}
      }
      function receive(e){if(e.source===frame.contentWindow&&e.origin==='null')finish(e.data)}
      window.addEventListener('message',receive);
      frame.srcdoc='<meta name="referrer" content="no-referrer">'+
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' https://game-scripts-wiki.blogspot.com/feeds/posts/default/">'+
        '<script>function readPost(p){parent.postMessage(p.entry.content.$t,"*")}</script>'+
        '<script onerror="parent.postMessage(null,&quot;*&quot;)" src="https://game-scripts-wiki.blogspot.com/feeds/posts/default/'+post+'?alt=json-in-script&amp;callback=readPost"></script>';
      document.body.append(frame);
    });
  }
  // If the chapter publisher is unavailable, only use lines independently
  // aligned to this chapter in the second transcript. No guess by page order.
  async function alternate(index,game){
    const rows=await blogger(index.backup.post,'alternate');
    const byKey=new Map();
    for(const [,who,text] of rows){
      let h=0;
      for(const c of words(text).join(' '))h=(Math.imul(h,31)+c.charCodeAt(0))|0;
      byKey.set((h>>>0).toString(36),[who,text]);
    }
    // Keep the stable slot even when a later edition drops a line. Only use
    // passages aligned with a specific scene in the primary transcript.
    return index.chapters.flatMap((ch,i)=>index.backup.matches[i].flatMap((k,j)=>
      byKey.has(k)&&scenePrompts[game]?.alternate?.[i]?.[j]?
        [[i,...byKey.get(k),'alternate',j+1]]:[]));
  }
  // This cache contains public material only. Failure or eviction never blocks saving a card.
  function cache(game,rows){
    return new Promise(resolve=>{
      if(!window.indexedDB)return resolve();
      const req=indexedDB.open('anchor-source-cache',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('works');
      req.onerror=req.onblocked=()=>resolve();
      req.onsuccess=()=>{
        const db=req.result;
        try{
          const store=db.transaction('works',rows?'readwrite':'readonly').objectStore('works');
          const key='v6-'+game;
          const op=rows?store.put({rows,at:Date.now()},key):store.get(key);
          op.onsuccess=()=>resolve(op.result);
          op.onerror=()=>resolve();
        }catch{resolve()}
        db.close();
      };
    }).catch(()=>undefined);
  }
  async function fetchWork(game,index){
    const old=await cache(game);
    if(!navigator.onLine)return old?.rows||[];
    if(old?.rows?.length&&Date.now()-old.at<7*86400000)return old.rows;
    try{
      const rows=await (index.post?blogger(index.post,game):index.chapters[0].ids?subtitles(index):wordpress(index));
      if(rows.length){cache(game,rows);return rows}
    }catch{}
    if(old?.rows?.length)return old.rows;
    if(index.backup)return alternate(index,game);
    return [];
  }
  const documents=new Map();
  function documentURL(game){
    const key=game==='re8'?'resident_evil/resident_evil_village':'the_last_of_us/the_last_of_us';
    return 'https://cdn.jsdelivr.net/gh/Davis24/video-game-text-dataset@e576ec7a26d66bacc9eb4fe5dc2e5f138f713c47/series/'+key+'.json';
  }
  async function fileText(game,ref){
    const info=sourceIndex[game]?.files.find(f=>f.slug===ref.file);
    if(!Number.isInteger(info?.code))return [];
    const url=documentURL(game);
    if(!documents.has(url))documents.set(url,read(url).then(r=>r.json()).catch(()=>{documents.delete(url);return null}));
    const data=await documents.get(url);
    const text=data?.codexes?.[info.code]?.text;
    if(!text)return [];
    const tpl=document.createElement('template');tpl.innerHTML=text;
    return tpl.content.textContent.split(/\n+/).filter(Boolean).map(t=>[ref.chapter,info.title,clean(t)]);
  }
  const jobs=new Map();
  function load(game,chapter){
    const index=sourceIndex[game];
    if(!index)return Promise.resolve([]);
    if(!jobs.has(game)){
      const job=fetchWork(game,index);
      jobs.set(game,job.then(rows=>{
        if(!rows.length)throw Error();
        return rows;
      }).catch(()=>{jobs.delete(game);return []}));
    }
    return jobs.get(game).then(rows=>rows.filter(row=>row[0]===chapter));
  }
  function retry(game){jobs.delete(game)}
  return {parse,words,normalize,pasted,load,retry,subtitleURL,fileText,documentURL};
})();
