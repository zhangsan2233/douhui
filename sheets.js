'use strict'
// Saving a layout as a new drawing is separate from printing. A page with
// mixed palettes or only a fragment of a drawing remains fully printable.
function sheetEditInfo(plan,page){
  const list=page.pieces
  if(sheetTile(plan,list[0]))return {error:'跨页图案请在原图纸中编辑。'}
  const sources=list.map(p=>plan.items[p.index].source)
  if(new Set(sources.map(s=>stockIdentity(s).key)).size!==1)return {error:'不同色卡可一起打印，另存图纸需使用同一套色卡。'}
  const cols=Math.max(...list.map(p=>p.x+p.w)),rows=Math.max(...list.map(p=>p.y+p.h))
  if(cols>200||rows>200)return {error:'另存图纸的宽高不能超过 200 格。'}
  const {brand,palette}=sources.find(s=>s.brand==='MARD 291')||sources[0]
  return {brand,palette,cols,rows}
}
function sheetDrawing(plan,index){
  const page=plan.pages[index],info=sheetEditInfo(plan,page)
  if(info.error)throw Error(info.error)
  const {cols,rows,palette}=info
  const grid=Array(cols*rows).fill(-1)
  const canvas=document.createElement('canvas')
  canvas.width=cols;canvas.height=rows
  const ctx=canvas.getContext('2d')
  for(const p of page.pieces){
    for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
      const id=sheetCell(plan.items[p.index],p,x,y)
      if(id===-1)continue
      grid[(p.y+y)*cols+p.x+x]=id
      ctx.fillStyle=palette[id].hex
      ctx.fillRect(p.x+x,p.y+y,1,1)
    }
  }
  const name=('拼版 · '+plan.items[page.pieces[0].index].source.name.slice(0,42)+' · 第 '+(index+1)+' 页')
  return {...info,grid,name,source:decodeSource(canvas,name+'.png'),edits:[],
    options:{...defaults,mode:'grid',limit:palette.length,removeBg:false}}
}

