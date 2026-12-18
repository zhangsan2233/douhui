'use strict'

// Integer grid units throughout. A piece's source offset (sx, sy) is measured
// after the optional clockwise quarter-turn, before the image is split.
function packSheets(items,opts){
  const maxPages=200,maxCopies=3000
  const {cols,rows,gap,rotate}=opts||{}
  const positive=n=>Number.isSafeInteger(n)&&n>0
  const pageError=()=>Error('拼版超过 200 页，请分批打印或换用更大的纸张。')
  if(!positive(cols)||!positive(rows))throw Error('请检查纸张和边距，打印区域至少要能容纳一格。')
  if(!Number.isSafeInteger(gap)||gap<0)throw Error('图案间距需为非负整数格。')
  if(typeof rotate!=='boolean')throw Error('请检查旋转设置。')
  if(!Array.isArray(items)||!items.length)throw Error('请先选择要拼版的图纸。')

  // Give each rectangle a trailing gap, including at the virtual paper edges.
  // This keeps the full printable width available to a single large drawing.
  const right=cols+gap,bottom=rows+gap
  if(!Number.isSafeInteger(right*bottom*maxPages))throw Error('打印区域或间距过大。')
  const whole=[],tiles=[]
  const tileCount=(w,h)=>Math.ceil(w/cols)*Math.ceil(h/rows)
  let count=0,area=0
  for(let index=0;index<items.length;index++){
    const {cols:w,rows:h,copies}=items[index]||{}
    if(!positive(w)||!positive(h))throw Error('第 '+(index+1)+' 张图纸的格数有误。')
    if(!positive(copies))throw Error('第 '+(index+1)+' 张图纸的份数需为正整数。')
    count+=copies
    if(count>maxCopies)throw Error('图案总数不能超过 3000 份，请分批拼版。')
    const rotated=rotate&&tileCount(h,w)<tileCount(w,h)
    const width=rotated?h:w,height=rotated?w:h
    if(width<=cols&&height<=rows){
      area+=(w+gap)*(h+gap)*copies
      for(let copy=0;copy<copies;copy++)whole.push({index,copy,w,h})
      continue
    }
    // A tiled copy occupies consecutive pages, left to right then top to
    // bottom. Every seam falls between two complete rows or columns.
    if(tiles.length+tileCount(width,height)*copies>maxPages)throw pageError()
    for(let copy=0;copy<copies;copy++){
      for(let sy=0;sy<height;sy+=rows){
        for(let sx=0;sx<width;sx+=cols){
          tiles.push({pieces:[{index,copy,x:0,y:0,sx,sy,rotated,
            w:Math.min(cols,width-sx),h:Math.min(rows,height-sy)}]})
        }
      }
    }
  }
  if(!whole.length)return tiles
  const minimum=Math.ceil(area/(right*bottom))
  if(minimum+tiles.length>maxPages)throw pageError()

  // Maximal free rectangles can overlap, so a placement must split every
  // intersecting rectangle. Drop fragments already covered by a larger one.
  function subtract(free,p){
    const keep=[],cuts=[]
    for(const r of free){
      if(p.x>=r.right||p.y>=r.bottom||p.right<=r.x||p.bottom<=r.y){
        keep.push(r)
        continue
      }
      if(p.x-r.x>gap)cuts.push({...r,right:p.x})
      if(p.y-r.y>gap)cuts.push({...r,bottom:p.y})
      if(r.right-p.right>gap)cuts.push({...r,x:p.right})
      if(r.bottom-p.bottom>gap)cuts.push({...r,y:p.bottom})
    }
    while(cuts.length){
      const c=cuts.pop()
      const covers=r=>r.x<=c.x&&r.y<=c.y&&r.right>=c.right&&r.bottom>=c.bottom
      if(!keep.some(covers)&&!cuts.some(covers))keep.push(c)
    }
    return keep
  }
  function fit(free,item,allowTurn,topFirst){
    let best=null
    const turns=allowTurn&&item.w!==item.h?2:1
    for(let turn=0;turn<turns;turn++){
      const w=turn?item.h:item.w,h=turn?item.w:item.h
      for(const r of free){
        const right=r.x+w+gap,bottom=r.y+h+gap
        const dx=r.right-right,dy=r.bottom-bottom
        if(dx<0||dy<0)continue
        const a=topFirst?bottom:Math.min(dx,dy)
        const b=topFirst?r.x:Math.max(dx,dy)
        // On a tie, fill to a page edge instead of leaving a narrow strip.
        const edges=Number(right===cols+gap)+Number(bottom===rows+gap)
        if(!best||a<best.a||a===best.a&&(b<best.b||b===best.b&&edges>best.edges)){
          best={a,b,edges,x:r.x,y:r.y,right,bottom,w,h,rotated:!!turn}
        }
      }
    }
    return best
  }
  // For equal page counts prefer fewer rotations, then a tighter combined
  // drawing. This leaves a bigger usable rectangle of blank paper for cutting.
  let best=null,turns=Infinity,footprint=Infinity
  function pack(allowTurn,topFirst){
    const pages=[]
    let turned=0
    for(const item of whole){
      let target,place
      for(const page of pages){
        place=fit(page.free,item,allowTurn,topFirst)
        if(place){target=page;break}
      }
      if(!place){
        if(pages.length>=(best?.length??maxPages-tiles.length))return
        target={pieces:[],free:[{x:0,y:0,right,bottom}]}
        place=fit(target.free,item,allowTurn,topFirst)
        if(!place)return
        pages.push(target)
      }
      target.free=subtract(target.free,place)
      const {x,y,w,h,rotated}=place
      if(rotated)turned++
      target.pieces.push({index:item.index,copy:item.copy,x,y,w,h,rotated,sx:0,sy:0})
    }
    let bounds=0
    for(const page of pages){
      let w=0,h=0
      for(const p of page.pieces){w=Math.max(w,p.x+p.w);h=Math.max(h,p.y+p.h)}
      bounds+=w*h
    }
    if(!best||pages.length<best.length||turned<turns||turned===turns&&bounds<footprint){
      best=pages.map(({pieces})=>({pieces}))
      turns=turned
      footprint=bounds
    }
  }
  const byArea=(a,b)=>b.w*b.h-a.w*a.h
  const byEdge=(a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||byArea(a,b)
  for(const topFirst of [false,true]){
    whole.sort(topFirst?byEdge:byArea)
    pack(false,topFirst)
    if(rotate&&!(best?.length===minimum&&turns===0))pack(true,topFirst)
  }
  if(!best)throw pageError()
  return best.concat(tiles)
}
