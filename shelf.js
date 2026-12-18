'use strict'
// Keep the original database version and its legacy "last" record intact.
// Reading the shelf loads only thumbnails and summaries, never every photograph.
const shelf=(()=>{
  const fallbackKey='douhui.shelf.v1'
  let temporary=null
  const fallback=()=>temporary?{...temporary}:JSON.parse(localStorage.getItem(fallbackKey)||'{}')
  const current='shelf:current'
  const meta=id=>'card:'+id, file=id=>'drawing:'+id, progress=id=>'progress:'+id
  let storeDB
  async function connect(){
    try{
      storeDB=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('douhui-v1',1)
        req.onupgradeneeded=()=>req.result.createObjectStore('files')
        req.onsuccess=()=>resolve(req.result)
        req.onerror=req.onblocked=reject
      })
    }catch{
      storeDB=null
      try{localStorage.getItem(fallbackKey)}catch{temporary={}}
    }
  }
  function read(keys){
    if(!storeDB){
      const all=fallback()
      return keys.map(k=>all[k])
    }
    const store=storeDB.transaction('files').objectStore('files')
    return Promise.all(keys.map(key=>new Promise((resolve,reject)=>{
      const req=store.get(key)
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
    })))
  }
  function write(entries,remove=[]){
    if(!storeDB){
      const all=fallback()
      for(const key of remove)delete all[key]
      for(const [key,v] of entries)all[key]=v
      if(temporary)temporary=all
      else localStorage.setItem(fallbackKey,JSON.stringify(all))
      return Promise.resolve()
    }
    return new Promise((resolve,reject)=>{
      const tx=storeDB.transaction('files','readwrite'),store=tx.objectStore('files')
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
      try{
        for(const key of remove)store.delete(key)
        for(const [key,value] of entries)store.put(value,key)
        // Explicit commit lets pagehide flush the current work without another task.
        tx.commit?.()
      }catch(err){tx.abort();reject(err)}
    })
  }
  async function list(){
    const items=!storeDB?Object.entries(fallback()).filter(([k])=>k.startsWith('card:')).map(([,v])=>v):
      await new Promise((resolve,reject)=>{
        const req=storeDB.transaction('files').objectStore('files').getAll(IDBKeyRange.bound('card:','card:\uffff'))
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
      })
    return items.sort((a,b)=>b.used-a.used)
  }
  const newId=()=>crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
  function fresh(){
    return {id:newId(),used:Date.now(),star:false}
  }
  function summary(entry,model,state){
    const {name,cols,rows,grid,palette,brand,source}=model
    const canvas=document.createElement('canvas')
    canvas.width=cols;canvas.height=rows
    const g=canvas.getContext('2d'),colors=new Set()
    let total=0
    grid.forEach((id,i)=>{
      if(id<0)return
      total++;colors.add(id)
      g.fillStyle=palette[id].hex;g.fillRect(i%cols,Math.floor(i/cols),1,1)
    })
    const row={...entry,name,cols,rows,brand,source:source.file,total,colors:colors.size,
      draft:reviewDrafts.has(model),thumb:canvas.toDataURL()}
    return mark(row,model,state)
  }
  function mark(entry,model,state){
    let done=0
    if(state)for(const v of state.done)if(v==='1')done++
    return {...entry,done,started:!!state,board:state?.side?state.board+1:0,
      side:state?.side||0,active:model.palette[state?.active]?.code||'',mirrored:!!state?.mirrored}
  }
  function save(entry,model,state,full,drop=null){
    const id=entry.id
    const entries=[[meta(id),entry],[current,id],[progress(id),state]]
    if(full){
      const draft=reviewDrafts.get(model)
      entries.push([file(id),draft?{...model,reviewDraft:draft}:model])
    }
    return write(entries,drop?recordKeys(drop):[])
  }
  const recordKeys=id=>[meta(id),file(id),progress(id)]
  async function readDrawing(id){
    const [entry,data,state]=await read(recordKeys(id))
    if(!entry||entry.id!==id||!data)throw Error('找不到这张图纸，请重新打开图纸库')
    return {entry,data,state}
  }
  function validMarks(state,model){
    return typeof state?.done==='string'&&state.done.length===model.grid.length&&
      !/[^01]/.test(state.done)&&!model.grid.some((v,i)=>v<0&&state.done[i]==='1')
  }
  async function restore(id){
    const {entry,data,state}=await readDrawing(id)
    const model=await parseProject(data)
    if(validReview(data.reviewDraft,model))reviewDrafts.set(model,data.reviewDraft)
    return {entry,model,state:validMarks(state,model)?state:null}
  }
  // A parts list needs only the committed grid. Do not decode the photo,
  // activate a drawing, or attach its pending review to the editor.
  async function usage(id,withGrid=false){
    const {entry,data,state}=await readDrawing(id)
    const {name,brand,grid,cols,rows}=data
    const palette=projectPalette(data)
    check(typeof name==='string'&&Array.isArray(grid)&&dimension(cols)&&dimension(rows)&&grid.length===cols*rows)
    const hasMarks=validMarks(state,data)
    const counts=new Map()
    let total=0,done=0
    for(const [cell,i] of grid.entries()){
      if(i===-1)continue
      check(Number.isInteger(i)&&i>=0&&i<palette.length)
      if(!counts.has(i))counts.set(i,{amount:0,marked:0})
      const row=counts.get(i)
      row.amount++
      total++
      if(hasMarks&&state.done[cell]==='1'){row.marked++;done++}
    }
    if(!total)throw Error('图纸已清空，请重新选图')
    return {id,name,brand,palette,thumb:entry.thumb,counts,total,done,draft:!!entry.draft,
      cols,rows,grid:withGrid?Int16Array.from(grid):null,
      badMarks:!hasMarks&&!!(state||entry.done)}
  }
  async function start(){
    await connect()
    const [last]=await read([current])
    if(last)return restore(last)
    const [previous]=await read(['last'])
    const old=previous||(!temporary&&JSON.parse(localStorage.getItem('douhui.last')||'null'))
    if(!old)return {entry:fresh(),model:example(),state:null}
    const model=await parseProject(old)
    if(validReview(old.reviewDraft,model))reviewDrafts.set(model,old.reviewDraft)
    const done=readLegacyBeadGuide(model)
    return {entry:fresh(),model,state:done?{done,board:0,side:0,active:-1,mirrored:false,sort:'amount'}:null}
  }
  async function rename(id,name){
    const [entry,model]=await read([meta(id),file(id)])
    if(!entry||!model)throw Error('图纸已不存在')
    return write([[meta(id),{...entry,name}],[file(id),{...model,name}]])
  }
  return {list,restore,usage,fresh,start,summary,mark,save,rename,isTemporary:()=>!!temporary,
    star:entry=>write([[meta(entry.id),entry]]),
    remove:id=>write([],recordKeys(id))}
})()

