'use strict'
// All edits stay local to the review until the chart is applied.
function openReview({crop,cols,rows,palette,raw,rawGrid,hits,scan,reason,sample,image,blank,projected,draft,same,table,save,back,apply}){
  const {changes,verified}=projected,targets=new Map(draft?.targets??table.saved)
  const autoIds=new Set(),ignoredIds=new Set(draft?.ignoredIds)
  for(const id of draft?.autoIds||[])targets.delete(id)
  for(const {id,count} of table.entries){
    if(!targets.has(id)&&!ignoredIds.has(id)){
      targets.set(id,count)
      autoIds.add(id)
    }
  }
  const undo=[],redo=[],selected=new Set()
  let firstTile=0
  const dx=crop.width/cols,dy=crop.height/rows
  const rgb=palette.map(c=>c.hex.slice(1).match(/../g).map(k=>parseInt(k,16)))
  const name=id=>palette[id]?.code??'空格'
  const loc=i=>'列 '+(i%cols+1)+' · 行 '+(Math.floor(i/cols)+1)
  let base,grid,issues,pos=projected.pos,color=draft?.color??null,only=!!draft?.only
  let zoom=same?draft.zoom:1,cx=same?draft.cx:.5,cy=same?draft.cy:.5
  let pending,counts,byColor,list,at,picking=false,multi=false
  let useCodes=!!hits,readCount,outsideCount,corrections,disagreements
  if(draft&&draft.scan!==undefined&&draft.scan!==scan)verified.clear()
  const codeOptions=el=>el.append(new Option('空格',-1),...palette.map((v,i)=>new Option(v.code,i)))
  const tool=(id,title,symbol)=>'<button id="'+id+'" class="plain" title="'+title+'" aria-label="'+title+'">'+icon(symbol,16)+'</button>'
  modal('按色号复核 · 2 / 2',
    '<div id="reviewPane">'+
    '<div class="rvTop"><label><input id="ocrEnabled" type="checkbox"> 文字＋底色</label>'+
    '<span id="ocrStats" role="status"></span><button class="text" id="ocrNext" hidden></button>'+
    '<span id="reviewSave" role="status"></span>'+
    tool('reviewUndo','撤销复核修改 (Ctrl+Z)','undo')+tool('reviewRedo','重做复核修改 (Ctrl+Shift+Z)','redo')+'</div>'+
    '<div id="legendReview"></div>'+
    '<div class="rvGrid">'+
      '<div class="rvList">'+
        '<div class="rvFind"><input type="search" id="reviewSearch" placeholder="搜索色号" aria-label="搜索色号">'+
        '<label><input type="checkbox" id="reviewOnly"> 只看疑点</label></div>'+
        '<div id="reviewColors" aria-label="按色号筛选"></div>'+
      '</div>'+
      '<div class="rvMain">'+
        '<div class="rvTools"><strong id="reviewGroup"></strong><span class="flex"></span>'+
        tool('reviewMinus','缩小原图','minus')+'<button class="plain" id="reviewFit" title="适应全图">100%</button>'+
        tool('reviewPlus','放大原图','plus')+tool('reviewLocate','定位当前格','fit')+'</div>'+
        '<div id="reviewStage"><canvas id="chartMap" aria-label="原图定位，点选单格，放大后可拖动"></canvas></div>'+
        '<div class="rvBrowse"><button id="reviewPrev" aria-label="上一格">‹</button><div id="reviewStrip" aria-label="局部原图"></div><button id="reviewNext" aria-label="下一格">›</button></div>'+
        '<div class="rvIndex"><span id="reviewIndex"></span><button id="reviewMulti" class="text">多选改色</button></div>'+
      '</div>'+
      '<div class="rvSide">'+
        '<div id="reviewTarget"><label for="chartTarget" id="chartTargetLabel"></label><input id="chartTarget" type="number" min="0" max="40000" step="1" inputmode="numeric" placeholder="选填"><span id="chartDiff" role="status"></span></div>'+
        '<div class="rvCurrent"><canvas id="chartZoom" width="160" height="160" aria-label="当前格原图"></canvas><div><strong id="chartLoc"></strong><span id="chartWhy"></span><button id="chartSame" class="text">查看同色</button></div></div>'+
        '<div id="reviewSingle"><div class="rvLine"><label for="chartCode">本格色号</label><span class="flex"></span><button class="text" id="chartReset">还原本格</button></div>'+
        '<div class="rvChoice"><i id="reviewChip"></i><select id="chartCode" aria-label="校正本格色号"></select></div></div>'+
        '<div id="ocrEvidence"><div id="ocrDetail"></div><div class="rvLine" id="ocrActions"><button id="ocrUseColor">用底色</button><button id="ocrUseText">用文字</button></div></div>'+
        '<div id="reviewBatch" hidden><strong id="reviewSelected"></strong><select id="reviewTo" aria-label="批量改为"><option value="">选择新色号</option></select><div id="reviewPreview"></div><button id="reviewReplace" class="primary">确认改色</button></div>'+
        '<div class="rvIssues"><span id="chartCount"></span><div class="rvLine"><button id="chartAccept">确认本格</button><button id="chartNext">下个疑点</button></div></div>'+
        '<small id="reviewHint"></small>'+
        '<div class="rvLegend"><i></i>待核对<i></i>当前格<i></i>已手改</div>'+
      '</div>'+
    '</div>'+
    '<div class="rvPaper"><button id="chartPick">点取空底色</button><span id="chartPaper"></span><button class="text" id="chartKeep">保留底色</button><small id="chartNote"></small></div>'+
    '</div>',
    '应用图纸',()=>multi||usage.open?false:apply(grid,changes,blank,corrections,[...targets]))
  $('cancel').textContent='暂存关闭'
  $('cancel').insertAdjacentHTML('beforebegin','<button id="chartBack" class="text">返回对格</button><strong id="chartTotal"></strong>')
  const c=$('chartMap'),g=c.getContext('2d'),z=$('chartZoom').getContext('2d')
  const size=Math.min(1100/crop.width,820/crop.height)
  c.width=Math.max(1,Math.round(crop.width*size));c.height=Math.max(1,Math.round(crop.height*size))
  c.style.aspectRatio=c.width+' / '+c.height
  codeOptions($('chartCode'));codeOptions($('reviewTo'))
  $('reviewOnly').checked=only
  const usage=quantityReview({table,palette,targets,autoIds,loc,showOriginal,cols,rows,
    edit:setTarget,
    back:render,
    jump(id,i){
      only=false;$('reviewOnly').checked=false;$('reviewSearch').value=''
      if(i!==undefined)pos=i
      choose(id)
    },
    adopt(items){
      const cells=items.map(({i,to})=>[i,[changes.get(i),verified.has(i)],[to,false]])
      color=null;only=false;$('reviewOnly').checked=false;$('reviewSearch').value=''
      perform({pos:items[0].i,cells})
      $('reviewHint').textContent='已按用量修正 '+items.length+' 格，可撤销。'
    }
  })
  function syncUsage(){
    usage.update(counts,()=>planBeadCorrections({grid,targets,changes,verified,hits:useCodes?hits:null,rawGrid,palette,raw}))
  }
  function saveDraft(){
    save({blank,scan:hits?useCodes:scan,changes:[...changes],verified:[...verified],targets:[...targets],
      scanLegend:table.scanLegend,autoIds:[...autoIds],ignoredIds:[...ignoredIds],pos,color,only,zoom,cx,cy})
  }
  function analyze(){
    base=rawGrid.slice()
    if(blank){
      const masked=readBeadGrid(image,cols,rows,blank)
      base.forEach((id,i)=>{if(!masked.data[4*i+3])base[i]=-1})
    }
    issues=[];readCount=0;outsideCount=0;corrections=[];disagreements=[]
    for(let i=0;i<base.length;i++){
      const id=base[i]
      if(id<0)continue
      const hit=useCodes&&hits[i]
      if(hit){
        readCount++
        if(hit.outside)outsideCount++
        if(hit.id!==id){
          disagreements.push(i)
          if(hit.auto){
            base[i]=hit.id
            corrections.push([i,hit.id])
          }
          issues.push(i)
          continue
        }
      }
      const dist=v=>(v[0]-raw.data[4*i])**2+(v[1]-raw.data[4*i+1])**2+(v[2]-raw.data[4*i+2])**2
      const a=dist(rgb[id])
      if(raw.mixed[i]||a>27**2||Math.min(dx,dy)<5||rgb.some((v,k)=>k!==id&&dist(v)<=(a?a+30:0)))issues.push(i)
    }
    grid=base.slice()
    for(const [i,id] of changes)grid[i]=id
    recount()
  }
  function recount(){
    counts=new Map();byColor=new Map()
    pending=new Set(issues.filter(i=>!changes.has(i)&&!verified.has(i)))
    for(let i=0;i<grid.length;i++){
      const id=grid[i]
      counts.set(id,(counts.get(id)||0)+1)
      if(pending.has(i))byColor.set(id,(byColor.get(id)||0)+1)
    }
    const empty=counts.get(-1)||0
    $('chartTotal').textContent=(counts.size-Number(empty>0))+' 色 · '+(grid.length-empty).toLocaleString()+' 颗'
    $('chartCount').textContent=pending.size+' 格建议核对'
    syncUsage()
    const left=disagreements.filter(i=>pending.has(i)).length
    $('ocrStats').textContent=!hits?reason:!useCodes?'仅按底色匹配':!readCount?'未读到可靠色号，沿用底色':
      '读到 '+readCount+' 格 · 近色修正 '+corrections.filter(([i])=>!changes.has(i)).length+' 格 · 冲突 '+(disagreements.length-corrections.length-outsideCount)+' 格'+
      (outsideCount?' · 色卡外 '+outsideCount+' 格':'')
    $('ocrNext').hidden=!left
    $('ocrNext').textContent='下个分歧（'+left+'）'
    $('chartNext').disabled=!pending.size
    $('reviewOnly').disabled=!pending.size&&!only
    filterCells()
    drawGroups()
  }
  function filterCells(){
    list=[]
    for(let i=0;i<grid.length;i++)if((color===null||grid[i]===color)&&(!only||pending.has(i)))list.push(i)
  }
  function drawGroups(){
    const host=$('reviewColors'),search=$('reviewSearch').value.trim().toUpperCase()
    const colors=new Set([...counts.keys(),...targets.keys()])
    if(color!==null)colors.add(color)
    if(search)palette.forEach((entry,id)=>{if(entry.code.toUpperCase()===search)colors.add(id)})
    const order=[...colors].filter(id=>name(id).toUpperCase().includes(search)&&(!only||byColor.has(id)||id===color))
      .sort((a,b)=>a===-1?1:b===-1?-1:(counts.get(b)||0)-(counts.get(a)||0)||a-b)
    const buttons=[null,...order].map(id=>{
      const b=document.createElement('button')
      const n=id===null?grid.length:counts.get(id)||0
      const warn=id===null?pending.size:byColor.get(id)||0
      const delta=targets.has(id)?n-targets.get(id):null
      const text=id===null?'全部格子':name(id)
      b.dataset.reviewColor=id??'all'
      b.setAttribute('aria-pressed',id===color)
      b.title=text+' · '+n+' 格'+(warn?' · '+warn+' 格待核对':'')+(delta!==null?' · 目标 '+targets.get(id):'')
      const swatch=id===null?icon('tiles',16):'<i class="rvDot" style="background-color:'+(palette[id]?.hex||'transparent')+'"></i>'
      b.innerHTML=swatch+'<strong>'+esc(text)+'</strong>'+(warn?'<i class="rvWarn"></i>':'')+'<span>'+n+'</span>'+
        (delta===null?'':'<em class="'+(delta?'rvOff':'rvOK')+'">'+(delta===0?'✓':delta>0?'+'+delta:delta)+'</em>')
      b.onclick=()=>choose(id)
      return b
    })
    if(!order.length&&search)buttons.push(document.createTextNode('无匹配色号'))
    const top=host.scrollTop,left=host.scrollLeft
    host.replaceChildren(...buttons)
    host.scrollTop=top;host.scrollLeft=left
  }
  function showTarget(){
    const el=$('chartTarget')
    $('reviewTarget').hidden=color===null
    if(color===null)return
    $('chartTargetLabel').textContent=name(color)+' 目标'+(color===-1?'格数':'颗数')
    if(document.activeElement!==el)el.value=targets.get(color)??''
    const diff=$('chartDiff'),n=counts.get(color)||0,delta=n-targets.get(color)
    diff.className=!targets.has(color)?'':delta?'rvOff':'rvOK'
    diff.textContent='当前 '+n+(Number.isNaN(delta)?'':delta===0?' · 数量吻合':' · '+(delta>0?'多 ':'少 ')+Math.abs(delta)+(color===-1?' 格':' 颗'))
  }
  function setTarget(id,value){
    autoIds.delete(id)
    if(value===''){
      targets.delete(id)
      if(id>=0)ignoredIds.add(id)
    }else{
      targets.set(id,+value)
      ignoredIds.delete(id)
    }
    syncUsage();showTarget();drawGroups();saveDraft()
  }
  $('chartTarget').oninput=e=>{
    if(!e.target.validity.valid){$('chartDiff').textContent='请输入 0–40000 的整数';return}
    setTarget(color,e.target.value)
  }
  $('chartTarget').onblur=()=>{$('chartTarget').value=targets.get(color)??'';showTarget()}
  $('reviewSearch').oninput=drawGroups
  function choose(id){
    picking=false;color=id;filterCells()
    if(!list.includes(pos)&&list.length)pos=list[0]
    drawGroups();showActive();focusCell();render()
  }
  $('reviewOnly').onchange=e=>{only=e.target.checked;choose(color)}
  $('chartSame').onclick=()=>{only=false;$('reviewOnly').checked=false;$('reviewSearch').value='';choose(grid[pos]);showActive()}
  function showActive(){
    const host=$('reviewColors'),current=host.querySelector('[aria-pressed=true]')
    if(!current)return
    const box=host.getBoundingClientRect(),btn=current.getBoundingClientRect()
    if(btn.top<box.top||btn.bottom>box.bottom)host.scrollTop+=btn.top-box.top
    if(btn.left<box.left||btn.right>box.right)host.scrollLeft+=btn.left-box.left
  }
  // Draw the crop at its source aspect ratio. View coordinates are normalized so
  // the same location survives different window sizes and a draft reload.
  function keepInside(){
    const pad=.5/zoom
    cx=clamp(cx,pad,1-pad);cy=clamp(cy,pad,1-pad)
  }
  function focusCell(){
    cx=(pos%cols+.5)/cols;cy=(Math.floor(pos/cols)+.5)/rows;keepInside()
  }
  function paint(){
    const w=c.width,h=c.height,sx=w*zoom/cols,sy=h*zoom/rows
    const x0=(.5-cx*zoom)*w,y0=(.5-cy*zoom)*h
    g.clearRect(0,0,w,h)
    g.drawImage(crop,x0,y0,w*zoom,h*zoom)
    const cell=(i,stroke,line=2)=>{
      const x=x0+i%cols*sx,y=y0+Math.floor(i/cols)*sy
      g.strokeStyle=stroke;g.lineWidth=line;g.strokeRect(x,y,sx,sy)
    }
    const firstX=Math.max(0,Math.floor(-x0/sx)),endX=Math.min(cols,Math.ceil((w-x0)/sx))
    const firstY=Math.max(0,Math.floor(-y0/sy)),endY=Math.min(rows,Math.ceil((h-y0)/sy))
    const preview=$('reviewTo').value
    for(let y=firstY;y<endY;y++)for(let x=firstX;x<endX;x++){
      const i=y*cols+x
      if(!picking&&((color!==null&&grid[i]!==color)||(only&&!pending.has(i)))){
        g.fillStyle='#fbfbffda';g.fillRect(x0+x*sx,y0+y*sy,sx+.4,sy+.4)
      }else if(pending.has(i))cell(i,'#ed8504',2)
      if(changes.has(i))cell(i,'#129479',2.5)
      if(selected.has(i)){
        g.fillStyle=preview===''?'#6951ea80':palette[+preview]?.hex||'#ffffff'
        g.fillRect(x0+x*sx,y0+y*sy,sx,sy)
        cell(i,'#4126cc',3)
      }
    }
    cell(pos,'#fff',7);cell(pos,'#5539ef',4)
    $('reviewFit').textContent=Math.round(zoom*100)+'%'
    $('reviewPlus').disabled=zoom>=20
    $('reviewMinus').disabled=zoom<=1
    c.classList.toggle('rvPanning',zoom>1)
    c.style.cursor=picking?'copy':zoom>1?'grab':'crosshair'
  }
  function magnify(value,x=.5,y=.5){
    const old=zoom;zoom=clamp(value,1,20)
    cx+=(x-.5)*(1/old-1/zoom);cy+=(y-.5)*(1/old-1/zoom)
    keepInside();paint();saveDraft()
  }
  $('reviewFit').onclick=()=>magnify(1)
  $('reviewPlus').onclick=()=>{zoom=Math.min(20,zoom*1.5);focusCell();paint();saveDraft()}
  $('reviewMinus').onclick=()=>magnify(zoom/1.5)
  $('reviewLocate').onclick=()=>{zoom=clamp(Math.max(cols,rows)/10,2,20);focusCell();paint();saveDraft()}
  function point(e){
    const b=c.getBoundingClientRect()
    return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]
  }
  c.onwheel=e=>{
    if(e.ctrlKey||e.metaKey)return
    e.preventDefault()
    magnify(zoom*(e.deltaY<0?1.25:.8),...point(e))
  }
  let drag=null
  c.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    c.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,cx,cy,moved:false}
  }
  c.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    const x=e.clientX-drag.x,y=e.clientY-drag.y
    if(!drag.moved&&Math.hypot(x,y)<5)return
    drag.moved=true
    if(zoom<=1)return
    cx=drag.cx-x/(c.clientWidth*zoom);cy=drag.cy-y/(c.clientHeight*zoom)
    keepInside();paint()
  }
  c.onpointercancel=()=>{drag=null}
  c.onpointerup=e=>{
    if(!e.isPrimary||!drag)return
    const moved=drag.moved;drag=null
    if(moved){saveDraft();return}
    const [u,v]=point(e)
    const x=clamp(Math.floor((cx+(u-.5)/zoom)*cols),0,cols-1)
    const y=clamp(Math.floor((cy+(v-.5)/zoom)*rows),0,rows-1)
    const i=y*cols+x
    if(picking){
      if(!raw.data[i*4+3]){$('chartNote').textContent='此格已经透明，请点有底色的无字格。';return}
      picking=false;pos=i;setPaper(sample(i));return
    }
    pickCell(i,false)
  }
  function pickCell(i,focus){
    if(multi&&!list.includes(i)){
      $('reviewPreview').textContent='请在当前筛选范围内选格。'
      return
    }
    pos=i
    if(multi){
      if(selected.has(i))selected.delete(i)
      else selected.add(i)
    }
    if(focus)focusCell()
    render()
  }
  function showOriginal(ctx,i){
    const side=ctx.canvas.width
    ctx.clearRect(0,0,side,side)
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(crop,i%cols*dx,Math.floor(i/cols)*dy,dx,dy,0,0,side,side)
  }
  function thumbnails(){
    const strip=$('reviewStrip')
    const n=Math.max(1,Math.floor((strip.clientWidth+5)/42))
    // During a batch, adjacent tiles must stay under the same fingers.
    if(!multi||at<firstTile||at>=firstTile+n)firstTile=at-Math.floor(n/2)
    const start=firstTile=clamp(firstTile,0,Math.max(0,list.length-n))
    const buttons=list.slice(start,start+n).map(i=>{
      const b=document.createElement('button'),tile=document.createElement('canvas')
      b.title=loc(i)+' · '+name(grid[i]);b.setAttribute('aria-label',b.title)
      b.dataset.reviewCell=i
      b.className=(i===pos?'active ':'')+(selected.has(i)?'rvSelected ':changes.has(i)?'rvEdited ':pending.has(i)?'rvDoubt':'')
      b.setAttribute('aria-pressed',multi?selected.has(i):i===pos)
      tile.width=tile.height=72;showOriginal(tile.getContext('2d'),i)
      b.append(tile);b.onclick=()=>pickCell(i,true)
      return b
    })
    strip.replaceChildren(...buttons)
    if(!buttons.length)strip.textContent=only?'此组没有待核对的格子':'此色号暂无格子'
  }
  function step(dir){
    if(!list.length)return
    pos=list[at===-1?(dir>0?0:list.length-1):(at+dir+list.length)%list.length]
    focusCell();render()
  }
  $('reviewPrev').onclick=()=>step(-1)
  $('reviewNext').onclick=()=>step(1)
  function nextIssue(){
    if(!pending.size)return
    let ids=[...pending].filter(i=>color===null||grid[i]===color)
    if(!ids.length){color=null;filterCells();drawGroups();ids=[...pending]}
    pos=ids.find(i=>i>pos)??ids[0]
    focusCell()
  }
  $('chartNext').onclick=()=>{nextIssue();render()}
  $('ocrNext').onclick=()=>{
    const ids=disagreements.filter(i=>pending.has(i))
    if(!ids.length)return
    pos=ids.find(i=>i>pos)??ids[0]
    color=null;filterCells();drawGroups();focusCell();render()
  }
  // Each history item contains only touched cells, including explicit clears.
  function perform(item){
    undo.push(item)
    if(undo.length>60)undo.shift()
    redo.length=0
    replay(item,true)
  }
  function replay(item,forward){
    pos=item.pos
    const v=forward?1:0
    if(item.paper||item.mode){
      if(item.paper)blank=item.paper[v]
      if(item.mode)useCodes=item.mode[v]
      verified.clear()
      for(const i of item.oldVerified){
        if(!forward||item.mode&&(!hits[i]||hits[i].id===rawGrid[i]))verified.add(i)
      }
      analyze()
    }else{
      for(const [i,before,after] of item.cells){
        const [edit,ok]=forward?after:before
        if(edit===undefined)changes.delete(i)
        else changes.set(i,edit)
        if(ok)verified.add(i)
        else verified.delete(i)
        grid[i]=edit??base[i]
      }
      recount()
    }
    if(forward&&item.accept)nextIssue()
    else if(zoom>1)focusCell()
    render()
  }
  function history(from,to){
    if(!from.length||multi)return
    picking=false
    const item=from.pop();to.push(item);replay(item,from===redo)
  }
  $('reviewUndo').onclick=()=>history(undo,redo)
  $('reviewRedo').onclick=()=>history(redo,undo)
  function shortcuts(e){
    if(e.target.matches('input,textarea')||e.isComposing)return
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault();$(e.shiftKey?'reviewRedo':'reviewUndo').click()
    }else if(!usage.open&&!e.target.matches('select')&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();step(e.key==='ArrowLeft'?-1:1)
    }
  }
  function setPaper(value){
    picking=false
    if(blank===value)return render()
    perform({pos,paper:[blank,value],oldVerified:[...verified]})
  }
  $('chartPick').onclick=()=>{picking=!picking;render()}
  $('chartKeep').onclick=()=>setPaper('')
  $('ocrEnabled').onchange=e=>perform({pos,mode:[useCodes,e.target.checked],oldVerified:[...verified]})
  $('ocrUseText').onclick=()=>updateCells([pos],hits[pos].id)
  $('ocrUseColor').onclick=()=>updateCells([pos],rawGrid[pos])
  function updateCells(ids,edit,accept=false){
    picking=false
    const cells=ids.map(i=>[i,[changes.get(i),verified.has(i)],[edit,accept]])
    if(cells.length)perform({pos,cells,accept})
    else render()
  }
  $('chartAccept').onclick=()=>updateCells([pos],undefined,true)
  $('chartCode').onchange=e=>updateCells([pos],+e.target.value)
  $('chartReset').onclick=()=>updateCells([pos],undefined)
  function stopMulti(){
    multi=false;selected.clear();$('reviewTo').value=''
  }
  $('reviewMulti').onclick=()=>{
    picking=false
    if(multi)stopMulti()
    else multi=true
    render()
  }
  $('reviewTo').onchange=()=>{batchPreview();paint()}
  function toChange(){
    return [...selected].filter(i=>grid[i]!==+$('reviewTo').value)
  }
  function batchPreview(){
    const id=$('reviewTo').value,n=toChange().length
    $('reviewSelected').textContent='已选 '+selected.size+' 格'
    $('reviewPreview').textContent=!selected.size?'点原图或下方小图选格，再点可取消。':id===''?'请选择新色号，在原图上预览。':'预览 · '+n+' 格改为 '+name(+id)
    $('reviewReplace').disabled=!n||id===''
  }
  $('reviewReplace').onclick=()=>{
    const ids=toChange(),edit=+$('reviewTo').value
    stopMulti();updateCells(ids,edit)
  }
  $('chartBack').onclick=()=>{cleanup();saveDraft();back()}
  function render(){
    at=list.indexOf(pos)
    const n=list.length
    $('reviewGroup').textContent=(color===null?'全部格子':name(color))+(only?' · 疑点':'')+' · '+n+' 格'
    $('reviewIndex').textContent=at<0?'当前格不在筛选结果中':'第 '+(at+1)+' / '+n+' 格'
    $('reviewPrev').disabled=$('reviewNext').disabled=!n||(n===1&&at===0)
    $('chartLoc').textContent=loc(pos)
    $('chartCode').value=grid[pos];$('reviewChip').style.background=palette[grid[pos]]?.hex||'transparent'
    $('chartWhy').textContent=(changes.has(pos)?'已手改':verified.has(pos)?'已确认':pending.has(pos)?'建议核对':'当前')+' · '+name(grid[pos])
    $('ocrEnabled').checked=useCodes
    $('ocrEnabled').disabled=!hits||multi||picking||usage.open
    $('ocrNext').disabled=multi||picking||usage.open
    usage.lock(multi||picking)
    const hit=useCodes&&hits[pos],different=hit&&hit.id!==rawGrid[pos]
    $('ocrEvidence').hidden=multi||!useCodes||base[pos]<0
    $('ocrDetail').textContent='底色 '+name(rawGrid[pos])+' · '+(hit?.outside?
      '文字 '+hit.outside+' 超出当前色卡，请核对 MARD 291。':
      (hit?'文字 '+name(hit.id):'未读到色号')+(different&&!changes.has(pos)?hit.auto?'，已按文字修正':'，保留底色':''))
    $('ocrEvidence').classList.toggle('conflict',!!different&&pending.has(pos))
    $('ocrActions').hidden=!different||!!hit.outside
    $('ocrUseColor').disabled=picking||grid[pos]===rawGrid[pos]
    $('ocrUseText').disabled=picking||grid[pos]===hit?.id
    $('chartSame').hidden=grid[pos]===color&&!only
    $('chartAccept').hidden=!pending.has(pos)
    $('chartReset').disabled=!changes.has(pos)
    $('reviewUndo').disabled=!undo.length||multi;$('reviewRedo').disabled=!redo.length||multi
    $('chartPaper').textContent=blank||'未指定'
    $('chartKeep').hidden=!blank
    $('chartPick').classList.toggle('active',picking)
    $('chartPick').textContent=picking?'取消点取':'点取空底色'
    $('chartNote').textContent=picking?'请点原图上一格无字的底色。':(blank?'相同底色的无字格会留空，请检查浅色豆。':'无字白底与白色豆容易混淆，请核对用量。')
    $('reviewSingle').hidden=multi
    $('reviewBatch').hidden=!multi
    $('reviewMulti').textContent=multi?'取消多选':'多选改色'
    $('reviewMulti').setAttribute('aria-pressed',multi)
    $('chartPick').disabled=$('chartKeep').disabled=$('confirm').disabled=multi
    $('chartAccept').disabled=multi
    $('chartNext').disabled=multi||!pending.size
    $('reviewOnly').disabled=multi||(!pending.size&&!only)
    $('reviewSearch').disabled=$('chartSame').disabled=multi
    $('reviewColors').inert=multi
    $('reviewHint').textContent=multi?'仅暂存已确认的修改。':changes.size||verified.size?'已手改 '+changes.size+' 格 · 已确认 '+verified.size+' 格':color===null?(targets.size?'打开用量表可对照原图，核对每个色号的差额。':'选色号填写目标颗数，或打开用量表补录。'):'点选小图查看原图位置，按左右键切换格子。'
    if(multi)batchPreview()
    showTarget()
    showOriginal(z,pos)
    paint();thumbnails();saveDraft()
  }
  analyze()
  if(!draft)pos=disagreements.find(i=>!hits[i].auto&&pending.has(i))??pending.values().next().value??Math.max(0,grid.findIndex(id=>id>=0))
  render();showActive()
  $('modal').scrollTop=0
  const strip=$('reviewStrip')
  const observer=new ResizeObserver(()=>{if(strip.isConnected){thumbnails();showActive()}else cleanup()})
  observer.observe(strip)
  function cleanup(){
    observer.disconnect()
    window.removeEventListener('keydown',shortcuts)
    $('modal').removeEventListener('close',cleanup)
  }
  window.addEventListener('keydown',shortcuts)
  $('modal').addEventListener('close',cleanup)
}
