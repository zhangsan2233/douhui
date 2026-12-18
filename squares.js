'use strict'
// White paper, independent square swatches, a centred number underneath.
// Require a row of similar sizes and a number under each accepted label.
function legendSquares(image,zone,vocabulary,palette){
  const {data,width}=image,[l,t,r,b]=zone,w=r-l
  if(w<70||b-t<28)return []
  const work=new Uint8Array(w*(b-t)),queue=new Int32Array(work.length),tiles=[]
  for(let i=0;i<work.length;i++){
    const p=((Math.floor(i/w)+t)*width+l+i%w)*4
    if(data[p+3]>128&&Math.min(data[p],data[p+1],data[p+2])<226)work[i]=1
  }
  for(let i=0;i<work.length;i++){
    if(!work[i])continue
    queue[0]=i;work[i]=0
    let lo=i%w,hi=lo,y0=Math.floor(i/w),y1=y0,n=1
    for(let j=0;j<n;j++){
      const k=queue[j],x=k%w,y=Math.floor(k/w)
      lo=Math.min(lo,x);hi=Math.max(hi,x);y1=Math.max(y1,y)
      for(const a of [k-w,k+w,k-1,k+1])if(work[a]&&Math.abs(a%w-x)<=1){work[a]=0;queue[n++]=a}
    }
    const side=hi-lo+1
    if(side>=20&&side<=140&&Math.abs(y1-y0+1-side)<=side*.13&&n>side*2&&y1+side*.36<b-t)
      tiles.push({x:lo+l,y:y0+t,w:side})
  }
  if(tiles.length<4||tiles.length>650)return []
  const bands=[]
  for(const tile of tiles){
    let row=bands.at(-1)
    if(!row||tile.y-row.y>4){
      row={y:tile.y,cells:[]}
      bands.push(row)
    }
    row.cells.push(tile)
  }
  // Reject scattered icons and any all-text line that only happens to
  // contain a few square components.
  const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
  // Confirm a repeating row pitch before looking for unoutlined white
  // swatches. Their code and quantity still have to be visible.
  const accepted=[]
  for(const row of bands){
    if(!row.cells.length)continue
    const s=median(row.cells.map(c=>c.w))
    const cells=row.cells.filter(c=>Math.abs(c.w-s)<s*.16).sort((a,b)=>a.x-b.x)
    if(cells.length<4)continue
    const steps=cells.slice(1).map((v,i)=>v.x-cells[i].x)
    const pitch=median(steps),y=median(cells.map(v=>v.y))
    if(pitch<s*.96||pitch>s*1.6||steps.filter(k=>Math.abs(k-pitch)<s*.13).length<steps.length*.55)continue
    const add=[]
    for(let i=0;i<steps.length;i++){
      const step=steps[i]
      if(step>1.8*pitch&&step<2.4*pitch)add.push({x:Math.round(cells[i].x+step/2),y,w:s})
    }
    accepted.push({cells:cells.concat(add),s,y,pitch})
  }
  if(!accepted.length)return []
  const last=accepted.at(-1)
  const tail=bands.find(row=>row.y>last.y+last.s*1.32&&row.y<last.y+last.s*2.4)
  if(tail&&tail.cells.length<4){
    const cells=tail.cells.filter((c,j)=>Math.abs(c.w-last.s)<last.s*.13&&Math.abs(c.x-last.cells[j].x)<last.s*.2)
    if(cells.length)accepted.push({...last,cells,y:tail.y})
  }
  const pixels=new Uint8ClampedArray(512*192*4),read=legendMatcher({data:pixels,width:512},vocabulary)
  const colors=vocabulary.map(({hex})=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)))
  // Compact 5x7 stroke templates for the square, monospaced type commonly
  // found on compressed charts. Each character stores seven five-bit rows.
  const font={
    0:[14,17,19,21,25,17,14],1:[4,12,4,4,4,4,14],2:[14,17,1,6,8,16,31],
    3:[14,17,1,6,1,17,14],4:[17,17,17,15,1,1,1],5:[31,16,16,30,1,17,14],
    6:[14,16,16,30,17,17,14],7:[31,1,2,4,8,8,8],8:[14,17,17,14,17,17,14],9:[14,17,17,15,1,1,14],
    A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],C:[14,17,16,16,16,17,14],
    D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],
    G:[14,17,16,23,17,17,14],H:[17,17,17,31,17,17,17],I:[14,4,4,4,4,4,14],
    J:[7,2,2,2,2,18,12],K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],
    M:[17,27,21,21,17,17,17],N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
    P:[30,17,17,30,16,16,16],Q:[14,17,17,17,21,18,13],R:[30,17,17,30,20,18,17],
    S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],U:[17,17,17,17,17,17,14],
    V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,27,17],X:[17,17,10,4,10,17,17],
    Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31]
  }
  function similarity(q,text,first=0,last=q.W/3){
    const rows=q.H/3,w=last-first
    if(!w||w<rows*.15)return 0
    let best=0
    for(const pitch of [6,6.6]){
      const start=text[0]==='1'?1:0,span=pitch*(text.length-1)+5-start-(text.at(-1)==='1'?1:0)
      const error=Math.abs(Math.log(w/rows*7/span))
      if(error>.45)continue
      let a=0,b=0,aa=0,ab=0,bb=0
      for(let i=0;i<text.length;i++){
        const mask=font[text[i]]
        if(!mask)return 0
        for(let x=0;x<5;x++){
          const j=pitch*i+x-start
          if(j<0||j>=span)continue
          const u=Math.min(w-1,Math.max(0,(j+.5)*w/span-.5))+first
          const l=Math.floor(u),r=Math.min(last-1,l+1)
          for(let y=0;y<7;y++){
            const v=Math.min(rows-1,Math.max(0,(y+.5)*rows/7-.5)),t=Math.floor(v),z=Math.min(rows-1,t+1)
            const p=12*(t*512+l),q=12*(z*512+l),d=(r-l)*12
            const top=pixels[p]+(pixels[p+d]-pixels[p])*(u-l)
            const bot=pixels[q]+(pixels[q+d]-pixels[q])*(u-l)
            const f=(248-top-(bot-top)*(v-t))/248,h=(mask[y]>>(4-x))&1
            a+=f;b+=h;aa+=f*f;ab+=f*h;bb+=h
          }
        }
      }
      const n=7*(text.length*5-start-(text.at(-1)==='1'?1:0))
      best=Math.max(best,(ab-a*b/n)/Math.sqrt(Math.max(.0001,(aa-a*a/n)*(bb-b*b/n)))-error*error*.75)
    }
    return best
  }
  const codes=new Map(vocabulary.map(({code},i)=>[code,i]))
  // On a larger label a thin diagonal watermark may extend far beyond
  // the character baseline. Read a tighter centre and check the numeric
  // suffix independently before trusting a close or ambiguous match.
  function confirmCode(x,y,s,bg,first,initial,dist){
    function suffix({W,H}){
      const parts=[]
      let a=0
      for(let i=0;i<=W;i++){
        let sum=0
        if(i<W)for(let j=0;j<H;j++)sum+=Math.max(175-pixels[4*(j*512+i)],0)
        if(sum>=145)continue
        if(i-a>=2)parts.push([a,i])
        a=i+1
      }
      if(parts.length<2||parts.length>6)return
      const nums=parts.slice(1).map(([x,r])=>read([x,0,r,H],true))
      if(nums.some(d=>d.score<.75||d.margin<.04||!/^\d$/.test(d.char)))return
      return nums.map(d=>d.char).join('')
    }
    const number=suffix(first)
    let best=initial
    const results=[initial]
    if(initial.score<.75||initial.margin<.05||dist(initial.id)>45){
      for(const [u,v] of [[.35,.14],[.33,.12],[.24,.12],[.24,.15]]){
        const g=glyph(Math.round(x+s*(.5-u)),Math.round(y+s*(.5-v)),Math.round(x+s*(.5+u)),Math.round(y+s*(.5+v)),bg,true)
        if(!g)continue
        const h=read([0,0,g.W,g.H])
        if(h.id<0||h.score<.6)continue
        results.push(h)
        if(h.score>best.score)best=h
      }
    }
    let id,quality=0
    for(const h of results){
      const label=vocabulary[h.id]?.code
      if(!label||h.score<.6)continue
      const match=label.match(/^([A-Z])(\d+)$/i)
      if(!match)continue
      const k=number?codes.get(match[1]+number):h.id
      if(k===undefined||dist(k)>88)continue
      if(k!==h.id&&(h.score<.76||h.margin>.085))continue
      if(!number&&(h.margin<.025||h.score<.65||dist(k)>40))continue
      if(h.score<.73&&dist(k)>24)continue
      const score=h.score-Math.min(.14,dist(k)*.0015)
      if(score>quality){quality=score;id=k}
    }
    return {id,hit:best}
  }
  const out=[]
  function glyph(x,y,end,bottom,bg,code=false){
    let x0=end,x1=x,y0=bottom,y1=y,peak=0
    const signal=(a,b)=>{
      const p=4*(a+b*width)
      return Math.abs((data[p]+2*data[p+1]+data[p+2])/4-bg)
    }
    for(let j=y;j<bottom;j++)for(let i=x;i<end;i++)peak=Math.max(peak,signal(i,j))
    if(peak<36)return
    for(let j=y;j<bottom;j++)for(let i=x;i<end;i++){
      if(signal(i,j)<peak*.34)continue
      x0=Math.min(x0,i);x1=Math.max(x1,i+1);y0=Math.min(y0,j);y1=Math.max(y1,j+1)
    }
    if(y1-y0<4||x1-x0<1)return
    const scale=code&&y1-y0>=11?1:3,W=(x1-x0)*scale,H=(y1-y0)*scale
    if(H>=192||W>=512)return
    const proj=new Float32Array(x1-x0)
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
      const p=(j*512+i)*4,v=signal(x0+Math.floor(i/scale),y0+Math.floor(j/scale))/peak
      pixels[p]=pixels[p+1]=pixels[p+2]=248-Math.max(0,v-.1)*275;pixels[p+3]=255
      proj[Math.floor(i/scale)]+=Math.max(0,v-.22)/9
    }
    return {W,H,proj,scale}
  }
  for(const row of accepted)for(const tile of row.cells.sort((a,b)=>a.x-b.x)){
    const {x}=tile,{y,s}=row

    const p=4*(Math.round(y+s*.26)*width+Math.round(x+s*.5))
    const rgb=[...data.subarray(p,p+3)]
    const g=glyph(x+Math.round(.08*s),y+Math.round(.31*s),x+Math.round(.92*s),y+Math.round(.69*s),(rgb[0]+2*rgb[1]+rgb[2])/4,true)
    if(!g)continue
    let hit=read([0,0,g.W,g.H])
    const dist=k=>k<0?Infinity:Math.hypot(...colors[k].map((v,i)=>v-rgb[i]))
    const compact=g.scale===3&&s<=43
    let support,shape=0
    if(g.scale===1&&s>=44){
      const check=confirmCode(x,y,s,(rgb[0]+2*rgb[1]+rgb[2])/4,g,hit,dist)
      hit=check.hit
      support=check.id
    }else if(compact&&vocabulary.length>1){
      const candidates=vocabulary.map(({code},id)=>{
        const shape=similarity(g,code),distance=dist(id)
        return {id,shape,distance,value:shape-Math.min(distance/140,.38)}
      }).sort((a,b)=>b.value-a.value)
      const [a,b]=candidates
      shape=candidates.find(c=>c.id===hit.id)?.shape||0
      if(a.distance<=50&&a.shape>=Math.max(.38,.22+.009*a.distance)&&a.value-b.value>=.08)support=a.id
      if(a.shape>=.45&&a.distance<=15&&a.value-b.value>=.035&&a.shape>shape+.1)support=a.id
      if(a.shape>=.22&&a.distance<=6&&a.value-b.value>=.09&&a.shape>shape+.03)support=a.id
    }
    const q=glyph(x,Math.round(y+s*(s>44?1.06:1.1)),x+s,Math.min(b,Math.round(y+s*(s>44?1.43:1.54))),249)
    if(!q||q.H>1.16*s)continue
    const spans=[]
    let start=0
    for(let i=0;i<=q.proj.length;i++){
      if(i<q.proj.length&&q.proj[i]>.46)continue
      if(i>start){
        // Recompression can bridge neighbouring digits. Split only wide
        // runs with an ink minimum close to a monospaced digit boundary.
        const n=Math.max(1,Math.round((i-start+1)/(q.H*.295)))
        let a=start
        if(i-start>q.H*.37)for(let j=1;j<n;j++){
          const c=start+(i-start)*j/n
          let cut=Math.round(c),depth=Infinity
          for(let u=Math.floor(c-1);u<=Math.ceil(c+1);u++){
            if(u-a<2||i-u<2)continue
            const value=q.proj[u]+.23*Math.abs(u-c)
            if(value<depth){cut=u;depth=value}
          }
          if(depth<q.H*.084){spans.push([a,cut]);a=cut+1}
        }
        spans.push([a,i])
      }
      start=i+1
    }
    const digits=[]
    for(const [start,i] of spans){
      const d=read([3*start,0,3*i,q.H],true)
      const ratio=(i-start)*3/q.H
      const stroke=(a,b)=>{
        const y=Math.floor((q.H/3-1)*b+.5),x=Math.floor(start+(i-start-1)*a+.5)
        return pixels[(y*512+x)*12]<145
      }
      // A reduced 8 can score as a 3 or a 6. The upper bowl must
      // close at both sides and a middle stroke must separate the bowls.
      if(q.H<=18&&d.char==='6'&&(d.score<.75||stroke(1,.4))){
        digits.length=0;break
      }
      if(q.H>18&&(d.char==='3'||d.char==='6')&&ratio>=.5&&ratio<=.85){
        const left=y=>stroke(0,y)||stroke(.2,y),right=y=>stroke(.8,y)||stroke(1,y)
        if([.22,.32,.68,.78].every(y=>left(y)&&right(y))&&
          (stroke(.5,.45)||stroke(.5,.55))&&!stroke(.5,.24)&&!stroke(.5,.76)){
          digits.push({char:'8',score:.80});continue
        }
      }
      // Narrow stems and open-top fours lose their identity at 6–9 px.
      if(ratio<=.38&&[.28,.5,.72].every(b=>stroke(0,b)||stroke(.5,b)||stroke(1,b)))digits.push({char:'1',score:.86})
      else if(ratio<=.52&&[.27,.5,.73].every(b=>stroke(.5,b)||stroke(.65,b)))digits.push({char:'1',score:1})
      else if(ratio<=.72&&d.char==='7'&&d.score>=.33&&
        (stroke(0,0)||stroke(.5,0))&&stroke(1,.3)&&stroke(0,.8)&&!stroke(1,.8))digits.push({char:'7',score:.77})
      else if(ratio>=.4&&ratio<=.66&&d.score<.53&&
        stroke(0,.25)&&stroke(1,.25)&&stroke(.5,.5)&&stroke(1,.69)&&!stroke(0,.69))digits.push({char:'4',score:.76})
      else if(ratio>=.5&&ratio<=.95&&d.score<.58&&
        [0,.85].every(a=>[a,a+.13].some(k=>stroke(k,.15)||stroke(k,.25)))&&
        [.3,.5,.7].every(a=>stroke(a,.4)||stroke(a,.5))&&
        !stroke(.2,.8)&&!stroke(.2,.92)&&(stroke(.85,.8)||stroke(1,.8)))digits.push({char:'4',score:.84})
      else if(d.score<.58){
        const ranks=Array.from({length:10},(_,k)=>({char:String(k),score:similarity(q,String(k),start,i)})).sort((a,b)=>b.score-a.score)
        const [a,b]=ranks
        if(a.score>=.66&&a.score-b.score>=.065)digits.push(a)
        else if(d.score>=.52&&d.char===a.char&&a.score>.42)digits.push(a.score>d.score?a:d)
        else digits.push(d)
      }else digits.push(d)
    }
    if(!digits.length||digits.some(d=>!/^\d$/.test(d.char)||d.score<.56))continue
    const val=digits.map(d=>d.char).join('')
    if(!/^[1-9]\d{0,4}$/.test(val)||+val>40000)continue
    // The ordinary font atlas and the pixel template can agree even on
    // a slightly shifted colour. Otherwise require a close swatch too.
    let id=support
    if(shape>.55&&hit.score>.67&&dist(hit.id)<65)id=hit.id
    if(id===undefined){
      if(hit.id<0||hit.score<.56)continue
      id=hit.id
      const label=vocabulary[id].code,d=dist(id)
      let nearest=id,distance=d
      for(let k=0;k<colors.length;k++){
        const delta=dist(k)
        if(delta<distance){nearest=k;distance=delta}
      }
      const clear=shape>.52&&hit.score>.65&&d<52
      const ambiguous=hit.score<.65||hit.margin<.07&&d>26
      if(!clear&&(d>(hit.score>.80&&hit.margin>.07?86:48)||nearest!==id&&ambiguous)){
        const alt=vocabulary[nearest].code
        if(alt.length!==label.length||distance>16||[...alt].filter((ch,i)=>label[i]!==ch).length>1)continue
        id=nearest
      }
    }
    if(dist(id)>3&&colors.some((v,j)=>j!==id&&dist(j)===0))continue
    if(id<palette.length)out.push({id,count:+val,rgb,box:[x,y,x+s,Math.min(b,Math.ceil(y+1.5*s))]})
  }
  return new Set(out.map(v=>v.id)).size>=3?out:[]
}
