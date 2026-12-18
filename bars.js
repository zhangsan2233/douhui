'use strict'
// Legends with a short filled code badge and a separate right-aligned
// quantity. Find the swatches first, without relying on faint table rules.
function legendBars(image,zone,vocabulary,palette){
  const {data,width}=image,[l,t,r,b]=zone
  if(r-l<160||b-t<18||!palette.length)return []
  const bands=[]
  const median=a=>a.sort((v,w)=>v-w)[a.length>>1]
  const filled=(x,y)=>{
    const p=4*(y*width+x)
    return data[p+3]>160&&Math.min(data[p],data[p+1],data[p+2])<220
  }
  // Infer height on a side free of lettering. A neighbouring illustration
  // can contain runs of the same width, so demand a repeated column pitch.
  for(let y=t;y<b;y+=3){
    let start=l
    for(let x=l;x<=r;x++){
      if(x<r&&filled(x,y))continue
      const w=x-start,u=start
      start=x+1
      if(w<26||w>120||r-u<2*w)continue
      const a=u+Math.round(w*.14)
      let top=y,end=y+1
      while(top>t&&y-top<w&&filled(a,top-1))top--
      while(end<b&&end-y<w&&filled(a,end))end++
      const h=end-top
      if(h<.40*w||h>.74*w||h<15)continue
      let row=bands.find(q=>Math.abs(q.y-top)<3&&Math.abs(q.h-h)<4&&Math.abs(q.w-w)<.12*w)
      if(!row){
        if(bands.length>=180)return []
        row={y:top,h,w,cells:[]}
        bands.push(row)
      }
      if(!row.cells.some(c=>Math.abs(c.x-u)<.1*w))row.cells.push({x:u,w})
    }
  }
  const pixels=new Uint8ClampedArray(384*96*4)
  const read=legendMatcher({data:pixels,width:384},vocabulary)
  const colors=vocabulary.map(c=>c.hex.slice(1).match(/../g).map(h=>parseInt(h,16)))
  const results=[]
  function decode(x,y,w,h,pitch){
    const len=Math.round(pitch-w*.22),shift=Math.round(.17*h),n=h-2*shift
    if(x<l||x+len>r||len>384||n>96||y<t||y+h>b)return
    const rgb=[0,1,2].map(k=>{
      const c=[]
      for(let j=shift;j<h-shift;j++)c.push(data[4*((y+j)*width+x+Math.round(.15*w))+k])
      return median(c)
    })
    const proj=new Uint8Array(len),q=Math.round(1.18*w)
    let peak=0
    for(let j=0;j<n;j++)for(let k=0;k<len;k++){
      const p=4*((y+j+shift)*width+x+k),i=4*(j*384+k)
      const v=k<q?(Math.abs(data[p]-rgb[0])+Math.abs(data[p+1]-rgb[1])+Math.abs(data[p+2]-rgb[2]))/3:
        255-(data[p]+2*data[p+1]+data[p+2])/4
      pixels[i]=pixels[i+1]=pixels[i+2]=248-v
      pixels[i+3]=255
      if(k>=q){
        proj[k]=Math.max(proj[k],v)
        peak=Math.max(peak,v)
      }
    }
    if(peak<90||proj[q]>.3*peak||proj[len-1]>.3*peak)return
    const box=[Math.round(.10*w),0,Math.round(.90*w),n]
    let hit=read(box)
    if(hit.score<.63){
      // Suppress compression ringing around light strokes on dark badges.
      for(let j=0;j<n;j++)for(let k=box[0];k<box[2];k++){
        const i=4*(j*384+k)
        pixels.fill(Math.min(248,pixels[i]+20),i,i+3)
      }
      hit=read(box)
    }
    if(hit.id<0||hit.score<.63)return
    // Small, heavy print can confuse one letter or digit. Only correct
    // such a reading when the measured swatch has an unambiguous match.
    const code=vocabulary[hit.id].code
    const dist=i=>Math.hypot(...rgb.map((v,j)=>v-colors[i][j]))
    let id=hit.id
    if(dist(id)>20){
      const candidates=colors.map((_,i)=>i).filter(i=>dist(i)<17&&vocabulary[i].code.length===code.length&&
        [...code].filter((s,j)=>s!==vocabulary[i].code[j]).length===1).sort((a,b)=>dist(a)-dist(b))
      if(!candidates.length||candidates.length>1&&dist(candidates[1])-dist(candidates[0])<6||hit.score<.65)return
      id=candidates[0]
    }
    if(id>=palette.length)return
    const digits=[]
    let start=q
    for(let k=q;k<=len;k++){
      if(k<len&&proj[k]>.56*peak)continue
      if(k>start){
        if(k-start<2||k-start>.49*h||k===len)return
        const rect=[start,0,k,n]
        let guess=read(rect,true)
        if(guess.score<.69||guess.margin<.015){
          if(guess.score<.64)return
          // Require agreement on both the native and contrast-stretched
          // silhouettes before accepting a low-margin digit.
          for(let j=0;j<n;j++)for(let u=start;u<k;u++){
            const i=4*(j*384+u)
            pixels.fill(248-(248-pixels[i])*2.25,i,i+3)
          }
          const retry=read(rect,true)
          if(guess.char!==retry.char||retry.score<.68||retry.margin<.02)return
          guess=retry
        }
        // A hairline digit other than 1 has usually lost a side. A faint
        // waist on a tiny 8 can also leave an apparently hollow zero.
        if(k-start<4&&guess.char!=='1'||guess.char==='0'&&guess.score<.8)return
        digits.push(guess)
      }
      start=k+1
    }
    if(!digits.length||digits.some(g=>!/^\d$/.test(g.char)))return
    const count=digits.map(g=>g.char).join('')
    if(!/^[1-9]\d{0,4}$/.test(count)||+count>40000)return
    return {id,count:+count,rgb,box:[x,y,Math.min(r,Math.round(x+pitch-.1*w)),y+h]}
  }
  for(const {cells,y,h} of bands){
    if(cells.length<3)continue
    cells.sort((a,b)=>a.x-b.x)
    const w=median(cells.map(c=>c.w)),steps=[]
    for(let i=1;i<cells.length;i++){
      const d=cells[i].x-cells[i-1].x
      if(d>2.35*w&&d<3.5*w)steps.push(d)
    }
    if(steps.length<2)continue
    const pitch=median(steps)
    if(steps.filter(d=>Math.abs(d-pitch)<.08*w).length<2)continue
    const group=[]
    for(let i=0;i<cells.length;i++){
      const x=cells[i].x,next=cells[i+1]?.x
      const gap=Math.round((next-x)/pitch)
      const run=gap>1&&gap<=4&&Math.abs(next-x-gap*pitch)<.12*w?gap:1
      // A pure white swatch can only be inferred between detected columns.
      for(let k=0;k<run;k++){
        const item=decode(x+k*pitch,y,w,h,pitch)
        if(item)group.push(item)
      }
    }
    if(group.length>=Math.max(2,cells.length*.5))results.push(...group)
  }
  return results
}
