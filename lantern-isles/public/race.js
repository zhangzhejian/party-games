import {tiles} from './island.js'

export const resources=['木','石','麦']
export const costs={path:[1,1,0],house:[2,0,2],tower:[0,3,2]}
export const describe=k=>costs[k].map((v,i)=>v?v+resources[i]:'').join(' ')
export const canPay=(hand,k)=>costs[k].every((v,i)=>hand[i]>=v)
export function start(players){
  return {seats:players.map(({id,name})=>({id,name,hand:[2,2,1]})),board:{},turn:0,
    phase:'settle',round:1,dice:[],log:'选择沿海地块，免费建造第一座灯塔'}
}
export function choices(g,k){
  const home=g.seats[g.turn].home
  const empty=tiles.filter(t=>!g.board[t.id])
  if(g.phase==='settle')return k==='tower'?empty.filter(t=>t.coast).map(t=>t.id):[]
  if(g.phase!=='act'||!Object.hasOwn(costs,k))return []
  const origin=tiles[home]
  const house=Object.values(g.board).some(p=>p.k==='house'&&p.color===g.turn)
  // All occupied plots touching the player's home form a public transport network.
  const connected=new Set([home])
  for(const id of connected)for(const next of tiles[id].near)if(g.board[next])connected.add(next)
  const possible=empty.filter(t=>t.near.some(i=>connected.has(i)))
  if(k==='tower')return house?possible.filter(t=>t.coast&&Math.hypot(t.x-origin.x,t.z-origin.z)>=2.99).map(t=>t.id):[]
  return possible.map(t=>t.id)
}
const dice=()=>Math.floor(Math.random()*6)+1
function next(g){
  g.offer=null;g.dice=[]
  g.turn=(g.turn+1)%g.seats.length
  if(g.turn===0&&g.phase!=='settle')g.round++
  if(g.phase!=='settle'||g.turn===0)g.phase='roll'
  if(g.round>24||!tiles.some(t=>t.coast&&!g.board[t.id])){
    g.round=Math.min(g.round,24);g.phase='done';g.log='航季结束，无人点亮两岸，本局平局'
  }
}
export function play(g,actor,m,roll=dice){
  const who=g.seats.find(p=>p.id===actor),p=g.seats[g.turn]
  if(!who||g.phase==='done')return '本局不可操作'
  if(m.type==='accept'){
    const o=g.offer
    if(!o||o.key!==m.key||p===who||!who.hand[o.get]||!p.hand[o.give])return '无法接受这笔交易'
    who.hand[o.get]--;who.hand[o.give]++
    p.hand[o.get]++;p.hand[o.give]--
    g.offer=null;g.log=p.name+' 和 '+who.name+' 完成了交换'
    return
  }
  if(who!==p)return '请等待你的回合'
  if(m.type==='roll'&&g.phase==='roll'){
    g.dice=[roll(),roll()]
    for(const n of g.dice){
      const i=(n-1)%3
      for(const player of g.seats)player.hand[i]++
      if(n>3)for(const b of Object.values(g.board))if(b.k==='house')g.seats[b.color].hand[i]++
    }
    g.log='全员收获 '+g.dice.map(n=>resources[(n-1)%3]).join('、')+' · 4–6 点每座房屋额外收获'
    g.phase='act';return
  }
  if(g.phase==='act'){
    if(m.type==='end'){g.log=p.name+' 结束了回合';next(g);return}
    if(m.type==='cancel'){g.offer=null;return}
    if(g.offer)return '请先撤回交易'
    if(m.type==='bank'||m.type==='trade'){
      const {give,get}=m,num=m.type==='bank'?3:1
      if(![0,1,2].includes(give)||![0,1,2].includes(get)||give===get)return '请选择两种不同资源'
      if(p.hand[give]<num)return '资源不足'
      if(num===3){
        p.hand[give]-=3;p.hand[get]++;g.log=p.name+' 在港口用 3'+resources[give]+' 换了 1'+resources[get]
      }else g.offer={give,get,key:g.offerNo=(g.offerNo||0)+1}
      return
    }
  }
  const {k,id}=m
  if(m.type!=='build'||!choices(g,k).includes(id))return '请选择亮点标记的地块'
  const setup=g.phase==='settle'
  if(!setup){
    if(!canPay(p.hand,k))return '资源不足'
    costs[k].forEach((v,i)=>p.hand[i]-=v)
  }
  g.board[id]={k,h:1,color:g.turn}
  g.log=p.name+' 建造了'+({tower:'灯塔',path:'石路',house:'房屋'})[k]
  if(setup){p.home=id;next(g)}
  else if(k==='tower'){g.phase='done';g.log=p.name+' 点亮两岸，赢得了比赛！'}
}
