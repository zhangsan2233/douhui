const $ = id => document.getElementById(id)
const $$ = query => [...document.querySelectorAll(query)]
const paths = {
  crop:'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  down:'M6 9l6 6 6-6',
  cloud:'M6 17a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4.5 4.5 0 0 1-1 9M9 16l2 2 5-6',
  undo:'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo:'M15 5l6 6-6 6m5-6H10a6 6 0 0 0-6 6v2',
  upload:'M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  download:'M12 3v13m-5-5 5 5 5-5M3 16v3q0 2 2 2h14q2 0 2-2v-3',
  phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2',
  tiles:'M4 3h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M15 3h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1V4q0-1 1-1M4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1M14 14h7v7h-7z',
  bead:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 17l5-5 4 4 4-5 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',
  fit:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M8 9h8v6H8z',
  grid:'M3 3h18v18H3zM9 3v18m6 0V3M3 9h18m0 6H3',hash:'M5 8h16M3 16h16M10 3 7 21M17 3l-3 18',
  sliders:'M3 6h3m6 0h9M3 18h9m6 0h3M12 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  palette:'M12 2a10 10 0 0 0 0 20q3 0 2-3c-2-4 1-4 4-4 6 0 5-13-6-13M7 10h.1M9 6.5h.1M14 6.5h.1M17.5 10h.1M6.8 10h.5V9.5h-.5zM9 6.5h.5v.5H9zM14 6.5h.5V7H14zM17.5 10h.5v.5h-.5z',
  replace:'M3 7h17l-4-4m5 14H4l4 4',
  sparkle:'M10 4q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9M19 2v6m-3-3h6',
  mountain:'M2 19 10 5l5 9 3-5 5 10H2M19 5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  brush:'M10 13 19 3q3-1 2 2l-9 11M10 13c-6-1-4 6-8 7 7 2 13-2 8-7z',
  pixel:'M4 11h3V6h4V3h3v7h6v8h-4v3h-6v-3H4z',
  link:'M10 13a4.5 4.5 0 0 0 7 0l3-3a4.5 4.5 0 0 0-6-7l-2 2M14 11a4.5 4.5 0 0 0-7 0l-3 3a4.5 4.5 0 0 0 6 7l2-2',
  unlink:'M4 4l16 16M12 6l2-2a4.5 4.5 0 0 1 7 6l-2 2M12 18l-2 2a4.5 4.5 0 0 1-7-6l2-2',
  reset:'M3 4v6h6M3.5 10a9 9 0 1 1 1 7',
  move:'M4 3l16 9-7 1.5L10 21z',
  select:'M3 7V4q0-1 1-1h3m4 0h2m4 0h3q1 0 1 1v3m0 4v2m0 4v3q0 1-1 1h-3m-4 0h-2m-4 0H4q-1 0-1-1v-3m0-4v-2',
  pencil:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
  erase:'M3 14 14 3q1-1 2 0l5 5q1 1 0 2L10 21H8l-5-5q-1-1 0-2M8 9l8 7m-6 5h11',
  fill:'M3 12 12 3l9 9-9 9q-1 1-2 0l-7-7q-1-1 0-2M5 3l7 7M3 13h17M21 17q-3 5 0 5t0-5',
  pick:'m14 5 2 2 4-4q2-1 2 2l-4 4 2 2-2 2-6-6zM13 8l-9 9-1 4 4-1 9-9',
  hand:'M8 12V5a1.7 1.7 0 0 1 3.4 0v6V3.5a1.7 1.7 0 0 1 3.4 0V11 5a1.7 1.7 0 0 1 3.4 0v7-4a1.7 1.7 0 0 1 3.4 0v7q0 7-7 7h-2q-4 0-6-4l-4-6q-1-3 2-2l3.4 4z',
  save:'M3 3h14l4 4v14H3zM8 3v6h8V3M8 21v-7h8v7',
  folder:'M3 18V5h7l2 3h9v11H3zm0 1 3-8h15',
  table:'M3 3h18v18H3zM3 9h18M3 15h18M10 9v12',
  check:'M5 12l4 4 10-10',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3h.01'
}
function icon(name,size=17) {
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
}
const toolset = [
  ['move','移动图案','V'],['select','矩形选区','M'],null,
  ['pencil','画笔','B'],['erase','橡皮擦','E'],['fill','填充','F'],['pick','吸管','I'],null,
  ['hand','平移画布','H'],null
]
for (const item of toolset) {
  if(!item){$('tools').insertAdjacentHTML('beforeend','<i class="divider"></i>');continue}
  const [id,title,key]=item
  $('tools').insertAdjacentHTML('beforeend','<button title="'+title+' ('+key+')" data-tool="'+id+'" data-icon="'+id+'"></button>')
}
$('tools').insertAdjacentHTML('beforeend','<button id="current" title="当前画笔颜色"><span></span></button>')
$$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
$$('button[title]').forEach(el=>el.setAttribute('aria-label',el.title))
const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
let toastTimer
function toast(msg) {
  $('toast').textContent=msg
  $('toast').hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').hidden=true,2800)
}
function showMenu(anchor,items) {
  const box=$('menu')
  if(!box.hidden && box.anchor===anchor){box.hidden=true;return}
  box.anchor=anchor
  box.replaceChildren()
  for(const item of items) {
    if(!item){box.append(document.createElement('hr'));continue}
    const b=document.createElement('button')
    b.innerHTML=icon(item[0])+esc(item[1])
    b.onclick=()=>{box.hidden=true;item[2]()}
    box.append(b)
  }
  box.hidden=false
  const rect=anchor.getBoundingClientRect()
  box.style.left=clamp(rect.left,8,innerWidth-box.offsetWidth-8)+'px'
  box.style.top=rect.bottom+6+'px'
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#menu,#export,#fileMenu'))$('menu').hidden=true
})
function modal(title,body,ok,callback){
  const box=$('modal')
  box.innerHTML='<div class="row"><h3>'+esc(title)+'</h3><button class="plain" id="xmodal" title="关闭">'+icon('close')+'</button></div>'+body+
    (ok?'<div class="actions"><button id="cancel">取消</button><button id="confirm" class="primary">'+esc(ok)+'</button></div>':'')
  $('xmodal').onclick=()=>box.close()
  if(ok){
    $('cancel').onclick=()=>box.close()
    $('confirm').onclick=()=>{if(callback()!==false)box.close()}
  }
  if(!box.open)box.showModal()
}
function saveBlob(blob,name){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
