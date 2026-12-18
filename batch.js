'use strict'
// Each group follows the inventory's identity, not just a code or hex value.
// First sum demand across all drawings, then look up stock once per group.
function batchMaterials(drawings,plan){
  const groups=new Map(),labels=new Map(),rows=[],subtotals=[]
  let total=0,missing=0,short=0,unknown=0,unreadable=0
  for(const [position,source] of drawings.entries()){
    const {key,builtIn}=stockIdentity(source)
    if(!groups.has(key)){
      const title=builtIn?'MARD':source.brand||'自定义色卡'
      const order=(labels.get(title)||0)+1
      labels.set(title,order)
      groups.set(key,{title,order,source,byColor:new Map()})
    }
    const group=groups.get(key),copies=plan.copies.get(source.id)
    if(!Number.isInteger(copies)||copies<1||copies>999)throw Error('每张图纸请填 1 至 999 份')
    subtotals.push(source.total*copies-(plan.remaining?source.done:0))
    for(const [i,{amount,marked}] of source.counts){
      // A saved progress bitmap belongs to one physical copy only.
      const n=amount*copies-(plan.remaining?marked:0)
      if(n===0)continue
      if(!group.byColor.has(i))group.byColor.set(i,{need:0,parts:[]})
      const item=group.byColor.get(i)
      item.need+=n
      item.parts.push({position,name:source.name,copies,n})
    }
  }
  for(const {title,order,source,byColor} of groups.values()){
    const label=labels.get(title)>1?title+' · 卡 '+order:title
    const book=stockBook(source,Array.from(byColor,([i,v])=>[i,v.need]))
    const stock=book.current
    for(const [i,{need,parts}] of byColor){
      const gap=book.gap(stock,i)
      const status=book.locked?'读取失败':stock.tracked[i]?'已登记':'未登记'
      rows.push({label,...book.colors[i],need,parts,gap,status,stock:stock.values[i]})
      total+=need
      missing+=gap
      if(gap)short++
      if(book.locked)unreadable++
      else if(!stock.tracked[i])unknown++
    }
  }
  rows.sort((a,b)=>b.gap-a.gap||b.need-a.need||a.code.localeCompare(b.code,'en',{numeric:true}))
  return {rows,total,missing,short,unknown,unreadable,subtotals,groupCount:groups.size}
}
function batchCSV(rows,remaining,buy){
  const lines=['色卡,色号,总用量（颗）,库存（颗）,需补（颗）,参考色 HEX,库存状态,统计范围,各图用量（颗）']
  for(const row of rows){
    if(buy&&!row.gap)continue
    const parts=row.parts.map(p=>`图${p.position+1} ${p.name} ×${p.copies}（${p.n}）`).join(' / ')
    lines.push([csvField(row.label),csvField(row.code),row.need,row.stock,row.gap,row.hex,row.status,
      remaining?'只算未拼':'整图',csvField(parts)].join(','))
  }
  return new Blob(['\ufeff',lines.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'})
}
function shoppingText(result,remaining){
  const groups=new Map()
  for(const row of result.rows){
    if(!row.gap)continue
    if(!groups.has(row.label))groups.set(row.label,[])
    groups.get(row.label).push(row)
  }
  const lines=['补豆清单 · '+(remaining?'未拼部分':'整图')+' · '+result.short+' 色 · '+result.missing+' 颗']
  if(result.unknown||result.unreadable)lines.push('未登记或读取失败的库存暂按 0 颗估算，请核对。')
  for(const [name,rows] of groups){
    lines.push('','【'+name+'】')
    rows.sort((a,b)=>a.code.localeCompare(b.code,'en',{numeric:true}))
    for(const row of rows)lines.push(row.code+'  '+row.gap+' 颗'+(row.status==='已登记'?'':'（'+row.status+'）'))
  }
  return lines.join('\n')
}

function openBatch(drawings,plan,back){
  const qty=n=>n.toLocaleString('zh-CN')+' 颗'
  const dialog=$('modal')
  modal('合并备豆',`<section id="batchPane">
    <div class="batchStats">
      <div>合计用量<b id="batchTotal"></b><small id="batchColors"></small></div>
      <div>库存可抵<b id="batchCovered"></b><small>同色库存只计一次</small></div>
      <div>还需补豆<b id="batchGap"></b><small id="batchShort"></small></div>
    </div>
    <div class="batchBody">
      <section class="batchSources">
        <div class="batchTitle"><strong>已选 ${drawings.length} 张</strong>
          <button id="batchFold" class="text" aria-expanded="true" aria-controls="batchDrawings">收起</button>
          <label><input type="checkbox" id="batchRemaining">只算未拼</label></div>
        <div id="batchDrawings"></div>
        <div id="batchBasis"></div>
      </section>
      <section class="batchDetails">
        <div class="batchToolbar">
          <select id="batchScope" aria-label="筛选用量"><option value="all">全部用色</option><option value="gap">只看缺豆</option><option value="unknown">待核对库存</option></select>
          <input type="search" id="batchSearch" placeholder="搜色号或色卡" aria-label="查找色号或色卡">
        </div>
        <div id="batchList">
          <div class="batchRow batchHead"><span>色号</span><span>需用</span><span>库存</span><span>需补</span><span></span></div>
          <div id="batchLines"></div>
          <div id="batchEmpty" hidden></div>
        </div>
        <small id="batchHint"></small>
      </section>
    </div>
    <textarea id="batchText" aria-label="长按复制补豆单" readonly hidden></textarea>
    <div id="batchNote" role="status"></div>
    <div id="batchActions">
      <button id="batchBack">返回选图</button>
      <button id="batchExport">用量 CSV</button>
      <button id="batchBuy" class="primary">${icon('download',16)}补豆清单 CSV</button>
    </div>
  </section>`)
  dialog.scrollTop=0
  $('xmodal').insertAdjacentHTML('beforebegin','<button id="batchCopy">'+icon('table',15)+'复制补豆单</button>')
  const pane=$('batchPane'),scope=$('batchScope'),search=$('batchSearch')
  const remaining=$('batchRemaining'),lines=$('batchLines')
  const hasDraft=drawings.some(c=>c.draft),badMarks=drawings.some(c=>c.badMarks)
  if(badMarks)plan.remaining=false
  remaining.checked=plan.remaining
  remaining.disabled=badMarks
  const fields=drawings.map((c,i)=>{
    const el=document.createElement('div')
    el.className='batchDrawing'
    el.innerHTML=`<img alt=""><div class="batchDrawingBody">
      <strong title="${esc(c.name)}">${i+1}. ${esc(c.name)}</strong>
      <small title="${esc(c.brand)}">${esc(c.brand)} · ${qty(c.total)}/份</small>
      <div><div class="batchStepper">
        <button aria-label="图 ${i+1} 减一份">${icon('minus',14)}</button>
        <input type="text" inputmode="numeric" autocomplete="off" data-copies="${esc(c.id)}" aria-label="图 ${i+1} 份数">
        <button aria-label="图 ${i+1} 加一份">${icon('plus',14)}</button>
      </div><output></output></div>
    </div>`
    el.querySelector('img').src=c.thumb
    const input=el.querySelector('input'),[minus,plus]=el.querySelectorAll('button')
    input.value=plan.copies.get(c.id)
    input.onfocus=()=>input.select()
    input.oninput=calculate
    minus.onclick=()=>{input.value=+input.value-1;calculate()}
    plus.onclick=()=>{input.value=+input.value+1;calculate()}
    $('batchDrawings').append(el)
    return {input,minus,plus,output:el.querySelector('output')}
  })
  let result=null
  function renderList(){
    const q=search.value.trim().toLowerCase()
    const filtered=(result?.rows||[]).filter(row=>
      (scope.value==='all'||(scope.value==='gap'?row.gap:row.status!=='已登记'))&&
      (row.code+' '+row.label+' '+row.hex).toLowerCase().includes(q))
    lines.innerHTML=filtered.map(row=>{
      const known=row.status==='已登记'
      return `<details class="batchColor">
        <summary class="batchRow">
          <span><i style="background:${row.hex}"></i><span><strong>${esc(row.code)}</strong><small>${esc(row.label)}</small></span></span>
          <span>${row.need.toLocaleString()}</span>
          <span class="${known?'':'batchUnknown'}">${known?row.stock.toLocaleString():row.status}</span>
          <b class="${row.gap?'batchNeed':'batchReady'}">${row.gap?row.gap.toLocaleString():'够用'}</b>${icon('down',15)}
        </summary>
        <div class="batchParts"></div>
      </details>`
    }).join('')
    for(const [i,details] of Array.from(lines.children).entries()){
      details.ontoggle=()=>{
        const parts=details.lastElementChild
        if(!details.open||parts.childElementCount)return
        const row=filtered[i]
        parts.innerHTML='<small>'+esc(row.label)+' · '+row.hex+'</small>'+row.parts.map(p=>`<div><span>${p.position+1}. ${esc(p.name)} × ${p.copies}</span><b>${qty(p.n)}</b></div>`).join('')
      }
    }
    $('batchList').scrollTop=0
    $('batchEmpty').hidden=!!filtered.length
    $('batchEmpty').textContent=!result?'请先检查份数':!result.total?'所选图纸已全部拼完':q?'没有匹配的色号或色卡':
      scope.value==='gap'?'全部用色已备齐':'所有用色均已登记'
    $('batchHint').textContent=(q||scope.value!=='all'?'筛选只影响列表，导出按全部选图统计。':'点色号行可查看每张图的用量。')+
      (result?.groupCount>1?'不同库存分开计算。':'')
  }
  function calculate(){
    $('batchText').hidden=true
    let invalid=-1
    for(const [i,{input,minus,plus,output}] of fields.entries()){
      const v=input.value.trim(),n=+v,valid=/^\d+$/.test(v)&&n>=1&&n<=999
      input.setAttribute('aria-invalid',String(!valid))
      minus.disabled=!valid||n===1
      plus.disabled=!valid||n===999
      if(valid)plan.copies.set(drawings[i].id,n)
      else if(invalid===-1)invalid=i
      output.textContent='—'
    }
    plan.remaining=remaining.checked
    result=invalid<0?batchMaterials(drawings,plan):null
    $('batchCopy').disabled=$('batchBuy').disabled=!result?.missing
    $('batchExport').disabled=!result?.total
    $('batchTotal').textContent=result?qty(result.total):'—'
    $('batchCovered').textContent=result?qty(result.total-result.missing):'—'
    $('batchGap').textContent=result?qty(result.missing):'—'
    $('batchGap').className=result?.missing?'batchNeed':'batchReady'
    $('batchColors').textContent=result?result.rows.length+' 色 · '+[...plan.copies.values()].reduce((s,n)=>s+n,0).toLocaleString()+' 份':''
    $('batchShort').textContent=!result?'':result.short?'缺 '+result.short+' 色':result.total?'已备齐':'已拼完'
    $('batchBasis').textContent=badMarks?'部分进度无法读取，按整图统计。':plan.remaining?
      '已拼的格子只从第一份中减去。':'每张按整图计算，可调整份数。'
    const note=$('batchNote')
    note.classList.toggle('batchBad',!result||!!result.unreadable)
    if(!result){
      note.textContent='第 '+(invalid+1)+' 张图的份数应为 1 至 999 的整数。'
    }else{
      const notes=[]
      fields.forEach(({output},i)=>output.textContent=qty(result.subtotals[i]))
      if(result.unreadable)notes.push(result.unreadable+' 色库存读取失败，暂按 0 颗估算。')
      if(result.unknown)notes.push(result.unknown+' 色未登记，按 0 颗估算，购买前请核对。')
      if(hasDraft)notes.push('未应用的复核草稿不计入用量。')
      notes.push('统计和导出不会扣库存。')
      note.textContent=notes.join('')
    }
    renderList()
  }
  function upToDate(){
    if(!result?.total)return false
    const current=batchMaterials(drawings,plan)
    if(current.rows.some((row,i)=>row.stock!==result.rows[i].stock||row.status!==result.rows[i].status||row.code!==result.rows[i].code||row.label!==result.rows[i].label)){
      calculate()
      $('batchNote').textContent='库存已变动，清单已更新。请重新核对。'+$('batchNote').textContent
      return false
    }
    return true
  }
  function download(buy){
    if(!upToDate()||buy&&!result.missing)return
    saveBlob(batchCSV(result.rows,plan.remaining,buy),
      `${drawings.length}张图纸-${plan.remaining?'未拼部分':'整图'}-${buy?'补豆清单':'合并用量'}.csv`)
  }
  $('batchFold').onclick=()=>{
    const hide=!$('batchDrawings').hidden
    $('batchDrawings').hidden=hide
    $('batchFold').textContent=hide?'展开':'收起'
    $('batchFold').setAttribute('aria-expanded',String(!hide))
  }
  $('batchCopy').onclick=async()=>{
    if(!upToDate()||!result.missing)return
    const original=result
    const text=shoppingText(result,plan.remaining)
    try{
      await navigator.clipboard.writeText(text)
      if(pane.isConnected&&result===original)$('batchNote').textContent='已复制 '+result.short+' 色补豆清单，共 '+qty(result.missing)+'。'
    }catch{
      if(!pane.isConnected||result!==original)return
      const box=$('batchText')
      box.value=text
      box.hidden=false
      box.focus()
      box.select()
      $('batchNote').textContent='浏览器未允许自动复制，请复制选中的补豆单。'
    }
  }
  scope.onchange=search.oninput=renderList
  remaining.onchange=calculate
  $('batchBuy').onclick=()=>download(true)
  $('batchExport').onclick=()=>download(false)
  const events=new AbortController()
  const cleanup=()=>events.abort()
  window.addEventListener('storage',e=>{
    if(pane.isConnected&&dialog.open&&(!e.key||e.key.startsWith('douhui.stock.v1.')))calculate()
  },{signal:events.signal})
  dialog.addEventListener('close',cleanup,{once:true,signal:events.signal})
  $('batchBack').onclick=()=>{cleanup();back()}
  $('xmodal').setAttribute('aria-label','关闭合并备豆')
  calculate()
  $('xmodal').focus({preventScroll:true})
}
