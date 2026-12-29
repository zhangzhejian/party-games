import {randomInt, randomUUID} from 'node:crypto'
import {Game} from './game.js'

const defaults={turn:45000,ready:18000,bot:1400,botFire:2200,spin:700,result:3100,grace:30000}
const send=(ws,data)=>{if(ws?.readyState===1)ws.send(JSON.stringify(data))}
const check=(ok,reason)=>{if(!ok)throw Error(reason)}

export function rooms(wss,timing={}){
 const delay={...defaults,...timing}, tables=new Map()
 const connected=r=>r.members.filter(m=>m?.ws)
 function broadcast(r){
  const host=connected(r)[0]
  r.members.forEach((m,seat)=>{
   if(!m?.ws)return
   const relative=i=>i===null?null:(i-seat+4)%4
   const rotate=a=>a.slice(seat).concat(a.slice(0,seat))
   const roster=r.members.map((p,i)=>p?{name:p.name,online:!!p.ws,host:p===host}:null)
   const data={type:'state',code:r.code,seat,host:m===host,roster,version:r.version,phase:r.phase,remaining:Math.max(0,r.until-Date.now())}
   const g=r.game
   if(g){
    data.game={
     hands:rotate(g.hands.map((cards,i)=>i===seat?cards:Array(cards.length).fill(null))),
     turn:relative(g.turn),winner:relative(g.winner),hp:rotate(g.hp),pulls:rotate(g.pulls),
     round:g.round,target:g.target,mustChallenge:g.mustChallenge,
     last:g.last?{player:relative(g.last.player),cards:Array(g.last.cards.length).fill(null)}:null
    }
    if(r.reveal){
     const {player,challenger,loser}=r.reveal
     data.reveal={...r.reveal,player:relative(player),challenger:relative(challenger),loser:relative(loser)}
    }
   }
   send(m.ws,data)
  })
 }
 function stage(r,phase,ms,advance){
  clearTimeout(r.timer)
  r.version++
  r.phase=phase
  r.until=ms?Date.now()+ms:0
  if(advance)r.timer=setTimeout(advance,ms).unref()
  broadcast(r)
 }
 function turn(r){
  r.reveal=null
  const g=r.game
  stage(r,'turn',r.members[g.turn]?.ws?delay.turn:delay.bot,()=>move(r,g.bot()))
 }
 function move(r,action){
  const g=r.game
  if(action!=='challenge'){g.play(action);turn(r);return}
  r.reveal=g.challenge()
  const loser=r.reveal.loser
  r.reveal.before=g.pulls[loser]
  stage(r,'ready',r.members[loser]?.ws?delay.ready:delay.botFire,()=>fire(r))
 }
 function fire(r){
  stage(r,'spin',delay.spin,()=>{
   r.reveal.hit=r.game.fire().hit
   if(r.game.winner!==null)stage(r,'end')
   else stage(r,'result',delay.result,()=>{r.game.nextRound();turn(r)})
  })
 }
 function forget(r,m){
  clearTimeout(m.expiry)
  r.members[m.seat]=null
  if(!r.members.some(Boolean)){
   clearTimeout(r.timer)
   tables.delete(r.code)
  }else broadcast(r)
 }
 wss.on('connection',ws=>{
  let r,m
  function detach(left){
   if(!m)return
   const old=r,member=m
   r=m=null
   member.ws=null
   if(left)forget(old,member)
   else{
    member.expiry=setTimeout(()=>forget(old,member),delay.grace).unref()
    broadcast(old)
   }
  }
  ws.on('error',()=>ws.terminate())
  ws.on('close',()=>detach(false))
  ws.on('message',raw=>{
   try{
    const data=JSON.parse(raw)
    const {type,code,token}=data
    if(type==='leave'){detach(true);send(ws,{type:'left'});return}
    if(!m){
     if(type==='resume'){
      const table=tables.get(code)
      const found=table?.members.find(p=>p&&p.token===token)
      if(!found){send(ws,{type:'expired'});return}
      if(found.ws){send(ws,{type:'busy'});return}
      clearTimeout(found.expiry)
      r=table;m=found;m.ws=ws
     }else{
      check(type==='create'||type==='join','请先加入房间')
      const name=String(data.name??'').trim()
      check(/^[\p{L}\p{N}_-]{1,6}$/u.test(name)&&name!=='你','昵称请用 1–6 个字母、汉字或数字，不能叫“你”')
      let table=tables.get(code)
      if(type==='create'){
       check(tables.size<500,'当前房间已满')
       let id
       do{id=String(randomInt(1000,10000))}while(tables.has(id))
       table={code:id,phase:'lobby',version:0,until:0,members:Array(4).fill(null)}
       tables.set(id,table)
      }
      check(table,'找不到这个房间')
      check(table.phase==='lobby','这桌已经开局')
      const seat=table.members.indexOf(null)
      check(seat!==-1,'这桌已满')
      check(!table.members.some(p=>p?.name===name),'昵称已被使用')
      r=table
      m={name,ws,seat,token:randomUUID()}
      r.members[seat]=m
     }
     send(ws,{type:'joined',code:r.code,token:m.token})
     broadcast(r)
     return
    }
    check(data.version===r.version,'牌局已更新')
    if(type==='start'||type==='again'){
     check(m===connected(r)[0],'仅房主可操作')
     check(r.phase===(type==='start'?'lobby':'end'),'当前无法开始')
     check(connected(r).length>=2,'至少需要两名在线玩家')
     r.game=new Game()
     turn(r)
    }else if(type==='fire'){
     check(r.phase==='ready'&&m.seat===r.reveal.loser,'请等待轮到自己')
     fire(r)
    }else{
     check(r.phase==='turn'&&m.seat===r.game.turn,'还没轮到你')
     check(type==='challenge'||type==='play'&&Array.isArray(data.cards),'请选择手牌')
     move(r,type==='challenge'?'challenge':data.cards)
    }
   }catch(error){send(ws,{type:'error',message:error instanceof SyntaxError||error instanceof TypeError?'操作无效':error.message})}
  })
  ws.alive=true
  ws.on('pong',()=>{ws.alive=true})
 })
 const pulse=setInterval(()=>{
  for(const ws of wss.clients){
   if(!ws.alive)ws.terminate()
   else{ws.alive=false;ws.ping()}
  }
 },10000)
 wss.on('close',()=>{
  clearInterval(pulse)
  for(const r of tables.values()){
   clearTimeout(r.timer)
   for(const p of r.members)clearTimeout(p?.expiry)
  }
 })
}
