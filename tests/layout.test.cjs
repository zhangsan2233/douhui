'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('../layout.js'),'utf8'),browser)
const pack=browser.packSheets
const sheet=(cols,rows,gap=0,rotate=false)=>({cols,rows,gap,rotate})
const drawing=(cols,rows,copies=1)=>({cols,rows,copies})

// Invert each printed window and visit its original cells. This catches lost
// rows, duplicated seams and offsets applied on the wrong side of a rotation.
function verify(items,opts){
  const pages=pack(items,opts)
  const seen=items.map(({cols,rows,copies})=>Array.from({length:copies},()=>new Uint8Array(cols*rows)))
  assert.ok(pages.length>0&&pages.length<=200)
  for(const {pieces} of pages){
    assert.ok(pieces.length)
    for(const [n,p] of pieces.entries()){
      const {index,copy,x,y,w,h,rotated,sx,sy}=p
      assert.ok([index,copy,x,y,w,h,sx,sy].every(k=>Number.isInteger(k)&&k>=0))
      assert.ok(w>0&&h>0&&x+w<=opts.cols&&y+h<=opts.rows)
      assert.ok(typeof rotated==='boolean'&&(opts.rotate||!rotated))
      for(let j=0;j<n;j++){
        const q=pieces[j],g=opts.gap
        assert.ok(x+w+g<=q.x||q.x+q.w+g<=x||y+h+g<=q.y||q.y+q.h+g<=y)
      }
      const {cols,rows}=items[index]
      const width=rotated?rows:cols,height=rotated?cols:rows
      assert.ok(sx+w<=width&&sy+h<=height)
      if(width>opts.cols||height>opts.rows){
        assert.equal(pieces.length,1)
        assert.equal(x+y,0)
      }else{
        assert.equal(w*h,cols*rows)
      }
      const counts=seen[index][copy]
      for(let v=sy;v<sy+h;v++)for(let u=sx;u<sx+w;u++){
        const cell=rotated?(rows-1-u)*cols+v:v*cols+u
        assert.equal(counts[cell]++,0)
      }
    }
  }
  for(const copies of seen)for(const cells of copies)assert.ok(cells.every(v=>v===1))
  return pages
}

test('integer gaps apply between pieces only, including exact fits on the right and bottom',()=>{
  const items=[drawing(5,4,4)]
  assert.equal(verify(items,sheet(11,9,1)).length,1)
  assert.equal(verify(items,sheet(11,9,2)).length,4)
  assert.equal(verify(items,sheet(12,9,2)).length,2)
  assert.equal(verify([drawing(11,9,2)],sheet(11,9,7,true)).length,2)
})

test('a rotated whole image can save a page, and fitting images are never sliced',()=>{
  const items=[drawing(6,10),drawing(10,4)]
  assert.equal(verify(items,sheet(10,10)).length,2)
  const packed=verify(items,sheet(10,10,0,true))
  assert.equal(packed.length,1)
  assert.equal(packed[0].pieces.filter(p=>p.rotated).length,1)
  // A ring of four alternating orientations leaves just the central 2×2.
  assert.equal(verify([drawing(6,4,4)],sheet(10,10,0,true)).length,1)
  assert.equal(verify([drawing(5,10)],sheet(10,5,1,true)).length,1)
  assert.equal(verify([drawing(5,10)],sheet(10,5)).length,2)
})

test('large drawings use consecutive row-major windows in the cheaper orientation',()=>{
  const items=[drawing(23,11,2),drawing(3,2,2)]
  const pages=verify(items,sheet(7,5,1,true))
  assert.equal(pages.length,21)
  assert.equal(pages[0].pieces.length,2)
  for(let i=0;i<20;i++){
    const p=pages[i+1].pieces[0]
    assert.equal(p.rotated,true)
    assert.equal(p.copy,Math.floor(i/10))
    assert.equal(p.sx,i%2*7)
    assert.equal(p.sy,Math.floor(i%10/2)*5)
  }
  assert.equal(verify(items,sheet(7,5,1,false)).length,25)
})

test('mixed batches are deterministic, with no collision or missing source cell',()=>{
  let seed=12
  const n=max=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%max+1
  for(let pass=0;pass<100;pass++){
    const opts=sheet(6+n(12),6+n(12),pass%4,pass%3!==0)
    const items=Array.from({length:n(6)},()=>drawing(n(opts.cols+6),n(opts.rows+6),n(3)))
    const original=structuredClone(items)
    const pages=verify(items,opts)
    assert.deepEqual(pages,pack(items,opts))
    assert.deepEqual(items,original)
  }
})

test('limits work on both regular pages and tiles, invalid data fails before expansion',()=>{
  const opts=sheet(1,1)
  assert.equal(pack([drawing(1,1,3000)],sheet(100,30)).length,1)
  assert.equal(pack([drawing(200,1)],opts).length,200)
  assert.throws(()=>pack([drawing(200,1),drawing(1,1)],opts),/200 页/)
  assert.throws(()=>pack([drawing(201,1)],opts),/200 页/)
  assert.throws(()=>pack([drawing(1,1,3000),drawing(1,1)],sheet(100,100)),/3000/)
  assert.throws(()=>pack([drawing(1,1,Number.MAX_SAFE_INTEGER)],opts),/3000/)
  for(const invalid of [null,[],[null],[drawing(0,2)],[drawing(3,1.5)],[drawing(1,1,0)],[drawing(1,1,Infinity)]]){
    assert.throws(()=>pack(invalid,opts),/图纸/)
  }
  for(const invalid of [null,sheet(NaN,1),sheet(3,0),sheet(2,3,-1),sheet(3,4,0.5),sheet(2,2,0,'false')]){
    assert.throws(()=>pack([drawing(1,1)],invalid),/区域|间距|旋转/)
  }
})
