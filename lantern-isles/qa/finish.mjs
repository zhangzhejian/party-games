import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {actor,score} from '../public/voyage.js'
import {computer} from '../opponents.js'
const base=(process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')
const count=Number(process.env.PLAYERS||2)
assert([2,3,4].includes(count))
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const pages=[],errors=[],state=[]
const until=async f=>{
  for(let n=0;n<300;n++){if(f())return;await new Promise(r=>setTimeout(r,40))}
  throw Error('timeout '+f)
}
try{
  for(let i=0;i<count;i++){
    const p=await browser.newPage({reducedMotion:'reduce',viewport:i%2?{width:390,height:844}:{width:1366,height:768}})
    p.setDefaultTimeout(7000)
    pages.push(p)
    p.on('pageerror',e=>{console.log(e);errors.push(e)})
    p.on('websocket',s=>s.on('framereceived',e=>{
      const msg=JSON.parse(e.payload)
      if(msg.error)errors.push(msg.error)
      if(msg.arena)state[i]=msg
    }))
    await p.goto(i?state[0].link||new URL('?join='+state[0].room,base+'/').href:base)
    if(i){await p.click('#joining button');await p.click('#ready')}
    else{await p.click('#create');await p.waitForSelector('#start')}
  }
  const [a]=pages
  await a.click('#start')
  await until(()=>state.length===count&&state.every(s=>s.game))
  const pick=(p,selector)=>p.locator(selector).first().click()
  let exchanged=false
  while(state[0].game.phase!=='done'){
    if(state[0].game.serial%50===0)console.log('In progress',state[0].game.round,'rounds',state[0].game.serial,'actions')
    assert(state[0].game.serial<3000,'game stalled')
    const g=state[0].game,index=state.findIndex(m=>m.me===g.seats[actor(g)].id)
    const p=pages[index]
    const next=computer(state[index].game)
    const owner=g.seats[actor(g)].id
    assert(state.every(s=>s.game.seats.filter(p=>p.hand).length===1))
    const hand=state[index].game.seats[actor(g)].hand
    const partner=(index+1)%count
    const other=state[partner].game.seats.find(s=>s.id===state[partner].me).hand
    const give=hand.findIndex((v,i)=>v>=2&&other.some((w,j)=>w>0&&i!==j))
    const get=other.findIndex((v,i)=>v>0&&i!==give)
    if(g.phase==='act'&&!exchanged&&give>=0&&get>=0){
      await p.click('#swap')
      await p.selectOption('#offer',String(give))
      await p.selectOption('#request',String(get))
      await p.fill('#giveQty','2')
      if(index===1)await p.screenshot({path:'/tmp/tide-trade-mobile.png'})
      await p.click('#quote')
      const peer=pages[partner]
      await peer.waitForSelector('#decline')
      assert.equal(await peer.locator('.turnTag').innerText(),'请回应交易')
      if(index===0)await peer.screenshot({path:'/tmp/tide-bid-mobile.png'})
      let serial=g.serial+1
      for(const otherPage of pages){
        if(otherPage===p)continue
        await otherPage.click('#decline')
        serial++
        await until(()=>state.every(m=>m.game.serial===serial))
      }
      assert.equal(state[index].game.offer,null)
      await p.click('#swap')
      await p.selectOption('#offer',String(give))
      await p.selectOption('#request',String(get))
      await p.fill('#giveQty','2')
      await p.click('#quote')
      await peer.click('#accept')
      exchanged=true
      await until(()=>state.every(m=>m.game.serial===serial+2))
      const after=state[index].game.seats[actor(g)].hand
      assert.equal(after[give],hand[give]-2)
      assert.equal(after[get],hand[get]+1)
      continue
    }
    assert(!g.pile)
    assert(state.every(s=>s.game.seats.filter(p=>p.cards).length===1))
    if(next.type==='pirate'){
      await p.screenshot({path:'/tmp/tide-pirate.png'})
      await pick(p,'.spot.pirate[aria-label$=" '+(next.index+1)+'"]')
      await p.click(next.victim===undefined?'#block':'#steal'+next.victim)
    }else if(next.type==='discard'){
      await p.click('#unload')
      await p.screenshot({path:'/tmp/tide-unload.png'})
      await p.click('#discard')
    }else if(next.type==='buy'||next.type==='play'){
      await p.click('#cards')
      if(next.type==='play')await p.screenshot({path:'/tmp/tide-crew.png'})
      await p.click(next.type==='buy'?'#buy':'#play'+next.index)
    }else if(next.type==='place'){
      if(g.phase!=='settle')await p.click('#'+next.k)
      await pick(p,'.spot.'+next.k+'[aria-label$=" '+(next.index+1)+'"]')
    }else if(next.type==='bank'){
      await p.click('#swap')
      await p.selectOption('#offer',String(next.give))
      await p.selectOption('#request',String(next.get))
      await p.click('#bank')
    }else await p.click('#'+next.type)
    await until(()=>state.every(m=>m.game.serial>g.serial))
    assert(owner)
  }
  assert(exchanged)
  for(const {game} of state){
    assert.equal(game.winners[0],game.seats[game.turn].id)
    assert(score(game,game.seats[game.turn]).total>=10)
  }
  for(const page of pages){
    await page.waitForSelector('#result')
    assert.equal(await page.locator('#result .scoreLine').count(),count)
    assert.equal(await page.locator('#result .award').innerText(),await a.locator('#result .award').innerText())
  }
  await a.screenshot({path:'/tmp/tide-end.png'})
  console.log('Match settled',state[0].game.round,'rounds,',state[0].game.serial,'actions')
  await a.click('#restart')
  for(const guest of pages.slice(1))await guest.click('#ready')
  await a.click('#start')
  await until(()=>state.every(s=>s.game?.phase==='settle'))
  assert.equal(state[0].game.serial,0)
  assert.deepEqual(errors,[])
  console.log('PASS trade, full match, result and rematch on',count,'screens')
}finally{await browser.close()}
