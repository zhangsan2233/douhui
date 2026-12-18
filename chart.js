'use strict'
// A draft belongs to one project revision. Never load drafts from external files.
const reviewDrafts=new WeakMap()
function reviewLabel(){
  $('alignChart').textContent=reviewDrafts.has(doc)?'自动对格 · 继续复核':'已有图纸 · 自动对格'
}
function validReview(d,model,allowBackup=true){
  if(!d||!dimension(d.cols)||!dimension(d.rows)||!Array.isArray(d.rect)||d.rect.length!==4||!d.rect.every(Number.isInteger))return false
  const [l,t,r,b]=d.rect
  const idx=i=>Number.isInteger(i)&&i>=0&&i<d.rows*d.cols
  const color=i=>Number.isInteger(i)&&i>=-1&&i<model.palette.length
  const pairs=(a,k,v)=>Array.isArray(a)&&a.length<=40000&&a.every(p=>Array.isArray(p)&&p.length===2&&k(p[0])&&v(p[1]))
  return (!d.backup||allowBackup&&validReview(d.backup,model,false))&&
    l>=0&&l<r&&r<=model.source.width&&t>=0&&t<b&&b<=model.source.height&&
    idx(d.pos)&&(d.color===null||color(d.color))&&typeof d.blank==='string'&&/^(?:#[0-9A-F]{6})?$/.test(d.blank)&&
    pairs(d.changes,idx,color)&&pairs(d.targets,color,n=>Number.isInteger(n)&&n>=0&&n<=40000)&&
    [d.autoIds,d.ignoredIds].every(a=>a===undefined||Array.isArray(a)&&a.length<=model.palette.length&&a.every(color))&&
    Array.isArray(d.verified)&&d.verified.length<=40000&&d.verified.every(idx)&&
    Number.isFinite(d.zoom)&&d.zoom>=1&&d.zoom<=20&&[d.cx,d.cy].every(v=>Number.isFinite(v)&&v>=0&&v<=1)
}
// Opening a chart is non-destructive. Only “应用图纸” commits a new revision.
function alignChart(){
  const project=doc,{source,palette}=project,{canvas,data}=readSource(source),w=source.width,h=source.height
  const found=detectBeadGrid(data)
  const detected=()=>found?[found.left,found.top,found.right,found.bottom]:[0,0,w,h]
  let draft=reviewDrafts.get(project)
  // Reopening an applied chart also keeps its manual edits, including erased cells.
  const original={rect:[0,0,w,h],cols:project.cols,rows:project.rows}
  const previousEdits=new Map()
  if(project.edits.length){
    const layer=new Array(project.cols*project.rows)
    paintEdits(project,layer)
    layer.forEach((id,i)=>previousEdits.set(i,id))
  }
  let rect,cols,rows
  const fields=['left','top','right','bottom']
  function resetFrame(){
    const frame=draft||((previousEdits.size||project.codeMatches)&&project.options.mode==='grid'?original:null)
    rect=frame?frame.rect.slice():detected()
    cols=frame?.cols||found?.cols||project.cols
    rows=frame?.rows||found?.rows||project.rows
  }
  function projectReview(){
    const from=draft||original
    return remapReview(from,{rect,cols,rows},draft?new Map(draft.changes):previousEdits,new Set(draft?.verified),draft?.pos)
  }
  function transferNote(m){
    return '保留 '+m.changes.size+' 格手改'+(m.lost?'，框外 '+m.lost+' 格':'')+(m.ambiguous?'，位置不确定 '+m.ambiguous+' 格':'')
  }
  async function review(){
    const projected=projectReview()
    const skipped=projected.lost+projected.ambiguous
    if(skipped&&!confirm(transferNote(projected)+'。未定位的 '+skipped+' 格不会带入新网格。'+(draft?'应用前可返回对格找回旧稿。':'取消可返回调整边界。')))return
    const same=draft&&draft.rows===rows&&draft.cols===cols&&rect.every((v,i)=>v===draft.rect[i])
    // Keep one complete checkpoint before an alignment that would drop edits.
    const backup=skipped&&draft?{...draft,backup:null}:draft?.backup
    const boardEdited=!!draft?.boardEdited
    const [l,t,r,b]=rect,crop=document.createElement('canvas')
    crop.width=r-l;crop.height=b-t
    const ctx=crop.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(canvas,-l,-t)
    const image=ctx.getImageData(0,0,crop.width,crop.height)
    const raw=readBeadGrid(image,cols,rows,'',true)
    const sample=i=>'#'+[0,1,2].map(j=>raw.data[4*i+j].toString(16).padStart(2,'0')).join('').toUpperCase()
    let blank=draft?.blank??(project.options.mode==='grid'?project.options.blankHex||'':'')
    if(!draft&&!blank){
      // Only offer the colour of our own paper when it recurs. Never assume white is empty.
      let n=0
      for(let i=0;i<cols*rows;i++)if(raw.data[4*i+3]&&sample(i)==='#F7F8FC')n++
      if(n>=Math.max(3,cols*rows*.025))blank='#F7F8FC'
    }
    const rawGrid=quantizeBeads(raw,cols,rows,palette,{mode:'pixel',limit:palette.length})
    const scanLegend=$('chartLegend').checked
    let hits=null,scan=$('chartOCR').checked,reason='未启用文字识别，可返回对格开启'
    if(scan&&Math.min(crop.width/cols,crop.height/rows)<12){
      reason='每格不足 12 px，仅按底色匹配'
    }else if(scan){
      const controller=new AbortController(),stop=()=>controller.abort()
      modal('识别文字色号','<p>正在本机比对 '+esc(project.brand)+' 色号与格内底色…</p>'+
        '<progress id="ocrProgress" aria-label="识别进度" value="0" max="'+(cols*rows)+'"></progress>'+
        '<div class="actions"><button id="ocrBack">返回对格</button><button id="ocrSkip">仅按底色复核</button></div>')
      const bar=$('ocrProgress'),box=$('modal')
      box.addEventListener('close',stop)
      $('ocrBack').onclick=()=>{stop();setup()}
      $('ocrSkip').onclick=()=>{scan=false;stop()}
      try{
        hits=await recognizeBeadCodes(image,cols,rows,palette,raw,rawGrid,{signal:controller.signal,progress:n=>bar.value=n})
      }catch(e){
        if(e.name!=='AbortError')reason='文字识别未完成，已改用底色'
      }finally{
        box.removeEventListener('close',stop)
      }
      if(!bar.isConnected||!box.open||doc!==project)return
    }
    // The quantity table is outside the grid. Read it while the complete
    // image is still available, independently of the cell text setting.
    let entries=[],failed=false
    if(scanLegend&&(l||t||r<w||b<h)){
      try{entries=readBeadLegend(data,rect,palette)}catch{failed=true}
    }
    const table={entries,scanLegend,failed,canvas,saved:project.quantityTargets}
    openReview({crop,cols,rows,palette,raw,rawGrid,hits,scan,reason,sample,image,blank,projected,draft,same,table,
      save(state){
        draft={...state,cols,rows,rect:rect.slice(),backup,boardEdited}
        reviewDrafts.set(project,draft)
        reviewLabel()
        queueSave()
      },
      back:setup,
      apply(grid,changes,paper,codeMatches,quantityTargets){
        if(doc!==project){alert('作品已切换，请重新打开对格。');return false}
        if(boardEdited&&!confirm('暂存后画布有新的手改。应用复核结果会替换这些手改，可撤销。继续应用吗？'))return false
        const edits=changes.size?[{cols,rows,cells:Object.fromEntries([...changes].map(([i,id])=>[i,palette[id]?.hex||'']))}]:[]
        const options={...defaults,mode:'grid',limit:palette.length,blankHex:paper}
        const next={...project,source:decodeSource(crop,source.file),cols,rows,options,grid,edits,codeMatches,quantityTargets}
        commit(next);locked=false;refresh();tab(false);sidebar.classList.remove('open')
        toast('已应用 '+cols+' × '+rows+' 格，保留 '+changes.size+' 格手改，可撤销')
      }
    })
  }
  function setup(){
    modal('对齐网格 · 1 / 2',
      '<p id="alignMsg">'+(found?'已找到候选网格。请核对四边和格数。':'未找到可靠网格，请沿格线外边缘拖框并输入格数。')+' 浅色线应贴合原图。</p>'+
      '<div class="chartRestore" id="chartRestore" hidden><span id="chartTransfer"></span><button class="text" id="chartResume">恢复原框</button><button class="text" id="chartRollback">找回旧稿</button><button class="text" id="chartDiscard">丢弃草稿</button></div>'+
      '<canvas id="chartArea" aria-label="拖动框选网格"></canvas>'+
      '<div class="row"><strong id="chartSize"></strong><div class="flex"></div><button class="text" id="chartFull">全图</button>'+(found?'<button class="text" id="chartAuto">重用检测结果</button>':'')+'</div>'+
      '<div class="bounds">'+fields.map((k,i)=>'<label>'+['左裁','上裁','右裁','下裁'][i]+' px<input type="number" id="chart-'+k+'" min="0"></label>').join('')+'</div>'+
      '<div class="chartSteps">'+['列数','行数'].map((v,i)=>'<label>'+v+'<input type="number" id="chartN'+i+'" min="1" max="200"></label>').join('')+'<label><input id="chartLines" type="checkbox" checked> 叠加网格</label></div>'+
      '<div class="ocrSetup"><label><input id="chartOCR" type="checkbox"> 识别文字色号</label>'+
      '<label><input id="chartLegend" type="checkbox"> 识别用量表</label><span id="ocrTip"></span></div>',
      draft?'继续复核':'取色并复核',()=>{review();return false})
    $('chartOCR').checked=draft?.scan!==false
    $('chartLegend').checked=draft?.scanLegend!==false
    $('chartLegend').onchange=render
    $('chartOCR').onchange=render
    $('chartResume').onclick=()=>{
      if(!draft){rect=original.rect.slice();cols=original.cols;rows=original.rows}
      else resetFrame()
      render()
    }
    $('chartRollback').hidden=!draft?.backup
    $('chartRollback').onclick=()=>{
      if(!draft?.backup||!confirm('恢复上次丢失手改前的网格和修改？这将替换当前复核草稿。'))return
      draft={...draft.backup,boardEdited:draft.boardEdited}
      reviewDrafts.set(project,draft);queueSave();resetFrame();setup()
    }
    $('chartDiscard').onclick=()=>{
      if(!confirm('丢弃这次未应用的复核草稿？已应用到作品的修改会保留。'))return
      draft=null;reviewDrafts.delete(project);reviewLabel();queueSave();resetFrame();setup()
    }
    const c=$('chartArea'),g=c.getContext('2d')
    const scale=Math.min(472/w,innerHeight*.36/h,Math.max(180,innerWidth*.94-52)/w)
    c.width=Math.max(2,Math.round(w*scale*2));c.height=Math.max(2,Math.round(h*scale*2))
    c.style.width=c.width/2+'px'
    function render(){
      const [l,t,r,b]=rect,sx=c.width/w,sy=c.height/h
      g.clearRect(0,0,c.width,c.height)
      g.drawImage(canvas,0,0,c.width,c.height)
      g.fillStyle='#14142b88';g.beginPath();g.rect(0,0,c.width,c.height);g.rect(l*sx,t*sy,(r-l)*sx,(b-t)*sy);g.fill('evenodd')
      if($('chartLines').checked){
        g.beginPath()
        for(let i=1;i<cols;i++){const x=(l+i*(r-l)/cols)*sx;g.moveTo(x,t*sy);g.lineTo(x,b*sy)}
        for(let i=1;i<rows;i++){const y=(t+i*(b-t)/rows)*sy;g.moveTo(l*sx,y);g.lineTo(r*sx,y)}
        g.strokeStyle='#2061eba6';g.lineWidth=1;g.stroke()
      }
      g.strokeStyle='#6244eb';g.lineWidth=4;g.strokeRect(l*sx,t*sy,(r-l)*sx,(b-t)*sy)
      const cuts=[l,t,w-r,h-b]
      fields.forEach((k,i)=>{
        const el=$('chart-'+k)
        el.value=cuts[i];el.max=(i%2?h:w)-cuts[(i+2)%4]-1
      })
      $('chartN0').value=cols;$('chartN1').value=rows
      $('chartRestore').hidden=!draft&&!previousEdits.size
      $('chartDiscard').hidden=!draft
      if(!$('chartRestore').hidden){
        const m=projectReview()
        $('chartTransfer').textContent=(draft?'上次草稿 · ':'当前作品 · ')+transferNote(m)
        $('chartTransfer').classList.toggle('risk',!!(m.lost+m.ambiguous))
      }
      $('chartSize').textContent=(r-l)+' × '+(b-t)+' px'
      $('ocrTip').textContent=!$('chartOCR').checked?'仅按格内底色匹配。':Math.min((r-l)/cols,(b-t)/rows)<12?
        '每格不足 12 px，将仅按底色匹配。':'本机识别 '+project.brand+' 色号，字迹清晰时可纠正近色。'
      if($('chartLegend').checked)$('ocrTip').textContent+=' 请把用量表留在网格框外。'
    }
    fields.forEach((k,i)=>{
      const el=$('chart-'+k)
      el.onchange=()=>{const n=clamp(Math.round(+el.value),0,+el.max);rect[i]=i<2?n:(i===2?w:h)-n;render()}
    })
    $('chartN0').onchange=e=>{cols=clamp(Math.round(+e.target.value||cols),1,200);render()}
    $('chartN1').onchange=e=>{rows=clamp(Math.round(+e.target.value||rows),1,200);render()}
    $('chartLines').onchange=render
    const xy=e=>[clamp(Math.round(e.offsetX*w/c.clientWidth),0,w),clamp(Math.round(e.offsetY*h/c.clientHeight),0,h)]
    let drag
    c.onpointerdown=e=>{drag=xy(e);c.setPointerCapture(e.pointerId)}
    c.onpointermove=e=>{
      if(!drag)return
      const [x,y]=xy(e),[u,v]=drag
      if(x!==u&&y!==v){rect=[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)];render()}
    }
    c.onlostpointercapture=()=>{drag=null}
    $('chartFull').onclick=()=>{rect=[0,0,w,h];render()}
    if(found)$('chartAuto').onclick=()=>{
      rect=[found.left,found.top,found.right,found.bottom];cols=found.cols;rows=found.rows;render()
    }
    render()
    $('modal').scrollTop=0
  }
  resetFrame()
  setup()
}
$('alignChart').onclick=alignChart
