import test from 'node:test'
import assert from 'node:assert/strict'
import {fields,nodes,edges,options} from '../public/table.js'
import {table,seat,snapshot,run} from '../table-room.js'

function room(){
  const t=table()
  for(const id of ['a','b','c','d'])seat(t,id,id.toUpperCase())
  return t
}
const place=(k,index,road=false)=>({type:'place',k,index,road})
test('棋盘几何：共享边和路口只记录一次，拓扑完整',()=>{
  assert.equal(new Set(edges.map(e=>[e.a,e.b].sort().join(','))).size,edges.length)
  assert.equal(nodes.reduce((n,v)=>n+v.fields.length,0),6*fields.length)
  assert.equal(nodes.reduce((n,v)=>n+v.links.length,0),2*edges.length)
  for(const e of edges)assert(nodes[e.a].links.includes(e.id)&&nodes[e.b].links.includes(e.id))
  assert(nodes.every(n=>n.links.length===2||n.links.length===3))
})
test('并发落子、升级和移除遵守归属，非法输入不改变棋盘',()=>{
  const t=room()
  assert.equal(seat(t,'e','E'),undefined)
  assert.equal(run(t,'a',place('village',0)),undefined)
  assert.equal(run(t,'b',place('road',0)),undefined)
  const before=structuredClone(t)
  for(const m of [place('village',0),place('city',0),place('remove',0),place('road',0),place('road',-1),place('city',1),place('__proto__',2)])assert(run(t,'b',m))
  assert.deepEqual(t,before)
  assert.deepEqual(options(t,'a','city').map(n=>n.id),[0])
  assert.equal(run(t,'a',place('city',0)),undefined)
  assert.equal(run(t,'b',place('remove',0,true)),undefined)
  assert.equal(t.houses[0].k,'city')
})
test('掷骰收获仅分给相邻棋子，资源和收益明细只发给本人',()=>{
  const t=room()
  const matching=nodes.filter(n=>n.fields.includes(0))
  run(t,'a',place('village',matching[0].id))
  run(t,'b',place('village',matching[1].id))
  run(t,'b',place('city',matching[1].id))
  run(t,'c',{type:'roll'},()=>2)
  assert.deepEqual(t.seats.map(s=>s.hand[0]),[3,4,2,2])
  const other=JSON.parse(JSON.stringify(snapshot(t,'b'))).seats[0]
  assert(!('hand' in other||'gain' in other))
  assert.equal(snapshot(t,'a').seats[0].gain[0],1)
})
test('多方接受同一报价仅一次生效，交易资源守恒，撤销后不能成交',()=>{
  const t=room(),quote={type:'quote',give:0,get:2,num:2,want:1}
  assert(run(t,'a',{...quote,num:-1}))
  assert.equal(run(t,'a',quote),undefined)
  assert(run(t,'a',{type:'stock',index:0,num:-1}))
  const key=t.offer.key
  assert.equal(run(t,'b',{type:'accept',key}),undefined)
  assert(run(t,'c',{type:'accept',key}))
  assert.deepEqual(t.seats[0].hand,[0,2,3,2,2])
  assert.deepEqual(t.seats[1].hand,[4,2,1,2,2])
  run(t,'c',quote)
  assert(run(t,'b',{type:'cancel',key:t.offer.key}))
  const key2=t.offer.key
  run(t,'c',{type:'cancel',key:key2})
  assert(run(t,'d',{type:'accept',key:key2}))
})
