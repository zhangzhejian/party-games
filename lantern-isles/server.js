import {attachMatch,availableRooms} from './matches.js'
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {readFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {WebSocketServer} from 'ws'
import QRCode from 'qrcode'
import {table,seat,snapshot,run} from './table-room.js'
import {start,play} from './public/race.js'
import {tiles,colors,tools,welcome} from './public/island.js'

const port=Number(process.env.PORT || 4179)
const host=process.env.HOST||'0.0.0.0'
const suffix=process.env.LAN_SUFFIX??(port===80?'':':'+port)
function lanAddresses(){
  const rank=ip=>ip.startsWith('192.168.')?0:ip.startsWith('10.')?1:2
  return Object.values(networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address).sort((a,b)=>rank(a)-rank(b))
}
function invite(req,id,match=false){
  const ips=lanAddresses()
  const requested=req.headers.host?.replace(/:\d+$/,'')
  const ip=ips.includes(requested)?requested:ips[0]
  return ip?'http://'+ip+suffix+'/?'+(match?'join':'r')+'='+id:null
}
const files={
  '/':'public/home.html','/three.js':'node_modules/three/build/three.module.js',
  '/three.core.js':'node_modules/three/build/three.core.js',

}
for(const f of ['network.js','app.js','island.js','scene.js','style.css','logo.svg','race.js','table.js','table-ui.js','table-scene.js','home.js','home.css','strategy.js','voyage.js'])files['/'+f]='public/'+f
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://localhost')
    if(u.pathname==='/rooms'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      return res.end(JSON.stringify(availableRooms(rooms)))
    }
    if(u.pathname==='/qr' && /^[A-Z0-9]{6}$/.test(u.searchParams.get('r'))){
      const link=invite(req,u.searchParams.get('r'),u.searchParams.has('match'))
      if(!link)return res.writeHead(404).end()
      const data=await QRCode.toBuffer(link,{width:300,margin:2})
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});res.end(data);return
    }
    if(!Object.hasOwn(files,u.pathname))throw Error()
    const legacy=u.pathname==='/'&&['r','race','board','free'].some(k=>u.searchParams.has(k))
    const f=legacy?'public/index.html':files[u.pathname], data=await readFile(new URL(f,import.meta.url))
    res.writeHead(200,{'Content-Type':({'svg':'image/svg+xml',html:'text/html',js:'text/javascript',css:'text/css'})[f.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store'})
    res.end(data)
  }catch{res.writeHead(404);res.end()}
})
const rooms=new Map()
const send=(s,msg)=>{if(s.readyState===1)s.send(JSON.stringify(msg))}
const code=()=>Array.from(randomBytes(6),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('')
function broadcast(r){
  const players=[...r.clients].map(s=>({id:s.id,name:s.name}))
  for(const s of r.clients)send(s,{room:r.id,me:s.id,link:s.link,players,board:r.game?.board??r.board,race:r.race,game:r.game,token:s.token,
    table:r.table?snapshot(r.table,s.id):undefined,
    undo:s.undo.length>0,redo:s.redo.length>0,notice:r.notice,seq:r.seq})
}
function edit(s,r,m){
  let change
  if(m.type==='undo'||m.type==='redo'){
    const stack=s[m.type]
    change=stack.pop()
    if(!change)return
    if(r.board[change.id]!==change.before){
      send(s,{error:'这格已被改动，已跳过本次操作'})
      return broadcast(r)
    }
  }else{
    const {id,k,color}=m
    if(m.type!=='build'||!Number.isInteger(id)||!tiles[id]||!tools.includes(k)||!Number.isInteger(color)||!colors[color])return
    const before=r.board[id]
    let h=1
    if(k==='house'&&before?.k===k&&before.color===color){
      if(before.h>=5)return send(s,{error:'房屋最高可以建五层'})
      h=before.h+1
    }
    const after=k==='erase'?undefined:{k,color,h}
    if(JSON.stringify(before)===JSON.stringify(after))return
    s.redo.length=0
    change={id,before,after}
  }
  const {id,before,after}=change
  if(after)r.board[id]=after
  else delete r.board[id]
  const reverse=m.type==='undo'?s.redo:s.undo
  reverse.push({id,before:after,after:before})
  if(reverse.length>100)reverse.shift()
  r.seq++
  r.notice={actor:s.id,id,name:s.name,kind:after?.k}
  broadcast(r)
}
const wss=new WebSocketServer({server,maxPayload:4096})
wss.on('connection',(s,req)=>{
  if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return s.close()
  const u=new URL(req.url,'http://localhost')
  s.invite=(id,match)=>invite(req,id,match)
  if(u.searchParams.has('arena'))return attachMatch(s,u,rooms,code)
  let id=u.searchParams.get('r')
  if(!id){
    do{id=code()}while(rooms.has(id))
    const isTable=u.searchParams.has('board')
    rooms.set(id,{id,board:isTable?{}:welcome(),table:isTable?table():null,tokens:new Map(),
      race:!isTable&&u.searchParams.has('race'),clients:new Set(),seq:0})
  }
  const r=rooms.get(id)
  if(!r||r.roster||r.clients.size>=(r.race||r.table?4:8)){send(s,{fatal:r?'房间已满':'房间不存在或已过期'});s.close();return}
  s.link=s.invite(id)
  s.token=randomBytes(20).toString('hex')
  s.id=randomBytes(6).toString('hex')
  if(r.game){
    const old=r.game.seats.find(p=>r.tokens.get(p.id)===u.searchParams.get('token'))
    if(!old||[...r.clients].some(c=>c.id===old.id)){
      send(s,{fatal:'试航已开局，请从原来的标签页重连'});return s.close()
    }
    s.id=old.id;s.token=r.tokens.get(old.id)
  }
  s.undo=[];s.redo=[]
  s.name=(u.searchParams.get('name')||'岛民').trim().slice(0,10)||'岛民'
  if(r.table){
    const previous=r.table.seats.find(p=>r.tokens.get(p.id)===u.searchParams.get('token'))
    if(previous&&![...r.clients].some(c=>c.id===previous.id)){
      s.id=previous.id;s.name=previous.name;s.token=r.tokens.get(s.id)
    }else{
      if(!seat(r.table,s.id,s.name)){send(s,{fatal:'棋盘已满，请回到原标签页重连'});return s.close()}
      r.tokens.set(s.id,s.token)
    }
  }
  s.alive=true
  s.on('pong',()=>s.alive=true)
  s.on('error',()=>s.terminate())
  r.clients.add(s)
  broadcast(r)
  s.on('message',buf=>{
    let m
    try{m=JSON.parse(buf)}catch{return}
    if(!m||typeof m!=='object')return
    if(r.table){
      const problem=run(r.table,s.id,m)
      if(problem)return send(s,{error:problem})
      return broadcast(r)
    }
    if(!r.race)return edit(s,r,m)
    if(m.type==='start'&&(!r.game||r.game.phase==='done')){
      if([...r.clients][0]!==s||r.clients.size<2)return send(s,{error:'请等房主和另一位玩家就绪'})
      r.tokens=new Map([...r.clients].map(c=>[c.id,c.token]))
      r.game=start([...r.clients]);return broadcast(r)
    }
    if(!r.game)return send(s,{error:'等待房主开局'})
    const error=play(r.game,s.id,m)
    if(error)return send(s,{error})
    broadcast(r)
  })
  s.on('close',()=>{
    if(r.table?.offer?.owner===s.id)run(r.table,s.id,{type:'cancel',key:r.table.offer.key})
    r.clients.delete(s);r.emptyAt=Date.now();broadcast(r)
  })
})
setInterval(()=>{
  for(const s of wss.clients){
    if(!s.alive)s.terminate()
    else{s.alive=false;s.ping()}
  }
  for(const [id,r] of rooms)if(!r.clients.size&&Date.now()-r.emptyAt>6*3600e3)rooms.delete(id)
},15000).unref()
server.listen(port,host,()=>console.log('卡坦',...['localhost',...lanAddresses()].map(ip=>'http://'+ip+suffix+'/')))
