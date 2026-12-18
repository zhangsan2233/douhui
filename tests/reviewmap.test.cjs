'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../reviewmap.js')
const remap=globalThis.remapReview
const grid=(rect,cols=4,rows=3)=>({rect,cols,rows})
const original=grid([10,20,50,80])

test('same grid copies empty corrections, colours, confirmations and cursor without aliasing',()=>{
  const a=grid([73,140,1690,1757],52,52)
  const changes=new Map([[0,-1],[77,0],[2703,290]]),verified=new Set([5,213])
  const r=remap(a,structuredClone(a),changes,verified,2703)
  assert.deepEqual(r,{changes,verified,pos:2703,lost:0,ambiguous:0})
  r.changes.clear();r.verified.clear()
  assert.equal(changes.size,3)
  assert.equal(verified.size,2)
})

test('small adjustments keep edits and whole-cell cropping changes row stride and origin',()=>{
  const changes=new Map([[0,23],[5,-1],[11,2]]),verified=new Set([3,7,8])
  assert.deepEqual(remap(original,grid([11,19,48,82]),changes,verified,7),
    {changes,verified,pos:7,lost:0,ambiguous:0})
  const crop=grid([20,40,50,80],3,2)
  assert.deepEqual(remap(original,crop,changes,verified,0),
    {changes:new Map([[0,-1],[5,2]]),verified:new Set([2]),pos:0,lost:1,ambiguous:0})
  assert.deepEqual(remap(crop,original,new Map([[0,-1],[5,2]]),new Set([2]),5),
    {changes:new Map([[5,-1],[11,2]]),verified:new Set([7]),pos:11,lost:0,ambiguous:0})
})

test('centres on edges are uncertain, outside centres lost, and cursor stays inside',()=>{
  const result=remap(original,grid([5,20,35,80],3,3),new Map([[0,-1],[2,2],[11,3]]),new Set([1,3,7]),11)
  assert.deepEqual(result,{changes:new Map(),verified:new Set(),pos:8,lost:1,ambiguous:2})
  const left=remap(original,grid([15,20,55,80]),new Map([[0,0]]),new Set(),0)
  assert.equal(left.ambiguous,1)
  assert.equal(left.lost,0)
})

test('coalescing edits and large pitch changes never overwrite a neighbour',()=>{
  const changes=new Map([[0,1],[1,2],[2,-1],[3,4]])
  for(const cols of [2,8]){
    const r=remap(original,grid(original.rect,cols),changes,new Set([8]),0)
    assert.equal(r.changes.size,0)
    assert.equal(r.verified.size,0)
    assert.equal(r.ambiguous,4)
    assert.equal(r.lost,0)
  }
})

test('a change in column count only keeps well aligned cells, including fractional pitches',()=>{
  const a=grid([0,0,101,9],10,1),b=grid([0,0,101,9],9,1)
  const r=remap(a,b,new Map([[0,0],[4,1],[5,2],[9,3]]),new Set([1,3,7,8]),9)
  assert.deepEqual(r,{changes:new Map([[0,0],[8,3]]),verified:new Set([1,7]),pos:8,lost:0,ambiguous:2})
})

test('all edits are accounted for and every kept correction projects back to its source',()=>{
  const a=grid([20,17,423,320],41,31)
  const changes=new Map(Array.from({length:a.cols*a.rows},(_,i)=>[i,i]))
  for(let n=30;n<=55;n++){
    const b=grid([n-18,24,421,301],n,30)
    const r=remap(a,b,changes,new Set(),1270)
    assert.equal(r.changes.size+r.ambiguous+r.lost,changes.size)
    const back=remap(b,a,r.changes,new Set(),r.pos)
    assert.equal(back.changes.size,r.changes.size)
    for(const [i,id] of back.changes)assert.equal(i,id)
  }
})
