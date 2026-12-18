'use strict'
// Make suggestions only. A target constrains how many substitutions are
// possible, but the source image must independently support each position.
globalThis.planBeadCorrections=function planBeadCorrections({grid,targets,changes,verified,hits,rawGrid,palette,raw}){
  if(!targets?.size)return []
  const size=palette.length,counts=new Int32Array(size)
  for(const id of grid)if(id>=0)counts[id]++
  const extra=new Int32Array(size),missing=new Int32Array(size)
  for(const [id,n] of targets){
    if(!Number.isInteger(id)||id<0||id>=size||!Number.isInteger(n)||n<0||n>grid.length)continue
    const delta=counts[id]-n
    if(delta>0)extra[id]=delta
    if(delta<0)missing[id]=-delta
  }
  if(!extra.some(Boolean)||!missing.some(Boolean))return []

  const rgb=palette.map(c=>[1,3,5].map(p=>parseInt(c.hex.slice(p,p+2),16)))
  const levels=[[],[],[]]
  for(let i=0;i<grid.length;i++){
    const from=grid[i],p=i*4
    if(!extra[from]||changes.has(i)||verified.has(i)||rawGrid[i]!==from||!raw.data[p+3])continue
    const hit=hits?.[i]
    if(hit){
      // A rejected or out-of-card label must not silently become a colour guess.
      const to=hit.id
      if(!hit.outside&&missing[to]&&hit.score>=.845&&hit.margin>=.023){
        const level=hit.score>=.92&&hit.margin>=.05?0:1
        levels[level].push({i,from,to,reason:'格内文字与缺少的色号一致'})
      }
      continue
    }
    if(raw.mixed?.[i])continue
    // Reuse the review's near-tie threshold. Require a unique alternative
    // across the entire palette, including colours missing from the table.
    const d=id=>(rgb[id][0]-raw.data[p])**2+(rgb[id][1]-raw.data[p+1])**2+(rgb[id][2]-raw.data[p+2])**2
    const current=d(from)
    if(current<9||current>22**2)continue
    let to=-1,best=Infinity,second=Infinity
    for(let k=0;k<size;k++){
      if(k===from)continue
      const distance=d(k)
      if(distance<best){second=best;best=distance;to=k}
      else if(distance<second)second=distance
    }
    if(!missing[to]||best>22**2||best>current+30||Math.sqrt(second)-Math.sqrt(best)<3)continue
    // Some custom cards use identical screen colours for distinct codes.
    if(rgb[from].every((v,k)=>Math.abs(v-rgb[to][k])<=2))continue
    levels[2].push({i,from,to,reason:'底色接近，只有一个近似候选'})
  }

  // Reserve both endpoints of each tier before considering weaker evidence.
  // If a tie cannot fit, leave those cells for review instead of picking the
  // first positions in scan order or filling their places with weaker guesses.
  const result=[]
  for(const level of levels){
    const candidates=level.filter(({from,to})=>extra[from]>0&&missing[to]>0)
    for(const {from,to} of candidates){extra[from]--;missing[to]--}
    for(const c of candidates)if(extra[c.from]>=0&&missing[c.to]>=0)result.push(c)
  }
  return result
}
