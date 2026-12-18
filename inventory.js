'use strict'
// MARD 221 is the first part of 291. The book spans both cards, while a
// receipt for a particular set includes only the colours in that set.
function stockIdentity(source){
  const builtIn=/^MARD (221|291)$/.test(source.brand)
  const colors=builtIn?mard:source.palette
  const key='douhui.stock.v1.'+(builtIn?'MARD':JSON.stringify([source.brand,colors]))
  return {builtIn,colors,key}
}
function stockBook(source,counts){
  const {builtIn,colors,key}=stockIdentity(source)
  const index=new Map(colors.map(({code},i)=>[code.toUpperCase(),i]))
  const need=colors.map(()=>0)
  for(const [i,n] of counts)need[i]=n
  const total=need.reduce((s,n)=>s+n,0)
  const series=colors.map(c=>c.code.match(/^[a-z]+/i)?.[0].toUpperCase()||'')
  const max=9999999, defaultLine=50
  const quantity=n=>Number.isInteger(n)&&n>=0&&n<=max
  const number=s=>/^\d+$/.test(s)&&quantity(+s)?+s:null
  const copy=s=>({values:s.values.slice(),tracked:s.tracked.slice(),threshold:s.threshold})
  function snapshot(values,tracked,threshold=defaultLine){
    if(!Array.isArray(values)||values.length!==colors.length||!values.every(quantity)||!quantity(threshold))throw Error()
    // Before 1.7 an untouched field and an explicit zero were identical.
    if(tracked===undefined)tracked=values.map(v=>v>0)
    if(!Array.isArray(tracked)||tracked.length!==values.length||
      !tracked.every((v,i)=>typeof v==='boolean'&&(v||values[i]===0)))throw Error()
    return {values,tracked,threshold}
  }
  let raw,current,before=null,label='',locked=false
  try{
    raw=localStorage.getItem(key)
    const data=raw===null?{values:colors.map(()=>0)}:JSON.parse(raw)
    current=snapshot(data.values,data.tracked,data.threshold)
    if(typeof data.label==='string')label=data.label
    if(data.before){
      try{before=snapshot(data.before,data.beforeTracked,data.beforeThreshold)}catch{/* Only undo is unavailable. */}
    }
  }catch{
    locked=true
    current=snapshot(colors.map(()=>0))
  }
  function write(next,description,undo=false){
    if(locked)throw Error('本地库存暂时不可写。')
    if(doc!==source)throw Error('图纸已切换，请重新打开库存。')
    const state=copy(snapshot(next.values,next.tracked,next.threshold))
    const prev=undo?null:current
    const json=JSON.stringify({...state,label:description,before:prev?.values??null,
      beforeTracked:prev?.tracked,beforeThreshold:prev?.threshold})
    let conflict
    try{
      conflict=localStorage.getItem(key)!==raw
      if(!conflict)localStorage.setItem(key,json)
    }catch{throw Error('保存失败，本次未记账。请检查浏览器存储空间后重试。')}
    if(conflict)throw Error('其他窗口已更改库存。本次未记账，请重新打开库存核对。')
    raw=json
    before=prev
    current=state
    label=description
  }
  const gap=(s,i)=>Math.max(0,need[i]-s.values[i])
  const low=(s,i)=>s.tracked[i]&&s.values[i]<=s.threshold
  const differs=(s,i)=>s.values[i]!==current.values[i]||s.tracked[i]!==current.tracked[i]
  function stats(s=current){
    const a={stock:0,short:0,missing:0,low:0,known:0,unknownUsed:0,edited:0}
    s.values.forEach((n,i)=>{
      a.stock+=n
      if(s.tracked[i])a.known++
      else if(need[i])a.unknownUsed++
      if(gap(s,i)){a.short++;a.missing+=gap(s,i)}
      if(low(s,i))a.low++
      if(differs(s,i))a.edited++
    })
    return a
  }
  const header='色号,库存（颗）,参考色 HEX,已登记,预警线（颗）'
  function csv(s,buy){
    const lines=[buy?'色号,需补（颗）,参考色 HEX,需用（颗）,库存（颗）':header]
    colors.forEach(({code,hex},i)=>{
      if(!buy||gap(s,i))lines.push((buy?[code,gap(s,i),hex,need[i],s.values[i]]:
        [code,s.values[i],hex,+s.tracked[i],s.threshold]).join(','))
    })
    return '\ufeff'+lines.join('\r\n')+'\r\n'
  }
  function parse(text,draft){
    const next=copy(draft),seen=new Set()
    let extended=false,oldBackup=false,hasHeader=false
    for(const [j,line] of text.split(/\r\n?|\n/).entries()){
      if(!line.trim())continue
      const fields=line.split(/[,，\t]/).map(v=>v.trim().replace(/^"([^"]*)"$/,'$1').trim())
      const [code,value,hex,known,limit]=fields
      if(!hasHeader&&!seen.size&&/^(色号|code)$/i.test(code)&&/^(库存|库存（颗）|数量|stock|count)$/i.test(value)){
        hasHeader=true
        extended=fields.join(',')===header
        oldBackup=fields.join(',')==='色号,库存（颗）,参考色 HEX'
        continue
      }
      const i=index.get(code.toUpperCase())
      if(i===undefined||seen.has(i)||number(value)===null||hex&&hex.toUpperCase()!==colors[i].hex.toUpperCase()||
        (extended?fields.length!==5||!hex||!/^[01]$/.test(known)||known==='0'&&+value!==0||
          number(limit)===null||seen.size&&+limit!==next.threshold:fields.length<2||fields.length>3))
        throw Error('第 '+(j+1)+' 行有误，请检查重复色号、整数库存、色值或预警设置。')
      next.values[i]=+value
      next.tracked[i]=!extended||known==='1'
      if(extended)next.threshold=+limit
      seen.add(i)
    }
    if(!seen.size)throw Error('请按“色号,库存”填写，例如 A1,500。')
    if(oldBackup&&seen.size===colors.length)next.tracked=next.values.map(n=>n>0)
    return {next,ids:[...seen],extended}
  }
  return {key,colors,builtIn,index,need,total,series,max,number,copy,locked,gap,low,differs,stats,write,csv,parse,
    get current(){return current},get before(){return before},get label(){return label}}
}
