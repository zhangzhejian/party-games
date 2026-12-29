import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,move,legal,counts} from '../public/strategy.js'
import {nodes,edges,fields,goods} from '../public/table.js'
const players=['A','B','C','D'].map(id=>({id,name:id}))
const place=(k,index)=>({type:'place',k,index})
function choose(g,k,index){
  assert.equal(move(g,g.seats[g.turn].id,place(k,index)),undefined)
}
function refuse(g,m,id=g.seats[g.turn].id){
  const before=structuredClone(g)
  assert.ok(move(g,id,m))
  assert.deepEqual(g,before)
}
test('村庄后必须在同一处接路，0 号路口也有效，断线快照可继续',()=>{
  let g=fresh(players)
  choose(g,'village',0)
  assert.equal(g.turn,0)
  assert.deepEqual(legal(g,'village'),[])
  assert.deepEqual(legal(g,'road').map(e=>e.id),nodes[0].links)
  for(const type of ['roll','end','bank','quote'])refuse(g,{type})
  refuse(g,place('road',edges.find(e=>!nodes[0].links.includes(e.id)).id))
  refuse(g,place('road',nodes[0].links[0]),'B')
  g=JSON.parse(JSON.stringify(g))
  choose(g,'road',nodes[0].links[0])
  assert.equal(g.turn,1)
  assert.equal(legal(g,'road').length,0)
  const near=nodes[0].links.map(i=>edges[i].a+edges[i].b)
  assert(legal(g,'village').every(n=>!near.includes(n.id)))
})
test('任意先手、2–4 人均正序再倒序，第二个村庄按相邻地块立即发放一次',()=>{
  for(let n=2;n<=4;n++)for(let first=0;first<n;first++){
    const g=fresh(players.slice(0,n))
    g.first=g.turn=first
    const ids=Array.from({length:n},(_,i)=>(first+i)%n)
    const order=[...ids,...ids.reverse()]
    for(const [step,i] of order.entries()){
      const p=g.seats[i]
      assert.equal(g.turn,i)
      assert.equal(g.phase,'settle')
      assert.deepEqual(p.hand,goods.map(()=>0))
      const options=legal(g,'village')
      const node=options.find(n=>n.fields.length===3)||options[0]
      choose(g,'village',node.id)
      const expected=goods.map(()=>0)
      if(step>=n)for(const f of node.fields)expected[fields[f].kind]++
      assert.deepEqual(p.hand,expected)
      assert(legal(g,'road').every(e=>node.links.includes(e.id)))
      choose(g,'road',node.links[0])
      assert.deepEqual(p.hand,expected)
    }
    assert.equal(g.turn,first)
    assert.equal(g.phase,'roll')
    assert.equal(g.round,1)
    for(const p of g.seats)assert.deepEqual(counts(g,p.id),{village:2,road:2,city:0})
  }
})
test('初始资源随第二座村庄而定，沙漠不发牌，重复地块各发一张，海岸不补牌',()=>{
  for(const [site,expected] of [[20,[1,1,0,0,0]],[18,[0,2,1,0,0]],[3,[1,0,0,0,0]]]){
    const g=fresh(players.slice(0,2))
    for(const id of [0,40,50]){
      choose(g,'village',id)
      choose(g,'road',nodes[id].links[0])
    }
    assert.deepEqual(g.seats[0].hand,[0,0,0,0,0])
    choose(g,'village',site)
    assert.deepEqual(g.seats[0].hand,expected)
    choose(g,'road',nodes[site].links[0])
    assert.deepEqual(g.seats[0].hand,expected)
  }
})
test('正式回合禁止贴邻村庄或城市，不能穿过对手的建筑续路',()=>{
  const g=fresh(players)
  g.phase='act';g.moves=2
  const b=nodes[0],e=edges[b.links[0]],a=e.a+e.b-b.id
  g.roads[e.id]={owner:'A',k:'road',color:0}
  g.houses[a]={owner:'A',k:'city',color:0}
  assert(!legal(g,'village').some(n=>n.id===b.id))
  const next=edges[b.links[1]]
  assert(legal(g,'road').some(e=>e.id===next.id))
  delete g.houses[a]
  g.houses[b.id]={owner:'B',k:'village',color:1}
  assert(!legal(g,'road').some(e=>e.id===next.id))
  refuse(g,place('road',next.id))
})
