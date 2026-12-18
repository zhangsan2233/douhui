'use strict'
const mard = BEAD_PALETTES[0].colors
const cards = new Map([['MARD 291',mard],['MARD 221',mard.slice(0,221)]])
const defaults = {mode:'auto',limit:24,removeBg:false,cleanup:0,brightness:0,contrast:0,blankHex:''}
const past=[], future=[], cache=new WeakMap()
let doc, ink=mard.findIndex(c=>c.code==='A6'), selection=null, hoverColor=null, tool='pencil', view='edit'
let locked=true, ratio=1
function decodeSource(canvas,file){
  const source={file,width:canvas.width,height:canvas.height,url:canvas.toDataURL('image/png')}
  cache.set(source,{canvas,data:canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)})
  return source
}
function readSource(source){
  const decoded=cache.get(source)
  if(!decoded)throw Error('原图未解码')
  return decoded
}
function newDoc(source,cols,rows,name,brand='MARD 291'){
  const model={name,source,cols,rows,options:{...defaults,limit:Math.min(24,cards.get(brand).length)},brand,palette:cards.get(brand),edits:[]}
  return recalc(model)
}
function example(blank=false){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=52
  const ctx=canvas.getContext('2d')
  if(!blank)kitten(mard).forEach((id,i)=>{
    if(id<0)return
    ctx.fillStyle=mard[id].hex;ctx.fillRect(i%52,Math.floor(i/52),1,1)
  })
  const name=blank?'未命名作品':'橘子小猫'
  return newDoc(decodeSource(canvas,blank?'空白画布':name+'.png'),52,52,name)
}
function nearestHex(hex,palette){
  if(!hex)return -1
  const rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16))
  const [r,g,b]=rgb(hex)
  let best=0,d=Infinity
  palette.forEach((c,i)=>{
    const [x,y,z]=rgb(c.hex)
    const dist=2*(x-r)**2+4*(y-g)**2+3*(z-b)**2
    if(dist<d){best=i;d=dist}
  })
  return best
}
// Each manual layer keeps the dimensions at which it was drawn. Reproject it
// from those coordinates on every resize, so repeated resizing doesn't blur it.
function recalc(model){
  const {source,cols,rows,options,palette}=model
  const grid=quantizeBeads(readSource(source).data,cols,rows,palette,options,model.codeMatches)
  paintEdits(model,grid)
  return {...model,grid}
}
function paintEdits({cols,rows,palette,edits},grid){
  const map=new Map()
  for(const layer of edits){
    for(const [pos,hex] of Object.entries(layer.cells)){
      if(!map.has(hex))map.set(hex,nearestHex(hex,palette))
      const x=pos%layer.cols,y=Math.floor(pos/layer.cols)
      const sx=cols/layer.cols,sy=rows/layer.rows
      const x0=Math.min(cols-1,Math.round(x*sx)), y0=Math.min(rows-1,Math.round(y*sy))
      const x1=Math.max(x0+1,Math.round((x+1)*sx)),y1=Math.max(y0+1,Math.round((y+1)*sy))
      for(let j=y0;j<y1;j++)grid.fill(map.get(hex),j*cols+x0,j*cols+x1)
    }
  }
}
function editGrid(grid){
  const {cols,rows,palette}=doc
  const edits=doc.edits.slice()
  const last=edits.at(-1)
  const cells=last?.cols===cols&&last.rows===rows?{...edits.pop().cells}:{}
  let changed=false
  for(let i=0;i<grid.length;i++)if(doc.grid[i]!==grid[i]){
    cells[i]=palette[grid[i]]?.hex||''
    changed=true
  }
  if(!changed){draw();return}
  edits.push({cols,rows,cells})
  commit({...doc,grid,edits})
}
function commit(next){
  if(doc&&next.source===doc.source&&next.palette===doc.palette&&reviewDrafts.has(doc)){
    const draft=reviewDrafts.get(doc)
    reviewDrafts.set(next,next.edits===doc.edits?draft:{...draft,boardEdited:true})
  }
  if(doc){linkGuide(doc,next);past.push(doc)}
  if(past.length>70)past.shift()
  // Cap the decoded photographic sources retained by undo history.
  let memory=0,seen=new Set([next.source])
  for(let i=past.length-1;i>=0;i--){
    const source=past[i].source
    if(seen.has(source))continue
    seen.add(source)
    memory+=source.width*source.height*8+source.url.length
    if(memory>120000000){past.splice(0,i+1);break}
  }
  future.length=0
  applyDoc(next)
}
function applyDoc(next,save=true){
  clearTimeout(previewTimer);previewGrid=null
  const changed=doc?.source!==next.source
  const resized=changed||doc.cols!==next.cols||doc.rows!==next.rows
  if(doc && doc.palette!==next.palette)ink=nearestHex(doc.palette[ink].hex,next.palette)
  doc=next
  cards.set(doc.brand,doc.palette)
  if(changed){view='edit';locked=true;ratio=doc.cols/doc.rows;tool='pencil'}
  if(resized){selection=null;resetView()}
  hoverColor=null
  refresh()
  if(save)queueSave()
}
function historyStep(back){
  const from=back?past:future
  if(!from.length||gesture)return
  ;(back?future:past).push(doc)
  applyDoc(from.pop())
  ratio=doc.cols/doc.rows
}
function options(delta={},attrs={}){
  const next={...doc,...attrs,options:{...doc.options,...delta}}
  if(next.cols!==doc.cols||next.rows!==doc.rows||next.palette!==doc.palette||next.brand!==doc.brand){
    delete next.codeMatches
    delete next.quantityTargets
  }
  if(next.cols===doc.cols&&next.rows===doc.rows&&next.brand===doc.brand&&next.palette===doc.palette&&JSON.stringify(next.options)===JSON.stringify(doc.options)){refresh();return}
  commit(recalc(next))
}
function countColors(area=false){
  const counts=new Map()
  doc.grid.forEach((id,i)=>{
    if(id<0||area&&!inArea(i))return
    counts.set(id,(counts.get(id)||0)+1)
  })
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])
}
function paintRange(el){
  el.style.setProperty('--value',(el.value-el.min)/Math.max(1,el.max-el.min)*100+'%')
}
function refresh(){
  const {source,name,options:o,palette,cols,rows,brand}=doc
  $('undo').disabled=!past.length;$('redo').disabled=!future.length
  $('docName').textContent=name
  document.title=name+' · 豆绘'
  if($('thumb').src!==source.url)$('thumb').src=source.url
  $('picName').textContent=source.file
  $('picSize').textContent=source.width+' × '+source.height+' px'
  $('cols').value=cols;$('rows').value=rows
  $('dimensions').textContent=(cols*rows).toLocaleString()+' 格'
  $('brand').replaceChildren(...Array.from(cards,([key,p])=>new Option(key.startsWith('MARD ')?'MARD   ·   '+p.length+' 色':key+'  ·  '+p.length+' 色',key)))
  $('brand').value=brand
  $('brand').title='屏幕参考色，实物请以品牌色卡为准'
  $('limitNum').max=$('limit').max=palette.length
  $('maxColors').textContent=palette.length+' 色'
  $('limitNum').value=o.limit
  for(const key of ['limit','contrast','brightness']){
    const el=$(key);el.value=o[key];paintRange(el)
    if(key!=='limit')el.previousElementSibling.querySelector('output').textContent=o[key]
  }
  $('cleanup').checked=!!o.cleanup;$('removeBg').checked=o.removeBg
  $('gridTip').hidden=o.mode!=='grid'
  reviewLabel()
  updateGuideEntry()
  $('blankInfo').textContent=o.blankHex?' 空底色 '+o.blankHex+'。':''
  $$('[data-mode]').forEach(b=>b.classList.toggle('active',o.mode===b.dataset.mode))
  $('lock').innerHTML=icon(locked?'link':'unlink');$('lock').classList.toggle('active',locked)
  const counts=countColors()
  $('nColors').textContent=counts.length
  $('stats').innerHTML=icon('tiles',14)+cols+' × '+rows+' 格<i class="divider"></i>'+icon('bead',15)+'共 '+counts.reduce((s,c)=>s+c[1],0).toLocaleString()+' 颗'
  const strip=$('strip')
  const scroll=strip.scrollLeft
  strip.replaceChildren($('moreColors'))
  for(const [id,n] of counts){
    const el=swatch(id)
    el.title+=' · '+n+' 颗'
    el.onclick=()=>selectInk(id)
    el.oncontextmenu=e=>{e.preventDefault();replaceColor(id)}
    strip.insertBefore(el,$('moreColors'))
  }
  strip.scrollLeft=scroll
  updateManager(counts)
  updateTools()
  draw()
}
function resizeInput(key){
  const other=key==='cols'?'rows':'cols',scale=key==='cols'?ratio:1/ratio
  let n=clamp(Math.round(Number($(key).value)||doc[key]),1,200)
  if(locked)n=Math.min(n,Math.max(1,Math.round(200*scale)))
  options({},{[key]:n,[other]:locked?clamp(Math.round(n/scale),1,200):doc[other]})
}
$('cols').onchange=()=>resizeInput('cols')
$('rows').onchange=()=>resizeInput('rows')
$('lock').onclick=()=>{locked=!locked;ratio=doc.cols/doc.rows;refresh();toast(locked?'已锁定当前宽高比':'宽高可独立调整')}
$('brand').onchange=()=>useCard($('brand').value)
function useCard(brand){
  const palette=cards.get(brand)
  const full=doc.options.mode==='grid'&&doc.options.limit===doc.palette.length
  options({limit:full?palette.length:Math.min(doc.options.limit,palette.length)},{brand,palette})
}
$$('[data-mode]').forEach(b=>b.onclick=()=>{
  const mode=b.dataset.mode
  if(mode==='grid'){
    locked=false
    if(doc.options.mode!==mode)return options({mode,limit:doc.palette.length,cleanup:0,removeBg:false,brightness:0,contrast:0})
  }
  options({mode})
})
$('limitNum').onchange=()=>options({limit:clamp(Math.round(+$('limitNum').value||1),1,doc.palette.length)})
let previewTimer
for(const key of ['limit','brightness','contrast']){
  const el=$(key)
  el.oninput=()=>{
    paintRange(el)
    if(key==='limit')$('limitNum').value=el.value
    else el.previousElementSibling.querySelector('output').textContent=el.value
    clearTimeout(previewTimer)
    previewTimer=setTimeout(()=>{
      previewGrid=recalc({...doc,options:{...doc.options,[key]:+el.value}}).grid
      draw()
    },70)
  }
  el.onchange=()=>{clearTimeout(previewTimer);previewGrid=null;options({[key]:+el.value})}
}
$('cleanup').onchange=e=>options({cleanup:e.target.checked?35:0})
$('removeBg').onchange=e=>options({removeBg:e.target.checked})
$('reset').onclick=()=>{options({...defaults,limit:Math.min(doc.palette.length,24)});toast('已恢复默认生成参数，保留手动修改')}
$('generate').onclick=()=>{
  function regenerate(){
    if(doc.edits.length)commit(recalc({...doc,edits:[]}))
    else{
      const next=recalc(doc)
      linkGuide(doc,next)
      if(reviewDrafts.has(doc))reviewDrafts.set(next,reviewDrafts.get(doc))
      doc=next;refresh();queueSave()
    }
    setView('edit');document.querySelector('aside').classList.remove('open')
    toast('已根据原图和当前参数重新生成')
  }
  if(doc.edits.length)modal('从原图重新生成？','<p>这会清除画笔、选区和换色等手动修改，可用撤销恢复。调整右侧参数时，手动修改会自动保留。</p>','重新生成',regenerate)
  else regenerate()
}
$('undo').onclick=()=>historyStep(true)
$('redo').onclick=()=>historyStep(false)
function saveStatus(msg){
  $('saved').lastElementChild.textContent=msg;$('saved').title=msg
  if($('reviewSave')&&$('modal').open)$('reviewSave').textContent=msg==='已保存到本地'?'草稿已存本机':msg==='保存中…'?'保存草稿中…':'草稿保存失败，请及时应用'
}
