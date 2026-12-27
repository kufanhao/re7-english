// Check the image geometry and controls independently of the user's library.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','viewer.js'),'utf8');
function setup(){
  const image={naturalWidth:400,naturalHeight:200,style:{},removeAttribute(k){delete this[k]}};
  const stage={
    clientWidth:900,clientHeight:500,querySelector:()=>image,classList:{toggle(){}},
    getBoundingClientRect:()=>({left:0,top:0,width:900,height:500}),addEventListener(){}
  };
  const dialog={showModal(){this.open=true},close(){this.open=false;this.onclose()}};
  const controls={largeFrame:dialog,frameStage:stage,frameMinus:{},frameFit:{},framePlus:{},frameClose:{}};
  const document={addEventListener(name,listener){this[name]=listener}};
  vm.runInNewContext(source,{$:id=>controls[id],document,ResizeObserver:class{observe(){}}});
  function open(){
    const thumb={querySelector:()=>({src:'./example.jpg',getAttribute:()=>true})};
    let prevented=false;
    document.click({target:{closest:()=>thumb},preventDefault(){prevented=true}});
    assert.ok(prevented&&dialog.open);
  }
  open();
  return {image,stage,dialog,open,...controls};
}
test('small images fill the available space, preserve aspect ratio and reset when reopened',()=>{
  const {open,image,frameFit,frameMinus,framePlus,frameClose}=setup();
  assert.equal(image.style.width,'900px');
  assert.equal(image.style.height,'450px');
  assert.equal(frameMinus.disabled,true);
  for(let i=0;i<10;i++)framePlus.onclick();
  assert.equal(frameFit.textContent,'500%');
  assert.equal(framePlus.disabled,true);
  frameClose.onclick();
  assert.equal(image.src,undefined);
  image.naturalWidth=100;
  open();
  assert.equal(image.style.width,'250px');
  assert.equal(image.style.height,'500px');
  assert.equal(frameFit.textContent,'100%');
});
test('a pinch magnifies around its center and lifting the fingers does not cause a second zoom',()=>{
  const {stage,dialog,image,frameFit}=setup();
  const point=(pointerId,clientX)=>({button:0,pointerId,clientX,clientY:250,target:{setPointerCapture(){}}});
  stage.onpointerdown(point(1,400));stage.onpointerdown(point(2,500));
  stage.onpointermove(point(1,350));stage.onpointermove(point(2,550));
  stage.onpointerup(point(1,350));stage.onpointerup(point(2,550));
  dialog.onclick({target:image});
  assert.equal(frameFit.textContent,'200%');
  assert.ok(dialog.open);
  frameFit.onclick();
  assert.equal(frameFit.textContent,'100%');
});
