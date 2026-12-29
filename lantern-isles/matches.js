import {randomBytes,randomInt} from 'node:crypto'
import {snapshot,actor} from './public/voyage.js'
import {move,fresh} from './public/strategy.js'
import {computer,interested} from './opponents.js'

const bots=['云杉','小满','北风','麦芽']
const uid=()=>randomBytes(12).toString('hex')
const online=(r,id)=>[...r.clients].some(s=>s.id===id)
const host=r=>[...r.clients][0]?.id
const post=(s,m)=>{if(s.readyState===1)s.send(JSON.stringify(m))}
const fail=(s,fatal)=>{post(s,{fatal});s.close()}
const speed=Number(process.env.AI_DELAY)||720
const grace=30000
function addBot(r){
  const name=bots.find(n=>!r.roster.some(p=>p.name===n))||'小舟'
  r.roster.push({id:uid(),bot:true,ready:true,name})
}
// Only rooms deliberately listed by their host are discoverable on the LAN.
export function availableRooms(rooms){
  const open=[]
  for(const r of rooms.values()){
    if(!r.listed||r.solo||r.game||!r.clients.size||r.roster.length>=4)continue
    open.push({room:r.id,host:r.roster.find(p=>p.id===host(r)).name,seats:r.roster.length})
  }
  return open
}
function publish(r){
  const roster=r.roster.map(({id,name,ready,bot,away})=>({id,name,ready,bot,away,online:online(r,id)}))
  const game=r.game
  for(const s of r.clients){
    const visible=game&&snapshot(game,s.id)
    post(s,{arena:true,room:r.id,link:s.link,listed:r.listed,me:s.id,token:s.token,host:host(r),solo:r.solo,roster,game:visible})
  }
  schedule(r)
}
function schedule(r){
  clearTimeout(r.timer)
  const g=r.game
  if(!r.clients.size||!g||g.phase==='done')return
  const current=r.roster[actor(g)]
  const automated=p=>p.bot||p.away&&Date.now()-p.away>=grace
  let delay=speed,action
  if(current.away&&!automated(current)){
    r.timer=setTimeout(()=>publish(r),grace-(Date.now()-current.away)+20)
    return
  }
  if(automated(current)){
    action=()=>[current.id,g.offer?{type:'cancel'}:computer(g)]
  }else if(g.offer){
    const taker=g.seats.find((p,i)=>automated(r.roster[i])&&interested(g,p))
    if(taker)action=()=>[taker.id,{type:'accept',key:g.offer.key}]
    else if(r.roster.every(p=>p===current||automated(p)||g.offer.declined.includes(p.id))){
      delay=speed*2;action=()=>[current.id,{type:'cancel'}]
    }
  }
  if(!action)return
  r.timer=setTimeout(()=>{
    const [actor,m]=action()
    if(move(g,actor,m))return
    if(m.type==='cancel'&&!automated(current))g.history[0]='无人接受本次报价'
    publish(r)
  },delay)
}
function begin(r){
  r.listed=false
  r.game=fresh(r.roster)
  // Randomize the starting seat without changing anyone's color.
  r.game.first=r.solo?0:randomInt(r.roster.length)
  r.game.turn=r.game.first
}
function command(r,s,m){
  const p=r.roster.find(x=>x.id===s.id),owner=host(r)===s.id
  const g=r.game
  if(!g){
    if(m.type==='ready'){p.ready=!p.ready;return}
    if(!owner)return '只有房主可以操作'
    if(m.type==='list'&&typeof m.listed==='boolean'){r.listed=m.listed;return}
    if(m.type==='add'&&r.roster.length<4){addBot(r);return}
    if(m.type==='drop'&&r.roster.some(x=>x.id===m.id&&x.bot)){
      r.roster=r.roster.filter(x=>x.id!==m.id);return
    }
    if(m.type==='start'){
      if(r.roster.length<2||r.roster.some(x=>!x.ready&&x.id!==s.id))return '至少两人，且所有客人准备后才能开始'
      begin(r);return
    }
    return '等待开局'
  }
  if(g.phase==='done'&&m.type==='again'&&owner){
    if(r.solo)begin(r)
    else{
      r.game=null
      r.roster=r.roster.filter(x=>x.bot||online(r,x.id))
      for(const p of r.roster)p.ready=!!p.bot
    }
    return
  }
  if(m.serial!==g.serial)return '棋盘已更新，请重新选择'
  return move(g,s.id,m)
}
export function attachMatch(s,u,rooms,code){
  let id=u.searchParams.get('r')
  const solo=u.searchParams.get('arena')==='solo'
  if(!id){
    do{id=code()}while(rooms.has(id))
    rooms.set(id,{id,solo,listed:false,roster:[],clients:new Set(),game:null})
  }
  const r=rooms.get(id)
  if(!r?.roster)return fail(s,'房间不存在或已过期')
  let p=r.roster.find(x=>x.token&&x.token===u.searchParams.get('token'))
  if(p&&online(r,p.id))return fail(s,'此座位已在另一个页面打开')
  if(!p){
    if(r.game)return fail(s,'对局已开始，请使用原浏览器重连')
    if(r.roster.length>=4)return fail(s,'房间已满')
    const raw=Array.from((u.searchParams.get('name')||'').trim()).slice(0,8).join('')||'岛民'
    let name=raw,i=1
    while(r.roster.some(x=>x.name===name))name=Array.from(raw).slice(0,7).join('')+(++i)
    p={id:uid(),token:uid()+uid(),name,ready:false,bot:false}
    r.roster.push(p)
  }
  s.link=s.invite(id,true)
  p.away=null;s.id=p.id;s.token=p.token;s.alive=true
  s.on('error',()=>s.terminate());s.on('pong',()=>s.alive=true)
  r.clients.add(s)
  if(r.solo&&!r.game){
    const n=Number(u.searchParams.get('bots'))
    const count=[1,2,3].includes(n)?n:1
    for(let i=0;i<count;i++)addBot(r)
    begin(r)
  }
  publish(r)
  s.on('message',buf=>{
    let m
    try{m=JSON.parse(buf)}catch{return}
    if(!m||typeof m!=='object')return
    if(m.type==='leave'){s.leaving=true;return s.close()}
    const error=command(r,s,m)
    if(error)return post(s,{error})
    publish(r)
  })
  s.on('close',()=>{
    r.clients.delete(s);r.emptyAt=Date.now()
    if(!r.game){
      r.roster=r.roster.filter(x=>x!==p)
      if(!r.clients.size)r.listed=false
    }
    else if(s.leaving&&!r.solo){p.bot=true;p.token=null}
    else p.away=Date.now()
    if(!r.clients.size&&s.leaving&&!r.roster.some(x=>x.away&&!x.bot))rooms.delete(id)
    publish(r)
  })
}
