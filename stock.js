'use strict'
// Inventory changes are explicit. Opening a drawing or completing beads in
// the guide can never post a stock movement.
function updateStockNotice(book){
  const stats=book.stats(),active=!book.locked&&stats.known>0
  const gap=stats.missing?'本图缺 '+stats.short+' 色 · '+stats.missing.toLocaleString()+' 颗':'本图已备齐'
  const text=[book.total?gap:'',stats.low?'低库存 '+stats.low+' 色':''].filter(Boolean).join('　')
  const hint=$('stockHint')
  hint.hidden=!active||!(stats.short||stats.low)
  hint.textContent=stats.short?'缺 '+stats.short+' 色':'低库存 '+stats.low+' 色'
  hint.title=text+(stats.unknownUsed?'（含未登记色，按 0 颗估算）':'')
  hint.onclick=()=>openStock(stats.short?'gap':'low')
  for(const id of ['colorsTab','toManager']){
    $(id).classList.toggle('stockAlert',active&&!!(stats.missing||stats.low))
    $(id).title=active?text:''
  }
  if($('stockNotice')){
    $('stockNotice').hidden=!active||!text
    $('stockNotice').classList.toggle('ready',!stats.missing&&!stats.low)
    $('stockNotice').textContent=text+(stats.unknownUsed?'（含未登记色）':'')
  }
}
window.addEventListener('storage',e=>{
  if(!doc||e.key&&!e.key.startsWith('douhui.stock.v1.'))return
  const book=stockBook(doc,countColors())
  if(!e.key||e.key===book.key)updateStockNotice(book)
})
function openStock(initialScope){
  const source=doc,counts=countColors(),book=stockBook(source,counts)
  const {builtIn,colors,need,total,index,series,locked,copy,number}=book
  const groups=[...new Set(series.filter(Boolean))]
  const groupOptions=groups.map(g=>`<option value="${g}">${g} 系</option>`).join('')
  const qty=n=>n.toLocaleString('zh-CN')+' 颗'
  const chip=i=>`<strong><i style="background:${colors[i].hex}"></i>${esc(colors[i].code)}</strong>`
  let draft=copy(book.current),pending=null,receiving=false
  const dialog=$('modal')
  modal('库存与补豆',`<section id="stockPane">
    <div id="stockMeta">${esc(source.name)} · ${esc(source.brand)}${builtIn?'（221 / 291 共用库存）':''}</div>
    <div id="stockHome">
      <div class="stockStats">
        <button data-scope="used">本图用量<b>${qty(total)}</b></button>
        <button data-scope="all">库存总量<b id="stockTotal"></b></button>
        <button data-scope="gap">本图缺口<b id="stockGap"></b></button>
        <button data-scope="low">低库存<b id="stockLow"></b></button>
      </div>
      <div class="stockTools stockFilters">
        <select id="stockScope" aria-label="显示色号">
          <option value="used">本图用色</option><option value="gap">本图缺豆</option><option value="low">低库存</option>
          <option value="all">全部 ${colors.length} 色</option><option value="known">已登记</option>
          <option value="unknown">未登记</option><option value="changed">有修改</option>
        </select>
        <select id="stockSeries" aria-label="按系列筛选" ${groups.length?'':'hidden'}><option value="">全部系列</option>${groupOptions}</select>
        <input type="text" id="stockFind" placeholder="搜色号或 HEX" aria-label="查找库存色号">
      </div>
      <div id="stockList">
        <div class="stockRow stockHeading"><span>色号</span><span>需用</span><span>库存（颗）</span><span>缺口</span><span>入库</span></div>
        <div id="stockLines"></div><p id="stockEmpty" hidden></p>
      </div>
      <div class="stockTools stockFiles">
        <label>低库存 ≤ <input type="text" id="stockThreshold" inputmode="numeric" autocomplete="off" aria-label="低库存预警线"> 颗</label>
        <button id="stockImport">导入库存</button><input hidden type="file" id="stockFile" accept=".csv,.txt,.tsv">
        <button id="stockExport">库存 CSV</button>
        <button id="stockBuy" title="导出整张图的缺豆清单">补豆 CSV</button>
        <button id="stockLowExport" title="导出全部已登记且处于低库存的色号" hidden>低库存 CSV</button>
      </div>
      <div id="stockNote"><span id="stockKnown"></span><span>仅已登记色参与低库存提醒。</span></div>
    </div>
    <div id="stockReceipt" hidden>
      <div class="receiptFields">
        <label>入库范围<select id="receiptScope">
          <option value="single">单色追加</option><option value="set">整套入库</option>
          <option value="used" ${total?'':'disabled'}>本图用色</option>${groups.length?'<option value="series">按系列</option>':''}
        </select></label>
        <label id="receiptSingle">色号<input id="receiptCode" type="text" placeholder="例如 ${esc(colors[0].code)}" list="receiptCodes" autocomplete="off"></label>
        <datalist id="receiptCodes">${colors.map(c=>'<option value="'+esc(c.code)+'"></option>').join('')}</datalist>
        <label id="receiptCard" hidden>选择套装<select id="receiptSet">${(builtIn?[221,291]:[colors.length]).map(n=>`<option value="${n}">${builtIn?'MARD ':''}${n} 色</option>`).join('')}</select></label>
        <label id="receiptGroup" hidden>选择系列<select id="receiptSeries">${groupOptions}</select></label>
        <label>每色新增（颗）<input type="text" inputmode="numeric" id="receiptQty" placeholder="填正整数" autocomplete="off"></label>
      </div>
      <div id="receiptQuick" class="stockTools">${[50,100,500,1000].map(n=>`<button data-qty="${n}">${n} 颗</button>`).join('')}</div>
      <button id="receiptFill" class="text" hidden></button>
      <div id="receiptSummary" aria-live="polite"></div>
      <div id="receiptPreview"></div>
    </div>
    <div id="stockAsk" hidden><b id="stockQuestion"></b><div id="stockChanges"></div></div>
    <div id="stockMsg" role="status"></div>
    <div class="stockTools" id="stockActions">
      <button id="stockUndo">${icon('undo',15)}撤回上次</button>
      <button id="stockReset" hidden>放弃修改</button>
      <button id="stockUse">按图出库</button>
      <button id="stockSave" class="primary">保存库存</button>
    </div>
    <div class="stockTools" id="receiptButtons" hidden><button id="receiptBack">取消</button><button id="receiptApply" class="primary">确认入库</button></div>
    <div class="stockTools" id="stockConfirm" hidden><button id="stockBack">取消</button><button class="primary" id="stockYes">确认</button></div>
  </section>`)
  const pane=$('stockPane'),scope=$('stockScope'),find=$('stockFind'),line=$('stockThreshold')
  $('xmodal').insertAdjacentHTML('beforebegin','<button class="primary" id="stockAdd">'+icon('plus',16)+'入库</button>')
  const message=(s,bad=false)=>{
    $('stockMsg').textContent=s
    $('stockMsg').classList.toggle('stockError',bad)
  }
  const invalid=new Set()
  const changed=()=>invalid.size>0||draft.threshold!==book.current.threshold||draft.values.some((_,i)=>book.differs(draft,i))
  function edit(input,i){
    const v=input.value.trim(),n=number(v),threshold=i===-1
    const blank=!threshold&&!v&&!book.current.tracked[i]
    const bad=n===null&&!blank
    if(bad)invalid.add(input)
    else{
      invalid.delete(input)
      if(threshold)draft.threshold=n
      else{
        draft.values[i]=n??0
        draft.tracked[i]=!blank
      }
    }
    input.setAttribute('aria-invalid',String(bad))
    if(threshold){
      rows.forEach((_,id)=>paint(id))
      if(scope.value==='low')filter()
    }else paint(i)
    update()
  }
  line.oninput=()=>edit(line,-1)
  line.onfocus=()=>line.select()
  const rows=colors.map(({code},i)=>{
    const el=document.createElement('div')
    el.className='stockRow'
    el.innerHTML=`${chip(i)}<span>${need[i]||'—'}</span>
      <div class="stockInput"><small></small><input type="text" inputmode="numeric" autocomplete="off" aria-label="${esc(code)} 库存" data-stock="${esc(code)}" placeholder="未登记"></div>
      <span class="stockShort"></span><button title="${esc(code)} 入库" aria-label="${esc(code)} 入库">${icon('plus',16)}</button>`
    const input=el.querySelector('input')
    input.onfocus=()=>input.select()
    input.oninput=()=>edit(input,i)
    el.querySelector('button').onclick=()=>receive(i)
    return el
  })
  function paint(i){
    const el=rows[i],n=book.gap(draft,i),prev=book.current
    const edited=book.differs(draft,i),low=book.low(draft,i)
    el.querySelector('.stockShort').textContent=n||'—'
    el.classList.toggle('short',n>0)
    el.classList.toggle('edited',edited)
    el.classList.toggle('low',low)
    el.querySelector('small').textContent=edited?(prev.tracked[i]?'原 '+prev.values[i]:'新登记'):low?'低库存':''
  }
  function update(){
    const s=book.stats(draft),dirty=changed()
    $('stockTotal').textContent=qty(s.stock)
    $('stockGap').textContent=s.missing?s.short+' 色 · '+qty(s.missing):total?'已备齐':'暂无用色'
    $('stockLow').textContent=s.low+' 色'
    $('stockGap').classList.toggle('short',s.missing>0)
    $('stockLow').classList.toggle('low',s.low>0)
    $('stockBuy').disabled=!!invalid.size||!s.missing
    $('stockLowExport').disabled=!!invalid.size||!s.low
    $('stockExport').disabled=$('stockImport').disabled=!!invalid.size
    $('stockUse').disabled=locked||dirty||!total||!!s.missing
    $('stockSave').disabled=locked||!dirty||!!invalid.size
    $('stockUndo').disabled=locked||!book.before
    $('stockReset').hidden=!dirty
    $('stockUndo').hidden=dirty
    if($('stockAdd').disabled!==(locked||dirty)){
      $('stockAdd').disabled=locked||dirty
      for(const el of rows)el.querySelector('button').disabled=locked||dirty
    }
    $('stockKnown').textContent=`已登记 ${s.known} / ${colors.length} 色。`+
      (s.unknownUsed?'本图 '+s.unknownUsed+' 色未登记，暂按 0 颗估算。':'')
    if(invalid.size){
      const first=invalid.values().next().value
      message((first.dataset.stock||'预警线')+' 请填 0 至 9,999,999 的整数，清零请填 0。',true)
      const jump=document.createElement('button')
      jump.className='text'
      jump.textContent='去修改'
      jump.onclick=()=>{
        if(first.closest('[hidden]'))showScope('all')
        first.focus()
      }
      $('stockMsg').append(jump)
      return
    }
    if(locked)return message('无法读取本地库存，暂按 0 估算。仅可在此编辑和导出备份。',true)
    if(dirty)return message([s.edited?'已改 '+s.edited+' 色':'',draft.threshold!==book.current.threshold?'预警线改为 '+qty(draft.threshold):''].filter(Boolean).join('，')+'。保存后可继续入库或出库。')
    message(book.label?'上次操作 · '+book.label:'盘点填总数，补货用「入库」。库存仅在本机保存。')
  }
  function filter(reset=false){
    const q=find.value.trim().toUpperCase(),group=$('stockSeries').value
    $('stockBuy').hidden=scope.value==='low'
    $('stockLowExport').hidden=scope.value!=='low'
    let n=0
    rows.forEach((el,i)=>{
      const c=colors[i]
      const match={all:true,used:need[i],gap:book.gap(draft,i),low:book.low(draft,i),
        known:draft.tracked[i],unknown:!draft.tracked[i],changed:book.differs(draft,i)}[scope.value]
      el.hidden=!match||!!group&&series[i]!==group||!(c.code+' '+c.hex).toUpperCase().includes(q)
      if(!el.hidden)n++
    })
    for(const b of pane.querySelectorAll('[data-scope]'))b.setAttribute('aria-pressed',String(b.dataset.scope===scope.value))
    $('stockEmpty').hidden=!!n
    $('stockEmpty').textContent=q||group?'当前筛选下没有匹配的色号':({
      gap:'本图无需补豆',low:'没有已登记的色号低于或等于预警线',known:'还没有登记库存',unknown:'所有颜色均已登记',
      used:'这张图还没有用色，可选择全部色号录入。',changed:'没有修改过的色号'
    })[scope.value]
    if(reset)$('stockList').scrollTop=0
  }
  function showScope(value){
    find.value=$('stockSeries').value=''
    scope.value=value
    filter(true)
  }
  scope.onchange=find.oninput=$('stockSeries').onchange=()=>filter(true)
  for(const b of pane.querySelectorAll('[data-scope]'))b.onclick=()=>showScope(b.dataset.scope)
  function render(){
    for(const input of invalid)input.removeAttribute('aria-invalid')
    invalid.clear()
    line.value=draft.threshold
    rows.forEach((el,i)=>{
      el.querySelector('input').value=draft.tracked[i]?draft.values[i]:''
      paint(i)
    })
    filter()
    update()
  }
  function view(){
    const main=!receiving&&!pending
    $('stockHome').hidden=$('stockActions').hidden=$('stockAdd').hidden=!main
    $('stockReceipt').hidden=$('receiptButtons').hidden=!receiving
    $('stockAsk').hidden=$('stockConfirm').hidden=!pending
    dialog.querySelector('h3').textContent=receiving?'入库':pending?'核对变更':'库存与补豆'
    dialog.scrollTop=0
    message('')
  }
  function preview(box,ids,from,to){
    box.innerHTML=`<div class="stockDiff stockHeading"><span>色号</span><span>原有</span><span>变动</span><span>变更后</span></div>`+
      ids.map(i=>{
        const delta=to.values[i]-from.values[i]
        return `<div class="stockDiff">${chip(i)}<span>${from.tracked[i]?from.values[i]:'未登记'}</span>
          <span class="stockDelta">${delta>0?'+':''}${delta}</span><b class="${book.low(to,i)?'low':''}">${to.tracked[i]?to.values[i]:'未登记'}</b></div>`
      }).join('')
    box.hidden=!ids.length
    box.scrollTop=0
  }
  function ask(label,question,run,next=null,ids=null){
    pending=run
    view()
    $('stockQuestion').textContent=question
    $('stockYes').textContent=label
    $('stockChanges').hidden=true
    if(next){
      const changes=ids||colors.map((_,i)=>i).filter(i=>book.differs(next,i))
      preview($('stockChanges'),changes,draft,next)
      const count=changes.filter(i=>book.low(next,i)).length
      const limit=next.threshold!==draft.threshold?'预警线将改为 '+qty(next.threshold)+'。':''
      message(limit+(count?'其中 '+count+' 色变更后处于低库存。':''))
    }
    $('stockBack').focus()
  }
  function back(){
    const receipt=receiving
    receiving=false
    pending=null
    view()
    update()
    $(receipt?'stockAdd':'xmodal').focus({preventScroll:true})
  }
  function close(){
    if(pending||receiving)return back()
    if(changed())ask('放弃修改','库存修改尚未保存，确定放弃并关闭吗？',()=>dialog.close())
    else dialog.close()
  }
  $('xmodal').onclick=close
  dialog.oncancel=e=>{if(pane.isConnected){e.preventDefault();close()}}
  dialog.addEventListener('close',()=>{dialog.oncancel=null},{once:true})
  $('stockYes').onclick=()=>{
    if(!pending)return
    const run=pending
    back()
    run()
  }
  $('stockBack').onclick=$('receiptBack').onclick=back
  function save(next,label,undo=false){
    try{book.write(next,label,undo)}
    catch(e){message(e.message,true);return false}
    draft=copy(book.current)
    receiving=false
    view()
    if(scope.value==='changed')showScope(total?'used':'all')
    render()
    updateStockNotice(book)
    return true
  }
  $('stockSave').onclick=()=>{
    if(!changed()||invalid.size)return
    const s=book.stats(draft)
    save(draft,[s.edited?'盘点 '+s.edited+' 色':'',draft.threshold!==book.current.threshold?'预警线设为 '+qty(draft.threshold):''].filter(Boolean).join(' · '))
  }
  $('stockReset').onclick=()=>ask('放弃修改','放弃本次未保存的盘点和预警线修改？',()=>{draft=copy(book.current);render()})
  $('stockUse').onclick=()=>{
    if(!total||changed()||need.some((n,i)=>n>draft.values[i]))return
    const repeated=book.label.includes('已出库「'+source.name+'」')
    const next=copy(draft)
    next.values=next.values.map((v,i)=>v-need[i])
    ask('确认出库',(repeated?'上次已扣过同名作品，请确认没有重复记账。':'')+
      `确认已拼完「${source.name}」？将扣除整图 ${counts.length} 色、${qty(total)}，下次修改库存前可撤回。`,
      ()=>save(next,'已出库「'+source.name+'」'+qty(total)+' · '+new Date().toLocaleString('zh-CN')),next)
  }
  $('stockUndo').onclick=()=>ask('确认撤回','撤回「'+book.label+'」并恢复之前的库存和预警线？',
    ()=>save(book.before,'已撤回上次操作',true),book.before)

  // Receipts add to the saved book, never to the last preview. A failed
  // write leaves the form intact for a retry, and never applies a partial set.
  const mode=$('receiptScope'),code=$('receiptCode'),amount=$('receiptQty')
  const set=$('receiptSet'),group=$('receiptSeries')
  function receive(i){
    if(locked||changed())return
    receiving=true
    view()
    mode.value='single'
    code.value=i===undefined?'':colors[i].code
    amount.value=''
    set.value=source.palette.length
    group.value=$('stockSeries').value||groups[0]||''
    receipt()
    const focus=i===undefined?code:amount
    if(!matchMedia('(pointer: coarse)').matches)focus.focus({preventScroll:true})
  }
  function receipt(){
    const type=mode.value,single=type==='single'
    $('receiptSingle').hidden=!single
    $('receiptCard').hidden=type!=='set'
    $('receiptGroup').hidden=type!=='series'
    const id=index.get(code.value.trim().toUpperCase())
    const ids=colors.map((_,i)=>i).filter(i=>single?i===id:type==='used'?need[i]:type==='set'?i<+set.value:series[i]===group.value)
    const n=number(amount.value.trim()),summary=$('receiptSummary'),box=$('receiptPreview')
    const apply=$('receiptApply')
    apply.disabled=true
    box.hidden=true
    const gap=single&&id!==undefined?book.gap(draft,id):0
    $('receiptFill').hidden=!gap
    $('receiptFill').textContent='填入本图缺口 '+qty(gap)
    const label=single?(colors[id]?.code||'单色'):type==='series'?group.value+' 系':type==='used'?'本图用色':(builtIn?'MARD ':'')+set.value+' 色整套'
    summary.textContent=ids.length?label+(single?' · 原有 '+(draft.tracked[id]?qty(draft.values[id]):'未登记'):' · 共 '+ids.length+' 色'):'选择色号并填写到货颗数'
    if(!ids.length)return message(code.value.trim()?'色号不存在，请核对当前色卡。':'输入完整色号，例如 '+colors[0].code+'。',!!code.value.trim())
    if(!n)return message(amount.value?'请填写 1 到 9,999,999 之间的整数。':'填写每个色号新增的颗数，原库存会保留。',!!amount.value)
    const next=copy(draft)
    for(const i of ids){
      if(next.values[i]+n>book.max)return message(colors[i].code+' 入库后超过 9,999,999 颗，整笔未入库。',true)
      next.values[i]+=n
      next.tracked[i]=true
    }
    const added=qty(n*ids.length),s=book.stats(next)
    summary.textContent=`${ids.length} 色 × ${qty(n)}，合计新增 ${added}`
    preview(box,ids,draft,next)
    message((total?(s.missing?'入库后本图还缺 '+qty(s.missing):'入库后本图已备齐')+'。':'')+'确认后直接保存，可撤回上次操作。')
    apply.disabled=false
    return {next,label:label+' 入库 +'+added+(single?'，现有 '+qty(next.values[id]):'')}
  }
  mode.onchange=set.onchange=group.onchange=code.oninput=amount.oninput=receipt
  $('receiptFill').onclick=()=>{
    amount.value=book.gap(draft,index.get(code.value.trim().toUpperCase()))
    receipt()
  }
  for(const btn of pane.querySelectorAll('[data-qty]'))btn.onclick=()=>{amount.value=btn.dataset.qty;receipt()}
  $('stockAdd').onclick=()=>receive()
  $('receiptApply').onclick=()=>{
    if(!receiving)return
    const result=receipt()
    if(!result)return
    const i=mode.value==='single'?index.get(code.value.trim().toUpperCase()):undefined
    const outside=i!==undefined&&rows[i].hidden
    if(!save(result.next,result.label))return
    if(i!==undefined){
      if(outside)showScope('all')
      if(!rows[i].hidden)rows[i].scrollIntoView({block:'nearest'})
    }
    $('stockAdd').focus({preventScroll:true})
  }
  function downloadStock(buy){
    if(invalid.size)return
    saveBlob(new Blob([book.csv(draft,buy)],{type:'text/csv;charset=utf-8'}),
      (buy?source.name+'-补豆':(builtIn?'MARD':source.brand)+'-库存')+'.csv')
  }
  $('stockBuy').onclick=()=>downloadStock(true)
  $('stockLowExport').onclick=()=>{
    const lines=['色号,现有（颗）,预警线（颗）,本图需用（颗）,本图缺口（颗）,参考色 HEX']
    colors.forEach(({code,hex},i)=>{
      if(book.low(draft,i))lines.push([code,draft.values[i],draft.threshold,need[i],book.gap(draft,i),hex].join(','))
    })
    saveBlob(new Blob(['\ufeff'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),source.name+'-低库存.csv')
  }
  $('stockExport').onclick=()=>downloadStock(false)
  $('stockImport').onclick=()=>$('stockFile').click()
  $('stockImport').title='CSV 列顺序为色号、库存（颗）、可选 HEX。只更新列出的色号。'
  $('stockFile').onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file)return
    try{
      if(file.size>1024*1024)throw Error('库存文件太大，请检查是否选对 CSV。')
      const text=await file.text()
      if(!pane.isConnected||!dialog.open||pending||receiving||invalid.size)return
      const {next,ids}=book.parse(text,draft)
      ask('载入预览',`将按 CSV 数量覆盖 ${ids.length} 个色号，其余保持不变。核对后点击“保存库存”才会写入。`,()=>{
        draft=next
        showScope(book.stats(next).edited?'changed':'all')
        render()
      },next,ids)
    }catch(err){if(pane.isConnected)message(err.message,true)}
  }
  $('stockLines').replaceChildren(...rows)
  scope.value=initialScope||(total?'used':'all')
  render()
}
