// Detect an axis-aligned chart by the two regularly spaced sets of long edges.
// Pixel coordinates are the bounds of the grid, not the outline of the artwork.
(function () {
  'use strict';

  function lines(projection) {
    // A border, title bar or separator may be much stronger than the grid.
    // Use the fifth strongest edge and discount textured backgrounds.
    const sorted = projection.slice().sort();
    const high = sorted[sorted.length - 5], base = sorted[Math.floor(sorted.length * 0.5)];
    if (high < 14 || high < base * 1.45) return [];
    const cutoff = base + (high - base) * 0.5;
    const peaks = [];
    for (let i = 1; i < projection.length; i++) {
      if (projection[i] < cutoff) continue;
      // A thin stroke normally contributes two opposite edges. Coalesce
      // both sides and the occasional gap between antialiased pixels.
      const start = i;
      let strength = projection[i];
      while (projection[i+1] >= cutoff || projection[i+2] >= cutoff) {
        i++;
        strength = Math.max(strength, projection[i]);
      }
      if (i - start <= 6) peaks.push({at:(start + i) / 2, strength});
    }
    // Larger cells may have wide major lines with a flat center. Join their
    // edges only if normal spacing is large enough to avoid fusing cells.
    if (peaks.length < 2 || peaks[peaks.length-1].at - peaks[0].at <= 10 * (peaks.length-1)) return peaks;
    const merged = [];
    for (const peak of peaks) {
      const prev = merged[merged.length-1];
      if (prev && peak.at - prev.at <= 5.5) {
        prev.at = (prev.at + peak.at) / 2;
        prev.strength = Math.max(prev.strength, peak.strength);
      } else merged.push(peak);
    }
    return merged;
  }

  function lattice(projection,faint=false) {
    const peaks = faint ? strokePeaks(projection) : lines(projection);
    let best = null;
    for (let i = 0; i < peaks.length - 3; i++) {
      const start = peaks[i].at;
      // Try a few possible next lines. Intermediate text or a legend can
      // also cause peaks, but those rarely repeat for a full chart.
      for (let j = i+1; j < Math.min(peaks.length, i+5); j++) {
        let step = peaks[j].at - start;
        if (step < 5) continue;
        const tolerance = Math.min(2.3, step * 0.23);
        let next = j+1, hits = 2, power = peaks[i].strength + peaks[j].strength;
        for (let k = 2; k <= 200 && next < peaks.length; k++) {
          const target = start + step * k;
          while (next < peaks.length && peaks[next].at < target - tolerance) next++;
          if (next >= peaks.length) break;
          if (peaks[next].at > target + tolerance) {
            if (k+1-hits > Math.max(1, k * (faint ? .37 : .24))) break;
            continue;
          }
          const line = peaks[next++];
          hits++;
          power += line.strength;
          step = (line.at - start) / k;
          // A dense sheet loses some thin grid lines during downsampling.
          if (hits < 5 || hits < (k+1) * (faint ? (k<20 ? .76 : .62) : (k<20 ? .9 : .78))) continue;
          const score = power * (hits / (k+1)) ** (faint ? .25 : 1.5);
          if (!best || score > best.score) {
            best = {start, end:line.at, count:k, step, score, strength:power / hits, peaks};
          }
        }
      }
    }
    if (!best) return null;
    // A screenshot cropped exactly to the grid can lose its two outer lines.
    const size = projection.length;
    const tolerance = Math.min(1.5, best.step * 0.15);
    if (Math.abs(best.start - best.step) <= tolerance) {best.start = 0; best.count++;}
    if (Math.abs(size - best.end - best.step) <= tolerance) {best.end = size; best.count++;}
    return best;
  }

  function strokePeaks(projection) {
    const sorted=projection.slice().sort(), peaks=[], high=sorted.at(-5), mid=sorted[sorted.length>>1]
    if(high<18||high<mid*1.55)return peaks
    for(let i=0;i<projection.length;i++){
      const strength=projection[i]
      if(strength<mid+(high-mid)*.145)continue
      let ok=true
      for(let d=1;d<=4;d++)if(projection[i-d]>=strength||projection[i+d]>strength)ok=false
      if(ok)peaks.push({at:i+.5,strength})
    }
    return peaks
  }

  // Look for long light or dark strokes. Three samples along each stroke
  // have to agree on the contrast direction. This suppresses text strokes
  // and the small centre marks printed on some otherwise empty charts.
  function strokeGrid(data,w,h){
    const gray=new Uint8Array(w*h),xs=new Uint16Array(w),ys=new Uint16Array(h)
    for(let k=0;k<gray.length;k++)gray[k]=(77*data[k*4]+150*data[k*4+1]+29*data[k*4+2])>>8
    function thin(k,d,s){
      const a=gray[k]-gray[k-2*d],b=gray[k]-gray[k+2*d]
      if(a*b<=0||Math.min(Math.abs(a),Math.abs(b))<6)return 0
      const left=gray[k+4*s]-gray[k+4*s-2*d],right=gray[k-4*s]-gray[k-4*s+2*d]
      return left*a>0&&right*b>0&&Math.abs(left)>=5&&Math.abs(right)>=5?1:0
    }
    for(let y=4;y<h-4;y++)for(let x=4;x<w-4;x++){
      const k=x+y*w
      xs[x]+=thin(k,1,w)
      ys[y]+=thin(k,w,1)
    }
    const X=lattice(xs,true),Y=lattice(ys,true)
    if(!X||!Y||X.count<8||Y.count<8)return null
    // Weak lines alone are insufficient, but their pitch can still be
    // verified against four independent coordinate bands after scaling.
    const coverage=Math.min(X.strength/(Y.end-Y.start),Y.strength/(X.end-X.start))
    if(coverage<.08)return null
    // Dense grids sometimes yield only the heavy rules on one axis. Try
    // the smaller pitch, but only accept it with a complete numbered frame.
    const [coarse,fine]=X.step>Y.step?[X,Y]:[Y,X]
    const divisor=Math.round(coarse.step/fine.step)
    if(divisor>1){
      if(divisor>10||Math.abs(coarse.step/divisor-fine.step)>.03*fine.step)return null
      coarse.count*=divisor
      coarse.step/=divisor
      if(coarse.count>204)return null
    }
    if(Math.abs(X.step-Y.step)>Math.max(.7,Math.min(X.step,Y.step)*.06))return null
    // Fit sub-pixel pitch from many interior lines. A single thick outer
    // border otherwise shifts every sample in small cells.
    function fit(axis){
      const pts=[]
      const pitch=(axis.end-axis.start)/axis.count
      for(const p of axis.peaks){
        const t=(p.at-axis.start)/pitch,i=Math.round(t)
        if(i<0||i>axis.count||Math.abs(t-i)*pitch>2.4)continue
        pts.push([i,p.at])
      }
      let mx=0,my=0,n=0,d=0
      for(const [x,y] of pts){mx+=x;my+=y}
      mx/=pts.length;my/=pts.length
      for(const [x,y] of pts){n+=(x-mx)*(y-my);d+=(x-mx)**2}
      if(!d)return
      axis.step=n/d
      axis.start=my-mx*axis.step
      axis.end=axis.start+axis.step*axis.count
    }
    fit(X);fit(Y)
    // Some charts print coordinates on continuous strips with almost no
    // internal grid lines. Search both inside and outside the measured
    // lattice for matching bands, including across missed outer rows.
    function symbol(x,y,dx,dy,stride,cross){
      const at=(u,v)=>gray[Math.floor(x+dx*u)*stride+Math.floor(y+dy*v)*cross]
      const corners=[at(.12,.12),at(.88,.12),at(.12,.88),at(.88,.88)]
      const light=Math.max(...corners)
      if(light<96||light-Math.min(...corners)>120)return null
      let count=0
      for(let u=.26;u<.76;u+=1/dx)for(let v=.25;v<.77;v+=1/dy)if(at(u,v)<light-52)count++
      return {light,count}
    }
    function strips(axis,other,stride,cross,size){
      const bands=[[],[]]
      const inset=Math.min(8,Math.floor(axis.count*.25))
      const lo=Math.max(-200,Math.ceil(-axis.start/axis.step-.1))
      const hi=Math.min(axis.count+200,Math.floor((size-axis.start)/axis.step+.1))
      for(let i=lo;i<hi;i++){
        if(i>=inset&&i<axis.count-inset)continue
        const edge=axis.start+i*axis.step
        let n=0,total=0,total2=0,ink=0,most=0
        for(let j=1;j<other.count-1;j++){
          const pos=other.start+j*other.step
          const mark=symbol(edge,pos,axis.step,other.step,stride,cross)
          if(!mark||mark.count<2)continue
          const {light,count}=mark
          n++;total+=light;total2+=light*light;ink+=count;most=Math.max(most,count)
        }
        if(n<(other.count-2)*.75||total2/n-(total/n)**2>12**2||most<1.1*ink/n)continue
        bands[i<inset?0:1].push({i,tone:total/n,rate:n/(other.count-2)})
      }
      return bands
    }
    const lanes=[...strips(X,Y,1,w,w),...strips(Y,X,w,1,h)]
    // Match all four bands, preferring the outermost high-coverage
    // sequence. A row filled with the same code can mimic one band.
    lanes[1].reverse()
    lanes[3].reverse()
    let frameScore=0,numbered=null
    for(const anchor of lanes[0]){
      const sides=lanes.map(lane=>{
        let best=null
        for(const item of lane){
          if(Math.abs(anchor.tone-item.tone)>10)continue
          if(!best||best.rate<item.rate)best=item
        }
        return best
      })
      if(sides.some(v=>!v))continue
      const [x0,x1,y0,y1]=sides.map(v=>v.i)
      const cols=x1-x0-1,rows=y1-y0-1
      if(cols<4||rows<4||cols>200||rows>200)continue
      const score=sides.reduce((n,v)=>n+v.rate,0)
      if(score<=frameScore)continue
      // Axis numbers stop at the corners. In contrast, a repeated bead
      // code on all the outside rows usually also occupies the corners.
      let blank=0
      for(const x of [x0,x1])for(const y of [y0,y1]){
        const mark=symbol(X.start+X.step*x,Y.start+Y.step*y,X.step,Y.step,1,w)
        if(mark&&mark.count<2)blank++
      }
      if(blank<3)continue
      frameScore=score
      numbered={x0,x1,y0,y1,cols,rows}
    }
    if(numbered){
      const {x0,x1,y0,y1,cols,rows}=numbered
      // Refit over the extended span when a long run of lines was
      // missing. A small pitch error accumulates over many cells.
      function extent(axis,first,last){
        const start=axis.start+first*axis.step,end=axis.start+last*axis.step
        if(first>=-1&&last<=axis.count+1)return [start,end]
        const extended={...axis,start,end,count:last-first}
        fit(extended)
        return [extended.start,extended.end]
      }
      const [left,right]=extent(X,x0+1,x1).map(Math.round)
      const [top,bottom]=extent(Y,y0+1,y1).map(Math.round)
      return {out:{left,top,right,bottom,cols,rows},frame:true,numbered:true}
    }
    if(divisor>1||coverage<.27)return null
    // Distinguish a numbered frame from a strip of actual beads by its
    // repeated uniform corners and high-contrast central numerals.
    function side(a,o,stride,cross,dir,size,projection){
      const start=dir===1?a.start:a.end,step=a.step*dir
      function sample(i){
        const edge=start+step*i
        if(edge+step*.9>size||edge+step*.9<0||edge+step*.1>size||edge+step*.1<0)return [0,0]
        let good=0,label=0,n=0,sum=0,square=0,strokes=0,darkest=0
        for(let j=1;j<o.count-1;j++){
          const line=o.start+j*o.step
          if(line<3||line+o.step>(cross===1?w:h)-2)continue
          n++
          const at=(u,v)=>Math.floor(edge+step*u)*stride+Math.floor(line+o.step*v)*cross
          for(const u of [.25,.5,.75]){
            const k=at(u,0)
            for(let s=-1;s<=1;s++){
              const p=k+s*cross
              if(Math.abs(gray[p]-gray[p-cross])>=9||Math.abs(gray[p]-gray[p+cross])>=9){good++;break}
            }
          }
          const v=[gray[at(.2,.2)],gray[at(.8,.2)],gray[at(.2,.8)],gray[at(.8,.8)]]
          const light=Math.min(...v)
          if(light<100||Math.max(...v)-light>33)continue
          let dark=0
          for(let u=.32;u<.69;u+=1/a.step)for(let z=.24;z<.78;z+=1/o.step)if(gray[at(u,z)]<light-64)dark++
          if(dark>=3){label++;sum+=light;square+=light*light;strokes+=dark;darkest=Math.max(darkest,dark)}
        }
        const uniform=label&&square/label-(sum/label)**2<12**2&&darkest>1.12*strokes/label
        return [good/(3*n||1),uniform?label/n:0,label?sum/label:0]
      }
      let off=0
      while(off<3&&sample(off)[0]<.31)off++
      if(off===3)off=0
      if(off===0&&sample(-1)[0]>.52){
        const k=Math.round(start-step)
        if(Math.max(...projection.slice(Math.max(0,k-2),k+2))>a.strength*.085)off--
      }
      // Coordinates can be printed on a coloured band. A sequence of
      // similarly labelled rows in the artwork is not a single band.
      for(let j=-1;j<=3;j++){
        const [support,labels,tone]=sample(j)
        if(labels<=.67||support<=.47)continue
        const [,next,inside]=sample(j+1)
        if(next>.67&&Math.abs(inside-tone)<12)break
        return {off,coordinate:j+1,tone}
      }
      return {off,coordinate:null}
    }
    const bounds=[side(X,Y,1,w,1,w,xs),side(Y,X,w,1,1,h,ys),side(X,Y,1,w,-1,w,xs),side(Y,X,w,1,-1,h,ys)]
    const bands=bounds.filter(v=>v.coordinate!==null)
    const match=bands.find(b=>bands.filter(p=>Math.abs(p.tone-b.tone)<12).length>=3)
    const frame=!!match
    const [l,t,r,b]=bounds.map(v=>frame&&Math.abs(v.tone-match.tone)<12?v.coordinate:v.off)
    const out={left:Math.max(0,Math.round(X.start+X.step*l)),top:Math.max(0,Math.round(Y.start+Y.step*t)),
      right:Math.min(w,Math.round(X.end-X.step*r)),bottom:Math.min(h,Math.round(Y.end-Y.step*b)),
      cols:X.count-l-r,rows:Y.count-t-b}
    if(out.right<=out.left||out.bottom<=out.top||out.cols<4||out.rows<4||out.cols>200||out.rows>200)return null
    return {out,frame}
  }

  function original(imageData) {
    const {width:w, height:h, data} = imageData || {};
    if (![w,h].every(n => Number.isInteger(n) && n >= 20 && n <= 2048)
        || data?.length !== w*h*4) return null;
    const xs = new Uint16Array(w), ys = new Uint16Array(h);
    function edge(a,b) {
      if (data[a+3] < 96 && data[b+3] < 96) return false;
      return Math.abs(data[a] - data[b]) >= 8 || Math.abs(data[a+1] - data[b+1]) >= 8
        || Math.abs(data[a+2] - data[b+2]) >= 8 || Math.abs(data[a+3] - data[b+3]) >= 32;
    }
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 4) {
      if (x && edge(p, p-4)) xs[x]++;
      if (y && edge(p, p-4*w)) ys[y]++;
    }
    const x = lattice(xs), y = lattice(ys);
    if (!x || !y) return null;
    // Reject a title separator that happened to align with the grid.
    // The orthogonal lines must still be present within each outside cell.
    function trim(axis, other, stride, cross) {
      function supported(start) {
        let hits = 0;
        for (let i = 1; i < other.count; i++) {
          const line = Math.round(other.start + i * (other.end-other.start)/other.count);
          for (const fraction of [0.3,0.5,0.7]) {
            const pos = Math.floor(start + fraction * axis.step) * stride;
            for (let j = line-1; j <= line+1; j++) {
              const p = pos + j * cross;
              if (edge(p,p-cross)) {hits++;break;}
            }
          }
        }
        return hits >= 3 * (other.count-1) * 0.4;
      }
      function snap(at) {
        const match = axis.peaks.find(line => Math.abs(line.at - at) <= 2);
        return match ? match.at : at;
      }
      if (!supported(axis.start)) {
        axis.start = snap(axis.start + axis.step);
        axis.count--;
      }
      if (!supported(axis.end-axis.step)) {
        axis.end = snap(axis.end - axis.step);
        axis.count--;
      }
    }
    trim(x,y,4,4*w);
    trim(y,x,4*w,4);
    if (x.count < 4 || y.count < 4 || x.count > 200 || y.count > 200
        || Math.abs(x.step-y.step) > Math.max(1, Math.min(x.step,y.step) * 0.16)
        || x.strength < (y.end-y.start) * 0.48 || y.strength < (x.end-x.start) * 0.48) return null;
    return {left:Math.round(x.start), top:Math.round(y.start), right:Math.round(x.end),
      bottom:Math.round(y.end), cols:x.count, rows:y.count};
  };
  globalThis.detectBeadGrid=function detectBeadGrid(imageData){
    const old=original(imageData),{width:w,height:h,data}=imageData||{}
    if(![w,h].every(n=>Number.isInteger(n)&&n>=80&&n<=2048)||data?.length!==w*h*4)return old
    const candidate=strokeGrid(data,w,h)
    if(!candidate)return old
    const {out,frame}=candidate
    // Preserve existing edge sampling when both methods already agree.
    if(candidate.numbered&&old&&old.cols===out.cols&&old.rows===out.rows&&
      ['left','top','right','bottom'].every(k=>Math.abs(old[k]-out[k])<=1))return old
    if(!old||frame||out.cols*out.rows>old.cols*old.rows*1.35)return out
    return old
  }
})();
