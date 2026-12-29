import {nodes,edges,fields,goods,radius} from './table.js'

export const target=10
export const rollOf=f=>f.roll===7?3:f.roll
// Keep the original island's production indices and road graph stable. The
// inland hollow is already bordered by six existing junctions.
export const desert={id:fields.length,x:Math.sqrt(3)*radius/2,z:0,kind:null,roll:null}
export const terrain=[...fields,desert]
export const onDesert=n=>Math.abs(Math.hypot(n.x-desert.x,n.z-desert.z)-radius)<.001
export const nearTile=(n,id)=>id===desert.id?onDesert(n):n.fields.includes(id)
export const tileName=f=>f===desert?'沙漠':rollOf(f)+' 点'+goods[f.kind]

// Two shore endpoints belong to one landing. The coordinates follow the
// coves of this island, and are not used to decide who can trade.
export const ports=[
  [9,0,-2.36,-5.04],[12,null,2.97,-4.41],[34,2,4.49,-3.59],
  [44,null,5.11,0],[66,3,3.79,3.58],[73,null,.78,5.27],
  [54,4,-2.99,3.58],[38,1,-5.11,0],[4,null,-4.62,-3.52]
].map(([edge,kind,x,z])=>{
  const {a,b}=edges[edge]
  return {edge,kind,x,z,ends:[a,b],name:kind===null?'通用港':goods[kind]+'港',rate:kind===null?3:2}
})
export const ownsPort=(g,id,port)=>port.ends.some(i=>g.houses[i]?.owner===id)
export function rateFor(g,id,give){
  if(!g.ports)return 2 // Rooms still running on the previous server.
  let rate=4
  for(const port of ports){
    if((port.kind===null||port.kind===give)&&ownsPort(g,id,port))rate=Math.min(rate,port.rate)
  }
  return rate
}
// The production ledger is entirely derived from public information.
export function production(g){
  const sum=g.dice[0]+g.dice[1],events=[]
  if(!sum||sum===7)return events
  for(const [index,h] of Object.entries(g.houses)){
    for(const f of nodes[index].fields){
      if(f!==g.pirate&&rollOf(fields[f])===sum)
        events.push({field:f,seat:h.color,kind:fields[f].kind,count:h.k==='city'?2:1})
    }
  }
  return events
}

export const cards={
  escort:['骑士卡','移动强盗，从新位置相邻的对手手中随机抽取 1 张资源卡。计入最大军队。'],
  yard:['道路建设卡','获得木材、砖块和小麦各 1 张，本回合可额外建造一次。'],
  fair:['丰收卡','获得 2 张羊毛和 2 张矿石。'],
  beacon:['胜利分数卡','持有即计 1 分，结算前仅自己可见。']
}
export const cardCost=[1,0,0,1,1]
export const canBuy=(g,p)=>g.phase==='act'&&!g.offer&&!g.bought&&cardCost.every((n,i)=>p.hand[i]>=n)
export const canPlay=(g,c)=>!g.used&&!g.offer&&['roll','act'].includes(g.phase)&&c.kind!=='beacon'&&c.round<g.round
export function deck(){
  const pile=['escort','escort','escort','escort','yard','yard','fair','fair','beacon','beacon']
  for(let i=pile.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[pile[i],pile[j]]=[pile[j],pile[i]]
  }
  return pile
}
export function counts(g,id){
  const totals={village:0,road:0,city:0}
  for(const h of [...Object.values(g.houses),...Object.values(g.roads)])if(h.owner===id)totals[h.k]++
  return totals
}
// A trail may revisit a junction, but may not use an edge twice.
export function longest(g,id){
  const used=new Set()
  function walk(i){
    if(used.size&&g.houses[i]&&g.houses[i].owner!==id)return 0
    let best=0
    for(const j of nodes[i].links){
      if(g.roads[j]?.owner!==id||used.has(j))continue
      used.add(j)
      best=Math.max(best,1+walk(edges[j].a+edges[j].b-i))
      used.delete(j)
    }
    return best
  }
  return Math.max(...nodes.map(n=>walk(n.id)))
}
function leader(seats,key,min,holder){
  const top=Math.max(...seats.map(s=>s[key]))
  if(top<min)return null
  const tied=seats.filter(s=>s[key]===top)
  if(tied.length===1)return tied[0].id
  return tied.some(s=>s.id===holder)?holder:null
}
export function awards(g){
  for(const s of g.seats)s.route=longest(g,s.id)
  g.roadLeader=leader(g.seats,'route',5,g.roadLeader)
  g.guardLeader=leader(g.seats,'guards',3,g.guardLeader)
}
export function score(g,s){
  const {city,village}=counts(g,s.id)
  const secret=s.cards?.filter(c=>c.kind==='beacon').length??s.revealed??0
  const route=g.roadLeader===s.id?2:0,guard=g.guardLeader===s.id?2:0
  const visible=village+2*city+route+guard
  return {village,city,secret,route,guard,visible,total:visible+secret}
}
export function checkWin(g){
  const active=g.seats[g.turn]
  if(g.phase!=='settle'&&score(g,active).total>=target){
    g.phase='done'
    g.winners=[active.id]
  }
}
export function snapshot(g,id){
  const {pile,seats,...publicGame}=g
  return {...publicGame,left:pile.length,seats:seats.map(({hand,gain,cards,...s})=>({
    ...s,total:hand.reduce((a,b)=>a+b,0),cardCount:cards.length,
    ...(g.phase==='done'?{revealed:cards.filter(c=>c.kind==='beacon').length}:{}),
    ...(s.id===id?{hand,gain,cards}:{})
  }))}
}
export const actor=g=>g.discard[0]??g.turn
export const capacity=(g,s)=>7+counts(g,s.id).city*2
export const excess=(g,s)=>Math.max(0,s.hand.reduce((a,b)=>a+b,0)-capacity(g,s))
export function suggested(g,s){
  const drop=goods.map(()=>0)
  const keep=[...s.hand]
  for(let n=excess(g,s);n>0;n--){
    const i=keep.indexOf(Math.max(...keep))
    keep[i]--;drop[i]++
  }
  return drop
}
export function victims(g,index){
  const nearby=new Set(nodes.filter(n=>nearTile(n,index)).map(n=>g.houses[n.id]?.owner))
  return g.seats.filter(s=>s!==g.seats[g.turn]&&nearby.has(s.id)&&(s.hand?s.hand.some(Boolean):s.total>0))
}
export function raid(g,p,m,random=Math.random){
  if(!Number.isInteger(m.index)||!terrain[m.index]||m.index===g.pirate)return '请改选另一块地'
  const options=victims(g,m.index)
  const other=options.find(s=>s.color===m.victim)
  if(!other&&(options.length||m.victim!==undefined))return '请选择相邻的对手'
  if(other){
    let pick=Math.floor(random()*other.hand.reduce((a,b)=>a+b,0))
    const i=other.hand.findIndex(n=>(pick-=n)<0)
    other.hand[i]--;p.hand[i]++
  }
  g.pirate=m.index
  g.phase=g.afterRaid||'act'
  delete g.afterRaid
}
