import {legal,prices,counts,setupPiece,freeSite} from './public/strategy.js'
import {actor,canBuy,canPlay,rollOf,suggested,victims,cardCost,score,rateFor,terrain,nearTile} from './public/voyage.js'
import {fields,nodes,edges} from './public/table.js'

function worth(n){
  return n.fields.reduce((s,i)=>s+6-Math.abs(rollOf(fields[i])-7),0)
}
// Favor roads that end at a legal site or leave a route to one.
function roadWorth(g,e){
  return Math.max(...[e.a,e.b].map(i=>{
    const n=nodes[i]
    if(g.houses[i])return -1
    if(freeSite(g,n))return 30+worth(n)
    const beyond=n.links.filter(j=>j!==e.id&&!g.roads[j]).map(j=>{
      const edge=edges[j]
      const dest=nodes[edge.a===i?edge.b:edge.a]
      return freeSite(g,dest)?worth(dest):0
    })
    return Math.max(0,...beyond)
  }))
}
function priority(g,p){
  const built=counts(g,p.id)
  if(built.city+built.village<3||!built.village)return legal(g,'village').length?'village':'road'
  return 'city'
}
function plan(g,p,k){
  const hand=p.hand
  const spare=hand.map((v,i)=>v-(k==='buy'?cardCost:prices[k])[i])
  const missing=spare.findIndex(v=>v<0)
  const donor=spare.map((qty,i)=>({i,qty,rate:rateFor(g,p.id,i)}))
    .filter(d=>d.qty>=d.rate).sort((a,b)=>a.rate-b.rate||b.qty-a.qty)[0]
  if(missing===-1)return {ok:true}
  if(donor)return {type:'bank',give:donor.i,get:missing}
}
// Computer decisions use the same visible board and own inventory as a person.
export function computer(g){
  const p=g.seats[actor(g)]
  if(g.phase==='discard')return {type:'discard',drop:suggested(g,p)}
  if(g.phase==='pirate'){
    const options=terrain.filter(f=>f.id!==g.pirate).map(f=>{
      const near=victims(g,f.id)
      const value=s=>score(g,{...s,cards:undefined}).total
      const victim=near.sort((a,b)=>value(b)-value(a))[0]
      const self=nodes.some(n=>nearTile(n,f.id)&&g.houses[n.id]?.owner===p.id)
      const weight=(victim?20+value(victim):0)+(self?-12:0)-Math.abs(7-rollOf(f))
      return {weight,index:f.id,victim:victim?.color}
    })
    const {index,victim}=options.sort((a,b)=>b.weight-a.weight)[0]
    return {type:'pirate',index,victim}
  }
  if(g.phase==='roll'||g.phase==='act'){
    const index=p.cards.findIndex(c=>canPlay(g,c)&&(g.phase==='act'||c.kind==='escort'))
    if(index>=0)return {type:'play',index}
  }
  if(g.phase==='roll')return {type:'roll'}
  if(g.phase==='done')return {type:'end'}
  const first=g.phase==='settle'
  const goal=first?setupPiece(g):priority(g,p)
  const strategy=[goal,'village','city','road']
  if(!first&&canBuy(g,p)&&(!g.moves||counts(g,p.id).city>=1||p.hand.reduce((a,b)=>a+b,0)>=8)){
    if(!legal(g,goal).length||!plan(g,p,goal)?.ok||score(g,p).total<8)return {type:'buy'}
  }
  for(const k of new Set(strategy)){
    const choices=legal(g,k)
    if(!choices.length)continue
    const next=first?{ok:true}:plan(g,p,k)
    if(!next)continue
    if(!next.ok)return next
    const value=o=>k==='road'?roadWorth(g,o):worth(o)
    const best=Math.max(...choices.map(value))
    const group=choices.filter(x=>value(x)===best)
    return {type:'place',k,index:group[Math.floor(Math.random()*group.length)].id}
  }
  if(!g.bought){
    const buy=plan(g,p,'buy')
    if(buy)return buy.ok?{type:'buy'}:buy
  }
  return {type:'end'}
}
export function interested(g,s){
  const o=g.offer
  return s.id!==g.seats[g.turn].id&&!o.declined.includes(s.id)&&o.giveQty>=o.getQty&&
    s.hand[o.get]>=s.hand[o.give]+o.getQty
}