// A rename shares the same guide session. Grid edits keep marks only on
// unchanged cells; undo can still recover the earlier revision's progress.
const guideStates=new WeakMap()
function linkGuide(prev,next){
  const session=guideStates.get(prev)
  if(!session)return
  if(prev.cols!==next.cols||prev.rows!==next.rows||prev.palette!==next.palette){
    if(session.state?.done.includes('1'))toast('尺寸或色卡已变，跟拼将重新开始。撤销可恢复原进度')
    return
  }
  if(prev.grid===next.grid||next.grid.every((id,i)=>prev.grid[i]===id)){
    guideStates.set(next,session)
  }else if(session.state){
    const done=next.grid.map((id,i)=>id>=0&&prev.grid[i]===id?session.state.done[i]:'0').join('')
    guideStates.set(next,{state:{...session.state,done}})
  }
}
function currentGuide(){return guideStates.get(doc)?.state||null}
function updateGuideEntry(){
  const state=currentGuide()
  const label=state?'继续拼':'拼豆助手'
  $('guide').querySelector('span').textContent=label
  $('toGuide').textContent=label
  $('guide').title=state?'继续拼'+(state.side?' · 第 '+(state.board+1)+' 板':'')+(doc.palette[state.active]?' · '+doc.palette[state.active].code:''):label
  $('guide').setAttribute('aria-label',$('guide').title)
}
function openCurrentGuide(){
  if(!doc.grid.some(i=>i>=0))return toast('请先绘制或生成图案')
  const model=doc
  const session=guideStates.get(model)||{state:null}
  guideStates.set(model,session)
  openBeadGuide(project(),{initial:session.state,onSave(state){
    if(model!==doc)return
    session.state=state;updateGuideEntry();queueSave(false)
  }})
}

