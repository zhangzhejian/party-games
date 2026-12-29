// Real WebSockets only. Nothing reaches into the server or changes dice or hands.
import assert from 'node:assert/strict'
import {WebSocket} from 'ws'
import {actor,score} from '../public/voyage.js'
import {computer} from '../opponents.js'
const base=new URL((process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')+'/')
const sockets=new Set()
const rooms=async()=>await (await fetch(new URL('rooms',base))).json()
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(test,label,ms=5000){
  const start=Date.now()
  while(!test()){
    if(Date.now()-start>ms)throw Error('timeout: '+label)
    await pause(15)
  }
}
async function open(params={},address=base,expected){
  const url=new URL(address)
  url.search=new URLSearchParams({arena:'friends',name:'测试玩家',...params})
  url.protocol='ws:'
  const ws=new WebSocket(url,{origin:address.origin})
  sockets.add(ws)
  const client={ws,errors:[],send(m){ws.send(JSON.stringify({serial:this.game?.serial,...m}))}}
  ws.on('message',data=>{
    const msg=JSON.parse(data)
    if(msg.error)client.errors.push(msg.error)
    else if(msg.fatal)client.fatal=msg.fatal
    else Object.assign(client,msg)
    client.changed?.()
  })
  ws.on('close',()=>sockets.delete(ws))
  await until(()=>client.me||client.fatal,'connection')
  if(expected)assert.match(client.fatal,expected)
  else assert(!client.fatal,client.fatal)
  return client
}
async function reject(client,m,reason){
  client.send(m)
  await until(()=>client.errors.length,'rejection '+m.type)
  assert.match(client.errors.shift(),reason)
}
function sync(players,serial){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('sync '+serial+' '+JSON.stringify(players.map(s=>[s.game?.serial,s.errors])))),6000)
    const check=()=>{
      if(players.some(s=>s.game?.serial!==serial))return
      clearTimeout(timer)
      for(const s of players)delete s.changed
      resolve()
    }
    for(const s of players)s.changed=check
    check()
  })
}
function verify(players){
  const g=players[0].game
  for(const client of players){
    const state=client.game
    assert(!state.pile)
    for(const [i,p] of state.seats.entries()){
      assert.equal(!!p.hand,p.id===client.me)
      assert.equal(!!p.cards,p.id===client.me)
      assert.equal(!!p.gain,p.id===client.me)
      assert(!p.token&&!client.roster[i].token)
      const own=players[i].game.seats[i]
      assert(own.hand.every(x=>Number.isInteger(x)&&x>=0))
      assert.equal(p.total,own.hand.reduce((x,y)=>x+y,0))
      assert.equal(p.cardCount,own.cards.length)
      if(state.phase!=='done')assert.equal(p.revealed,undefined)
    }
    for(const key of ['turn','phase','serial','dice','offer','houses','roads','winners','discard','roadLeader','guardLeader'])
      assert.deepEqual(state[key],g[key],key)
  }
}
async function run(n){
  const host=await open(),r=host.room
  const address=new URL(host.link||base)
  assert.equal(address.pathname,base.pathname)
  assert.equal(address.port,base.port)
  if(host.link)assert.equal(address.search,'?join='+r)
  const listed=async()=> (await rooms()).find(x=>x.room===r)
  assert(!await listed())
  if(n===2){
    const separate=await open()
    assert.notEqual(separate.room,r)
    separate.send({type:'add'})
    await until(()=>separate.roster.length===2,'separate room')
    assert.equal(host.roster.length,1)
    separate.send({type:'leave'})
    await until(()=>!sockets.has(separate.ws),'closed room')
    await open({r:separate.room},base,/不存在/)
  }
  await reject(host,{type:'start'},/至少两人/)
  host.send({type:'list',listed:true})
  await until(()=>host.listed,'listing')
  assert.deepEqual(await listed(),{room:r,host:'测试玩家',seats:1})
  const players=[host]
  for(let i=1;i<n;i++)players.push(await open({r},address))
  const guest=players[1]
  await until(()=>host.roster.length===n,'lobby join')
  assert.equal(new Set(host.roster.map(p=>p.name)).size,n)
  await reject(guest,{type:'start'},/房主/)
  await reject(guest,{type:'list',listed:false},/房主/)
  await reject(host,{type:'start'},/准备/)
  if(n===4){
    assert(!await listed())
    await open({r},address,/已满/)
  }
  await open({r,token:guest.token},address,/另一个页面/)
  for(const p of players.slice(1))p.send({type:'ready'})
  await until(()=>host.roster.slice(1).every(p=>p.ready),'ready')
  host.send({type:'start'})
  await sync(players,0)
  assert(!await listed())
  await open({r},address,/已开始/)
  const first=host.game.turn
  await reject(players[(first+1)%n],{type:'roll'},/没轮到/)
  await reject(players[first],{type:'place',k:'village',index:-1},/高亮/)
  if(n===4){
    const old=players[first],witness=players[(first+1)%n]
    old.ws.terminate()
    await until(()=>!witness.roster[first].online,'disconnected')
    await pause(1000)
    assert.equal(witness.game.serial,0)
    await until(()=>witness.game.serial>0,'automatic takeover',36000)
    const back=players[first]=await open({r,token:old.token},address)
    assert.equal(back.me,old.me)
    await until(()=>witness.roster[first].online,'rejoined')
    assert(back.game.houses && Object.values(back.game.houses).some(x=>x.owner===back.me))
    console.log('PASS real 30s disconnect grace, bot placement and reclaim')
  }
  let contested=false,stale=false
  while(players[0].game.phase!=='done'){
    verify(players)
    const game=players[0].game,serial=game.serial
    assert(serial<2000,'match stalled')
    const i=actor(game),p=players[i]
    if(!stale&&serial>1){
      await reject(p,{type:'roll',serial:serial-1},/更新/)
      assert.equal(p.game.serial,serial)
      stale=true
    }
    if(!contested&&n>=3&&game.phase==='act'){
      const give=p.game.seats[i].hand.findIndex(x=>x>0)
      const get=[0,1,2,3,4].find(k=>k!==give&&players.filter((q,j)=>j!==i&&q.game.seats[j].hand[k]).length>=2)
      if(give!==-1&&get!==undefined){
        const before=p.game.seats[i].hand
        p.send({type:'quote',give,get})
        await sync(players,serial+1)
        const takers=players.filter((q,j)=>j!==i&&q.game.seats[j].hand[get]).slice(0,2)
        for(const t of takers)t.send({type:'accept',key:p.game.offer.key})
        await sync(players,serial+2)
        await until(()=>takers.some(q=>q.errors.length),'stale quote')
        assert.equal(takers.flatMap(q=>q.errors.splice(0)).length,1)
        assert.equal(p.game.seats[i].hand[give],before[give]-1)
        assert.equal(p.game.seats[i].hand[get],before[get]+1)
        contested=true
        continue
      }
    }
    p.send(computer(p.game))
    await sync(players,serial+1)
  }
  verify(players)
  const final=players[0].game
  assert.deepEqual(final.winners,[final.seats[final.turn].id])
  const points=score(final,final.seats[final.turn]).total
  assert(points>=10)
  for(const p of players)assert.deepEqual(p.errors,[])
  if(n>=3)assert(contested)
  const owner=players.find(p=>p.me===p.host)
  await reject(players.find(p=>p!==owner),{type:'again'},/结束/)
  await reject(owner,{type:'roll'},/结束/)
  owner.send({type:'again'})
  await until(()=>players.every(p=>!p.game),'reset')
  assert(!await listed())
  await reject(owner,{type:'start'},/准备/)
  for(const p of players)if(p!==owner)p.send({type:'ready'})
  await until(()=>owner.roster.every(p=>p.ready||p.id===owner.me),'ready again')
  owner.send({type:'start'})
  await sync(players,0)
  assert(players.every(p=>p.game.phase==='settle'&&p.game.seats.every(s=>s.total===0&&!s.cardCount)))
  owner.send({type:'leave'})
  const remaining=players.filter(p=>p!==owner)
  await until(()=>remaining.every(p=>p.host!==owner.me&&p.roster.find(x=>x.id===owner.me).bot),'host handoff')
  await open({r,token:owner.token},address,/已开始/)
  for(const p of remaining)p.send({type:'leave'})
  console.log('PASS',n,'players',final.round,'rounds',final.serial,'actions',points,'points, rematch + host handoff',contested?' + concurrent acceptance':'')
}
try{
  for(const n of [2,3,4])await run(n)
}finally{
  for(const ws of sockets)ws.close()
}
