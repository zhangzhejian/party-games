import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,move} from '../public/strategy.js'
import {longest,awards,score,snapshot,checkWin,capacity,actor,rollOf} from '../public/voyage.js'
import {fields} from '../public/table.js'
function state(){
  const g=fresh([0,1,2].map(id=>({id,name:String(id)})))
  Object.assign(g,{phase:'act',moves:2,setup:null,round:2})
  for(const s of g.seats)s.hand.fill(4)
  return g
}
function build(g,i,owner=0,k='city'){
  const group=k==='road'?g.roads:g.houses
  group[i]={owner,color:owner,k}
}
const roads=(g,who,ids)=>ids.forEach(i=>build(g,i,who,'road'))
function valid(g,m,id=actor(g),dice=[3,4]){
  assert.equal(move(g,id,m,()=>dice.shift()),undefined)
}
function invalid(g,m,id=actor(g)){
  const before=structuredClone(g)
  assert(move(g,id,m))
  assert.deepEqual(g,before)
}
test('三城 6 分，村升城净增 1，到 10 分立即结束',()=>{
  const g=state(),s=g.seats[0]
  for(const i of [0,2,4])build(g,i)
  checkWin(g)
  assert.equal(score(g,s).total,6)
  assert.equal(g.phase,'act')
  build(g,6);build(g,8,0,'village')
  assert.equal(score(g,s).total,9)
  valid(g,{type:'place',index:8,k:'city'})
  assert.equal(score(g,s).total,10)
  assert.deepEqual(g.winners,[0])
  invalid(g,{type:'end'})
})
test('路长不重复计算分叉与闭环，被截断后失去奖励',()=>{
  const g=state()
  roads(g,0,[0,1,10])
  assert.equal(longest(g,0),2)
  delete g.roads[10]
  roads(g,0,[2,3,4])
  awards(g)
  assert.equal(score(g,g.seats[0]).route,2)
  build(g,2,1,'village')
  awards(g)
  assert.equal(g.seats[0].route,3)
  assert.equal(g.roadLeader,null)
  delete g.houses[2]
  roads(g,0,[5,10])
  assert.equal(longest(g,0),7)
})
test('等长保留原主，超过后转移，非自己回合达标要等到接手',()=>{
  const g=state()
  roads(g,1,[0,1,2,3,4])
  awards(g)
  roads(g,0,[6,15,11,12,13])
  awards(g)
  assert.equal(g.roadLeader,1)
  roads(g,0,[14])
  awards(g)
  assert.equal(g.roadLeader,0)
  for(const i of [15,17,22,24])build(g,i,1)
  build(g,10,2,'village')
  awards(g)
  assert.equal(g.roadLeader,1)
  checkWin(g)
  assert.equal(g.phase,'act')
  valid(g,{type:'end'})
  assert.deepEqual(g.winners,[1])
})
test('隐藏胜利分数卡买入立即获胜，牌库和他人手牌不下发，结算时公开胜利分数卡得分',()=>{
  const g=state()
  for(const i of [0,2,4,6])build(g,i)
  g.seats[0].cards=[{kind:'beacon',round:1}]
  g.pile=['beacon']
  const view=snapshot(g,2)
  assert.equal(score(view,view.seats[0]).total,8)
  assert(!view.pile&&!view.seats[0].cards&&!view.seats[0].hand)
  assert.equal(view.seats[0].cardCount,1)
  invalid(g,{type:'play',index:0})
  valid(g,{type:'buy'})
  assert.deepEqual(g.winners,[0])
  const end=snapshot(g,1)
  assert.equal(score(end,end.seats[0]).total,10)
  assert(!end.seats[0].cards)
})
test('新购牌下回合可用，每回合限用一次，骑士卡移动强盗并争夺奖励',()=>{
  const g=state()
  g.pile=['escort']
  valid(g,{type:'buy'})
  invalid(g,{type:'buy'})
  invalid(g,{type:'play',index:0})
  g.seats[0].guards=2
  g.seats[0].cards.push({kind:'fair',round:1})
  g.round++;g.phase='roll';g.pirate=0
  valid(g,{type:'play',index:0})
  assert.equal(g.phase,'pirate')
  valid(g,{type:'pirate',index:1})
  assert.equal(g.pirate,1)
  assert.equal(g.phase,'roll')
  assert.equal(g.guardLeader,0)
  assert.equal(score(g,g.seats[0]).total,2)
  invalid(g,{type:'play',index:0})
  g.seats[1].guards=3;awards(g)
  assert.equal(g.guardLeader,0)
  g.seats[1].guards=4;awards(g)
  assert.equal(g.guardLeader,1)
})
test('七点无产出，依次弃牌，不能偷非邻居或重复封锁，封锁地不生产',()=>{
  const g=state()
  assert(fields.every(f=>rollOf(f)!==7))
  g.phase='roll';g.pirate=2
  g.seats[0].hand=[8,0,0,0,0]
  g.seats[1].hand=[0,10,0,0,0]
  g.seats[2].hand=[1,1,1,1,1]
  build(g,0,1)
  assert.equal(capacity(g,g.seats[1]),9)
  valid(g,{type:'roll'})
  assert.deepEqual(g.discard,[0,1])
  assert.equal(g.seats[0].hand[0],8)
  invalid(g,{type:'end'})
  invalid(g,{type:'discard',drop:[0,1,0,0,0]},1)
  invalid(g,{type:'discard',drop:[8,0,0,0,0]})
  valid(g,{type:'discard',drop:[1,0,0,0,0]})
  assert.equal(actor(g),1)
  valid(g,{type:'discard',drop:[0,1,0,0,0]})
  invalid(g,{type:'pirate',index:2})
  invalid(g,{type:'pirate',index:0,victim:2})
  valid(g,{type:'pirate',index:0,victim:1})
  assert.equal(g.seats[1].hand[1],8)
  assert.equal(g.seats[0].hand[1],1)
  assert.equal(g.phase,'act')
  g.phase='roll'
  valid(g,{type:'roll'},0,[2,2])
  assert.equal(g.seats[1].gain[0],0)
})
test('道路建设卡掷骰前后都能增加一次建造机会，用完清零，抽完自动补牌',()=>{
  for(const phase of ['act','roll']){
    const g=state()
    g.phase=phase;g.pile=[]
    g.seats[0].cards.push({kind:'yard',round:1})
    valid(g,{type:'play',index:0})
    if(phase==='roll')valid(g,{type:'roll'},0,[1,1])
    assert.equal(g.moves,3)
    valid(g,{type:'buy'})
    assert.equal(g.pile.length,9)
    valid(g,{type:'end'})
    assert.equal(g.bonus,0)
    valid(g,{type:'roll'},1,[4,4])
    assert.equal(g.moves,2)
  }
})
test('无人需要弃牌时直接封锁，空地不偷，非回合玩家不能操作强盗',()=>{
  const g=state()
  g.phase='roll'
  for(const s of g.seats)s.hand.fill(1)
  valid(g,{type:'roll'})
  assert.equal(g.phase,'pirate')
  invalid(g,{type:'pirate',index:0},1)
  invalid(g,{type:'pirate',index:0,victim:1})
  invalid(g,{type:'buy'})
  valid(g,{type:'pirate',index:0})
  assert.equal(g.pirate,0)
  for(const s of g.seats)assert.deepEqual(s.hand,[1,1,1,1,1])
})
