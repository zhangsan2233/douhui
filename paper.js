'use strict'

// All layout decisions are in whole cells. The only scale conversion is from
// cells to millimetres in the SVG, shared by preview, print and offline export.
const sheetSizes={A4:[210,297],A3:[297,420],Letter:[215.9,279.4]}
const sheetMM=n=>Math.round(n*10000)/10000
function sheetBounds({grid,cols,rows},trim){
  if(!trim)return {left:0,top:0,cols,rows}
  let left=cols,top=rows,right=-1,bottom=-1
  grid.forEach((id,i)=>{
    if(id<0)return
    const x=i%cols,y=Math.floor(i/cols)
    left=Math.min(x,left);top=Math.min(y,top)
    right=Math.max(x,right);bottom=Math.max(y,bottom)
  })
  if(right<0)throw Error('空白图纸无法拼版。')
  return {left,top,cols:right-left+1,rows:bottom-top+1}
}
function planPaper(drawings,settings){
  const {paper,orient,pitch,margin,gap,rotate,trim,copies}=settings
  const items=drawings.map((source,i)=>({source,...sheetBounds(source,trim),copies:copies[i]}))
  function arrange(landscape){
    const [a,b]=sheetSizes[paper]
    const width=landscape?b:a,height=landscape?a:b
    // Reserve 5 mm either side for cut marks, 13 mm above and 8 mm below
    // for the page locator, scale check and assembly instructions.
    const cols=Math.floor((width-2*margin-10+1e-7)/pitch)
    const rows=Math.floor((height-2*margin-21+1e-7)/pitch)
    const pages=packSheets(items,{cols,rows,gap,rotate})
    return {...settings,items,width,height,cols,rows,pages,landscape}
  }
  if(orient!=='auto')return arrange(orient==='landscape')
  let portrait
  try{portrait=arrange(false)}catch{return arrange(true)}
  try{
    const landscape=arrange(true)
    if(landscape.pages.length<portrait.pages.length)return landscape
  }catch{/* Portrait already fits within the page limit. */}
  return portrait
}

