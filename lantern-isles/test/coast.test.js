import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,move} from '../public/strategy.js'
import {nodes,goods,edges} from '../public/table.js'
import {ports,rateFor,desert,onDesert,production,snapshot,score,checkWin} from '../public/voyage.js'

const game=()=>fresh([{id:'a',name:'红'},{id:'b',name:'蓝'}])
const home=(color,k='village')=>({owner:color?'b':'a',color,k})

test('九个港口各接两个独立沿岸路口，任何一端的村庄或城市都可以使用',()=>{
  assert.equal(ports.filter(p=>p.kind===null).length,4)
  assert.deepEqual(ports.filter(p=>p.kind!==null).map(p=>p.kind).sort(),[0,1,2,3,4])
  assert.equal(new Set(ports.flatMap(p=>p.ends)).size,18)
  for(const port of ports){
    const {a,b}=edges[port.edge]
    assert.equal(nodes[a].fields.filter(f=>nodes[b].fields.includes(f)).length,1)
    for(const end of port.ends){
      const g=game()
      g.roads[port.edge]=home(0,'road')
      assert.equal(rateFor(g,'a',port.kind??0),4)
      for(const k of ['village','city']){
        g.houses[end]=home(0,k)
        for(let i=0;i<goods.length;i++){
          assert.equal(rateFor(g,'a',i),port.kind===null?3:port.kind===i?2:4)
          assert.equal(rateFor(g,'b',i),4)
        }
      }
    }
  }
})

test('按付出资源结算，服务端忽略伪造比例，通用港与专用港同时可用时取最优',()=>{
  const g=game(),p=g.seats[0]
  g.phase='act'
  const trade={type:'bank',give:0,get:1,giveQty:1}
  for(const [rate,port] of [[4,null],[3,ports.find(p=>p.kind===null)],[2,ports.find(p=>p.kind===0)]]){
    if(port)g.houses[port.ends[0]]=home(0)
    p.hand[0]=rate-1
    const old=structuredClone(g)
    assert.match(move(g,p.id,trade),/兑换需要/)
    assert.deepEqual(g,old)
    p.hand[0]++
    assert.equal(move(g,p.id,trade),undefined)
    assert.equal(p.hand[0],0)
    assert.equal(p.hand[1],5-rate)
  }
  assert.equal(rateFor(g,p.id,1),3)
})

test('初始强盗在无编号沙漠，不能原地移动，可以返回沙漠并抽取相邻对手资源',()=>{
  const g=game(),coast=nodes.filter(onDesert)
  assert.equal(coast.length,6)
  assert.equal(desert.roll,null)
  assert.equal(desert.kind,null)
  assert.equal(g.pirate,desert.id)
  g.phase='pirate'
  const back={type:'pirate',index:desert.id}
  assert(move(g,'a',back))
  assert.equal(move(g,'a',{type:'pirate',index:0}),undefined)
  g.houses[coast[0].id]=home(1)
  g.seats[1].hand[0]=1
  g.phase='pirate'
  assert(move(g,'a',back))
  assert.equal(move(g,'a',{...back,victim:1}),undefined)
  assert.equal(g.seats[0].hand[0],1)
  assert.equal(g.pirate,desert.id)
  assert.equal(g.phase,'act')
})

test('地块产出与分发使用相同明细，封锁仅影响对应地块，掷出七不发牌',()=>{
  const g=game()
  g.phase='roll'
  g.houses[7]=home(1,'city')
  g.houses[33]=home(0)
  g.dice=[4,4]
  assert.deepEqual(production(g),[{field:1,seat:1,kind:4,count:2},{field:9,seat:0,kind:1,count:1}])
  g.pirate=9
  assert.equal(move(g,'a',{type:'roll'},()=>4),undefined)
  assert.deepEqual(production(g),[{field:1,seat:1,kind:4,count:2}])
  assert.equal(g.seats[1].hand[4],2)
  assert.deepEqual(g.seats[0].hand,[0,0,0,0,0])
  assert.deepEqual(production(snapshot(g,'b')),production(g))
  g.dice=[3,4]
  assert.deepEqual(production(g),[])
})

test('账面分数不含隐藏胜利分，结算前服务端只向持有者发送牌面',()=>{
  const g=game(),p=g.seats[0]
  g.phase='act'
  p.cards.push({kind:'beacon',round:1})
  for(const n of [1,3,7,9])g.houses[n]=home(0,'city')
  const other=snapshot(g,'b').seats[0]
  assert.equal(score(g,p).visible,8)
  assert.equal(score(g,p).total,9)
  assert(!('cards' in other||'revealed' in other||'hand' in other))
  assert.equal(score(g,other).total,8)
  g.houses[13]=home(0)
  checkWin(g)
  assert.equal(g.phase,'done')
  assert.equal(score(g,snapshot(g,'b').seats[0]).total,10)
})

test('双方连续掷出 9，只有相邻村庄获得 1 张，换手和换轮都不额外发牌',()=>{
  const g=game()
  g.phase='roll'
  g.setup=null
  g.houses[9]=home(0)
  g.houses[33]=home(0)
  g.houses[14]=home(1)
  g.houses[7]=home(1,'city')
  const [a,b]=g.seats
  a.hand=[1,2,0,3,0]
  for(const [i,id] of ['a','b','a'].entries()){
    const dice=[4,5]
    assert.equal(move(g,id,{type:'roll'},()=>dice.shift()),undefined)
    assert.deepEqual(a.hand,[1,2,0,3,0])
    assert.deepEqual(a.gain,[0,0,0,0,0])
    assert.deepEqual(b.hand,[0,0,0,i+1,0])
    assert.deepEqual(production(g),[{field:3,seat:1,kind:3,count:1}])
    assert.equal(move(g,id,{type:'end'}),undefined)
  }
})

test('无人邻接生产地块时，本轮收获清零，可以正常结束回合',()=>{
  const g=game()
  g.phase='roll'
  g.setup=null
  g.houses[33]=home(0)
  g.houses[7]=home(1,'city')
  for(const p of g.seats)p.gain=[1,0,0,0,0]
  assert.equal(move(g,'a',{type:'roll'},()=>6),undefined)
  assert.deepEqual(production(g),[])
  for(const p of g.seats){
    assert.deepEqual(p.hand,[0,0,0,0,0])
    assert.deepEqual(p.gain,[0,0,0,0,0])
  }
  assert.equal(move(g,'a',{type:'end'}),undefined)
  assert.equal(g.turn,1)
})
