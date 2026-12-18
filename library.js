'use strict'
async function createDrawing(blank){
  try{await startDrawing(example(blank))}
  catch(e){toast(e.message)}
}
function libraryTime(ms){
  const d=new Date(ms),now=new Date()
  const hhmm=d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
  if(now.toDateString()===d.toDateString())return '今天 '+hhmm
  now.setDate(now.getDate()-1)
  if(now.toDateString()===d.toDateString())return '昨天 '+hhmm
  return d.toLocaleDateString('zh-CN')+' '+hhmm
}
function openLibrary(startBatch=false){
  const box=$('modal')
  const filters=[['recent','最近使用'],['all','全部图纸'],['building','在拼'],['complete','已拼完'],['star','收藏']]
  const star='<svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8" fill="none" aria-hidden="true"><path d="M12 2 15 8.5 22 9.4 17 14.5 18.2 21.5 12 18.1 5.8 21.5 7 14.5 2 9.4 9 8.5Z"/></svg>'
  const find='<svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/></svg>'
  let filter='recent',query='',items=[],busy=false
  let picking=!!startBatch,printing=startBatch==='sheets',visible=[]
  // Keep quantities while refining the selection, including across filters.
  const plan={copies:new Map(),remaining:false}
  const active=id=>id===working.id
  function show(){
    modal('图纸库',
      '<div id="libraryPane">'+
      '<div class="libTools"><label>'+find+'<input type="search" id="librarySearch" aria-label="搜索图纸" placeholder="搜索图纸名或原图名"></label>'+
      '<button id="libImport">'+icon('upload',16)+'导入</button><button id="libNew" class="primary">'+icon('plus',16)+'新建</button></div>'+
      '<div id="libFilters" role="group" aria-label="筛选图纸">'+filters.map(([id,text])=>'<button data-filter="'+id+'">'+text+'</button>').join('')+'</div>'+
      '<div class="libResults"><div id="libraryCount" role="status"></div><button class="text" id="batchSelectAll" hidden></button></div><div id="libraryList"></div>'+
      '<div id="batchBar" hidden><strong id="batchCount" role="status"></strong><button class="text" id="batchClear">清空选择</button><button id="batchGo" disabled>合并统计</button><button id="sheetsGo" disabled>自动拼版</button></div>'+
      '<small class="libFoot">仅保存在当前浏览器。换设备前，请分别备份工程和带进度的手机助手。</small></div>')
    box.scrollTop=0
    if(shelf.isTemporary())$('libraryPane').querySelector('.libFoot').textContent='浏览器禁止本地保存。此库只在本次会话有效，关闭前请分别导出工程和手机助手。'
    $('xmodal').setAttribute('aria-label','关闭图纸库')
    $('xmodal').insertAdjacentHTML('beforebegin','<button id="libBatch"></button><button id="libSheets" hidden>'+icon('tiles',16)+'拼版打印</button>')
    $('libBatch').onclick=$('libSheets').onclick=e=>{
      if(busy)return
      printing=e.currentTarget.id==='libSheets'
      picking=!picking
      if(!picking){plan.copies.clear();plan.remaining=false;delete plan.paper}
      render()
    }
    $('batchSelectAll').onclick=()=>{
      const choices=visible.filter(item=>item.total)
      const remove=choices.every(item=>plan.copies.has(item.id))
      for(const {id} of choices){
        if(remove)plan.copies.delete(id)
        else if(!plan.copies.has(id))plan.copies.set(id,1)
      }
      updateSelection()
    }
    $('batchClear').onclick=()=>{plan.copies.clear();updateSelection()}
    $('batchGo').onclick=()=>loadSelection(false)
    $('sheetsGo').onclick=()=>loadSelection(true)
    function loadSelection(sheets){return run(async()=>{
      const pane=$('libraryPane'),offset=$('libraryList').scrollTop
      pane.inert=true
      try{
        if(plan.copies.has(working.id))await flushDrawing()
        const selected=[]
        for(const id of plan.copies.keys()){
          if(!pane.isConnected||!box.open)return
          const name=items.find(c=>c.id===id).name
          $('libraryCount').textContent='正在读取 '+(selected.length+1)+' / '+plan.copies.size+' 张'
          try{selected.push(await shelf.usage(id,sheets))}
          catch(e){throw Error('无法读取「'+name+'」，请检查图纸或取消勾选。'+e.message)}
        }
        if(!pane.isConnected||!box.open||!selected.length)return
        const open=sheets?openSheets:openBatch
        open(selected,plan,()=>{
          show();render()
          $('libraryList').scrollTop=offset
          $(sheets?'sheetsGo':'batchGo').focus({preventScroll:true})
        })
      }finally{pane.inert=false}
    })}
    $('librarySearch').value=query
    $('librarySearch').oninput=e=>{query=e.target.value;render();$('libraryList').scrollTop=0}
    $('libFilters').onclick=e=>{
      if(!e.target.dataset.filter)return
      filter=e.target.dataset.filter;render();$('libraryList').scrollTop=0
    }
    $('libImport').title='导入图片或工程文件'
    $('libImport').onclick=()=>{box.close();$('openLibraryFile').click()}
    $('libNew').onclick=()=>newDrawing()
    $('libraryPane').onclick=e=>{
      const el=e.target.closest('[data-action]'),card=el?.closest('[data-project-id]')
      const menu=card?.querySelector('.libMenu')
      const toggle=el?.dataset.action==='more'&&menu.hidden
      for(const m of $$('#libraryList .libMenu:not([hidden])')){
        m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false')
      }
      if(toggle){menu.hidden=false;el.setAttribute('aria-expanded','true')}
      if(!card||busy)return
      const item=items.find(row=>row.id===card.dataset.projectId)
      if(item)action(el.dataset.action,item)
    }
    return $('libraryPane')
  }
  function newDrawing(){
    modal('新建空白图纸','<label for="libName">图纸名称</label><input id="libName" type="text" maxlength="60" value="未命名作品">'+
      '<div class="libSize"><label>宽 <input id="libCols" type="number" min="1" max="200" value="52"> 格</label><span>×</span><label>高 <input id="libRows" type="number" min="1" max="200" value="52"> 格</label></div>'+
      '<small>每边 1 至 200 格，可在编辑器中继续调整。</small><p id="libError" role="alert"></p>','创建图纸',()=>{
        const name=$('libName').value.trim(),cols=+$('libCols').value,rows=+$('libRows').value
        if(!name||!dimension(cols)||!dimension(rows)){$('libError').textContent='请填写名称，宽高需为 1 至 200 的整数。';return false}
        run(async()=>{
          const canvas=document.createElement('canvas')
          canvas.width=cols;canvas.height=rows
          await startDrawing(newDoc(decodeSource(canvas,'空白画布'),cols,rows,name,doc.brand))
          box.close()
        })
        return false
      })
    bindName()
  }
  function bindName(){
    $('cancel').onclick=()=>{show();render()}
    $('libName').select()
    $('libName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('confirm').click()}
  }
  async function run(fn){
    if(busy)return
    busy=true
    try{await fn()}
    catch(e){
      const message=e.name==='QuotaExceededError'?'本机存储空间不足，请先导出备份。':e.message||'操作失败，请稍后重试。'
      const note=$('libError')||$('libraryCount')
      if(box.open&&note){note.textContent=message;note.classList.add('libError')}
      else toast(message)
    }finally{busy=false}
  }
  async function refreshList(){
    items=await shelf.list()
    if(startBatch&&items.some(c=>active(c.id)&&c.total))plan.copies.set(working.id,1)
    startBatch=false
    if($('libraryPane'))render()
  }
  function updateSelection(){
    const choices=visible.filter(c=>c.total)
    const all=choices.every(c=>plan.copies.has(c.id))
    $('batchSelectAll').hidden=!picking||!choices.length
    $('batchSelectAll').textContent=all?'取消本页全选':'全选当前 '+choices.length+' 张'
    $('sheetsGo').disabled=$('batchGo').disabled=$('batchClear').disabled=!plan.copies.size
    $('batchCount').textContent='已选 '+plan.copies.size+' 张'
    for(const card of $$('#libraryList .libCard')){
      const picked=plan.copies.has(card.dataset.projectId)
      card.classList.toggle('picked',picked)
      card.querySelector('.libPick').setAttribute('aria-pressed',picked)
    }
  }
  function render(){
    $('libraryPane').classList.toggle('picking',picking)
    $('libBatch').innerHTML=picking?'取消多选':icon('table',16)+'合并备豆'
    $('libSheets').hidden=picking
    $('sheetsGo').classList.toggle('primary',printing)
    $('batchGo').classList.toggle('primary',!printing)
    $('libBatch').setAttribute('aria-pressed',picking)
    $('libImport').hidden=$('libNew').hidden=picking
    $('batchBar').hidden=!picking
    $('batchSelectAll').hidden=true
    $('libraryPane').querySelector('.libFoot').hidden=picking
    $('libraryPane').classList.toggle('compact',items.length<=2)
    $('libraryPane').classList.toggle('single',items.length===1)
    const q=query.trim().toLowerCase()
    const match=items.filter(c=>[c.name,c.source,c.brand].some(s=>s?.toLowerCase().includes(q)))
    const group=match.filter(c=>filter==='star'?c.star:filter==='complete'?c.total&&c.done===c.total:
      filter==='building'?c.started&&c.done<c.total:true)
    visible=filter==='recent'&&!q?group.slice(0,12):group
    const message=$('libraryCount')
    message.classList.remove('libError')
    message.textContent=(q?'找到 '+visible.length+' 张':visible.length===items.length?'共 '+items.length+' 张图纸':
      '显示 '+visible.length+' 张，共 '+items.length+' 张')+' · 按最近使用排序'
    $$('#libFilters button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter))
    const list=$('libraryList')
    list.replaceChildren(...visible.map(cardFor))
    if(picking)updateSelection()
    if(!visible.length){
      const empty=document.createElement('div')
      empty.className='libEmpty'
      empty.innerHTML=icon('folder',29)+'<strong>'+ (q?'没有找到匹配的图纸':filter==='star'?'点图纸右上角的星标即可收藏':'这里还没有图纸')+'</strong><button class="text">查看全部图纸</button>'
      empty.querySelector('button').onclick=()=>{filter='all';query='';$('librarySearch').value='';render()}
      list.append(empty)
    }
  }
  function cardFor(c){
    const card=document.createElement('article')
    card.dataset.projectId=c.id;card.className='libCard'
    const isCurrent=active(c.id),finished=c.total>0&&c.done===c.total
    const percent=c.total?c.done*100/c.total:0
    const stage=finished?'已拼完':c.started?(c.board?'第 '+c.board+' 板':'整图')+(c.active?' · '+esc(c.active):''):c.total?'未开拼':'空白画布'
    const label=finished?'查看进度':c.started?'继续拼':'开始拼'
    const favorite=c.star?'取消收藏':'收藏'
    const fullTime=new Date(c.used).toLocaleString('zh-CN')
    if(picking){
      card.innerHTML='<div class="libCover"><div class="libPreview">'+(c.total?'<img alt="" loading="lazy">':icon('grid',30))+'</div>'+
        '<div class="libTags">'+(isCurrent?'<span>当前</span>':'')+(c.draft?'<span>有复核草稿</span>':'')+'</div></div>'+
        '<div class="libBody"><div class="libTitle"><strong>'+esc(c.name)+'</strong></div>'+
        '<div class="libMeta">'+esc(c.brand)+' · '+c.colors+' 色 · '+c.total.toLocaleString()+' 颗</div>'+
        '<div class="libMeta">'+(c.total?(c.done?'已拼 '+c.done.toLocaleString()+' 颗':stage):'空白图纸 · 暂不可选')+'</div></div>'+
        '<button class="libPick" data-action="pick" aria-label="选择 '+esc(c.name)+'" '+(c.total?'':'disabled')+'><i>'+icon('check',17)+'</i></button>'
      if(c.total)card.querySelector('img').src=c.thumb
      return card
    }
    card.innerHTML='<div class="libCover"><button data-action="open" class="libPreview" aria-label="打开 '+esc(c.name)+'">'+
      (c.total?'<img alt="" loading="lazy">':icon('grid',30))+'</button>'+
      '<div class="libTags">'+(isCurrent?'<span>当前</span>':'')+(c.draft?'<button data-action="review" title="继续复核">复核草稿</button>':'')+'</div>'+
      '<button class="libStar" data-action="star" aria-label="'+favorite+'" aria-pressed="'+!!c.star+'" title="'+favorite+'">'+star+'</button></div>'+
      '<div class="libBody"><div class="libTitle"><strong title="'+esc(c.name)+'">'+esc(c.name)+'</strong><time title="'+esc(fullTime)+'">'+libraryTime(c.used)+'</time></div>'+
      '<div class="libMeta">'+c.cols+' × '+c.rows+' 格 · '+c.colors+' 色 · '+esc(c.brand)+'</div>'+
      '<div class="libProgress"><span>'+stage+'</span><span>'+c.done.toLocaleString()+' / '+c.total.toLocaleString()+' 颗</span></div>'+
      '<div class="libTrack"><i style="width:'+percent+'%"></i></div>'+
      '<div class="libButtons"><button data-action="edit">编辑</button><button class="'+(finished?'':'primary')+'" data-action="guide" '+(c.total?'':'disabled')+'>'+label+'</button>'+
      '<button data-action="more" class="plain" aria-label="更多操作" aria-expanded="false">•••</button>'+
      '<div class="libMenu" hidden><button data-action="rename">'+icon('pencil',15)+'重命名</button><button data-action="copy">'+icon('tiles',15)+'创建副本</button><button data-action="remove">'+icon('close',15)+'删除图纸</button></div></div></div>'
    if(c.total)card.querySelector('img').src=c.thumb
    return card
  }
  function renameCard(c){
    modal('重命名图纸','<input id="libName" type="text" aria-label="图纸名称" maxlength="60"><p id="libError" role="alert"></p>','保存',()=>{
      const name=$('libName').value.trim()
      if(!name){$('libError').textContent='请输入图纸名称';return false}
      run(async()=>{
        if(name!==c.name){
          if(active(c.id)){commit({...doc,name});await flushDrawing()}
          else await shelf.rename(c.id,name)
        }
        query='';show();await refreshList()
      })
      return false
    })
    $('libName').value=c.name;bindName()
  }
  function removeCard(c){
    modal('删除「'+c.name+'」？','<p>本机图纸、复核草稿和跟拼进度将一并删除，无法撤销。已下载的文件不受影响。'+(active(c.id)?items.length===1?'将新建空白画布。':'将打开最近的另一张图纸。':'')+'</p><p id="libError" role="alert"></p>','确认删除',()=>{
      run(async()=>{
        if(active(c.id)){
          const other=items.find(item=>item.id!==c.id)
          await switchDrawing(()=>other?shelf.restore(other.id):{entry:shelf.fresh(),model:example(true),state:null},c.id)
        }else await shelf.remove(c.id)
        query='';show();await refreshList()
      })
      return false
    })
    $('confirm').className='libDelete'
    $('cancel').onclick=()=>{show();render()}
    $('cancel').focus()
  }
  function action(type,c){
    if(type==='pick'){
      if(plan.copies.has(c.id))plan.copies.delete(c.id)
      else plan.copies.set(c.id,1)
      updateSelection()
      return
    }
    if(type==='more')return
    if(type==='rename')return renameCard(c)
    if(type==='remove')return removeCard(c)
    run(async()=>{
      if(type==='star'){
        const updated={...c,star:!c.star}
        await shelf.star(updated)
        if(active(c.id))working.star=updated.star
        Object.assign(c,updated);render();return
      }
      if(type==='copy'){
        await switchDrawing(async()=>{
          const {model}=await shelf.restore(c.id)
          model.name=model.name.slice(0,55)+' · 副本'
          return {model,state:null,entry:shelf.fresh()}
        })
        box.close();toast('已打开副本，跟拼从零开始');return
      }
      if(!active(c.id))await switchDrawing(()=>shelf.restore(c.id))
      box.close()
      if(type==='guide')openCurrentGuide()
      else if(type==='review')alignChart()
      else sidebar.classList.remove('open')
    })
  }
  const pane=show()
  $('libraryCount').textContent='正在读取图纸…'
  run(async()=>{
    try{await flushDrawing()}
    finally{
      // A full disk must not prevent the user from managing older projects.
      if(pane.isConnected&&box.open)await refreshList()
    }
  })
}
$('library').onclick=()=>openLibrary()
