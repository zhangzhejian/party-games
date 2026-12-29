import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocketServer,WebSocket} from 'ws'
import {rooms} from './rooms.js'

async function fixture(t,delay={}){
 const server=new WebSocketServer({host:'127.0.0.1',port:0})
 rooms(server,{grace:5000,spin:4,result:20,...delay})
 await once(server,'listening')
 t.after(async()=>{
  for(const ws of server.clients)ws.terminate()
  await new Promise(resolve=>server.close(resolve))
 })
 return async()=>{
  const ws=new WebSocket('ws://127.0.0.1:'+server.address().port)
  const queue=[]
  ws.on('message',data=>queue.push(JSON.parse(data)))
  await once(ws,'open')
  async function next(type='state',filter=()=>true){
   for(let i=0;i<500;i++){
    while(queue.length){
     const data=queue.shift()
     if(data.type===type&&filter(data))return data
    }
    await new Promise(resolve=>setTimeout(resolve,5))
   }
   throw Error('没有收到 '+type)
  }
  return {ws,next,send:(type,data={})=>ws.send(JSON.stringify({...data,type}))}
 }
}
async function setup(t,count,delay){
 const connect=await fixture(t,delay),players=[]
 let code
 for(let i=0;i<count;i++){
  const p=await connect()
  p.send(i?'join':'create',{code,name:'客'+i})
  p.key=await p.next('joined')
  code=p.key.code
  players.push(p)
 }
 return {connect,players,code}
}
test('四人同桌，手牌与暗牌隔离，拒绝越序和重复操作，只有判负人能触发轮盘',async t=>{
 const {connect,players,code}=await setup(t,4)
 const [a,b,c]=players
 const extra=await connect()
 extra.send('join',{code,name:'新人'})
 assert.match((await extra.next('error')).message,/满/)
 b.send('start',{version:0})
 assert.match((await b.next('error')).message,/房主/)
 a.send('start',{version:0})
 const states=await Promise.all(players.map(p=>p.next('state',s=>s.phase==='turn')))
 for(const [i,s] of states.entries()){
  assert.equal(s.game.turn,(4-i)%4)
  assert.equal(s.game.hands[0].filter(Boolean).length,5)
  assert.ok(s.game.hands.slice(1).flat().every(v=>v===null))
  assert.ok(!JSON.stringify(s).includes(a.key.token))
 }
 b.send('play',{version:1,cards:[1]})
 await b.next('error')
 a.send('play',{version:1,cards:[1,2]})
 a.send('play',{version:1,cards:[3]})
 await a.next('error')
 const after=await b.next()
 assert.deepEqual(after.game.last,{player:3,cards:[null,null]})
 assert.equal(after.game.turn,0)
 b.send('challenge',{version:2})
 const ready=await a.next('state',s=>s.phase==='ready')
 assert.deepEqual(ready.reveal.cards,[states[0].game.hands[0][1],states[0].game.hands[0][2]])
 c.send('fire',{version:3})
 await c.next('error')
 players[ready.reveal.loser].send('fire',{version:3})
 const result=await a.next('state',s=>s.phase==='result')
 assert.equal(result.game.pulls[ready.reveal.loser],1)
 assert.equal((await a.next()).game.round,2)
})
test('重连能拿回座位，离开转交房主，其他房间不受影响',async t=>{
 const {connect,players:[a,b]}=await setup(t,2)
 const other=await connect()
 other.send('create',{name:'别桌'})
 assert.notEqual((await other.next('joined')).code,a.key.code)
 a.send('start',{version:0})
 const first=await a.next('state',s=>s.phase==='turn')
 a.ws.close()
 await b.next('state',s=>s.host)
 const resumed=await connect()
 resumed.send('resume',a.key)
 assert.deepEqual((await resumed.next()).game,first.game)
 resumed.send('leave')
 await resumed.next('left')
 assert.ok((await b.next('state',s=>!s.roster[0])).host)
 assert.equal((await other.next()).phase,'lobby')
})
test('两名真人超时自动操作，电脑补位到唯一赢家，房主可重新开始',async t=>{
 const {players:[a,b]}=await setup(t,2,{turn:2,ready:2,bot:2,botFire:2,spin:2,result:2})
 a.send('start',{version:0})
 const end=await a.next('state',s=>s.phase==='end')
 assert.equal(end.game.hp.filter(Boolean).length,1)
 assert.equal((await b.next('state',s=>s.phase==='end')).game.winner,(end.game.winner+3)%4)
 a.send('again',{version:end.version})
 const fresh=await a.next()
 assert.equal(fresh.game.round,1)
 assert.deepEqual(fresh.game.pulls,[0,0,0,0])
})
