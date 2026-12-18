'use strict'
const board=$('board'),ctx=board.getContext('2d')
let scale=1,panX=0,panY=0,layout,gridLines=true,showCodes=false,gesture=null,previewGrid=null,spaceDown=false
let cursor=null,clipboard=null
function resetView(){scale=1;panX=panY=0;cursor=null}
function measure(){
  const width=board.clientWidth,height=board.clientHeight
  const mobile=innerWidth<=760
  const top=mobile?69:height<660?78:91, bottom=mobile?101:height<660?60:75
  const availableW=width-(mobile?49:width<=640?112:164)
  const step=Math.max(0.25,Math.min(availableW/doc.cols,(height-top-bottom)/doc.rows,80))*scale
  const w=doc.cols*step,h=doc.rows*step
  const cx=width/2+(mobile?6:width<670?22:0)
  const cy=(height+top-bottom)/2
  panX=clamp(panX,-cx-w/2+45,width-cx+w/2-45)
  panY=clamp(panY,-cy-h/2+50,height-cy+h/2-50)
  return {width,height,step,w,h,cx,cy,x:Math.round(cx-w/2+panX),y:Math.round(cy-h/2+panY)}
}
function legible(hex){
  const val=parseInt(hex.slice(1),16)
  return ((val>>16)*.299+((val>>8)&255)*.587+(val&255)*.114)>155?'#242432':'white'
}
function draw(){
  if(!doc)return
  const {cols,rows,palette}=doc
  const grid=gesture?.grid||previewGrid||doc.grid
  const {width,height,step:s,x,y,w,h}=layout=measure()
  const dpr=Math.min(devicePixelRatio||1,3)
  if(board.width!==Math.round(width*dpr)||board.height!==Math.round(height*dpr)){
    board.width=Math.round(width*dpr);board.height=Math.round(height*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.clearRect(0,0,width,height)
  $('percent').textContent=Math.round(scale*100)+'%'
  ctx.save()
  ctx.shadowColor='rgba(27,33,80,.11)';ctx.shadowBlur=14;ctx.shadowOffsetY=3
  ctx.fillStyle=view==='edit'?'#f9faff':'#fafafd'
  ctx.fillRect(x,y,w,h)
  ctx.restore()
  ctx.lineWidth=1;ctx.strokeStyle='#d4d7e1';ctx.strokeRect(x-.5,y-.5,w+1,h+1)
  if(view==='source'){
    ctx.imageSmoothingEnabled=doc.source.width>w||doc.source.height>h
    const {canvas}=readSource(doc.source)
    const scale=Math.min(w/canvas.width,h/canvas.height)
    const a=canvas.width*scale,b=canvas.height*scale
    ctx.drawImage(canvas,x+(w-a)/2,y+(h-b)/2,a,b)
    return
  }
  const x0=clamp(Math.floor(-x/s),0,cols),x1=clamp(Math.ceil((width-x)/s),0,cols)
  const y0=clamp(Math.floor(-y/s),0,rows),y1=clamp(Math.ceil((height-y)/s),0,rows)
  const X=i=>Math.round((x+i*s)*dpr)/dpr,Y=j=>Math.round((y+j*s)*dpr)/dpr
  ctx.textAlign='center';ctx.textBaseline='middle'
  for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
    const id=grid[j*cols+i]
    if(id<0)continue
    const color=palette[id]
    const l=X(i),t=Y(j),a=X(i+1)-l,b=Y(j+1)-t
    ctx.globalAlpha=hoverColor!==null && hoverColor!==id ? .14 : 1
    if(view==='beads'&&s>=4){
      const cx=l+a/2,cy=t+b/2
      ctx.lineWidth=.29*s
      ctx.strokeStyle='#10082925'
      ctx.beginPath();ctx.arc(cx,cy+s*.07,s*.33,0,2*Math.PI);ctx.stroke()
      ctx.strokeStyle=color.hex
      ctx.beginPath();ctx.arc(cx,cy,s*.33,0,2*Math.PI);ctx.stroke()
      ctx.lineWidth=Math.max(.5,s*.055);ctx.strokeStyle='#00000024'
      ctx.beginPath();ctx.arc(cx,cy,s*.454,0,2*Math.PI);ctx.stroke()
      ctx.beginPath();ctx.arc(cx,cy,s*.184,Math.PI,Math.PI*2);ctx.stroke()
      ctx.strokeStyle='#ffffff88'
      ctx.beginPath();ctx.arc(cx,cy,s*.385,Math.PI*1.1,Math.PI*1.66);ctx.stroke()
    }else{
      ctx.fillStyle=color.hex
      ctx.fillRect(l,t,a,b)
      if(showCodes&&s>=10&&view==='edit'){
        ctx.fillStyle=legible(color.hex)
        ctx.font='600 '+Math.min(19,s*.47)+'px Arial'
        ctx.fillText(color.code,l+a/2,t+b/2+.4,s*.92)
      }
    }
  }
  ctx.globalAlpha=1
  if(view==='beads')return
  if(gridLines&&s>=3){
    ctx.lineWidth=1/dpr
    for(const major of [false,true]){
      ctx.beginPath()
      for(let i=Math.max(x0,1);i<=Math.min(x1,cols-1);i++){
        if((i%5===0)!==major)continue
        const v=X(i)+.5/dpr;ctx.moveTo(v,y);ctx.lineTo(v,y+h)
      }
      for(let j=Math.max(y0,1);j<=Math.min(y1,rows-1);j++){
        if((j%5===0)!==major)continue
        const v=Y(j)+.5/dpr;ctx.moveTo(x,v);ctx.lineTo(x+w,v)
      }
      ctx.strokeStyle=major?'rgba(51,59,84,.22)':'rgba(51,59,84,.105)';ctx.stroke()
    }
    const stride=s<5?10:5
    ctx.font='11px "Segoe UI",sans-serif';ctx.fillStyle='#85899e'
    for(let i=1;i<=cols;i++)if(i===1||i%stride===0)ctx.fillText(i,x+(i-.5)*s,y-13)
    for(let i=1;i<=rows;i++)if(i===1||i%stride===0)ctx.fillText(i,x-15,y+(i-.5)*s)
  }
  if(selection){
    const {l,t,r,b}=selection
    const rect=[X(l),Y(t),X(r+1)-X(l),Y(b+1)-Y(t)]
    ctx.fillStyle='#6845ff18';ctx.fillRect(...rect)
    ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.strokeRect(...rect)
    ctx.setLineDash([6,3]);ctx.strokeStyle='#6445e8';ctx.strokeRect(...rect);ctx.setLineDash([])
  }
  if(cursor&&valid(cursor)&&!spaceDown&&!gesture&&!['hand','move'].includes(tool)){
    const l=X(cursor.x),t=Y(cursor.y)
    ctx.lineWidth=1.5;ctx.strokeStyle='#5b43eb';ctx.strokeRect(l,t,s,s)
  }
}
function inArea(i,rect=selection){
  const x=i%doc.cols,y=Math.floor(i/doc.cols)
  return !rect||x>=rect.l&&x<=rect.r&&y>=rect.t&&y<=rect.b
}
function updateTools(){
  $$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view))
  $$('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool&&view==='edit'))
  $$('#strip .swatch').forEach(b=>b.classList.toggle('active',+b.dataset.id===ink))
  $('current').firstElementChild.style.background=doc.palette[ink].hex
  $('current').title='画笔颜色 · '+doc.palette[ink].code
  $('layers').hidden=view!=='edit'
  $('grid').classList.toggle('active',gridLines)
  $('labels').classList.toggle('active',showCodes)
  board.style.cursor=spaceDown||tool==='hand'||view!=='edit'?'grab':tool==='move'?'move':'crosshair'
  $('selection').hidden=!selection||view!=='edit'
  if(selection)$('selection').firstElementChild.textContent=(selection.r-selection.l+1)+' × '+(selection.b-selection.t+1)
}
function setView(v){view=v;cursor=null;updateTools();draw()}
function setTool(t){tool=t;setView('edit')}
function selectInk(id){ink=id;setTool(['fill','pencil'].includes(tool)?tool:'pencil')}
function zoomBy(factor,px=layout.cx,py=layout.cy){
  const prev=scale
  scale=clamp(scale*factor,.25,32)
  const k=scale/prev
  panX=(px-layout.cx)*(1-k)+panX*k
  panY=(py-layout.cy)*(1-k)+panY*k
  draw()
}
$('minus').onclick=()=>zoomBy(.8)
$('plus').onclick=()=>zoomBy(1.25)
$('fit').onclick=$('percent').onclick=()=>{resetView();draw()}
$('grid').onclick=()=>{gridLines=!gridLines;updateTools();draw()}
$('labels').onclick=()=>{
  showCodes=!showCodes
  updateTools()
  if(showCodes&&layout.step<20)zoomBy(20/layout.step)
  else draw()
}
$$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view))
$$('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool))
board.onwheel=e=>{e.preventDefault();if(!gesture)zoomBy(Math.exp(-e.deltaY*.0015),e.offsetX,e.offsetY)}
const point=e=>({x:Math.floor((e.offsetX-layout.x)/layout.step),y:Math.floor((e.offsetY-layout.y)/layout.step)})
const valid=p=>p.x>=0&&p.y>=0&&p.x<doc.cols&&p.y<doc.rows
const indexOf=p=>p.y*doc.cols+p.x
function paintLine(p,q){
  const n=Math.max(1,Math.abs(q.x-p.x),Math.abs(q.y-p.y))
  for(let k=0;k<=n;k++){
    const u={x:Math.round(p.x+(q.x-p.x)*k/n),y:Math.round(p.y+(q.y-p.y)*k/n)}
    if(valid(u)&&inArea(indexOf(u)))gesture.grid[indexOf(u)]=gesture.color
  }
}
function fillAt(pos,color){
  const next=doc.grid.slice(),src=next[pos]
  if(src===color||!inArea(pos))return
  const stack=[pos]
  while(stack.length){
    const i=stack.pop()
    if(next[i]!==src||!inArea(i))continue
    next[i]=color
    if(i%doc.cols)stack.push(i-1)
    if(i%doc.cols<doc.cols-1)stack.push(i+1)
    if(i>=doc.cols)stack.push(i-doc.cols)
    if(i+doc.cols<next.length)stack.push(i+doc.cols)
  }
  editGrid(next)
}
function selectRect(p,q){
  const u=clamp(q.x,0,doc.cols-1),v=clamp(q.y,0,doc.rows-1)
  selection={l:Math.min(p.x,u),r:Math.max(p.x,u),t:Math.min(p.y,v),b:Math.max(p.y,v)}
}
function updateMove(p){
  const {area,start}=gesture
  let dx=p.x-start.x,dy=p.y-start.y
  if(area){
    dx=clamp(dx,-area.l,doc.cols-area.r-1)
    dy=clamp(dy,-area.t,doc.rows-area.b-1)
    selection={l:area.l+dx,t:area.t+dy,r:area.r+dx,b:area.b+dy}
  }
  const next=doc.grid.map((v,i)=>inArea(i,area)?-1:v)
  doc.grid.forEach((id,i)=>{
    if(id<0||!inArea(i,area))return
    const target={x:i%doc.cols+dx,y:Math.floor(i/doc.cols)+dy}
    if(valid(target))next[indexOf(target)]=id
  })
  gesture.grid=next
}
board.oncontextmenu=e=>e.preventDefault()
board.onpointerdown=e=>{
  if(gesture||!doc)return
  e.preventDefault()
  const p=point(e)
  const action=spaceDown||e.button===1||view!=='edit'?'hand':e.button===2||e.altKey?'pick':tool
  if(action!=='hand'&&!valid(p)){
    if(selection)clearSelection()
    return
  }
  if(action==='pick'){
    const id=doc.grid[indexOf(p)]
    if(id>=0){selectInk(id);toast('已吸取 '+doc.palette[id].code)}
    return
  }
  if(action==='fill'){fillAt(indexOf(p),ink);return}
  if(action==='move'&&!inArea(indexOf(p)))return
  board.setPointerCapture(e.pointerId)
  gesture={pointer:e.pointerId,action,start:p,last:p,area:selection,px:e.offsetX-panX,py:e.offsetY-panY}
  if(action==='hand')board.style.cursor='grabbing'
  if(action==='select')selectRect(p,p)
  if(action==='pencil'||action==='erase'){
    gesture.grid=doc.grid.slice()
    gesture.color=action==='erase'?-1:ink
    paintLine(p,p)
  }
  draw()
}
board.onpointermove=e=>{
  cursor=point(e)
  if(gesture){
    if(gesture.pointer!==e.pointerId)return
    switch(gesture.action){
      case 'pencil':case 'erase':paintLine(gesture.last,cursor);break
      case 'hand':panX=e.offsetX-gesture.px;panY=e.offsetY-gesture.py;break
      case 'select':selectRect(gesture.start,cursor);break
      case 'move':updateMove(cursor);break
    }
    gesture.last=cursor
  }
  draw()
}
function endGesture(e){
  if(gesture?.pointer!==e.pointerId)return
  const old=gesture;gesture=null
  if(e.type==='pointercancel')selection=old.area
  else if(old.grid)editGrid(old.grid)
  updateTools();draw()
}
board.onpointerup=board.onpointercancel=board.onlostpointercapture=endGesture
board.onpointerleave=()=>{cursor=null;draw()}
function clearSelection(){selection=null;updateTools();draw()}
$('deselect').onclick=clearSelection
$('clearArea').onclick=()=>{if(selection)editGrid(doc.grid.map((c,i)=>inArea(i)?-1:c))}
function copyArea(){
  if(!selection)return
  const {l,t,r,b}=selection
  clipboard=[]
  for(let j=t;j<=b;j++)clipboard.push(doc.grid.slice(j*doc.cols+l,j*doc.cols+r+1).map(i=>doc.palette[i]?.hex))
  toast('已复制选区，选择粘贴位置后按 Ctrl+V')
}
function pasteArea(){
  const l=selection?.l??0,t=selection?.t??0
  const next=doc.grid.slice(),lookup=new Map()
  clipboard.forEach((row,j)=>row.forEach((hex,i)=>{
    if(i+l>=doc.cols||j+t>=doc.rows||!hex)return
    if(!lookup.has(hex))lookup.set(hex,nearestHex(hex,doc.palette))
    next[(t+j)*doc.cols+l+i]=lookup.get(hex)
  }))
  selectRect({x:l,y:t},{x:l+clipboard[0].length-1,y:t+clipboard.length-1})
  setTool('move');editGrid(next)
}
new ResizeObserver(()=>draw()).observe(board)
