'use strict'
// Both rectangles are measured in pixels of the same original image.
globalThis.remapReview=function remapReview(from,to,changes,verified,pos=0){
  function axis(d,oldCount,newCount){
    // Use 2 * oldCount * newCount units per pixel so even fractional pitches
    // give exact comparisons at a crop edge or a cell centre.
    const offset=(from.rect[d]-to.rect[d])*2*oldCount*newCount
    const oldStep=(from.rect[d+2]-from.rect[d])*2*newCount
    const newStep=(to.rect[d+2]-to.rect[d])*2*oldCount
    const small=Math.min(oldStep,newStep)
    const similar=Math.max(oldStep,newStep)<=1.25*small
    return Array.from({length:oldCount},(_,i)=>{
      const centre=offset+(i+.5)*oldStep
      const index=Math.max(0,Math.min(newCount-1,Math.floor(centre/newStep)))
      const lost=centre<0||centre>newStep*newCount
      // Old centres are at least one old pitch apart. Within a quarter
      // pitch of a new centre there can only be one, so edits never merge.
      const safe=similar&&Math.abs(centre-(index+.5)*newStep)<=small/4
      return {index,lost,safe}
    })
  }
  const xs=axis(0,from.cols,to.cols),ys=axis(1,from.rows,to.rows)
  function project(i){
    const x=xs[i%from.cols],y=ys[Math.floor(i/from.cols)]
    return {index:y.index*to.cols+x.index,lost:x.lost||y.lost,safe:x.safe&&y.safe}
  }
  // The cursor can snap to the nearest edge. Edits and confirmations cannot.
  const result={changes:new Map(),verified:new Set(),pos:project(pos).index,lost:0,ambiguous:0}
  for(const [i,id] of changes){
    const cell=project(i)
    if(cell.lost)result.lost++
    else if(!cell.safe)result.ambiguous++
    else result.changes.set(cell.index,id)
  }
  for(const i of verified){
    const cell=project(i)
    if(cell.safe)result.verified.add(cell.index)
  }
  return result
}