function openSheets(drawings,selection,back){
  const dialog=$('modal')
  modal('拼版与打印',`<section id="sheetPane">
    <div class="sheetBody">
      <section id="sheetPreview" aria-label="拼版预览">
        <div class="sheetNav">
          <button id="sheetPrev" aria-label="上一页">‹</button>
          <select id="sheetPage" aria-label="当前页"></select>
          <button id="sheetNext" aria-label="下一页">›</button>
          <button class="text" id="sheetZoom" aria-pressed="false">${icon('plus',14)}放大</button>
        </div>
        <div id="sheetStage"><div id="sheetArt"></div></div>
        <div id="sheetSummary" role="status"></div>
      </section>
      <section id="sheetSettings" aria-label="排版设置">
        <div class="sheetTitle"><strong>图纸与份数 · ${drawings.length} 张</strong><small id="sheetCount"></small></div>
        <div id="sheetDrawings"></div>
        <div class="sheetOptions">
          <label>纸张<select id="sheetPaper"><option value="A4">A4</option><option value="A3">A3</option><option>Letter</option></select></label>
          <label>方向<select id="sheetOrient"><option value="auto">自动择优</option><option value="portrait">纵向</option><option value="landscape">横向</option></select></label>
          <div class="sheetPitchLine"><label for="sheetPitch">豆距（毫米 / 格）</label>
            <div><button data-pitch="2.6">2.6 mm</button><button data-pitch="5">5 mm</button>
            <label>自定<input type="text" id="sheetPitch" inputmode="decimal" aria-label="每格毫米数" value="2.6"></label></div>
            <small>量第 1 到第 11 个板钉的中心距离，再除以 10。</small>
          </div>
          <label>页边距（毫米）<input type="text" id="sheetMargin" inputmode="decimal" value="8"></label>
          <label>图案间隔（格）<input type="text" id="sheetGap" inputmode="numeric" value="2"></label>
        </div>
        <div class="sheetChecks">
          <label><input type="checkbox" id="sheetTrim" checked>裁去空白边</label>
          <label><input type="checkbox" id="sheetRotate" checked>允许旋转 90°</label>
          <label><input type="checkbox" id="sheetGrid" checked>显示网格</label>
          <label><input type="checkbox" id="sheetCodes" checked>显示色号</label>
        </div>
        <div id="sheetTip"></div>
      </section>
    </div>
    <div id="sheetMessage" role="alert" hidden></div>
    <div id="sheetActions">
      <button id="sheetBack">返回选图</button>
      <button id="sheetCreate">本页另存为图纸</button>
      <button id="sheetSave">${icon('download',16)}离线打印版</button>
      <button id="sheetPrint" class="primary">打印 / 存为 PDF</button>
    </div>
  </section>`)
  const pane=$('sheetPane'),art=$('sheetArt'),jump=$('sheetPage')
  const trim=$('sheetTrim'),rotate=$('sheetRotate'),lines=$('sheetGrid'),codes=$('sheetCodes')
  const pitch=$('sheetPitch'),margin=$('sheetMargin'),gap=$('sheetGap')
  const paper=$('sheetPaper'),orient=$('sheetOrient')
  let plan,index=0,zoom=false,output=null
  const fields=drawings.map((d,i)=>{
    const row=document.createElement('div')
    row.className='sheetDrawing'
    row.innerHTML=`<img alt=""><div><b title="${esc(d.name)}">${esc(d.name)}</b><small></small></div>
      <div class="batchStepper"><button aria-label="图 ${i+1} 减一份">${icon('minus',14)}</button>
      <input type="text" data-sheet-copies="${esc(d.id)}" inputmode="numeric" aria-label="图 ${i+1} 份数">
      <button aria-label="图 ${i+1} 加一份">${icon('plus',14)}</button></div>`
    row.querySelector('img').src=d.thumb
    const [minus,plus]=row.querySelectorAll('button'),input=row.querySelector('input')
    input.value=selection.copies.get(d.id)
    minus.onclick=()=>{input.value=+input.value-1;calculate()}
    plus.onclick=()=>{input.value=+input.value+1;calculate()}
    $('sheetDrawings').append(row)
    return {input,minus,plus,info:row.querySelector('small')}
  })
  const controls=[paper,orient,pitch,margin,gap,trim,rotate,lines,codes]
  if(selection.paper)controls.forEach(el=>el[el.type==='checkbox'?'checked':'value']=selection.paper[el.id])
  function warn(message=''){
    $('sheetMessage').hidden=!message
    $('sheetMessage').textContent=message
  }
  function preview(){
    const n=plan?.pages.length||0
    jump.disabled=$('sheetZoom').disabled=$('sheetPrint').disabled=$('sheetSave').disabled=!plan
    $('sheetNext').disabled=index>=n-1
    $('sheetPrev').disabled=!index
    jump.value=String(index)
    if(!plan){
      art.replaceChildren()
      $('sheetSummary').textContent='请先检查拼版设置'
      $('sheetCreate').disabled=true
      $('sheetTip').textContent=''
      return
    }
    const page=plan.pages[index]
    const edit=sheetEditInfo(plan,page)
    const info=sheetPageInfo(plan,page)
    $('sheetCreate').disabled=!!edit.error
    $('sheetCreate').title=edit.error||'按当前页的位置和间距，新建一张可编辑的完整图纸'
    art.innerHTML=sheetSVG(plan,index)
    $('sheetStage').scrollTo(0,0)
    const direction=plan.landscape?'横向':'纵向'
    const parts=info.tile||('本页 '+page.pieces.length+' 份'+(page.pieces.some(p=>p.rotated)?' · 含旋转':''))
    $('sheetSummary').textContent=plan.paper+' '+direction+' · '+plan.width+' × '+plan.height+' mm　'+parts
    $('sheetTip').textContent='打印选 '+plan.paper+' '+direction+'、缩放 100%、无边距，关闭页眉页脚。先试印一页，确认标尺长 50 mm。'+
      (info.tile?'大图已分页，沿角标裁切，按行列对齐。':'')+
      (drawings.some(d=>d.draft)?'复核草稿尚未应用，按当前图案打印。':'')+
      (edit.error&&!info.tile?edit.error:'')
  }
  function calculate(){
    endPrint()
    warn()
    index=0
    let error=''
    function number(el,min,max,decimal,name){
      const raw=el.value.trim(),value=Number(raw)
      const valid=(decimal?/^\d+(?:\.\d{1,2})?$/:/^\d+$/).test(raw)&&value>=min&&value<=max
      el.setAttribute('aria-invalid',String(!valid))
      if(!valid&&!error)error=name+'请填 '+min+' 至 '+max+(decimal?' 之间的数，最多两位小数。':' 之间的整数。')
      return valid?value:null
    }
    const copies=fields.map(({input,minus,plus,info},i)=>{
      const n=number(input,1,999,false,'第 '+(i+1)+' 张的份数')
      minus.disabled=!n||n===1
      plus.disabled=!n||n===999
      if(n)selection.copies.set(drawings[i].id,n)
      info.textContent=''
      return n
    })
    const opts={copies,paper:paper.value,orient:orient.value,pitch:number(pitch,1,10,true,'豆距'),
      margin:number(margin,5,30,true,'页边距'),gap:number(gap,0,30,false,'图案间隔'),
      trim:trim.checked,rotate:rotate.checked,lines:lines.checked,codes:codes.checked}
    for(const b of pane.querySelectorAll('[data-pitch]'))b.setAttribute('aria-pressed',String(+b.dataset.pitch===opts.pitch))
    plan=null
    if(!error){
      try{
        plan=planPaper(drawings,opts)
        selection.paper=Object.fromEntries(controls.map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]))
        plan.items.forEach((item,i)=>{
          const s=sheetMM(item.cols*opts.pitch)+' × '+sheetMM(item.rows*opts.pitch)+' mm'
          fields[i].info.textContent=s
          fields[i].info.title=item.cols+' × '+item.rows+' 格 · '+s+' · '+item.source.brand
        })
      }catch(e){error=e.message}
    }
    $('sheetCount').textContent=plan?copies.reduce((a,b)=>a+b,0)+' 份 · '+plan.pages.length+' 页':''
    jump.replaceChildren(...(plan?.pages||[]).map((_,i)=>new Option('第 '+(i+1)+' / '+plan.pages.length+' 页',i)))
    warn(error)
    preview()
  }
  for(const el of pane.querySelectorAll('input')){
    if(el.type==='checkbox')el.onchange=calculate
    else{el.onfocus=()=>el.select();el.oninput=calculate}
  }
  for(const b of pane.querySelectorAll('[data-pitch]'))b.onclick=()=>{pitch.value=b.dataset.pitch;calculate()}
  paper.onchange=orient.onchange=calculate
  $('sheetPrev').onclick=()=>{index--;preview()}
  $('sheetNext').onclick=()=>{index++;preview()}
  jump.onchange=()=>{index=+jump.value;preview()}
  $('sheetZoom').onclick=()=>{
    zoom=!zoom
    $('sheetStage').classList.toggle('zoomed',zoom)
    $('sheetZoom').setAttribute('aria-pressed',String(zoom))
    $('sheetZoom').innerHTML=icon(zoom?'fit':'plus',14)+(zoom?'适应':'放大')
    $('sheetStage').scrollTo(0,0)
  }
  $('sheetCreate').onclick=async()=>{
    if(!plan||$('sheetCreate').disabled)return
    try{
      pane.inert=true
      await startDrawing(sheetDrawing(plan,index))
      dialog.close()
      toast('已将本页另存为新图纸')
    }catch(e){warn('未能另存图纸。'+e.message)}
    finally{pane.inert=false}
  }
  $('sheetSave').onclick=()=>{
    if(!plan)return
    try{
      const blob=new Blob([sheetOfflineHTML(plan)],{type:'text/html;charset=utf-8'})
      saveBlob(blob,`豆绘-拼版-${plan.paper}-${plan.pitch}mm-${plan.pages.length}页.html`)
    }catch{warn('打印文件过大，请分批导出。')}
  }
  // Mount only the pages for printing, with no editor, backdrop or controls.
  // beforeprint covers Ctrl+P as well as the on-screen print button.
  const events=new AbortController(),signal=events.signal
  function endPrint(){output?.remove();output=null}
  function prepare(){
    if(!plan||!pane.isConnected||!dialog.open)return false
    if(output)return true
    try{
      output=document.createElement('div')
      output.id='sheetOutput'
      output.innerHTML='<style>'+sheetPrintCSS(plan)+'</style>'+sheetPagesHTML(plan)
      document.body.append(output)
      return true
    }catch{
      endPrint()
      warn('无法生成全部打印页，请减少份数或分批打印。')
      return false
    }
  }
  const cleanup=()=>{events.abort();endPrint()}
  window.addEventListener('beforeprint',prepare,{signal})
  window.addEventListener('afterprint',endPrint,{signal})
  dialog.addEventListener('close',cleanup,{signal,once:true})
  $('sheetPrint').onclick=()=>{if(prepare())window.print()}
  $('sheetBack').onclick=()=>{cleanup();back()}
  $('xmodal').setAttribute('aria-label','关闭拼版')
  calculate()
  dialog.scrollTop=0
  $('xmodal').focus({preventScroll:true})
}
