// Give each still a separate control so its link, chapter or form stays put.
function zoomButton(img,label){
  const b=create('button',undefined,'zoomThumb');
  b.type='button';
  b.title=label||'放大'+(img.alt||'图片');
  b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-haspopup','dialog');
  b.append(img);
  return b;
}

(()=>{
  const dialog=$('largeFrame'),stage=$('frameStage'),image=stage.querySelector('img');
  const fit=$('frameFit'),minus=$('frameMinus'),plus=$('framePlus');
  const points=new Map(),maxScale=5;
  let scale=1,x=0,y=0,baseWidth=0,baseHeight=0,dragged=false;
  const clamp=(n,limit)=>Math.max(-limit,Math.min(limit,n));
  function paint(){
    // Keep the edge of the photo within reach even after rotating a phone.
    x=clamp(x,Math.max(0,(baseWidth*scale-stage.clientWidth)/2));
    y=clamp(y,Math.max(0,(baseHeight*scale-stage.clientHeight)/2));
    image.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
    fit.textContent=Math.round(scale*100)+'%';
    minus.disabled=scale<=1;
    plus.disabled=scale>=maxScale;
    stage.classList.toggle('enlarged',scale>1);
  }
  function size(){
    if(!dialog.open||!image.naturalWidth)return;
    const ratio=Math.min(stage.clientWidth/image.naturalWidth,stage.clientHeight/image.naturalHeight);
    baseWidth=ratio*image.naturalWidth;
    baseHeight=ratio*image.naturalHeight;
    image.style.width=baseWidth+'px';image.style.height=baseHeight+'px';
    paint();
  }
  function zoom(next,origin={x:0,y:0},target=origin){
    const level=Math.min(maxScale,Math.max(1,next));
    // Preserve the point under the mouse or between the fingers.
    x=target.x+(x-origin.x)*level/scale;
    y=target.y+(y-origin.y)*level/scale;
    scale=level;paint();
  }
  function local(e){
    const rect=stage.getBoundingClientRect();
    return {x:e.clientX-rect.left-rect.width/2,y:e.clientY-rect.top-rect.height/2};
  }
  function gesture(){
    const [a,b]=points.values();
    if(!b)return {...a,span:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }

  document.addEventListener('click',e=>{
    const thumb=e.target.closest('button.zoomThumb');
    if(!thumb||dialog.open)return;
    e.preventDefault();
    const source=thumb.querySelector('img');
    if(!source?.getAttribute('src')||source.hidden)return;
    image.alt=source.alt||'场景画面';
    image.src=source.src;
    scale=1;x=y=0;dragged=false;points.clear();
    dialog.showModal();
    size();
  });
  image.onload=size;
  image.onerror=()=>{if(dialog.open)dialog.close()};
  new ResizeObserver(size).observe(stage);
  dialog.onclose=()=>{
    if(dialog.open)return;
    points.clear();image.removeAttribute('src');image.alt='';
  };
  $('frameClose').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target===dialog||(!dragged&&e.target===stage))dialog.close();
    else if(e.target===image&&!dragged)zoom(scale>1?1:2,local(e));
  };
  minus.onclick=()=>zoom(scale/1.5);
  fit.onclick=()=>zoom(1);
  plus.onclick=()=>zoom(scale*1.5);
  dialog.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='+'||e.key==='=')zoom(scale*1.5);
    else if(e.key==='-')zoom(scale/1.5);
    else if(e.key==='0')zoom(1);
    else if(scale>1&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      if(e.key==='ArrowLeft')x+=64;
      if(e.key==='ArrowRight')x-=64;
      if(e.key==='ArrowUp')y+=64;
      if(e.key==='ArrowDown')y-=64;
      paint();
    }else return;
    e.preventDefault();
  };
  stage.addEventListener('wheel',e=>{
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===0?1:16);
    zoom(scale*Math.exp(-clamp(delta,200)*0.003),local(e));
  },{passive:false});
  stage.onpointerdown=e=>{
    if(e.button!==0||points.size>=2)return;
    e.target.setPointerCapture(e.pointerId);
    const p=local(e);
    dragged=points.size>0;
    points.set(e.pointerId,{...p,start:p});
  };
  stage.onpointermove=e=>{
    const p=points.get(e.pointerId);
    if(!p)return;
    const current=local(e);
    if(!dragged&&Math.hypot(current.x-p.start.x,current.y-p.start.y)<5)return;
    dragged=true;
    const before=gesture();
    Object.assign(p,current);
    const after=gesture();
    zoom(scale*after.span/before.span,before,after);
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>points.delete(e.pointerId);
})();
