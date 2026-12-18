'use strict'
// Locate printed code/count pairs outside the aligned bead grid. Work on
// the original image, before its margins are discarded by the grid crop.
function readBeadLegend(image,rect,palette){
  const {data,width,height}=image,[l,t,r,b]=rect
  const full=globalThis.BEAD_PALETTES?.[0]?.colors
  const vocabulary=palette.length===221&&full&&palette.every((c,i)=>c.code===full[i]?.code&&c.hex===full[i]?.hex)?full:palette
  const read=legendMatcher(image,vocabulary)
  const entries=[],ink=new Uint8Array(width*height)
  const box=({x,y,r,b})=>[x,y,r,b]
  function combine(a,z){
    const x=Math.min(a.x,z.x),y=Math.min(a.y,z.y),r=Math.max(a.r,z.r),b=Math.max(a.b,z.b)
    return {x,y,r,b,w:r-x,h:b-y}
  }
  // Connected components separate individual letters from table rules,
  // solid swatches and adjacent rows, even with unequal column spacing.
  function components(x0,y0,x1,y1){
    const queue=new Int32Array((x1-x0)*(y1-y0)),parts=[]
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=y*width+x,p=i*4
      const lum=(data[p]*77+data[p+1]*150+data[p+2]*29)>>8
      ink[i]=data[p+3]<128?0:255-lum
    }
    const used=new Uint8Array(queue.length)
    const stride=x1-x0
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const start=(y-y0)*stride+x-x0
      if(ink[y*width+x]<82||used[start])continue
      let min=x,max=x,bot=y,n=1
      used[start]=1;queue[0]=start
      for(let k=0;k<n;k++){
        const u=queue[k],xx=u%stride+x0,yy=Math.floor(u/stride)+y0
        if(xx<min)min=xx
        if(xx>max)max=xx
        if(yy>bot)bot=yy
        for(let j=Math.max(y0,yy-1);j<=Math.min(y1-1,yy+1);j++){
          for(let a=Math.max(x0,xx-1);a<=Math.min(x1-1,xx+1);a++){
            const idx=(j-y0)*stride+a-x0
            if(!used[idx]&&ink[j*width+a]>=82){used[idx]=1;queue[n++]=idx}
          }
        }
      }
      const w=max-min+1,h=bot-y+1
      if(h<5||h>94||w<2||w>h*5||n<7||n>w*h*.91||w/h<.13)continue
      parts.push({x:min,y,r:max+1,b:bot+1,w,h,cy:y+h/2})
      if(parts.length>6500)return []
    }
    return parts
  }
  function words(line){
    const out=[]
    let word
    for(const part of line.sort((a,b)=>a.x-b.x)){
      // Preserve a multiplication sign as a separate token, even if the
      // typesetter left very little space around it.
      let mark=false
      if(part.w>=part.h*.65&&part.w<=part.h*1.25){
        const g=read(box(part),true)
        mark=g.score>.78&&['×','x','X'].includes(g.char)
      }
      // A narrow '1' can leave nearly half a letter-height of whitespace,
      // particularly in a run like 311. Never truncate a count at that gap.
      const prev=word?.parts.at(-1)
      const gap=prev&&prev.w<prev.h*.46&&part.w<part.h*.46 ? .57 : .42
      if(word&&!mark&&!word.mark&&part.x-word.r<=Math.max(2,gap*Math.max(part.h,word.h))){
        Object.assign(word,combine(word,part))
        word.parts.push(part)
      }else{
        word={...part,mark,parts:[part]}
        out.push(word)
      }
    }
    return out
  }
  // Several book fonts draw a full-width foot under '1'. Require the
  // vertical centre stroke and foot independently of the font atlas.
  function digit(part){
    const g=read(box(part),true)
    if(g.score>.7||part.h<8||part.w>part.h*.7||part.w<part.h*.33)return g
    const row=y=>{
      let n=0
      for(let x=part.x;x<part.r;x++)if(ink[y*width+x]>=82)n++
      return n
    }
    if(Math.max(row(part.b-1),row(part.b-2))<.72*part.w)return g
    for(let y=part.y+Math.ceil(.2*part.h);y<part.b-Math.ceil(.2*part.h);y++){
      const x=part.x+Math.floor(part.w/2)
      if(row(y)>part.w*.55||Math.max(ink[y*width+x],ink[y*width+x-1])<82)return g
    }
    return {char:'1',score:.86,margin:.1}
  }
  function number(word){
    if(!word||word.mark||word.h<7||word.parts.length>6)return null
    const chars=[]
    for(const part of word.parts){
      const guess=digit(part)
      if(['颗','粒','个'].includes(guess.char)&&guess.score>.78&&part===word.parts.at(-1))break
      if(part.w>part.h*1.04){
        // A downscaled image may join two neighbouring digits. Try a
        // monospaced run, using the lowest-ink column near each boundary.
        const n=Math.round((part.w+1)/(.78*part.h))
        if(n<2||n>5)return null
        let x=part.x
        for(let k=1;k<=n;k++){
          let end=part.r
          if(k<n){
            const mid=part.x+part.w*k/n,wiggle=part.w/n*.2
            let low=Infinity
            for(let col=Math.floor(mid-wiggle);col<=Math.ceil(mid+wiggle);col++){
              let sum=0
              for(let y=part.y;y<part.b;y++)sum+=ink[y*width+col]
              if(sum<low){low=sum;end=col}
            }
          }
          chars.push(read([x,part.y,end,part.b],true))
          x=end
        }
      }else chars.push(guess)
    }
    if(!chars.length||chars.some(g=>g.score<.72||g.margin<.015||!/[0-9]/.test(g.char)))return null
    const s=chars.map(g=>g.char).join('')
    if(!/^[1-9]\d{0,4}$/.test(s)||+s>40000)return null
    return +s
  }
  // An intervening colour name can use a different script. Do not try to
  // decode the name. Validate its neighbours against the printed swatch.
  function named(code,label,qty,bounds){
    if(!qty||code.mark||code.used||qty.mark||qty.used||label.mark||label.used||
      code.h<8||code.w>3.6*code.h||label.h<.95*code.h||label.w<1.5*label.h||
      label.w>7*label.h||qty.h<.8*code.h||qty.h>1.25*code.h||
      label.x-code.r>2.2*code.h||qty.x-label.r>2.2*code.h)return
    const count=number(qty)
    if(!count||number(label))return
    const hit=code.hit??=read(box(code))
    if(hit.id<0||hit.score<.63)return
    let id=hit.id
    if(hit.score<.79||hit.margin<.014){
      const prefix=vocabulary[hit.id].code.match(/^[a-z]+/i)?.[0]
      if(!prefix||prefix.length>=code.parts.length)return
      const suffix=number({...code,parts:code.parts.slice(prefix.length)})
      id=palette.findIndex(v=>v.code===prefix+suffix)
    }
    if(!palette[id]||!/[a-z]/i.test(palette[id].code))return
    const color=palette[id].hex.slice(1).match(/../g).map(q=>parseInt(q,16))
    const x=Math.round(code.x-1.45*code.h),y=Math.round(code.cy-.12*code.h)
    const [l,t,r,b]=bounds
    if(x<l)return
    const p=(y*width+x)*4
    if(data[p+3]<128||Math.hypot(...color.map((v,i)=>v-data[p+i]))>48)return
    const pad=Math.ceil(.35*code.h)
    return {id,count,rgb:[...data.subarray(p,p+3)],box:[Math.max(l,Math.floor(x-.8*code.h)),Math.max(t,code.y-pad),
      Math.min(r,qty.r+pad),Math.min(b,code.b+pad)]}
  }
  function scan(zone){
    const [x0,y0,x1,y1]=zone
    if(x1-x0<28||y1-y0<7)return
    let cards=legendTiles(image,zone,vocabulary,palette)
    if(!cards.length)cards=legendBars(image,zone,vocabulary,palette)
    if(!cards.length)cards=legendSquares(image,zone,vocabulary,palette)
    // In a structured table, loose words (including a watermark across
    // the cards) must not be read again as a separate set of quantities.
    if(cards.length){entries.push(...cards);return}
    const lines=[]
    for(const p of components(...zone).sort((a,b)=>a.cy-b.cy)){
      let line=lines.at(-1)
      if(!line||p.cy-line.cy>Math.max(2,.34*Math.min(p.h,line.h))){
        line={cy:p.cy,h:p.h,parts:[]}
        lines.push(line)
      }
      line.parts.push(p)
      line.cy+=(p.cy-line.cy)/line.parts.length
      line.h=Math.max(line.h,p.h)
    }
    function entry(code,qty,marked,stacked=false){
      if(!qty||qty.used||code.used||code.mark||code.h<7||code.w>code.h*5||
        qty.h<code.h*.57||qty.h>code.h*1.6)return
      if(qty.count===undefined)qty.count=number(qty)
      if(!qty.count)return
      // A pure number (e.g. axis label 67) can resemble B7. Without an
      // explicit multiplication sign, that alone is not evidence of a code.
      if(!marked&&!stacked){
        if(code.count===undefined)code.count=number(code)
        if(code.count)return
      }
      const hit=code.hit??=read(box(code))
      if(hit.id<0||hit.id>=palette.length||hit.score<.79||hit.margin<.014)return
      if(!marked&&/^\d+$/.test(palette[hit.id].code))return
      if(stacked&&(hit.score<.82||hit.margin<.02))return
      const pad=Math.ceil(code.h*.4),both=combine(code,qty)
      return {id:hit.id,count:qty.count,box:[Math.max(x0,both.x-pad),Math.max(y0,both.y-pad),
        Math.min(x1,both.r+pad),Math.min(y1,both.b+pad)]}
    }
    let previous=[]
    for(const line of lines){
      if(line.parts.length<2)continue
      const tokens=words(line.parts)
      for(let i=0;i<tokens.length-1;i++){
        const described=named(tokens[i],tokens[i+1],tokens[i+2],zone)
        if(described){
          for(let j=i;j<=i+2;j++)tokens[j].used=true
          entries.push(described);i+=2;continue
        }
        const code=tokens[i],marked=tokens[i+1].mark,j=i+(marked?2:1),qty=tokens[j]
        if(!qty||qty.x-code.r>code.h*11)continue
        const pair=entry(code,qty,marked)
        if(!pair)continue
        code.used=qty.used=true
        entries.push(pair)
        i=j
      }
      // Another common layout puts a row of counts below a row of codes.
      // Require two distinct aligned columns before using this interpretation.
      const stacked=[]
      for(const code of previous){
        if(code.used||code.mark)continue
        const qty=tokens.find(p=>!p.mark&&!p.used&&p.y>=code.b&&p.y-code.b<3*code.h&&
          Math.abs(p.x+p.r-code.x-code.r)<code.h)
        const pair=entry(code,qty,false,true)
        if(pair)stacked.push({pair,qty})
      }
      if(new Set(stacked.map(p=>p.pair.id)).size>=2&&new Set(stacked.map(p=>p.qty)).size===stacked.length){
        for(const {pair,qty} of stacked){qty.used=true;entries.push(pair)}
      }
      previous=tokens
    }
  }
  const groups=[]
  for(const zone of [[0,b,width,height],[0,0,width,t],[r,t,width,b],[0,t,l,b]]){
    scan(zone)
    groups.push(entries.splice(0))
  }
  // A title such as “52 × 52” can resemble one code/count pair. If a
  // table is present on another side, ignore such isolated detections.
  const hasTable=groups.some(group=>group.length>=3)
  for(const group of groups)if(!hasTable||group.length>1)entries.push(...group)
  // Do not pick between conflicting readings of a repeated colour.
  const seen=new Map()
  for(const e of entries)seen.set(e.id,seen.has(e.id)?null:e)
  return [...seen.values()].filter(Boolean)
}

