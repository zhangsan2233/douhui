'use strict'
// A quantity is a constraint on a colour, not a location. Keep targets,
// candidate positions and the actual review edits separate.
function quantityReview({table,palette,targets,autoIds,loc,showOriginal,cols,rows,edit,back,jump,adopt}){
  const source=new Map(table.entries.map(e=>[e.id,e]))
  const host=$('legendReview')
  host.innerHTML=
    '<div id="legendBar"><strong>用量表</strong><span id="legendSummary" role="status"></span>'+
    '<button id="legendToggle" class="text" aria-expanded="false" aria-controls="legendPanel"></button></div>'+
    '<section id="legendPanel" hidden>'+
      '<div class="qtyList">'+
        '<div class="qtyHead"><strong>逐色核对</strong><label><input id="legendDiffOnly" type="checkbox"> 只看差异和缺项</label></div>'+
        '<div class="qtyRow qtyLabels"><span>色号</span><span>原图</span><span>目标</span><span>当前</span><span>差额</span></div>'+
        '<div id="legendRows"></div>'+
        '<div class="qtyAdd"><select id="legendAdd" aria-label="补录色号"></select><small>可直接改目标颗数，留空不参与校验。</small></div>'+
      '</div>'+
      '<div class="qtyFix">'+
        '<div class="qtyHead"><strong id="legendPlanCount"></strong><label id="legendAllLabel"><input id="legendAll" type="checkbox" checked> 全选</label></div>'+
        '<p id="legendNote"></p><div id="legendSuggestions"></div>'+
        '<div id="legendPages"><button id="legendPrev">上一页</button><span></span><button id="legendNext">下一页</button></div>'+
        '<button id="legendApply" class="primary"></button>'+
      '</div>'+
    '</section>'
  const panel=$('legendPanel'),toggle=$('legendToggle'),rowsEl=$('legendRows')
  const list=$('legendSuggestions'),checkAll=$('legendAll'),apply=$('legendApply')
  const pageSize=30,fields=new Map(),extra=new Set()
  let counts,plan=[],checked=new Set(),page=0,editing=false
  const swatch=id=>'<i class="rvDot" style="background:'+palette[id].hex+'"></i>'+esc(palette[id].code)
  function close(){
    panel.hidden=true
    toggle.setAttribute('aria-expanded','false')
    toggle.textContent=actionText()
    $('modal').scrollTop=0
  }
  function actionText(){return plan.length?'预览修正 '+plan.length+' 格':'核对用量'}
  toggle.onclick=()=>{
    if(!panel.hidden)close()
    else{
      panel.hidden=false
      toggle.setAttribute('aria-expanded','true')
      toggle.textContent='返回逐格复核'
      drawRows();drawPlan()
      $('modal').scrollTop=0
    }
    back()
  }
  function snippet(e){
    const c=document.createElement('canvas'),[x,y,r,b]=e.box
    c.width=r-x;c.height=b-y
    c.getContext('2d').drawImage(table.canvas,x,y,c.width,c.height,0,0,c.width,c.height)
    c.setAttribute('aria-label','原图用量 · '+palette[e.id].code)
    return c
  }
  const countOf=id=>counts.get(id)||0
  const delta=id=>targets.has(id)?countOf(id)-targets.get(id):null
  function showDiff(id){
    const row=fields.get(id)
    if(!row)return
    const d=delta(id),out=row.querySelector('output')
    out.textContent=d===null?'待填':d===0?'吻合':d>0?'多 '+d:'少 '+(-d)
    out.className=d===null?'':d?'rvOff':'rvOK'
    row.classList.toggle('qtyMismatch',!!d)
    row.querySelector('input').title=autoIds.has(id)?'从原图识别':'核对目标'
  }
  function drawRows(){
    fields.clear()
    const ids=[...new Set([...source.keys(),...targets.keys(),...counts.keys(),...extra])].filter(id=>id>=0)
    const visible=ids.filter(id=>!$('legendDiffOnly').checked||delta(id)!==0)
    visible.sort((a,b)=>Number(delta(a)===0)-Number(delta(b)===0)||a-b)
    const nodes=visible.map(id=>{
      const row=document.createElement('div')
      row.className='qtyRow'
      row.innerHTML='<button class="text" data-legend-color="'+id+'">'+swatch(id)+'</button><span class="qtyOriginal"></span>'+
        '<input type="number" min="0" max="40000" step="1" inputmode="numeric" placeholder="—" data-legend-target="'+id+'">'+
        '<span>'+countOf(id)+'</span><output></output>'
      const input=row.querySelector('input')
      input.setAttribute('aria-label',palette[id].code+' 目标颗数')
      input.value=targets.get(id)??''
      input.oninput=()=>{
        if(!input.validity.valid){apply.disabled=true;return}
        editing=true
        edit(id,input.value)
        editing=false
        showDiff(id)
      }
      input.onblur=()=>{
        if(!input.validity.valid){input.value=targets.get(id)??'';selection()}
      }
      row.querySelector('button').onclick=()=>{close();jump(id)}
      const cell=row.querySelector('.qtyOriginal')
      if(source.has(id))cell.append(snippet(source.get(id)))
      else cell.textContent='—'
      fields.set(id,row)
      showDiff(id)
      return row
    })
    rowsEl.replaceChildren(...nodes)
    if(!nodes.length)rowsEl.textContent=$('legendDiffOnly').checked?'当前没有差异或缺项。':'没有可核对的用量。'
    const add=$('legendAdd')
    add.replaceChildren(new Option('补录色号…',''))
    const inUse=new Set(ids)
    palette.forEach((c,id)=>{if(!inUse.has(id))add.add(new Option(c.code,id))})
    add.disabled=add.options.length===1
  }
  $('legendDiffOnly').onchange=drawRows
  $('legendAdd').onchange=e=>{
    if(e.target.value==='')return
    const id=+e.target.value
    extra.add(id);drawRows()
    fields.get(id).querySelector('input').focus()
  }
  function selection(){
    checkAll.checked=checked.size===plan.length
    checkAll.indeterminate=checked.size>0&&!checkAll.checked
    apply.textContent='采用选中修正（'+checked.size+' 格）'
    apply.disabled=!checked.size||!!rowsEl.querySelector(':invalid')
  }
  function drawPlan(){
    $('legendPlanCount').textContent='修正建议 · '+plan.length+' 格'
    $('legendAllLabel').hidden=apply.hidden=!plan.length
    const pages=Math.ceil(plan.length/pageSize)
    $('legendPages').hidden=pages<=1
    $('legendPages').querySelector('span').textContent=(page+1)+' / '+pages
    $('legendPrev').disabled=page===0;$('legendNext').disabled=page>=pages-1
    const nodes=plan.slice(page*pageSize,(page+1)*pageSize).map(({i,from,to,reason})=>{
      const row=document.createElement('div')
      row.className='qtyCell'
      row.innerHTML='<input type="checkbox" data-legend-cell="'+i+'">'+
        '<button class="plain" title="定位到原图"><canvas width="80" height="80"></canvas></button>'+
        '<div><span>'+loc(i)+'</span><strong>'+swatch(from)+' → '+swatch(to)+'</strong><small>'+esc(reason)+'</small></div>'
      const input=row.querySelector('input')
      input.setAttribute('aria-label','修正 '+loc(i))
      input.checked=checked.has(i)
      input.onchange=()=>{if(input.checked)checked.add(i);else checked.delete(i);selection()}
      showOriginal(row.querySelector('canvas').getContext('2d'),i)
      row.querySelector('button').onclick=()=>{close();jump(null,i)}
      return row
    })
    list.replaceChildren(...nodes)
    list.scrollTop=0
    selection()
  }
  checkAll.onchange=()=>{checked=new Set(checkAll.checked?plan.map(p=>p.i):[]);drawPlan()}
  $('legendPrev').onclick=()=>{page--;drawPlan()}
  $('legendNext').onclick=()=>{page++;drawPlan()}
  apply.onclick=()=>{
    const selected=plan.filter(p=>checked.has(p.i))
    if(!selected.length)return
    close();adopt(selected)
  }
  function update(current,makePlan){
    counts=current
    let total=0,off=0,known=0,unknown=0
    for(const [id,n] of targets)if(id>=0){
      total+=n;known++
      if(delta(id))off++
    }
    for(const id of counts.keys())if(id>=0&&!targets.has(id))unknown++
    const capacity=cols*rows,bad=total>capacity
    const difference=capacity-countOf(-1)-total
    const sum=$('legendSummary')
    const pre=source.size?'读到 '+source.size+' 色 · ':''
    sum.textContent=known?pre+'目标 '+total.toLocaleString()+' 颗 · '+(off?off+' 色有差异':known+' 色吻合')+
      (unknown?' · '+unknown+' 色缺目标':difference?' · 总量'+(difference>0?'多 ':'少 ')+Math.abs(difference)+' 颗':''):
      table.failed?'读取失败，可手填目标':table.scanLegend?'未读到可靠用量，可手填目标':'自动识别已关闭'
    sum.className=bad||off?'rvOff':known&&!unknown?'rvOK':''
    plan=bad||!off?[]:makePlan()
    checked=new Set(plan.map(p=>p.i));page=0
    $('legendNote').textContent=bad?'目标总数超过网格容量，请先核对表中数字和格数。':
      (plan.length?'只建议有图像依据的改色，手改和已确认的格子保持不变。点小图可定位。':
      !known?'请补填原图里的目标颗数，或返回对格检查用量表是否完整留在框外。':
      off?'现有证据不足以定位需改的格子。请核对数字，点色号逐格检查。':'已填写的色号数量吻合。')+
      (known&&unknown?' 缺失的色号不会按零颗处理。':known&&difference?' 请核对空格与总颗数。':'')
    if(panel.hidden)toggle.textContent=actionText()
    else{
      if(!editing)drawRows()
      drawPlan()
    }
  }
  return {update,lock:value=>{toggle.disabled=value},get open(){return !panel.hidden}}
}
