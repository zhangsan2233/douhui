'use strict'
// A closed vocabulary recognizer for short, centred swatch codes. Templates
// come from local canvas fonts, so reading a chart needs no server or model file.
const {recognizeBeadCodes,legendMatcher}=(()=>{
  const W=24,H=12
  let lastKey='',lastAtlas=null
  function unit(a){
    let sum=0,norm=0
    for(const v of a)sum+=v
    const mean=sum/a.length
    for(let i=0;i<a.length;i++){a[i]-=mean;norm+=a[i]*a[i]}
    if(norm<.001)return false
    const factor=1/Math.sqrt(norm)
    for(let i=0;i<a.length;i++)a[i]*=factor
    return true
  }
  function dot(a,b){
    let sum=0
    for(let i=0;i<a.length;i++)sum+=a[i]*b[i]
    return sum
  }
  // Resample the ink bounding box, not its position within the cell. Keep
  // a coarse descriptor for finding candidates and a finer one for ranking.
  function describe(ink,stride,left,top,w,h,peak,sign){
    const fine=new Float32Array(W*H),coarse=new Float32Array(32)
    const strength=sign/peak
    for(let y=0;y<H;y++){
      const v=Math.max(0,Math.min(h-1,(y+.5)*h/H-.5)),j=Math.floor(v)
      const a=(top+j)*stride+left,b=j+1<h?a+stride:a
      for(let x=0;x<W;x++){
        const u=Math.max(0,Math.min(w-1,(x+.5)*w/W-.5)),i=Math.floor(u)
        const k=i+1<w?i+1:i
        const r=ink[a+i]+(ink[a+k]-ink[a+i])*(u-i)
        const s=ink[b+i]+(ink[b+k]-ink[b+i])*(u-i)
        const value=Math.min(1,Math.max(0,((r+(s-r)*(v-j))*strength-.055)/.89))
        fine[y*W+x]=value
        coarse[Math.floor(y/3)*8+Math.floor(x/3)]+=value
      }
    }
    if(!unit(fine)||!unit(coarse))return null
    return {fine,coarse,aspect:Math.log(w/h),h,w}
  }
  function extract(data,width,x0,y0,x1,y1,bg,scratch,template=false,centre=false){
    const dx=x1-x0,dy=y1-y0
    const mx=template?0:Math.max(1.1,dx*.04),my=template?0:Math.max(1.2,dy*.095)
    const l=Math.round(x0+mx),t=Math.round(y0+my)
    const w=Math.round(x1-mx)-l,h=Math.round(y1-my)-t
    if(w<3||h<5)return null
    let dark=0,light=0,dPeak=0,lPeak=0
    for(let y=0;y<h;y++){
      let p=((t+y)*width+l)*4
      for(let x=0;x<w;x++,p+=4){
        const diff=data[p+3]<128?0:bg-(data[p]*.299+data[p+1]*.587+data[p+2]*.114)
        scratch[y*w+x]=diff
        if(diff>24){dark+=diff;dPeak=Math.max(dPeak,diff)}
        if(diff< -24){light-=diff;lPeak=Math.max(lPeak,-diff)}
      }
    }
    const sign=dark>=light?1:-1,peak=sign===1?dPeak:lPeak
    if(peak<(centre?34:46)||Math.max(dark,light)<peak*6)return null
    let xMin=w,xMax=0,yMin=h,yMax=0,count=0
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(scratch[y*w+x]*sign<peak*.31)continue
      if(x<xMin)xMin=x
      if(x>xMax)xMax=x
      if(y<yMin)yMin=y
      if(y>yMax)yMax=y
      count++
    }
    const bw=xMax-xMin+1,bh=yMax-yMin+1
    if(bw<2||bh<5||count<7||count>bw*bh*.91)return null
    if(!template&&(bh<dy*.13||Math.abs(yMax+yMin+1-h)>dy*.42||
      Math.abs(xMax+xMin+1-w)>dx*.5||bw/bh>6.3||bw/bh<.19))return null
    return describe(scratch,w,xMin,yMin,bw,bh,peak,sign)
  }
  function atlas(palette,digits=false){
    const key=JSON.stringify(palette.map(c=>c.code))
    if(!digits&&lastAtlas&&lastKey===key)return lastAtlas
    const canvas=document.createElement('canvas'),stride=20,side=52
    canvas.width=stride*side
    canvas.height=Math.ceil(palette.length/stride)*side
    const g=canvas.getContext('2d',{willReadFrequently:true})
    const result=[],scratch=new Float32Array(side*side)
    const styles=['400 Segoe UI','400 Arial','700 Arial','600 Segoe UI','400 Microsoft YaHei','700 Microsoft YaHei']
    const stacked=palette.some(c=>c.code.length>3)
    const positions=palette.map((_,i)=>[i%stride*side,Math.floor(i/stride)*side])
    g.textAlign='center';g.textBaseline='middle'
    function render(font,size,split){
      const [weight,...family]=font.split(' ')
      g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height)
      g.font=weight+' '+size+'px "'+family.join(' ')+'"'
      g.fillStyle='black'
      palette.forEach(({code},id)=>{
        const x=positions[id][0]+side/2,y=positions[id][1]+side/2
        if(!split)g.fillText(code,x,y,side-4)
        else if(code.length>3){
          const mid=Math.ceil(code.length/2)
          g.fillText(code.slice(0,mid),x,y-size*.54)
          g.fillText(code.slice(mid),x,y+size*.54)
        }
      })
      const data=g.getImageData(0,0,canvas.width,canvas.height).data
      positions.forEach(([x,y],id)=>{
        if(split&&palette[id].code.length<4)return
        const item=extract(data,canvas.width,x,y,x+side,y+side,255,scratch,true)
        if(item)result.push({...item,id})
      })
    }
    for(const style of styles){
      for(const size of digits?[11,13,15,16,18,20,22,24,28]:[11,15,19,24])render(style,size,false)
      if(stacked)render(style,15,true)
    }
    if(digits)return result
    lastKey=key
    return lastAtlas=result
  }
  // A chart tests thousands of cells against exactly the same font bank.
  // Keep its coarse pass contiguous without changing the score or tie order.
  // The legend still uses the original, unpacked descriptors.
  function cellMatcher(templates){
    const samples=new Float32Array(templates.length*32),aspects=new Float64Array(templates.length)
    templates.forEach((ref,i)=>{samples.set(ref.coarse,i*32);aspects[i]=ref.aspect})
    return (glyph,scores)=>match(glyph,templates,scores,samples,aspects)
  }
  function coarseDot(a,b,p){
    let sum=0
    for(let j=0;j<32;j+=4,p+=4){
      sum+=a[j]*b[p]
      sum+=a[j+1]*b[p+1]
      sum+=a[j+2]*b[p+2]
      sum+=a[j+3]*b[p+3]
    }
    return sum
  }
  function match(glyph,templates,scores,samples,aspects){
    // A short list keeps the work per cell bounded even on 500-colour cards.
    const shortlist=[]
    let cut=.32
    for(let j=0;j<templates.length;j++){
      const ratio=Math.abs(glyph.aspect-(aspects?aspects[j]:templates[j].aspect))
      if(ratio>.49)continue
      const penalty=ratio*ratio*1.4
      const rough=(samples?coarseDot(glyph.coarse,samples,j*32):dot(glyph.coarse,templates[j].coarse))-penalty
      if(rough<cut)continue
      let at=shortlist.length
      while(at>0&&shortlist[at-1].rough<rough)at--
      shortlist.splice(at,0,{rough,ref:templates[j],penalty})
      if(shortlist.length>=32){shortlist.length=32;cut=shortlist[31].rough}
    }
    scores.fill(0)
    for(const {rough,ref,penalty} of shortlist){
      const score=.24*rough+.76*(dot(glyph.fine,ref.fine)-penalty)
      if(score>scores[ref.id])scores[ref.id]=score
    }
    let best=-1,first=0,second=0
    for(let i=0;i<scores.length;i++){
      if(scores[i]>first){second=first;first=scores[i];best=i}
      else if(scores[i]>second)second=scores[i]
    }
    return {id:best,score:first,margin:first-second}
  }
  // Share the swatch font cache with the legend. Read quantities digit by
  // digit without storing a template for every possible bead count.
  let digitAtlas
  function legendMatcher(image,palette){
    const symbols=Array.from('0123456789×xX颗粒个',code=>({code}))
    const scores=new Float32Array(Math.max(symbols.length,palette.length))
    let codes,scratch=new Float32Array(1024)
    return function read(box,digits=false){
      const [l,t,r,b]=box,n=(r-l)*(b-t)
      if(scratch.length<n)scratch=new Float32Array(n)
      const glyph=extract(image.data,image.width,l,t,r,b,248,scratch,true)
      if(!glyph)return {id:-1,score:0,margin:0}
      const refs=digits?(digitAtlas??=atlas(symbols,true)):(codes??=atlas(palette))
      const guess=match(glyph,refs,scores)
      if(digits)guess.char=symbols[guess.id]?.code
      return guess
    }
  }
  // Shared images tend to contain text that was drawn large and then
  // reduced to five or six pixels. Native tiny fonts are hinted differently.
  // Simulate that reduction at two subpixel phases for the small-code pass.
  let reducedKey='',reducedRefs
  function reducedAtlas(palette,verify=false){
    const key=JSON.stringify(palette.map(c=>c.code))
    if(!verify&&reducedRefs&&key===reducedKey)return reducedRefs
    const source=document.createElement('canvas'),target=document.createElement('canvas')
    const side=80,cols=16,rows=Math.ceil(palette.length/cols),refs=[]
    source.width=cols*side;source.height=rows*side
    const g=source.getContext('2d'),ctx=target.getContext('2d',{willReadFrequently:true})
    const scratch=new Float32Array(34*34)
    const styles=verify?['700 24px "Microsoft YaHei"','700 24px "Segoe UI"']:
      ['700 24px Arial','400 24px Arial','600 24px "Segoe UI"']
    for(const style of styles){
      g.fillStyle='#fff';g.fillRect(0,0,source.width,source.height)
      g.font=style;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#000'
      palette.forEach(({code},i)=>g.fillText(code,(i%cols+.5)*side,(Math.floor(i/cols)+.5)*side,side-6))
      for(const size of verify?[20,21,22,23]:[22,25,28,31]){
        target.width=cols*size;target.height=rows*size
        ctx.imageSmoothingQuality='high'
        for(const v of verify?[-.5,0,.5]:[0])for(const shift of [0,.5]){
          ctx.drawImage(source,shift,v,target.width,target.height)
          const data=ctx.getImageData(0,0,target.width,target.height).data
          palette.forEach((_,id)=>{
            const x=id%cols*size,y=Math.floor(id/cols)*size
            const item=extract(data,target.width,x,y,x+size,y+size,255,scratch,true)
            if(item)refs.push({...item,id})
          })
        }
      }
    }
    if(verify)return refs
    reducedKey=key
    return reducedRefs=refs
  }
  // One missing stroke can change a digit in every copy of a small label.
  // Keep such a reading available for review, but don't let repetitions
  // alone displace a close colour match. A different-length label has
  // additional shape evidence, as does an independently legible group.
  function smallChange(palette,from,to,oldDist,newDist,score,margin,group){
    if(oldDist>14||newDist<=oldDist+4)return true
    if(score>=.835&&margin>=.04)return true
    const a=palette[from].code,b=palette[to].code
    if(a.length===b.length){
      let changes=0
      for(let j=0;j<a.length;j++)if(a[j]!==b[j])changes++
      if(changes===1)return false
    }
    if(newDist<=oldDist+24)return true
    // For a large colour disagreement, require the cell's own match to
    // be corroborated. If that match was different, require consensus.
    if(score>=.68&&(a.length!==b.length||group?.clear>=5))return true
    return !!group&&group.clear>=5&&group.clear*3>=group.n
  }
  // At five or six pixels tall the same stroke can cover one pixel in one
  // cell and two in the next. Collect real examples from this chart, then
  // require the individual unread glyph to match one of those examples.
  function repeatedCodes(palette,rgb,base,out){
    const groups=[],weak=[]
    const nearby=(a,b)=>(a.r-b.r)**2+(a.g-b.g)**2+(a.b-b.b)**2<=12**2
    const distance=(a,id)=>Math.hypot(rgb[id][0]-a.r,rgb[id][1]-a.g,rgb[id][2]-a.b)
    function add(i,r,g,b,glyph,{id,score,margin}){
      if(score<.54)return
      const item={i,r,g,b,glyph,id,score}
      weak.push(item)
      if(!rgb[id]||score<.68||distance(item,id)>56)return
      let group=groups.find(a=>a.id===id&&nearby(a,item))
      if(!group){
        group={id,r,g,b,n:0,clear:0,refs:[]}
        groups.push(group)
      }
      group.n++
      if(score>=.76&&margin>=.018)group.clear++
      if((margin>=.012||score>=.8)&&group.refs.length<16)group.refs.push(item)
    }
    function apply(){
      const candidates=groups.filter(a=>a.n>=6&&a.refs.length>=3)
      for(const item of weak){
        const {i,glyph,id,score}=item
        if(out[i])continue
        let best=null,second=0
        for(const a of candidates){
          if(!nearby(a,item)||distance(item,a.id)>56)continue
          let peak=0
          for(const ref of a.refs){
            if(ref.i===i)continue
            const other=ref.glyph
            if(Math.abs(glyph.aspect-other.aspect)>.3)continue
            peak=Math.max(peak,dot(glyph.fine,other.fine)-1.4*(glyph.aspect-other.aspect)**2)
          }
          if(peak<.81)continue
          if(!best||a.n>best.n){
            if(best&&best.id!==a.id)second=best.n
            best={...a,peak}
          }else if(best.id!==a.id)second=Math.max(second,a.n)
        }
        if(!best||best.n<second*2)continue
        const same=best.id===base[i]
        // A few equally blurred copies must not override a much more
        // frequent competing code on this background.
        if(!same&&candidates.some(a=>a.id!==best.id&&a.n>best.n*2&&nearby(a,item)))continue
        // With a two-character label a single blurred loop can turn every
        // occurrence of 8 into 6. Repetition alone cannot resolve that.
        if(!same&&glyph.h===5&&palette[best.id].code.length<3)continue
        if(best.id!==id&&(best.clear<5||best.peak<.85))continue
        if(!same&&best.clear<4&&(best.n<8||score<.68||best.peak<.91))continue
        const auto=same||smallChange(palette,base[i],best.id,distance(item,base[i]),distance(item,best.id),
          best.id===id?score:0,0,best)
        out[i]={id:best.id,score:Math.min(score,best.peak),margin:0,auto}
      }
      // Confirm (never change) a near-exact swatch against additional
      // five-pixel renderings. Generate only codes still needing a check.
      const checks=new Map()
      for(const item of weak){
        const {i,glyph,id}=item,k=base[i]
        if(out[i]||glyph.h!==5||!rgb[id]||distance(item,k)>12)continue
        if(candidates.some(a=>a.id!==k&&nearby(a,item)))continue
        if(!checks.has(k))checks.set(k,[])
        checks.get(k).push(item)
      }
      if(!checks.size)return
      const ids=Array.from(checks.keys()),refs=ids.map(()=>[])
      for(const ref of reducedAtlas(ids.map(k=>palette[k]),true))refs[ref.id].push(ref)
      for(let j=0;j<ids.length;j++){
        const id=ids[j]
        for(const {i,glyph,score} of checks.get(id)){
          let peak=0
          for(const other of refs[j]){
            const ratio=glyph.aspect-other.aspect
            peak=Math.max(peak,.76*dot(glyph.fine,other.fine)+.24*dot(glyph.coarse,other.coarse)-1.4*ratio*ratio)
          }
          if(peak>=.65&&peak>=score-.065)out[i]={id,score:peak,margin:0,auto:true}
        }
      }
    }
    return {add,apply}
  }
  async function recognizeBeadCodes(image,cols,rows,palette,raw,base,{signal,progress}={}){
    const dx=image.width/cols,dy=image.height/rows,n=cols*rows
    const out=Array(n).fill(null)
    if(Math.min(dx,dy)<12||!palette.length)return out
    // On the shorter MARD card keep the extra shapes as negative examples.
    // Otherwise P1, absent from the 221 card, can look deceptively like F1.
    const full=globalThis.BEAD_PALETTES?.[0]?.colors
    const vocabulary=palette.length===221&&full&&palette.every((c,i)=>c.code===full[i]?.code&&c.hex===full[i]?.hex)?full:palette
    const rgb=palette.map(c=>c.hex.slice(1).match(/../g).map(s=>parseInt(s,16)))
    const scratch=new Float32Array(Math.ceil(dx+1)*Math.ceil(dy+1))
    const scores=new Float32Array(vocabulary.length),cache=new Map()
    // Only pool votes for the same code on similar ink backgrounds. Never
    // assign a code to a blank cell or one without its own matching strokes.
    const votes=new Map(),pending=[],repeat=repeatedCodes(palette,rgb,base,out)
    function cluster(id,r,g,b){
      if(!votes.has(id))votes.set(id,[])
      const groups=votes.get(id)
      let group=groups.find(c=>(c.r-r)**2+(c.g-g)**2+(c.b-b)**2<=13**2)
      if(!group){
        group={r,g,b,count:0,clear:0}
        groups.push(group)
      }
      return group
    }
    let templates,small,deadline=performance.now()+26
    for(let i=0;i<n;i++){
      if((i&15)===0&&performance.now()>deadline){
        progress?.(i,n)
        await new Promise(r=>setTimeout(r,0))
        deadline=performance.now()+26
      }
      if(signal?.aborted)throw new DOMException('已停止识别','AbortError')
      if(base[i]<0||!raw.data[i*4+3])continue
      const x=i%cols,y=Math.floor(i/cols)
      const [r,g,b]=raw.data.subarray(i*4,i*4+3)
      let glyph=extract(image.data,image.width,x*dx,y*dy,(x+1)*dx,(y+1)*dy,
        r*.299+g*.587+b*.114,scratch)
      // A heavy guide line or a watermark can stretch a short code to
      // full cell height. Try the centre again for a single line of text.
      if((!glyph||glyph.h>dy*.56)&&Math.min(dx,dy)>=14){
        const inner=extract(image.data,image.width,(x+.045)*dx,(y+.12)*dy,(x+.955)*dx,(y+.88)*dy,
          r*.299+g*.587+b*.114,scratch,false,true)
        if(inner&&inner.h<dy*.52&&inner.w>=inner.h)glyph=inner
      }
      if(!glyph)continue
      // Small-code results include a colour tie-breaker, so the swatch
      // must be part of their key even when the printed shapes coincide.
      let key=glyph.w+','+glyph.h+':'+(glyph.h<=7?base[i]:'')+':'
      for(const v of glyph.fine)key+=String.fromCharCode(128+Math.round(v*320))
      let guess=cache.get(key)
      if(!guess){
        templates??=cellMatcher(atlas(vocabulary))
        guess=templates(glyph,scores)
        const compact=glyph.h<=7&&Math.min(dx,dy)>=14
        if(compact){
          let baseScore=scores[base[i]]
          // A second pass at screen sizes. Keep a good original match if
          // a reduced template has little separation from its runner-up.
          if(guess.score<.81||guess.margin<.025){
            small??=cellMatcher(reducedAtlas(vocabulary))
            const reduced=small(glyph,scores)
            baseScore=Math.max(baseScore,scores[base[i]])
            if(reduced.score>guess.score)guess=reduced
          }
          guess={...guess,compact,baseScore}
        }
        if(cache.size<4096)cache.set(key,guess)
      }
      const {id,score,margin}=guess
      if(id<0)continue
      if(guess.compact)repeat.add(i,r,g,b,glyph,guess)
      if(guess.compact&&score>=.6||glyph.h>=8&&score>=.77){
        const {baseScore=0}=guess
        // Colour can break a near-tie only when its own template matched.
        if(id!==base[i]&&baseScore>=.625&&baseScore>=score-.07&&
          Math.hypot(rgb[base[i]][0]-r,rgb[base[i]][1]-g,rgb[base[i]][2]-b)<14){
          out[i]={id:base[i],score:baseScore,margin:0,auto:true}
        }
        if(id<palette.length&&score>=.65){
          const group=cluster(id,r,g,b)
          group.count++
          if(score>=.76&&margin>=.018)group.clear++
          pending.push({i,id,group,score,margin,h:glyph.h})
        }
      }
      if(score<.69)continue
      const strong=glyph.h>=7&&score>=.845&&margin>=.023||
        guess.compact&&glyph.h>=6&&score>=.835&&margin>=.04||
        glyph.h>=8&&score>=.81&&margin>=.075
      if(id>=palette.length){
        if(strong)out[i]={id:null,outside:vocabulary[id].code,score,margin,auto:false}
        continue
      }
      const distance=k=>Math.hypot(rgb[k][0]-r,rgb[k][1]-g,rgb[k][2]-b)
      const same=id===base[i],dist=distance(id)
      if(!same&&!strong)continue
      if(same&&score<.78&&margin<.025)continue
      const auto=same||strong&&dist<=55&&dist-distance(base[i])<=36&&
        (glyph.h>7||smallChange(palette,base[i],id,distance(base[i]),dist,score,margin))
      out[i]={id,score,margin,auto}
    }
    for(const {i,id,group,score,margin,h} of pending){
      if(out[i]||group.count<3||group.clear<2)continue
      if(id===base[i]){
        out[i]={id,score,margin,auto:true}
      }else if(h>=6&&score>=.74&&(margin>=.012||group.clear>=5)||
        h===5&&group.clear>=4&&score>=.75&&margin>=.018){
        const [r,g,b]=raw.data.subarray(i*4,i*4+3)
        const distance=k=>Math.hypot(rgb[k][0]-r,rgb[k][1]-g,rgb[k][2]-b)
        const dist=distance(id)
        if(dist<=(h===5?35:48)&&dist-distance(base[i])<=34){
          const auto=h>7||smallChange(palette,base[i],id,distance(base[i]),dist,score,margin)
          out[i]={id,score,margin,auto}
        }
      }
    }
    repeat.apply()
    return out
  }
  return {recognizeBeadCodes,legendMatcher}
})()
