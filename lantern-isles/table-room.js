import {fields,nodes,edges,kinds,goods} from './public/table.js'
import {randomInt} from 'node:crypto'

export function table(){
  return {seats:[],houses:{},roads:{},dice:[],offer:null,serial:0,log:'选择工具，点亮标记即可放置',history:[]}
}
export function seat(t,id,name){
  if(t.seats.length>=4)return
  const p={id,name,color:t.seats.length,hand:goods.map(()=>2)}
  t.seats.push(p)
  return p
}
export function snapshot(t,id){
  const {seats,...rest}=t
  return {...rest,seats:seats.map(({hand,gain,...p})=>({...p,gain:p.id===id?gain:undefined,count:hand.reduce((a,b)=>a+b),hand:p.id===id?hand:undefined}))}
}
const valid=i=>Number.isInteger(i)&&i>=0&&i<goods.length
const amount=n=>Number.isInteger(n)&&n>=1&&n<=99
const blank=()=>goods.map(()=>0)
function harvest(t){
  const sum=t.dice[0]+t.dice[1]
  for(const player of t.seats){
    const rewards=blank()
    for(const [key,h] of Object.entries(t.houses)){
      if(h.owner!==player.id)continue
      for(const i of nodes[key].fields){
        const f=fields[i]
        if(f.roll===sum)rewards[f.kind]+=h.k==='city'?2:1
      }
    }
    player.gain=rewards
    rewards.forEach((n,i)=>player.hand[i]+=n)
  }
}
export function run(t,id,m,die=()=>randomInt(1,7)){
  const p=t.seats.find(s=>s.id===id)
  if(!p)return '没有座位'
  const {type,k,index,give,get,num,want}=m
  let log
  if(type==='place'){
    const road=k==='road'||(k==='remove'&&m.road===true)
    const layer=road?t.roads:t.houses
    if(!Object.hasOwn(kinds,k)||!Number.isInteger(index)||!(road?edges:nodes)[index])return '请选择棋盘上的位置'
    const old=layer[index]
    if(k==='city'||k==='remove'){
      if(old?.owner!==id)return '只能操作自己的棋子'
      if(k==='city'&&old.k!=='village')return '只能升级村庄'
    }else if(old)return '这里已经有棋子'
    if(k==='remove')delete layer[index]
    else layer[index]={owner:id,color:p.color,k}
    log=p.name+(k==='remove'?' 移除了'+kinds[old.k]:' 建造了'+kinds[k])
  }else if(type==='roll'){
    t.dice=[die(),die()]
    harvest(t)
    log=p.name+' 掷出 '+t.dice.join(' + ')+' = '+(t.dice[0]+t.dice[1])
  }else if(type==='stock'){
    if(!valid(index)||![1,-1].includes(num)||p.hand[index]+num<0)return '数量无效'
    if(t.offer?.owner===id&&t.offer.give===index&&p.hand[index]+num<t.offer.num)return '请先撤回报价'
    p.hand[index]+=num
    log=p.name+(num===1?' 领取了':' 交回了')+goods[index]+' ×1'
  }else if(type==='quote'){
    if(t.offer)return '桌上已有一份报价'
    if(!valid(give)||!valid(get)||give===get||!amount(num)||!amount(want))return '请选择不同的资源，数量 1 至 99'
    if(p.hand[give]<num)return '手中资源不足'
    t.offer={owner:id,name:p.name,give,get,num,want,key:t.serial+1}
    log=p.name+' 提出交换'
  }else if(type==='accept'||type==='cancel'){
    const o=t.offer
    if(!o||o.key!==m.key)return '报价已失效'
    const other=t.seats.find(s=>s.id===o.owner)
    if(type==='cancel'){
      if(other!==p)return '只能撤回自己的报价'
      log=p.name+' 撤回了报价'
    }else{
      if(other===p||p.hand[o.get]<o.want||other.hand[o.give]<o.num)return '无法交换，请检查资源'
      p.hand[o.get]-=o.want;other.hand[o.get]+=o.want
      p.hand[o.give]+=o.num;other.hand[o.give]-=o.num
      log=other.name+' 与 '+p.name+' 交换了 '+goods[o.give]+' ×'+o.num+' 和 '+goods[o.get]+' ×'+o.want
    }
    t.offer=null
  }else return '不能执行该操作'
  t.lastAction=type
  t.log=log
  t.serial++
  t.history.unshift(log)
  t.history.length=Math.min(t.history.length,40)
}