// Rotation is done on cell addresses so the printed codes always face up.
function sheetCell(item,piece,x,y){
  const u=piece.sx+x,v=piece.sy+y
  const col=item.left+(piece.rotated?v:u)
  const row=item.top+(piece.rotated?item.rows-1-u:v)
  return item.source.grid[row*item.source.cols+col]
}
function sheetTile(plan,p){
  const item=plan.items[p.index]
  const cols=p.rotated?item.rows:item.cols,rows=p.rotated?item.cols:item.rows
  if(p.w===cols&&p.h===rows)return null
  const i=1+p.sx/plan.cols,j=1+p.sy/plan.rows
  return '第 '+j+' / '+Math.ceil(rows/plan.rows)+' 行 · 第 '+i+' / '+Math.ceil(cols/plan.cols)+' 列'+
    '　横格 '+(p.sx+1)+'–'+(p.sx+p.w)+' · 纵格 '+(p.sy+1)+'–'+(p.sy+p.h)
}
function sheetPageInfo(plan,page){
  const p=page.pieces[0],tile=sheetTile(plan,p)
  const title=plan.items[p.index].source.name
  if(tile)return {tile,text:title+' · 第 '+(p.copy+1)+' 份'+(p.rotated?' · 顺时针 90°':'')}
  const counts=new Map()
  for(const piece of page.pieces)counts.set(piece.index,(counts.get(piece.index)||0)+1)
  const text=Array.from(counts,([i,n])=>plan.items[i].source.name+' × '+n).join('　')
  return {tile,text}
}
function sheetSVG(plan,pageIndex){
  const page=plan.pages[pageIndex],{width,height,pitch,margin,lines,codes}=plan
  const {text,tile}=sheetPageInfo(plan,page)
  const right=width-margin,bottom=height-margin
  const extentX=Math.max(...page.pieces.map(p=>p.x+p.w))
  const extentY=Math.max(...page.pieces.map(p=>p.y+p.h))
  const x0=sheetMM((width-(tile?plan.cols:extentX)*pitch)/2)
  const y0=sheetMM(2.5+(height-(tile?plan.rows:extentY)*pitch)/2)
  const number=pageIndex+1
  const end=(s,n)=>Array.from(s).length>n?Array.from(s).slice(0,n-1).join('')+'…':s
  const grey='#52586f',purple='#5648bf'
  const title=tile?'拼接图 · '+text:'豆绘 · 合并拼版'
  const label=tile||text
  const cell=10
  const svg=[`<svg xmlns="http://www.w3.org/2000/svg" class="sheetPage" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="Arial, Microsoft YaHei, sans-serif" fill="#232638" role="img" aria-label="拼版第 ${number} 页">
    <rect width="100%" height="100%" fill="white"/>
    <text x="${margin}" y="${margin+4}" font-size="4.2" font-weight="700">${esc(end(title,Math.floor((width-2*margin-38)/4.3)))}</text>
    <text x="${right}" y="${margin+4}" text-anchor="end" fill="${purple}" font-size="3.6" font-weight="700">${number} / ${plan.pages.length}</text>
    <text x="${margin}" y="${margin+9}" fill="${grey}" font-size="3">${esc(end(label,Math.floor((width-2*margin)/3.1)))}</text>`]
  for(const p of page.pieces){
    const item=plan.items[p.index],source=item.source
    const x=sheetMM(x0+p.x*pitch),y=sheetMM(y0+p.y*pitch)
    const w=sheetMM(p.w*pitch),h=sheetMM(p.h*pitch)
    const paths=new Map(),labels=[],palette=source.palette
    svg.push(`<g class="sheetPiece" data-grid="${p.w}x${p.h}" data-origin="${p.sx},${p.sy}" transform="translate(${x} ${y}) scale(${pitch/cell})">
      <title>${esc(source.name)} · ${esc(source.brand)} · ${p.copy+1}${p.rotated?' · 顺时针 90°':''}</title>`)
    for(let j=0;j<p.h;j++){
      for(let i=0;i<p.w;){
        const id=sheetCell(item,p,i,j)
        let run=1
        while(i+run<p.w&&sheetCell(item,p,i+run,j)===id)run++
        if(!paths.has(id))paths.set(id,[])
        paths.get(id).push(`M${i*cell} ${j*cell}h${run*cell}v10h-${run*cell}Z`)
        if(codes&&id>=0){
          const {code,hex}=palette[id]
          const light=hex.slice(1).match(/../g).map(k=>parseInt(k,16))
          const color=light[0]*.299+light[1]*.587+light[2]*.114>146?'#151524':'#fff'
          for(let k=0;k<run;k++){
            const cx=(i+k)*cell+5,cy=j*cell+5
            if(code.length<=3)labels.push(`<text x="${cx}" y="${cy+1.3}" fill="${color}">${esc(code)}</text>`)
            else{
              const split=Math.ceil(code.length/2)
              labels.push(`<text x="${cx}" y="${cy-1}" font-size="3.1" fill="${color}">${esc(code.slice(0,split))}<tspan x="${cx}" dy="4">${esc(code.slice(split))}</tspan></text>`)
            }
          }
        }
        i+=run
      }
    }
    for(const [id,path] of paths){
      if(id<0&&!lines)continue
      svg.push(`<path fill="${id<0?'#edf0f5':palette[id].hex}" d="${path.join('')}"/>`)
    }
    if(lines){
      const thin=[],bold=[]
      for(let i=1;i<p.w;i++)((i+p.sx)%5?thin:bold).push(`M${i*cell} 0v${p.h*cell}`)
      for(let i=1;i<p.h;i++)((i+p.sy)%5?thin:bold).push(`M0 ${i*cell}h${p.w*cell}`)
      for(const [d,stroke,alpha] of [[thin,.06,.48],[bold,.115,.74]]){
        if(d.length)svg.push(`<path stroke="#51556b" stroke-opacity="${alpha}" stroke-width="${stroke*cell/pitch}" d="${d.join('')}"/>`)
      }
    }
    if(codes)svg.push(`<g font-family="Arial, sans-serif" text-anchor="middle" font-weight="600" font-size="3.65">${labels.join('')}</g>`)
    svg.push('</g>')
    if(lines||tile)svg.push(`<rect class="sheetFrame" x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${grey}" stroke-width="0.15"/>`)
    if(tile){
      for(const dx of [0,1])for(const dy of [0,1]){
        const a=sheetMM(x+dx*w),b=sheetMM(y+dy*h),sx=dx?1:-1,sy=dy?1:-1
        svg.push(`<path stroke="#303040" stroke-width=".17" d="M${a+sx*.45} ${b}h${sx*2.6}M${a} ${b+sy*.45}v${sy*2.6}"/>`)
      }
    }
  }
  const rule=bottom-2
  svg.push(`<g stroke="#272b3b" stroke-width="0.2">
    <line class="sheetRuler" x1="${margin}" x2="${margin+50}" y1="${rule}" y2="${rule}"/>
    ${Array.from({length:11},(_,i)=>`<path d="M${margin+i*5} ${rule}v-${i%2?1:2}"/>`).join('')}
    </g><text x="${margin+53}" y="${rule+.6}" font-size="3">50 mm</text>
    <text x="${right}" y="${rule+.6}" text-anchor="end" font-size="3" fill="${grey}">${tile?'沿角标裁切对齐 · ':''}${plan.paper} · ${pitch} mm/格 · 100%</text></svg>`)
  return svg.join('')
}

