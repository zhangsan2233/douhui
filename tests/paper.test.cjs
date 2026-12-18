'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const browser={esc:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}
for(const f of ['layout','paper','inventory','sheets'])vm.runInNewContext(fs.readFileSync(require.resolve('../'+f+'.js'),'utf8'),browser)
const {planPaper,sheetCell,sheetSVG,sheetEditInfo,sheetOfflineHTML}=browser
const base={pitch:2.6,trim:false,gap:2,rotate:false,margin:8,codes:true,lines:true,paper:'A4',orient:'portrait',copies:[1]}
const drawing=(cols,rows,brand='自选')=>({cols,rows,brand,name:'示例',grid:Int16Array.from({length:cols*rows},(_,i)=>i%4),
  palette:['#FF8800','#FFFFFF','#F8C272','#25101B'].map((hex,i)=>({hex,code:'T'+i}))})

test('trim removes only the outer blank cells and the full-size option keeps every empty row',()=>{
  const d=drawing(5,4)
  d.grid=Int16Array.from([-1,-1,-1,-1,-1,-1,0,1,-1,-1,-1,3,-1,2,-1,-1,-1,-1,-1,-1])
  const cropped=planPaper([d],{...base,trim:true})
  const piece=cropped.pages[0].pieces[0]
  assert.deepEqual([piece.w,piece.h],[3,2])
  assert.deepEqual(Array.from({length:6},(_,i)=>sheetCell(cropped.items[0],piece,i%3,Math.floor(i/3))),[0,1,-1,3,-1,2])
  assert.match(sheetSVG(cropped,0),/width="7.8" height="5.2"/)
  assert.match(sheetSVG(planPaper([d],base),0),/width="13" height="10.4"/)
})

test('auto orientation avoids splitting, clockwise rotation and custom pitch preserve addresses',()=>{
  const d=drawing(80,32)
  const plan=planPaper([d],{...base,pitch:3.25,orient:'auto'})
  assert.equal(plan.landscape,true)
  assert.equal(plan.pages.length,1)
  assert.match(sheetSVG(plan,0),/width="260" height="104"/)
  const portrait=planPaper([d],{...base,pitch:3.25,rotate:true})
  const p=portrait.pages[0].pieces[0]
  assert.equal(p.rotated,true)
  for(let y=0;y<d.rows;y++)for(let x=0;x<d.cols;x++){
    assert.equal(sheetCell(portrait.items[0],p,d.rows-1-y,x),d.grid[y*d.cols+x])
  }
})

test('distinct palettes may print together, mixed cards and fragments cannot silently become new projects',()=>{
  const a=drawing(5,6),b=drawing(5,6,'另一套')
  a.name='</text><script>alert("bad")</script>'
  const p=planPaper([a,b],{...base,copies:[2,1]})
  assert.match(sheetEditInfo(p,p.pages[0]).error,/色卡/)
  assert.doesNotMatch(sheetOfflineHTML(p),/<script/i)
  assert.equal((sheetOfflineHTML(p).match(/class="sheetPiece"/g)||[]).length,3)
  const large=planPaper([drawing(90,120)],base)
  for(const page of large.pages)assert.match(sheetEditInfo(large,page).error,/跨页/)
})