let working,saveTimer,changeId=0,pendingSave=Promise.resolve(true),needsFile=false
function queueSave(full=true){
  changeId++
  needsFile=needsFile||full
  clearTimeout(saveTimer)
  saveStatus('保存中…')
  saveTimer=setTimeout(saveNow,full?220:90)
}
function saveNow(){
  const stamp=changeId
  clearTimeout(saveTimer);saveTimer=null
  const job=async()=>{
    try{
      const state=currentGuide()
      working=needsFile?shelf.summary(working,doc,state):shelf.mark(working,doc,state)
      working.used=Date.now()
      await shelf.save(working,doc,state,needsFile)
      if(stamp===changeId){needsFile=false;saveStatus(shelf.isTemporary()?'仅本次会话有效':'已保存到本地')}
      return true
    }catch{
      if(stamp===changeId){
        saveStatus('保存失败')
        const msg='保存失败，请先下载工程或带进度的手机助手'
        const guide=document.querySelector('[data-bead-guide]')?.shadowRoot?.querySelector('#toast')
        if(guide){guide.textContent=msg;guide.hidden=false}
        else toast(msg)
      }
      return false
    }
  }
  return pendingSave=job()
}
async function flushDrawing(){
  if(saveTimer)saveNow()
  if(!await pendingSave&&!await saveNow())throw Error('当前图纸保存失败，请检查本机空间并导出备份')
}
window.addEventListener('pagehide',()=>{if(saveTimer)saveNow()})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&saveTimer)saveNow()})

function activateDrawing({entry,model,state},stored=false){
  past.length=future.length=0
  working=entry
  guideStates.set(model,{state:state||null})
  applyDoc(model,!stored)
  if(stored)saveStatus(shelf.isTemporary()?'仅本次会话有效':'已保存到本地')
  tab(false);sidebar.classList.remove('open')
}
async function loadWorkspace(){
  document.body.inert=true
  // Resize observers and keyboard events can run while the saved image decodes.
  // Keep a valid, unsaved canvas until the library is ready.
  doc=example(true)
  saveStatus('正在打开图纸…')
  try{
    const saved=await shelf.start()
    activateDrawing(saved)
    if(shelf.isTemporary())toast('浏览器禁止本地存储，关闭前请导出工程和手机助手')
  }catch{
    // Do not overwrite any existing file on a failed read.
    activateDrawing({entry:shelf.fresh(),model:example(),state:null})
    toast('未能恢复上次图纸，可从图纸库或工程备份打开')
  }finally{document.body.inert=false}
}
let switchingDrawing=false
async function switchDrawing(load,removeId=null){
  if(switchingDrawing)throw Error('正在切换图纸')
  switchingDrawing=true
  document.body.inert=true
  try{
    await flushDrawing()
    const target=await load()
    const {model,state}=target
    const entry=shelf.summary(target.entry,model,state)
    entry.used=Date.now()
    await shelf.save(entry,model,state,true,removeId)
    activateDrawing({entry,model,state},true)
  }finally{
    switchingDrawing=false
    document.body.inert=false
  }
}
function startDrawing(model){
  return switchDrawing(()=>({entry:shelf.fresh(),model,state:null}))
}