// Find repeated horizontal swatch boundaries without relying on the filename,
// brand, or a preset number of columns. Pair upper and lower edges to obtain
// the scale and distinguish narrow badges from stacked colour cards.
function legendTiles(image,zone,vocabulary,palette){
  const {data,width}=image,[l,t,r,b]=zone
  const rows=[],out=[]
  if(r-l<120||b-t<26)return out
  for(let y=t+3;y<b-3;y++){
    let x0=l
    const spans=[]
    for(let x=l;x<=r;x++){
      const p=((y-3)*width+x)*4,q=p+24*width
      if(x<r&&data[p+3]>128&&data[q+3]>128&&
        (Math.abs(data[p]-data[q])>=8||Math.abs(data[p+1]-data[q+1])>=8||Math.abs(data[p+2]-data[q+2])>=8))continue
      const w=x-x0
      if(w>=42&&w<=260)spans.push({x:x0,w})
      x0=x+1
    }
    if(spans.length<3)continue
    const w=spans.map(v=>v.w).sort((a,b)=>a-b)[spans.length>>1]
    const cells=spans.filter(v=>Math.abs(v.w-w)<=w*.095)
    if(cells.length<3)continue
    const prev=rows.at(-1)
    if(prev&&y-prev.end<3&&Math.abs(prev.w-w)<w*.1){
      prev.end=y
      if(cells.length>=prev.cells.length)Object.assign(prev,{w,cells})
    }else rows.push({start:y,end:y,w,cells})
  }
  const pixels=new Uint8ClampedArray(256*128*4)
  if(rows.length<2||rows.length>90)return out
  // A printed A01 can stand for A1 only if A01 is not its own swatch.
  const codes=new Set(vocabulary.map(v=>v.code))
  const aliases=vocabulary.map(({code},i)=>({code:code.replace(/^([a-z])(\d)$/i,'$10$2'),i})).filter(v=>!codes.has(v.code))
  const colors=vocabulary.map(({hex})=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)))
  const matcher=legendMatcher({width:256,data:pixels},vocabulary.concat(aliases))
  // Convert white-on-dark and dark-on-light text to the same ink image.
  // Low-contrast numerals may be italic, so a slanted resample is supported.
  function ink(x,y,w,h,slant=0,bgColor){
    x=Math.round(x);y=Math.round(y);w=Math.round(w);h=Math.round(h)
    if(x<l||y<t||x+w>r||y+h>b||w>255||h>127)return
    const colors=[[],[],[]]
    for(let j=1;j<h-1;j++)for(const z of [0,1,w-2,w-1]){
      const p=((y+j)*width+x+z)*4
      colors.forEach((c,i)=>c.push(data[p+i]))
    }
    const rgb=bgColor||colors.map(c=>c.sort((a,b)=>a-b)[c.length>>1])
    const light=a=>(a[0]+2*a[1]+a[2])/4
    const bg=light(rgb),strength=new Float32Array(w*h)
    let peak=0,x0=w,y0=h,x1=0,y1=0
    for(let j=0;j<h;j++)for(let k=0;k<w;k++){
      const xx=x+k+(h/2-j)*slant,offset=Math.floor(xx),d=xx-offset,p=((y+j)*width+offset)*4
      const a=(data[p]+2*data[p+1]+data[p+2])/4,b=(data[p+4]+2*data[p+5]+data[p+6])/4
      const v=Math.abs(a+(b-a)*d-bg)
      strength[j*w+k]=v
      if(v>peak)peak=v
    }
    if(peak<32)return
    const proj=new Float32Array(w)
    for(let j=0;j<h;j++)for(let k=0;k<w;k++){
      const p=(j*256+k)*4,v=strength[j*w+k]/peak
      pixels[p]=pixels[p+1]=pixels[p+2]=248-Math.max(0,(v-.10)*278);pixels[p+3]=255
      proj[k]+=Math.max(v-.2,0)
      if(v>.38){x0=Math.min(x0,k);x1=Math.max(x1,k+1);y0=Math.min(y0,j);y1=Math.max(y1,j+1)}
    }
    if(y1-y0<7||x1-x0<2)return
    return {x0,x1,y0,y1,proj,rgb,peak}
  }
  function decode(x,y,w,h,slant,base){
    const v=ink(x,y,w,h,slant,base)
    if(!v)return
    const {x0,y0,x1,y1,rgb}=v
    const g=matcher([x0,y0,x1,y1])
    const id=g.id>=vocabulary.length?aliases[g.id-vocabulary.length].i:g.id
    return {id,score:g.score,margin:g.margin,rgb}
  }
  function count(x,y,w,h,slant,base,bracketed=false){
    const v=ink(x,y,w,h,slant,base)
    if(!v)return
    const {x0,y0,x1,y1,proj}=v
    const ranges=[]
    let start=x0
    for(let k=x0;k<=x1;k++){
      if(k<x1&&proj[k]>.26)continue
      if(k-start>1)ranges.push([start,k])
      start=k+1
    }
    if(bracketed){
      // A pair of thin marks must enclose a run of wider digits.
      if(ranges.length<3)return
      const middle=ranges.slice(1,-1)
      const span=([a,b])=>b-a,unit=Math.min(...middle.map(span))
      if(span(ranges[0])>.84*unit||span(ranges.at(-1))>.84*unit)return
      ranges.shift();ranges.pop()
    }
    const digits=ranges.map(([a,b])=>{
      const g=matcher([a,y0,b,y1],true)
      if(!bracketed||g.score>.64)return g
      const row=j=>{
        let count=0
        for(let k=a;k<b;k++)if(pixels[(j*256+k)*4]<136)count++
        return count
      }
      const mid=Math.floor((y0+y1)/2)
      if(Math.max(row(y1-1),row(y1-2),row(y1-3))>=(b-a)*.65&&
        [mid-1,mid,mid+1].every(j=>row(j)>0&&row(j)<=(b-a)*.5&&pixels[(j*256+Math.round((a+b)/2))*4]<136)){
        return {char:'1',score:.86,margin:.1}
      }
      return g
    })
    return {digits,peak:v.peak}
  }
  const bands=[]
  // Three layouts: stacked cards, side-by-side badges and single bars
  // with a quantity in parentheses. Every candidate needs both a plausible
  // digit run and agreement between a local swatch and a printed code.
  function band(y,z,w,cells){
      const h=z-y,stack=h/w>=.40,bracketed=h/w<.275
      const result=[]
      for(const cell of cells){
        const x=cell.x
        const at=(a,b)=>{const p=(Math.round(a)+Math.round(b)*width)*4;return [...data.subarray(p,p+3)]}
        const mid=(y+z)/2,H=w*.30,Y=mid-H/2
        const rgb=bracketed?at(x+.86*w,mid):at(x+.18*w,stack?y+.23*h:Y+.13*H)
        const qty=bracketed?count(x+.235*w,mid-.28*h,.45*w,.56*h,0,rgb,true):
          stack?count(x+.12*w,z+.04*w,w*.76,.24*w,0):count(x+.45*w,Y+.15*H,.52*w,.70*H,0,at(x+.5*w,Y+.14*H))
        if(!qty)continue
        const slant=stack&&qty.peak<110?.18:0
        const hit=bracketed?decode(x+.02*w,mid-h*.28,.24*w,h*.56,0,rgb):
          stack?decode(x+.1*w,y+.15*h,w*.8,h*.7,slant,rgb):decode(x+.018*w,Y+.16*H,.392*w,.68*H,0,rgb)
        if(!hit||hit.id<0||hit.score<(bracketed?.63:.71))continue
        const digits=slant?count(x+.12*w,z+.04*w,w*.76,.24*w,slant)?.digits:qty.digits
        if(!digits?.length||digits.some(g=>g.score<.62||g.margin<.017||!/^\d$/.test(g.char)))continue
        const s=digits.map(g=>g.char).join('')
        if(!/^[1-9]\d{0,4}$/.test(s)||+s>40000)continue
        let id=hit.id
        const dist=k=>Math.hypot(...rgb.map((v,i)=>v-colors[k][i]))
        if(dist(id)>(hit.score>=.88&&hit.margin>=.04?55:38)||hit.margin<.015&&hit.score<.86){
          const c=vocabulary[id].code
          const alt=vocabulary.map((item,i)=>i).filter(k=>dist(k)<21&&vocabulary[k].code.length===c.length&&
            [...c].filter((ch,j)=>ch!==vocabulary[k].code[j]).length<=1)
          alt.sort((a,b)=>dist(a)-dist(b))
          if(!alt.length||alt.length>1&&dist(alt[1])-dist(alt[0])<5||hit.score<(bracketed?.63:.74))continue
          id=alt[0]
        }
        if(id>=palette.length)continue
        result.push({id,count:+s,rgb,box:[x,y,x+cell.w,stack?Math.min(b,Math.ceil(z+.30*w)):z]})
      }
      return result
  }
  for(let i=0;i<rows.length;i++){
    const top=rows[i],y=Math.round((top.start+top.end)/2),w=top.w
    for(let j=i+1;j<rows.length;j++){
      const bottom=rows[j],z=Math.round((bottom.start+bottom.end)/2),h=z-y
      if(h>.63*w)break
      if(Math.abs(bottom.w-w)>.1*w||h<.16*w||h/w>=.275&&h<.4*w&&((h-6)/w<.255||(h-6)/w>.33))continue
      const cells=top.cells.filter(a=>bottom.cells.some(b=>Math.abs(a.x-b.x)<.1*w))
      if(cells.length<3)continue
      const result=band(y,z,w,cells)
      if(result.length>=Math.max(2,cells.length*.42))bands.push({y,z,w,cells,result})
    }
  }
  const accepted=[]
  for(const row of bands.sort((a,b)=>b.result.length-a.result.length)){
    if(accepted.some(q=>q.z>row.y+4&&row.z>q.y+4))continue
    accepted.push(row)
  }
  accepted.sort((a,b)=>a.y-b.y)
  for(const row of accepted)out.push(...row.result)
  // An incomplete final row may lack detectable borders on white swatches.
  if(accepted.length>=3){
    const [a,c,d]=accepted.slice(-3),dy=d.y-c.y
    if(d.z-d.y>.4*d.w&&Math.abs(dy-c.y+a.y)<4&&d.z+dy+.30*d.w<=b){
      out.push(...band(d.y+dy,d.z+dy,d.w,d.cells))
    }
  }
  return out
}
