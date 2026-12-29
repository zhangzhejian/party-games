import test from 'node:test'
import assert from 'node:assert/strict'
import {nodes,fields,edges,goods} from '../public/table.js'
import {practiceTable,prices,counts,fresh,move} from '../public/strategy.js'
import {production,rollOf,score,snapshot,rateFor,desert} from '../public/voyage.js'

test('全部教学步骤可重建，点错目标或重复操作不改变局面',()=>{
  const table=practiceTable(),restored=practiceTable()
  let automatic=0
  for(let i=0;i<table.length;i++){
    restored.seek(i)
    assert.equal(table.step,i)
    assert.deepEqual(restored.board,table.board)
    const before=structuredClone(table.board)
    assert.ok(table.advance({...table.action,type:'wrong'}))
    if('index' in table.action)assert.ok(table.advance({...table.action,index:-1}))
    assert.deepEqual(table.board,before)
    assert.equal(table.advance(table.action),undefined)
    while(table.automatic){
      automatic++
      assert.equal(table.advance(),undefined)
    }
  }
  assert.equal(automatic,8)
  assert.equal(table.step,16)
  assert.ok(table.advance({type:'roll'}))
  for(const i of [-1,Infinity,1.2,17,NaN]){
    table.seek(i)
    assert.equal(table.step,0)
    assert.deepEqual(table.board.houses,{})
  }
})
test('倒序选址、港口交易、对手发牌和强盗沿用对局规则',()=>{
  const t=practiceTable()
  const hand=i=>{t.seek(i);return t.board.seats[0].hand}
  assert.deepEqual(hand(2),[0,0,0,0,0])
  assert.equal(t.board.setup.pass,2)
  assert.deepEqual(hand(3),[1,2,0,0,0])
  t.seek(4)
  for(const s of t.board.seats){
    const pieces=counts(t.board,s.id)
    assert.equal(pieces.village,2)
    assert.equal(pieces.road,2)
  }
  assert.deepEqual(hand(5),[1,3,0,0,0])
  assert.equal(rateFor(t.board,'learner',1),2)
  assert.deepEqual(hand(6),[1,1,1,0,0])
  assert.deepEqual(hand(7),[0,1,0,0,0])
  assert.deepEqual(hand(8),[0,1,0,1,0])
  assert.deepEqual(hand(9),[1,1,0,1,0])
  assert.deepEqual(hand(11),[0,0,0,0,0])
  t.seek(12)
  assert.equal(t.board.pirate,desert.id)
  assert.equal(t.board.phase,'pirate')
  assert.deepEqual(hand(13),[1,0,0,0,0])
  assert.equal(t.board.pirate,6)
})
test('终局练习正确隐藏分数，正式房间不能使用教学跳转',()=>{
  const t=practiceTable()
  const result=()=>score(t.board,t.board.seats[0])
  t.seek(14)
  assert.equal(result().route,2)
  assert.equal(result().total,8)
  t.advance()
  assert.equal(result().total,9)
  assert.equal(result().visible,8)
  const publicView=snapshot(t.board,'guide')
  assert.equal(score(publicView,publicView.seats[0]).total,8)
  t.advance()
  assert.equal(t.board.phase,'done')
  assert.deepEqual(t.board.winners,['learner'])
  assert.deepEqual(result(),{village:3,city:2,secret:1,route:2,guard:0,visible:9,total:10})
  const regular=fresh(t.roster),before=structuredClone(regular)
  assert.ok(move(regular,'learner',{type:'finale'}))
  assert.deepEqual(regular,before)
})

// If terrain or prices change, the host's worked examples need to change too.
test('讲解里的 A、B 两个路口与正式地图和发牌规则一致',()=>{
  const t=practiceTable()
  const describe=id=>nodes[id].fields.map(i=>[rollOf(fields[i]),goods[fields[i].kind]])
  assert.equal(t.action.index,14)
  assert.deepEqual(describe(14),[[9,'羊毛'],[12,'砖块']])
  t.seek(1)
  assert.equal(rateFor(t.board,'learner',1),2)
  assert.deepEqual(fields.filter(f=>rollOf(f)===9).map(f=>goods[f.kind]),['羊毛','砖块'])
  t.board.dice=[4,5]
  assert.deepEqual(production(t.board),[{field:3,seat:0,kind:3,count:1}])
  t.board.houses[14].k='city'
  assert.equal(production(t.board)[0].count,2)
  t.seek(2)
  assert.equal(t.action.index,19)
  assert.deepEqual(describe(19),[[3,'小麦'],[10,'木材'],[8,'小麦']])
  t.seek(5)
  const missing=prices.road.map((n,i)=>n>t.board.seats[0].hand[i]?goods[i]:null).filter(Boolean)
  assert.deepEqual(missing,['砖块'])
  t.seek(9)
  assert.equal(t.action.index,0)
  assert.deepEqual([16,17].map(i=>[edges[i].a,edges[i].b].sort((a,b)=>a-b)),[[14,15],[0,15]])
})