// Leave a small rounding allowance in the page wrapper. The SVG itself is
// always the exact physical size of the paper, with no fit-to-box scaling.
function sheetPrintCSS(plan){
  const {width,height}=plan
  return `@page{size:${width}mm ${height}mm;margin:0}
  @media print{
    html,body{display:block!important;height:auto!important;margin:0!important;padding:0!important;overflow:visible!important;background:white!important}
    body>*:not(#sheetOutput),dialog::backdrop{display:none!important}
    #sheetOutput{display:block!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    #sheetOutput .sheetLeaf{position:relative;display:block;width:${width-1}mm;height:${height-1}mm;margin:0;box-shadow:none;break-inside:avoid;overflow:visible}
    #sheetOutput .sheetLeaf:not(:last-child){break-after:page}
    #sheetOutput svg.sheetPage{display:block;position:absolute;top:0;left:0;width:${width}mm;height:${height}mm;max-width:none;max-height:none}
  }`
}
function sheetPagesHTML(plan){
  return plan.pages.map((_,i)=>'<div class="sheetLeaf">'+sheetSVG(plan,i)+'</div>').join('')
}
function sheetOfflineHTML(plan){
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>豆绘 · 实际尺寸拼版</title>
<style>
body{margin:0;background:#e9ebf2;color:#242535;font:14px/1.65 "Microsoft YaHei",sans-serif}
header{padding:14px 20px;background:white;text-align:center}
button{cursor:pointer;border:0;padding:10px 18px;margin:4px 10px;border-radius:8px;background:#6855e6;color:white;font:inherit}
@media screen{.sheetLeaf{width:94%;max-width:${plan.width}mm;margin:20px auto;background:white;box-shadow:0 4px 18px #37345a22}.sheetPage{width:100%;height:auto;display:block}}
${sheetPrintCSS(plan)}</style></head><body>
<header><strong>豆绘 · 拼版打印</strong>　${plan.paper} ${plan.landscape?'横向':'纵向'} · ${plan.pages.length} 页 · ${plan.pitch} mm/格
<button onclick="window.print()">打印 / 存为 PDF</button><br>
选择相同纸型和方向，缩放 100%，边距选无，关闭页眉页脚。先试印第 1 页，核对下方标尺为 50 mm。
</header><main id="sheetOutput">${sheetPagesHTML(plan)}</main></body></html>`
}
