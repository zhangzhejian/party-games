import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,move,legal,counts,afford} from '../public/strategy.js'
import {score} from '../public/voyage.js'
import {computer} from '../opponents.js'
const roster=['A','B','C','D'].map((name,id)=>({id,name}))
function act(g,m){assert.equal(move(g,g.seats[g.turn].id,m,()=>3),undefined)}
function begin(){
  const g=fresh(roster.slice(0,2))
  for(let i=0;i<8;i++)act(g,computer(g))
  return g
}
test('选址、顺序和库存校验均由服务端执行',()=>{
  const g=begin()
  assert.equal(g.phase,'roll')
  const before=structuredClone(g)
  assert(move(g,1,{type:'roll'}))
  assert(move(g,0,{type:'place',index:1,k:'road'}))
  assert(move(g,0,{type:'stock',index:0,num:5}))
  assert.deepEqual(g,before)
  act(g,{type:'roll'})
  assert(move(g,0,{type:'roll'}))
  assert.equal(legal(g,'village').length,0)
  const here=legal(g,'city')[0]
  g.seats[0].hand.fill(4)
  assert(afford(g.seats[0],'city'))
  const low=structuredClone(g)
  low.seats[0].hand[4]=0
  assert(move(low,0,{type:'place',k:'city',index:here.id}))
  assert.equal(low.moves,2)
  const m={type:'place',index:legal(g,'road')[0].id,k:'road'}
  act(g,m)
  assert(move(g,0,m))
  act(g,{type:'place',index:here.id,k:'city'})
  assert.equal(counts(g,0).city,1)
  assert.equal(counts(g,0).road,3)
  assert.deepEqual(g.seats[0].hand,[3,2,3,3,1])
  assert.equal(legal(g,'road').length,0)
  assert.equal(g.moves,0)
  act(g,{type:'end'})
  assert.equal(g.turn,1)
})
test('交易必须匹配当次报价，反复成交被拒绝',()=>{
  const g=begin()
  act(g,{type:'roll'})
  g.seats[0].hand[0]=1;g.seats[1].hand[1]=1
  act(g,{type:'quote',give:0,get:1})
  const key=g.offer.key
  assert(move(g,0,{type:'accept',key}))
  assert(move(g,1,{type:'accept',key:key+1}))
  assert.equal(move(g,1,{type:'accept',key}),undefined)
  assert(move(g,1,{type:'accept',key}))
  assert.equal(g.moves,2)
})
test('2 到 4 席轮换先手，电脑用正常操作完成比赛，胜后锁定',()=>{
  for(let n=2;n<=4;n++)for(let first=0;first<n;first++){
    const g=fresh(roster.slice(0,n))
    g.turn=g.first=first
    for(let i=0;i<4*n;i++)act(g,computer(g))
    assert.equal(g.turn,first);assert.equal(g.phase,'roll')
    while(g.phase!=='done'&&g.serial<2000)act(g,computer(g))
    assert.equal(g.phase,'done')
    assert(g.winners.length)
    assert(score(g,g.seats[g.turn]).total>=10)
    assert(move(g,g.turn,{type:'roll'}))
  }
})
test('第 16 轮结束仍未达到 10 分则继续游戏',()=>{
  const g=begin()
  for(let i=0;i<32;i++){act(g,{type:'roll'});act(g,{type:'end'})}
  assert.equal(g.phase,'roll');assert.equal(g.round,17);assert.equal(g.winners,undefined)
})
test('非等量报价按份数原子成交，库存不足和无效数量无副作用',()=>{
  const g=begin()
  act(g,{type:'roll'})
  g.seats[0].hand=[3,0,0,0,0]
  g.seats[1].hand=[0,1,0,0,0]
  const price={type:'quote',give:0,get:1,giveQty:3,getQty:2}
  const before=structuredClone(g)
  for(const field of ['giveQty','getQty'])for(const n of [0,-1,1.5,'2',null,Infinity]){
    assert(move(g,0,{...price,[field]:n}))
    assert.deepEqual(g,before)
  }
  assert(move(g,0,{...price,giveQty:4}))
  act(g,price)
  const key=g.offer.key,quoted=structuredClone(g)
  assert(move(g,1,{type:'accept',key}))
  assert.deepEqual(g,quoted)
  g.seats[1].hand[1]++
  assert.equal(move(g,1,{type:'accept',key,giveQty:1}),undefined)
  assert.deepEqual(g.seats.map(s=>s.hand),[[0,2,0,0,0],[3,0,0,0,0]])
  assert.equal(g.moves,2)
})
test('拒绝报价只影响本席，所有人拒绝后可继续建造',()=>{
  const g=fresh(roster.slice(0,3))
  for(let i=0;i<12;i++)act(g,computer(g))
  act(g,{type:'roll'})
  for(const s of g.seats)s.hand.fill(3)
  act(g,{type:'quote',give:0,get:1})
  const key=g.offer.key
  assert(move(g,0,{type:'decline',key}))
  assert(move(g,1,{type:'decline',key:key+1}))
  assert.equal(move(g,1,{type:'decline',key}),undefined)
  assert(move(g,1,{type:'accept',key}))
  assert(move(g,1,{type:'decline',key}))
  assert.equal(move(g,2,{type:'decline',key}),undefined)
  assert.equal(g.offer,null)
  assert(legal(g,'road').length)
})

test('无效牌序和建筑类型不会改变当前对局',()=>{
  const g=begin()
  act(g,{type:'roll'})
  const before=structuredClone(g)
  for(const value of [null,[],{},[1],{toString:null}]){
    assert(move(g,0,{type:'play',index:value}))
    assert(move(g,0,{type:'place',k:value,index:0}))
  }
  assert.deepEqual(g,before)
})
