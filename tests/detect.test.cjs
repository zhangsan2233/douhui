const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
require('../detect.js');
const detect = globalThis.detectBeadGrid;

function chart(cols, rows, cell, left, top, {cropped=false, faint=false, labels=true}={}) {
  const right = Math.round(left + cols*cell), bottom = Math.round(top + rows*cell);
  const width = right + (cropped ? 0 : 35), height = bottom + (cropped ? 0 : 90);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function rect(x,y,w,h,v) {
    for (let j=Math.max(0,y); j<Math.min(height,y+h); j++)
      for (let i=Math.max(0,x); i<Math.min(width,x+w); i++)
        data.fill(v,(j*width+i)*4,(j*width+i)*4+3);
  }
  for(let j=0; j<rows; j++) for(let i=0; i<cols; i++) {
    const x = Math.round(left + i*cell), y = Math.round(top + j*cell);
    const shade = 180 + ((i*37+j*23)%75);
    rect(x,y,Math.ceil(cell),Math.ceil(cell),shade);
    if(labels) rect(x+Math.round(cell*.35),y+Math.round(cell*.35),Math.floor(cell*.3),Math.floor(cell*.3),30);
  }
  for(let i=0; i<=cols; i++) rect(Math.round(left+i*cell),top,1,bottom-top,faint?156:0);
  for(let j=0; j<=rows; j++) rect(left,Math.round(top+j*cell),right-left,1,faint?156:0);
  if(!cropped) {
    rect(0,3,width,4,0);
    for(let i=0; i<width-20; i+=48) rect(i,bottom+20,14,14,80);
    rect(0,bottom+48,width,1,70);
  }
  return {image:{width,height,data}, expected:{left,top,right,bottom,cols,rows}};
}

test('regular rectangular and noninteger grids, with margins, labels and legend',()=>{
  for(const args of [[24,16,18,31,38],[37,28,13.4,11,56],[60,26,15,37,20,{faint:true}],
                     [104,104,8,19,24],[12,16,20,0,0,{cropped:true}]]) {
    const {image,expected} = chart(...args);
    const actual = detect(image);
    assert.ok(actual,JSON.stringify(args));
    for(const k of Object.keys(expected)) {
      const tolerance = k==='cols'||k==='rows' ? 0 : 1;
      assert.ok(Math.abs(actual[k]-expected[k])<=tolerance,JSON.stringify({actual,expected}));
    }
  }
});

test('coordinate bands are excluded on both pale and tinted backgrounds',()=>{
  for(const shade of [235,145]){
    const {image,expected}=chart(26,22,16,31,49,{labels:false})
    const {width,data}=image
    const {left,top,cols,rows}=expected
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      if(i>0&&j>0&&i<cols-1&&j<rows-1)continue
      for(let y=1;y<16;y++)for(let x=1;x<16;x++){
        const p=((top+j*16+y)*width+left+i*16+x)*4
        const ink=y>=5&&y<11&&(x===9||x===8||(i+j)%2&&x===6)
        data.fill(ink?15:shade,p,p+3)
      }
    }
    const d=detect(image)
    assert.equal(d?.cols,cols-2)
    assert.equal(d?.rows,rows-2)
    assert.ok(Math.abs(d.left-left-16)<=1&&Math.abs(d.top-top-16)<=1)
  }
})

// The numbered strips around this chart have no dividers. Inside them,
// repeated light bead codes are deliberately as dark as the coordinates.
function stripChart(cols,rows,{spacing=1,trim=0,numbered=true}={}){
  const step=20,left=27,top=49
  const right=left+cols*step,bottom=top+rows*step
  const width=right+left,height=bottom+100
  const data=new Uint8ClampedArray(width*height*4).fill(255)
  function rect(x,y,w,h,tone){
    for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++){
      const k=(i+j*width)*4
      data.fill(tone,k,k+3)
    }
  }
  for(let i=-1;i<=cols;i++)for(let j=-1;j<=rows;j++){
    const x=left+i*step,y=top+j*step
    const side=i<0||i>=cols,end=j<0||j>=rows
    if(side||end){
      if(!numbered)continue
      rect(x,y,step,step,239)
      if(side&&end)continue
    }else if(i>0&&i<cols-1&&j>0&&j<rows-1){
      rect(x,y,step,step,125+(i*7+j*13)%100)
    }
    rect(x+9,y+6,2,9,25)
    if((i+j)%2)rect(x+6,y+6,1,9,25)
  }
  for(let i=trim;i<=cols-trim;i+=spacing)rect(left+i*step,top,1,rows*step,10)
  for(let i=trim;i<=rows-trim;i++)rect(left,top+i*step,cols*step,1,10)
  return {image:{width,height,data},expected:{left,top,right,bottom,cols,rows}}
}
test('undivided coordinate strips recover missing edges and minor-rule pitch',()=>{
  for(const args of [[31,42,{}],[35,27,{trim:3}],[45,32,{spacing:5}]]){
    const {image,expected}=stripChart(...args)
    const actual=detect(image)
    assert.ok(actual)
    for(const key of Object.keys(expected)){
      const tol=key==='cols'||key==='rows'?0:1
      assert.ok(Math.abs(expected[key]-actual[key])<=tol,JSON.stringify({expected,actual}))
    }
  }
})
test('without a coordinate frame, repeated artwork cannot establish a missing pitch',()=>{
  const {image}=stripChart(45,32,{spacing:5,numbered:false})
  assert.equal(detect(image),null)
})

test('no suggestion for malformed, blank, striped, or noisy images',()=>{
  for(const data of [null,{}, {width:60,height:60,data:[]}]) assert.equal(detect(data),null);
  const width=300, height=240, data=new Uint8ClampedArray(width*height*4).fill(255);
  const image={width,height,data};
  assert.equal(detect(image),null);
  for(let i=0;i<width*height;i+=12) data.fill(0,4*i,4*i+3);
  assert.equal(detect(image),null);
  let seed=73;
  for (let i=0;i<data.length;i++) if(i%4!==3) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  assert.equal(detect(image),null);
});

// Keep the synthetic suite runnable without Playwright, as for quantize.test.cjs.
let chromium;
try { ({chromium} = require('playwright')); } catch (e) { if(e.code!=='MODULE_NOT_FOUND') throw e; }
test('shipped kitten chart after canvas downsampling',{skip:!chromium},async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
  try {
    const page=await browser.newPage();
    const root=path.join(__dirname,'..');
    await page.addScriptTag({path:path.join(root,'detect.js')});
    const png=fs.readFileSync(path.join(root,'示例','橘子小猫-拼豆图纸.png'));
    const actual=await page.evaluate(async url=>{
      const img=new Image();
      img.src=url;
      await img.decode();
      const c=document.createElement('canvas'), r=2048/Math.max(img.width,img.height);
      c.width=Math.round(img.width*r); c.height=Math.round(img.height*r);
      const ctx=c.getContext('2d');
      ctx.drawImage(img,0,0,c.width,c.height);
      return detectBeadGrid(ctx.getImageData(0,0,c.width,c.height));
    },'data:image/png;base64,'+png.toString('base64'));
    assert.deepEqual(actual,{left:73,top:140,right:1690,bottom:1757,cols:52,rows:52});
  } finally { await browser.close(); }
});
