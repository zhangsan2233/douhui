'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const read=file=>fs.readFileSync(require.resolve('../'+file),'utf8')
const window={}
vm.runInNewContext(read('palette.js'),{window})
const mard=window.BEAD_PALETTES[0].colors
const inventory=new vm.Script(read('inventory.js'),{filename:'inventory.js'})
const key='douhui.stock.v1.MARD'
const card={brand:'MARD 291',palette:mard}
const custom={brand:'自选',palette:mard.slice(0,3)}
function session(){
  const store=new Map()
  const context=vm.createContext({mard,localStorage:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
  }})
  inventory.runInContext(context)
  const open=(doc=card,counts=[])=>{context.doc=doc;return context.stockBook(doc,counts)}
  return {store,open}
}

test('1.6 balances and undo survive migration, MARD cards share the entire book',()=>{
  const {store,open}=session()
  const values=mard.map(()=>0)
  values[290]=80
  store.set(key,JSON.stringify({values,before:values.map(n=>n/2),label:'旧库存'}))
  const b=open({brand:'MARD 221',palette:mard.slice(0,221)})
  assert.equal(b.stats().known,1)
  assert.equal(b.stats().low,0)
  assert.equal(b.stats(b.before).low,1)
  b.write(b.before,'撤回',true)
  const restored=open()
  assert.equal(restored.current.values[290],40)
  assert.equal(restored.before,null)
  assert.equal(restored.label,'撤回')
})

test('legacy backup zeros stay unknown, explicit zeros count, thresholds survive CSV and undo',()=>{
  const {open}=session()
  const b=open(custom,[[0,12],[1,2],[2,4]])
  const rows=custom.palette.map(({code,hex},i)=>[code,i?0:10,hex].join(','))
  const legacy=b.parse('色号,库存（颗）,参考色 HEX\n'+rows.join('\n'),b.current).next
  assert.equal(b.stats(legacy).known,1)
  const next=b.parse('\ufeffcode,stock\r\n"a2",0',legacy).next
  next.threshold=10
  assert.deepEqual(structuredClone(b.stats(next)),{stock:10,short:3,missing:8,known:2,low:2,unknownUsed:1,edited:2})
  const backup=b.csv(next,false)
  assert.deepEqual(b.parse(backup,b.current).next,next)
  b.write(next,'盘点')
  const edit=b.copy(next)
  edit.threshold=0
  edit.tracked[2]=true
  b.write(edit,'修改')
  const saved=open(custom)
  assert.equal(saved.stats().low,2)
  assert.equal(saved.low(saved.current,0),false)
  saved.write(saved.before,'撤回',true)
  const restored=open(custom)
  assert.equal(restored.csv(restored.current,false),backup)
})

test('invalid imports and shopping lists never change the draft',()=>{
  const b=session().open(custom,[[0,30]])
  const draft=b.parse('A1,10',b.current).next
  const csv=b.csv(draft,false)
  for(const invalid of ['','A1,','A1,-1','A1,1.5','A1,10000000','A1,5\na1,6','A1,5\nZZ,9',
    'A1,1,#FFFFFF',b.csv(draft,true),csv.replace(',1,50',',0,50'),csv.replace(',0,50',',1,51'),
    csv.replace(',0,50',',2,50'),csv.replaceAll(',50\r',',-1\r')]){
    assert.throws(()=>b.parse(invalid,draft))
    assert.equal(b.csv(draft,false),csv)
  }
})

test('custom books are separate by brand and swatch, stale tabs cannot overwrite a save',()=>{
  const {open}=session()
  const a=open(custom),b=open(custom)
  a.write(a.parse('A1,25',a.current).next,'盘点')
  assert.throws(()=>b.write(b.current,'过期记录'),/其他窗口/)
  assert.equal(open({...custom,brand:'其他'}).stats().stock,0)
  assert.equal(open({...custom,palette:[{code:'A1',hex:'#000000'},...custom.palette.slice(1)]}).stats().stock,0)
  assert.equal(open().stats().stock,0)
  assert.throws(()=>a.write(a.current,'已切换'),/图纸/)
  assert.equal(open(custom).stats().stock,25)
})

test('corrupt records are read-only, damaged undo alone does not invalidate balances',()=>{
  const {store,open}=session()
  const values=mard.map(()=>0)
  for(const raw of ['{','{"values":[]}',JSON.stringify({values,threshold:-1}),
    JSON.stringify({values,tracked:values}),JSON.stringify({values:values.map(()=>1),tracked:values.map(()=>false)})]){
    store.set(key,raw)
    const b=open()
    assert.ok(b.locked)
    assert.throws(()=>b.write(b.current,'覆盖'))
    assert.equal(store.get(key),raw)
  }
  store.set(key,JSON.stringify({values,before:[1]}))
  const b=open()
  assert.equal(b.locked,false)
  assert.equal(b.before,null)
})
