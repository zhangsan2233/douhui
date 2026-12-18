'use strict'
const sidebar=document.querySelector('aside')
function swatch(id){
  const color=doc.palette[id],b=document.createElement('button')
  b.className='swatch';b.dataset.id=id
  b.title=color.code+'  '+color.hex
  b.innerHTML='<b style="background:'+color.hex+'"></b>'+esc(color.code)
  return b
}
function chooseColor(title,callback,selected=ink){
  modal(title,'<div class="row info"><b class="chip"></b><strong></strong><span class="muted"></span><div class="flex"></div>'+esc(doc.brand)+'</div><input type="text" id="filter" placeholder="搜索色号或 HEX 值"><div class="choiceGrid"></div><small>色值仅供屏幕参考，请以实物色卡为准。</small>')
  const grid=$('modal').querySelector('.choiceGrid')
  function describe(c){
    const info=$('modal').querySelector('.info')
    info.children[0].style.background=c.hex
    info.children[1].textContent=c.code
    info.children[2].textContent=c.hex
  }
  describe(doc.palette[selected])
  doc.palette.forEach((c,i)=>{
    const btn=swatch(i)
    btn.classList.toggle('active',i===selected)
    btn.onmouseenter=()=>describe(c)
    btn.onclick=()=>{$('modal').close();callback(i)}
    grid.append(btn)
  })
  $('filter').oninput=()=>{
    for(const b of grid.children)b.hidden=!b.title.toLowerCase().includes($('filter').value.toLowerCase().trim())
  }
  $('filter').focus()
}
$('moreColors').onclick=$('current').onclick=()=>chooseColor('选择画笔颜色',selectInk)
function replaceColor(id,area=false){
  hoverColor=null;draw()
  const n=countColors(area).find(c=>c[0]===id)?.[1]
  if(!n){toast('选区内没有这个色号');return}
  const code=doc.palette[id].code
  chooseColor((area?'选区':'全图')+'换色 · '+code+'（'+n+' 颗）',target=>{
    if(target===id)return
    editGrid(doc.grid.map((c,i)=>c===id&&(!area||inArea(i))?target:c))
    toast((area?'选区':'全图')+'已将 '+n+' 颗 '+code+' 换为 '+doc.palette[target].code)
  },id)
}
$('recolor').onclick=()=>{
  const counts=countColors(true)
  if(!counts.length){toast('选区为空，可使用画笔或填充');return}
  if(counts.length===1)return replaceColor(counts[0][0],true)
  modal('选区换色','<p>先选择需要替换的色号，仅影响选区内的豆子。</p><div class="choiceGrid"></div>')
  for(const [id,n] of counts){
    const b=swatch(id)
    b.title+=' · '+n+' 颗'
    b.onclick=()=>replaceColor(id,true)
    $('modal').querySelector('.choiceGrid').append(b)
  }
}
function updateManager(counts=countColors()){
  const book=stockBook(doc,counts)
  if($('manager').hidden)return updateStockNotice(book)
  const box=$('manager')
  box.innerHTML='<div class="row"><strong>用色清单 · '+counts.length+' 色</strong><div class="flex"></div><button class="text" id="csv">下载清单</button></div><p>悬停高亮对应的格子，点击色块取色。“替换”会修改全图，局部修改请使用矩形选区。</p><input type="text" id="findColor" placeholder="查找已用色号">'
  $('csv').onclick=()=>download('csv')
  const stock=document.createElement('button')
  stock.id='stock';stock.type='button';stock.className='primary'
  stock.innerHTML=icon('bead',16)+'库存与补豆'
  stock.onclick=()=>openStock()
  box.firstElementChild.insertAdjacentHTML('afterend','<div class="stockEntries"><button id="managerBatch">'+icon('table',16)+'多图备豆</button></div><div id="stockNotice" hidden></div>')
  $('managerBatch').before(stock)
  $('managerBatch').onclick=()=>openLibrary(true)
  updateStockNotice(book)
  $('findColor').oninput=e=>{
    for(const row of box.querySelectorAll('.colorItem'))row.hidden=!row.dataset.search.includes(e.target.value.toLowerCase().trim())
  }
  counts.forEach(([id,n])=>{
    const row=document.createElement('div'),c=doc.palette[id]
    row.className='row colorItem'
    row.dataset.search=(c.code+' '+c.hex).toLowerCase()
    row.innerHTML='<b class="chip" style="background:'+c.hex+'"></b><div class="flex"><strong>'+esc(c.code)+'</strong><small>'+c.hex+'</small></div><span>'+n+' 颗</span><button>替换</button>'
    row.onmouseenter=()=>{hoverColor=id;draw()}
    row.onmouseleave=()=>{hoverColor=null;draw()}
    row.onclick=()=>{hoverColor=null;selectInk(id);sidebar.classList.remove('open')}
    row.querySelector('button').onclick=e=>{e.stopPropagation();replaceColor(id)}
    box.append(row)
  })
}
function tab(manager){
  $('settingsTab').classList.toggle('active',!manager)
  $('colorsTab').classList.toggle('active',manager)
  $('settings').hidden=$('generateBar').hidden=manager
  $('manager').hidden=!manager
  hoverColor=null;updateManager();draw()
}
$('settingsTab').onclick=()=>tab(false)
$('colorsTab').onclick=()=>tab(true)
$('toWork').onclick=()=>sidebar.classList.remove('open')
$('toSettings').onclick=()=>{sidebar.classList.add('open');tab(false)}
$('toManager').onclick=()=>{sidebar.classList.add('open');tab(true)}
function safePalette(data){
  if(!Array.isArray(data)||!data.length||data.length>500)throw Error('色卡需含 1 至 500 色')
  const names=new Set()
  return data.map(item=>{
    const code=String(item.code||'').trim(),hex=String(item.hex||'').trim().toUpperCase()
    if(!/^[a-z0-9][a-z0-9_-]{0,5}$/i.test(code)||!/^#[A-F0-9]{6}$/.test(hex)||names.has(code.toLowerCase()))throw Error('请检查色号是否重复、色值是否为 #RRGGBB')
    names.add(code.toLowerCase())
    return {code,hex}
  })
}
$('custom').onclick=()=>modal('导入其他品牌色卡','<p>选择 CSV 或 JSON 文件。色号支持 1–6 位字母、数字、短横线及下划线，以字母或数字开头。第一列为色号，第二列为十六进制色值。</p><pre class="info">code,hex\nA01,#FFFFFF\nA02,#FF9933</pre><p>JSON 请使用由 code、hex 对象组成的数组。色卡会随当前工程一起保存。</p>','选择文件',()=>$('openPalette').click())
async function importCard(file){
  const text=(await file.text()).trim()
  const data=text.startsWith('[')?JSON.parse(text):text.split(/\r?\n/).filter(l=>l.trim()&&!/^code[,\t]/i.test(l)).map(l=>{
    const [code,hex]=l.replaceAll('"','').split(/[,\t]/)
    return {code,hex}
  })
  const colors=safePalette(data)
  let brand=file.name.replace(/\.[^.]+$/,'').slice(0,30)||'自定义色卡'
  while(cards.has(brand)||brand.startsWith('MARD '))brand='自定义 · '+brand
  cards.set(brand,colors)
  useCard(brand)
}
async function decode(url,file){
  const pic=new Image()
  pic.src=url
  await pic.decode()
  const canvas=document.createElement('canvas'),factor=Math.min(1,2048/Math.max(pic.naturalWidth,pic.naturalHeight))
  canvas.width=Math.max(1,Math.round(pic.naturalWidth*factor))
  canvas.height=Math.max(1,Math.round(pic.naturalHeight*factor))
  canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height)
  return decodeSource(canvas,file)
}
$('crop').onclick=()=>{
  const {width:w,height:h}=doc.source
  const {canvas}=readSource(doc.source)
  const fields=['left','top','right','bottom']
  const labels=['左侧','顶部','右侧','底部']
  const inputs=fields.map((key,i)=>'<label>'+labels[i]+'<input type="number" id="crop-'+key+'" min="0" value="0"></label>').join('')
  let rect=[0,0,w,h],drag=null
  function apply(){
    const [l,t,r,b]=rect
    if(!l&&!t&&r===w&&b===h)return
    const cut=document.createElement('canvas')
    cut.width=r-l;cut.height=b-t
    cut.getContext('2d').drawImage(canvas,-l,-t)
    const source=decodeSource(cut,doc.source.file)
    const k=Math.max(doc.cols,doc.rows)/Math.max(source.width,source.height)
    const cols=Math.max(1,Math.round(k*source.width)),rows=Math.max(1,Math.round(k*source.height))
    commit(recalc({...doc,cols,rows,source,edits:[],codeMatches:undefined,quantityTargets:undefined}))
    if(doc.options.mode==='grid'){locked=false;refresh()}
    toast('已裁剪，可撤销恢复原图')
  }
  const warning=doc.edits.length?'裁剪后会根据原图重绘并清除手动修改，可撤销。':''
  modal('裁剪原图','<p>拖动框选保留区域，或输入四边要裁掉的像素数。'+warning+'</p><canvas id="cropImage"></canvas><div class="row"><strong id="cropSize"></strong><div class="flex"></div><button class="text" id="cropReset">恢复全图</button></div><div class="bounds">'+inputs+'</div>','应用裁剪',apply)
  const c=$('cropImage'),ctx=c.getContext('2d')
  const scale=Math.min(460/w,innerHeight*.43/h,(innerWidth*.94-52)/w)
  c.width=Math.max(1,Math.round(w*scale*2));c.height=Math.max(1,Math.round(h*scale*2))
  c.style.width=c.width/2+'px'
  function render(){
    const [l,t,r,b]=rect
    const sx=c.width/w,sy=c.height/h
    ctx.clearRect(0,0,c.width,c.height)
    ctx.imageSmoothingEnabled=sx<1
    ctx.drawImage(canvas,0,0,c.width,c.height)
    ctx.fillStyle='#15142c99'
    ctx.beginPath();ctx.rect(0,0,c.width,c.height);ctx.rect(l*sx,t*sy,(r-l)*sx,(b-t)*sy);ctx.fill('evenodd')
    ctx.lineWidth=4;ctx.strokeStyle='#6855e6';ctx.strokeRect(l*sx,t*sy,(r-l)*sx,(b-t)*sy)
    $('cropSize').textContent=(r-l)+' × '+(b-t)+' px'
    const values=[l,t,w-r,h-b]
    fields.forEach((key,i)=>{
      const el=$('crop-'+key)
      el.value=values[i];el.max=(i%2?h:w)-values[(i+2)%4]-1
    })
  }
  fields.forEach((key,i)=>{
    const el=$('crop-'+key)
    el.onchange=()=>{
      const n=clamp(Math.round(Number(el.value)),0,+el.max)
      rect[i]=i<2?n:(i===2?w:h)-n
      render()
    }
  })
  const at=e=>[clamp(Math.round(e.offsetX*w/c.clientWidth),0,w),clamp(Math.round(e.offsetY*h/c.clientHeight),0,h)]
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=at(e)}
  c.onpointermove=e=>{
    if(!drag)return
    const [x,y]=at(e),[u,v]=drag
    if(x===u||y===v)return
    rect=[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]
    render()
  }
  c.onlostpointercapture=()=>{drag=null}
  $('cropReset').onclick=()=>{rect=[0,0,w,h];render()}
  render()
}
async function importPicture(file){
  const url=URL.createObjectURL(file)
  try{
    const source=await decode(url,file.name)
    const k=52/Math.max(source.width,source.height)
    const w=Math.max(1,Math.round(k*source.width)),h=Math.max(1,Math.round(k*source.height))
    await startDrawing(newDoc(source,w,h,file.name.replace(/\.[^.]+$/,'').slice(0,60)||'新作品',doc.brand))
    tab(false);sidebar.classList.remove('open')
    toast('已生成 '+w+' × '+h+' 格。截图可在设置里点「自动对格」')
  }finally{URL.revokeObjectURL(url)}
}
function check(bool){if(!bool)throw Error('工程格式错误或版本不兼容')}
const dimension=n=>Number.isInteger(n)&&n>0&&n<=200
function projectPalette(data){
  const {brand}=data
  check(typeof brand==='string'&&brand.length<=90)
  const palette=safePalette(data.palette)
  if(['MARD 291','MARD 221'].includes(brand))check(JSON.stringify(cards.get(brand))===JSON.stringify(palette))
  return palette
}
async function parseProject(data){
  const {name,cols,rows,source,options:o,brand,edits,grid,codeMatches,quantityTargets}=data
  check(dimension(cols)&&dimension(rows)&&typeof name==='string'&&name.length<=80)
  check(/^data:image\/png;base64,/.test(source.url)&&typeof source.file==='string')
  const palette=projectPalette(data)
  check(['auto','photo','pixel','art','grid'].includes(o.mode)&&Number.isInteger(o.limit)&&o.limit>=1&&o.limit<=palette.length)
  check(o.blankHex===undefined||o.blankHex===''||typeof o.blankHex==='string'&&/^#[0-9A-F]{6}$/.test(o.blankHex))
  check([o.contrast,o.brightness].every(n=>Number.isInteger(n)&&Math.abs(n)<=50)&&typeof o.removeBg==='boolean'&&[0,35].includes(o.cleanup))
  check(Array.isArray(grid)&&grid.length===cols*rows&&grid.every(i=>Number.isInteger(i)&&i>=-1&&i<palette.length))
  if(quantityTargets!==undefined){
    check(Array.isArray(quantityTargets)&&quantityTargets.length<=palette.length+1)
    const seen=new Set()
    for(const pair of quantityTargets){
      check(Array.isArray(pair)&&pair.length===2)
      const [id,n]=pair
      check(Number.isInteger(id)&&id>=-1&&id<palette.length&&!seen.has(id)&&Number.isInteger(n)&&n>=0&&n<=40000)
      seen.add(id)
    }
  }
  if(codeMatches!==undefined){
    check(Array.isArray(codeMatches)&&codeMatches.length<=grid.length)
    let last=-1
    for(const pair of codeMatches){
      check(Array.isArray(pair)&&pair.length===2)
      const [i,id]=pair
      check(Number.isInteger(i)&&i>last&&i<grid.length&&Number.isInteger(id)&&id>=0&&id<palette.length)
      last=i
    }
  }
  check(Array.isArray(edits))
  for(const layer of edits){
    check(dimension(layer.cols)&&dimension(layer.rows))
    for(const [i,hex] of Object.entries(layer.cells))check(/^\d+$/.test(i)&&+i<layer.cols*layer.rows&&(hex===''||/^#[0-9A-F]{6}$/.test(hex)))
  }
  return {name,cols,rows,source:await decode(source.url,source.file),options:o,brand,palette,edits,grid,codeMatches,quantityTargets}
}
async function importFile(file,kind){
  if(!file)return
  try{
    if(kind==='openPalette')await importCard(file)
    else if(kind==='openProject'||/\.(json|douhui)$/i.test(file.name)){
      const model=await parseProject(JSON.parse(await file.text()))
      await startDrawing(model);sidebar.classList.remove('open');toast('工程已打开')
    }else await importPicture(file)
  }catch(e){toast(e instanceof SyntaxError?'无法识别文件格式':e.message||'无法打开文件')}
}
for(const id of ['openImage','openProject','openPalette','openLibraryFile']){
  $(id).onchange=e=>{importFile(e.target.files[0],id);e.target.value=''}
}
$('upload').title='导入图片';$('guide').title='拼豆助手'
$('upload').onclick=$('replacePic').onclick=()=>$('openImage').click()
window.ondragover=e=>{e.preventDefault();$('drop').hidden=false}
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
window.ondrop=e=>{
  e.preventDefault();$('drop').hidden=true
  if(!$('modal').open&&!document.querySelector('[data-bead-guide]'))importFile(e.dataTransfer.files[0])
}
window.onpaste=e=>{
  if($('modal').open||document.querySelector('[data-bead-guide]')||e.target instanceof HTMLInputElement)return
  const file=e.clipboardData.files[0]
  if(file)importFile(file)
  else if(clipboard)pasteArea()
}
function rename(){
  modal('重命名作品','<input type="text" maxlength="60" id="newName" aria-label="作品名称">','确定',()=>{
    const name=$('newName').value.trim()
    if(!name)return false
    if(name!==doc.name)commit({...doc,name})
  })
  $('newName').value=doc.name;$('newName').select()
  $('newName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('confirm').click()}
}
function saveProject(){
  saveBlob(new Blob([JSON.stringify(doc)],{type:'application/json'}),doc.name+'.douhui.json')
}
function help(){
  modal('豆绘 2.4 · 快速上手','<p><strong>现成图纸</strong>　导入、拖入或粘贴截图后，点「图纸设置 → 已有图纸 · 自动对格」。先选对色卡，核对边缘和格数。默认在本机识别格内文字色号，字迹清晰时可修正近色。每格不足 12 像素或字迹不清时沿用底色。</p><p><strong>文字与底色</strong>　点「下个分歧」对照原图。小字形近且底色匹配更可靠时，保留底色并列出文字候选，核实后可点「用文字」。关闭「文字＋底色」可对比结果，保留手改。</p><p><strong>用量表校验</strong>　将表格留在网格框外，默认自动识别。点「核对用量」或「预览修正」，对照原图修改目标。只有超额与短缺能对应、格子也有图像依据时才建议改色。勾选后点「采用选中修正」，可撤销。</p><p><strong>按色号复核</strong>　选色号，查看当前颗数与目标差值。点小图定位，按左右键切格。需要一次修改多格时，点「多选改色」，选格、预览再确认。Ctrl+Z 可整批撤销。</p><p><strong>保护修改</strong>　「返回对格」可调整网格。暂存后点「继续复核」找回草稿。草稿随每份图纸在本机保存，换色卡前请先应用图纸。</p><p><strong>自己制图</strong>　选择生成模式，修改尺寸或颜色上限。关闭链条可分别调宽高，每边最多 200 格。按 M 框选后点「选区换色」，右键色块可全图替换。</p><p><strong>备豆</strong>　在「颜色管理 → 库存与补豆」里填现有总数，补货点「入库」追加。点「本图缺口」查缺豆，点「低库存」看已登记且不超过预警线的颜色。手动确认出库才会扣豆。换设备前单独导出库存 CSV。</p><p><strong>多图合计</strong>　在「图纸库 → 合并备豆」勾选图纸，点「合并统计」调整份数。勾选「只算未拼」时，每张图的进度只从首份扣除。可复制补豆单或导出 CSV。</p><p><strong>拼版打印</strong>　打开「图纸库 → 拼版打印」，勾选图纸，点「自动拼版」。按实测板钉间距设置豆距，选对应纸张、100% 缩放和无边距。先试印一页，量底部标尺是否为 50 毫米。跨页图案沿角标裁切，用行列号对齐。</p><p><strong>跟拼定位</strong>　按 L 找下一个未拼格，M 标记并前进，左右方向键切换未完成色。点行列可回到定位格。开启「防误触」后可点格查看位置，解锁后才能改进度。Ctrl+Z 撤销，Ctrl+Shift+Z 重做。</p><p><strong>继续拼</strong>　图纸库会保留板号、镜像、色号、视野和定位格。换设备请下载带完成标记的离线助手。</p><p>B 画笔 · E 橡皮 · F 填充 · I 吸管 · V 移动 · H 平移。0 适应画布。移动图案超出画布的部分会被裁掉。按 Ctrl+Z 撤销。</p><p>图纸库按最近使用排列。导入和新建都会另存一份。切换图纸后撤销记录重置。清理浏览器数据前请用 Ctrl+S 备份工程，另存带进度的手机助手。MARD 采用 HansBug / pindou-color-data 社区参考色，请核对实物。转换在本机完成。</p>')
}
$('fileMenu').onclick=()=>showMenu($('fileMenu'),[
  ['folder','图纸库 · 最近使用',openLibrary],['pencil','重命名作品',rename],['plus','新建空白画布',()=>createDrawing(true)],
  ['folder','打开工程',()=>$('openProject').click()],['save','保存工程到文件',saveProject],
  null,['image','加载示例图',()=>createDrawing(false)],['help','使用说明与快捷键',help]
])
function project(){
  const {name,cols,rows,brand,palette,grid}=doc
  return {name,cols,rows,brand,palette,grid}
}
async function download(type){
  try{
    if(type==='guide')downloadBeadGuide(project(),currentGuide())
    else await exportPattern(project(),type)
  }catch(e){toast('导出失败，'+e.message)}
}
$('export').onclick=()=>showMenu($('export'),[
 ['grid','高清图纸 · PNG',()=>download('pattern')],
 ['image','透明像素画 · PNG',()=>download('art')],
 ['table','用豆清单 · CSV',()=>download('csv')],null,
 ['phone','手机助手 · 离线 HTML',()=>download('guide')],
 ['save','可编辑工程 · JSON',saveProject],null,
 ['tiles','拼版与实际尺寸打印',()=>openLibrary('sheets')]
])
$('guide').onclick=$('toGuide').onclick=openCurrentGuide
function keyboard(e){
  if(e.key==='Enter'&&e.target.matches('input[type=number]')){e.target.blur();return}
  if(!doc||$('modal').open||document.querySelector('[data-bead-guide]')||e.target.matches('input,select,textarea')||e.isComposing)return
  const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
  if(gesture)return
  if(ctrl){
    if(!['z','y','s','c','v','d','a'].includes(key))return
    if(key==='v'&&!clipboard)return
    e.preventDefault()
    if(key==='s')saveProject()
    if(key==='z'||key==='y')historyStep(key==='z'&&!e.shiftKey)
    if(key==='c')copyArea()
    if(key==='v')pasteArea()
    if(key==='d')clearSelection()
    if(key==='a'){selection={l:0,t:0,r:doc.cols-1,b:doc.rows-1};setTool('select')}
    return
  }
  if(key==='escape'){$('menu').hidden=true;clearSelection()}
  if(key==='delete'||key==='backspace')$('clearArea').click()
  if(key==='0')$('fit').click()
  if(key==='g')$('grid').click()
  if(key===' '){e.preventDefault();spaceDown=true;updateTools()}
  const entry=toolset.find(i=>i&&i[2].toLowerCase()===key)
  if(entry)setTool(entry[0])
}
window.addEventListener('keydown',keyboard)
window.addEventListener('keyup',e=>{if(e.key===' '){spaceDown=false;updateTools()}})
window.addEventListener('blur',()=>{spaceDown=false;updateTools()})
loadWorkspace()
