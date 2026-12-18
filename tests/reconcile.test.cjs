'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../reconcile.js')
const plan=globalThis.planBeadCorrections
const card=['#646464','#706464','#111122','#F1EEDD'].map((hex,i)=>({code:'A'+(i+1),hex}))
const label=(id,score=.97,margin=.11)=>({id,score,margin,auto:false})
function fixture(grid,targets,hits=null){
  const data=new Uint8ClampedArray(grid.length*4)
  grid.forEach((id,i)=>{
    if(id>=0)data.set([...card[id].hex.slice(1).match(/../g).map(s=>parseInt(s,16)),255],4*i)
  })
  return {grid,targets:new Map(targets),changes:new Map(),verified:new Set(),hits,rawGrid:grid.slice(),
    palette:card.slice(),raw:{data,mixed:new Uint8Array(grid.length)}}
}
const moves=spec=>plan(spec).map(({i,from,to})=>[i,from,to])

test('strong labels correct large disagreements only with two explicit targets',()=>{
  const data=fixture([0,0,1,2],[[0,1],[2,2]],[label(2),label(0)])
  const copy=structuredClone(data)
  assert.deepEqual(moves(data),[[0,0,2]])
  assert.match(plan(data)[0].reason,/文字/)
  assert.deepEqual(data,copy)
  for(const targets of [[],[[2,2]],[[0,1]],[[0,2],[2,2]],[[0,1],[2,1]],[[0,1],[2,5]],[[0,1],[2,2.5]]]){
    assert.deepEqual(plan({...data,targets:new Map(targets)}),[])
  }
})

test('blank, hand-corrected, accepted, out-of-card and uncertain labels stay untouched',()=>{
  const data=fixture([-1,0,0,0,0,0,0,0,0],[[0,0],[1,9],[-1,0]],[
    label(1),label(1),label(1),label(1),{id:null,outside:'P2'},label(1,.83),label(1,.97,.01),label(0),label(1)
  ])
  data.changes.set(1,0)
  data.verified.add(2)
  data.raw.data[4*3+3]=0
  for(let i=4;i<9;i++)data.raw.data[4*i]=106
  assert.deepEqual(moves(data),[[8,0,1]])
})

test('a unique close colour can be suggested, but exact samples, mixed swatches and ties cannot',()=>{
  const data=fixture([0,0,0,0,0],[[0,4],[1,1]])
  data.raw.data[4]=101
  data.raw.data[8]=106
  data.raw.data[12]=106
  data.raw.mixed[3]=1
  data.raw.data[16]=104
  assert.deepEqual(moves(data),[[2,0,1]])
  assert.match(plan(data)[0].reason,/底色/)
  data.palette.push({code:'A5',hex:'#6A6A64'})
  assert.deepEqual(moves(data),[],'a third swatch can be ambiguous even when its target is missing')
  data.palette.pop()
  data.palette[1]={code:'A2',hex:data.palette[0].hex}
  assert.deepEqual(moves(data),[],'identical swatch RGBs cannot be distinguished without labels')
})

test('clearer text beats both weaker text and a colour guess without exceeding quotas',()=>{
  const data=fixture([0,0,0,2,2],[[0,1],[1,1],[2,0],[3,2]],[null,label(1,.87),label(1),label(3)])
  data.raw.data[0]=106
  assert.deepEqual(moves(data),[[2,0,1],[3,2,3]])
  data.targets.set(0,2)
  data.targets.set(1,2)
  data.targets.set(3,1)
  assert.deepEqual(moves(data),[[2,0,1],[3,2,3]])
})

test('ties for either endpoint are left unresolved, even if a weaker candidate exists',()=>{
  const data=fixture([0,0,0,2],[[0,1],[1,1],[2,0],[3,2]],[label(1),label(1),null,label(3)])
  data.raw.data[8]=106
  assert.deepEqual(moves(data),[[3,2,3]])
  data.targets.set(1,2)
  data.targets.set(3,1)
  assert.deepEqual(moves(data),[[0,0,1],[1,0,1],[3,2,3]])
  const source=fixture([0,0,1],[[0,1],[2,1],[3,1]],[label(2),label(3)])
  assert.deepEqual(moves(source),[])
  const destination=fixture([0,1,2],[[0,0],[1,0],[3,1]],[label(3),label(3)])
  assert.deepEqual(moves(destination),[])
})

test('a 200 by 200 chart with 500 swatches does not break ties by position',()=>{
  const data=fixture(new Array(40000).fill(0),[[0,1],[1,39999]])
  for(let i=0;i<data.grid.length;i++)data.raw.data[i*4]=106
  while(data.palette.length<500)data.palette.push({code:'C'+data.palette.length,hex:'#000000'})
  assert.deepEqual(moves(data),[])
})
