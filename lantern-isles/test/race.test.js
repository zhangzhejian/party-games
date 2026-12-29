import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,choices} from '../public/race.js'
import {tiles,welcome} from '../public/island.js'

function game(n=2){
  return start(Array.from({length:n},(_,id)=>({id,name:'P'+id})))
}
function move(g,m,roll){
  assert.equal(play(g,g.turn,m,roll),undefined,JSON.stringify(m))
}
function build(g,id,k='tower'){move(g,{type:'build',id,k})}
function setup(n=2){
  const g=game(n)
  for(const id of [61,69,0,12].slice(0,n))build(g,id)
  return g
}
test('岛上格子互相连通，出生点都落在海岸上',()=>{
  const seen=new Set([0])
  for(const id of seen)for(const next of tiles[id].near){
    assert(tiles[next].near.includes(id));seen.add(next)
  }
  assert.equal(seen.size,tiles.length)
  assert(Object.keys(welcome()).every(i=>tiles[i]))
  assert.equal(setup(4).phase,'roll')
})
test('越权操作和非法地块不会修改棋盘',()=>{
  const g=game(),before=structuredClone(g)
  assert(play(g,1,{type:'build',id:61,k:'tower'}))
  assert(play(g,0,{type:'build',id:37,k:'tower'}))
  assert(play(g,0,{type:'build',id:61,k:'house'}))
  assert(play(g,0,{type:'roll'}))
  assert.deepEqual(g,before)
})
test('三人交易只成交一次，资源守恒，禁止负库存',()=>{
  const g=setup(3)
  move(g,{type:'roll'},()=>1)
  const total=()=>g.seats.map(s=>s.hand).reduce((v,h)=>v.map((x,i)=>x+h[i]))
  const before=total()
  move(g,{type:'trade',give:0,get:1})
  assert.equal(play(g,2,{type:'accept',key:1}),undefined)
  assert(play(g,1,{type:'accept',key:1}))
  assert.deepEqual(total(),before)
  move(g,{type:'bank',give:0,get:1})
  assert(play(g,0,{type:'bank',give:0,get:1}))
  assert.deepEqual(g.seats[0].hand,[0,4,1])
})
test('两人从开局到结算，房屋加成、道路连接、灯塔距离和终局锁定',()=>{
  const g=setup()
  const row=tiles.filter(t=>t.r===7&&t.c>=2&&t.c<=5)
  move(g,{type:'roll'},()=>6)
  assert.deepEqual(choices(g,'tower'),[])
  build(g,row[1].id,'house')
  assert(!choices(g,'tower').includes(row[2].id))
  move(g,{type:'end'})
  move(g,{type:'roll'},()=>4)
  assert.equal(g.seats[0].hand[0],4)
  move(g,{type:'end'})
  move(g,{type:'roll'},()=>2)
  build(g,row[2].id,'path')
  assert(choices(g,'tower').includes(row[3].id))
  assert(play(g,0,{type:'build',k:'tower',id:row[3].id}))
  move(g,{type:'bank',give:0,get:2})
  build(g,row[3].id)
  assert.equal(g.phase,'done')
  assert.equal(g.turn,0)
  assert(play(g,0,{type:'end'}))
})
test('航季上限会结算平局',()=>{
  const g=setup()
  for(let i=0;i<48;i++){
    move(g,{type:'roll'});move(g,{type:'end'})
  }
  assert.equal(g.phase,'done')
  assert.match(g.log,/平局/)
})
