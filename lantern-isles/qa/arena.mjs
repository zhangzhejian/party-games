import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const base=(process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')
const errors=[]
let opening
async function tab(width,height){
 const p=await browser.newPage({viewport:{width,height},hasTouch:width<500})
 p.on('websocket',s=>s.on('framereceived',e=>{
   const {game}=JSON.parse(e.payload)
   if(game?.phase==='roll'&&game.serial===game.seats.length*4)opening=game
 }))
 p.on('pageerror',e=>{console.log(e);errors.push(e)})
 p.on('console',m=>{if(m.type()==='error'){console.log(m.text());errors.push(m.text())}})
 p.setDefaultTimeout(6500)
 await p.goto(base)
 await p.waitForSelector('#solo')
 return p
}
const shot=async(p,key)=>{await p.waitForTimeout(380);await p.screenshot({path:'/tmp/tide-'+key+'.png'})}
async function finishRoll(p){
  await p.waitForSelector('#end,.spot.pirate,#unload')
  if(await p.locator('#unload').count()){
    await p.click('#unload')
    await p.click('#discard')
  }
  await p.waitForSelector('#end,.spot.pirate')
  if(await p.locator('.spot.pirate').count()){
    await p.locator('.spot.pirate').first().click()
    await p.locator('#block,[id^=steal]').first().click()
  }
  await p.waitForSelector('#end')
}
try{
 const a=await tab(1440,900),b=await tab(390,844)
 await shot(a,'home');await shot(b,'phone')
 await a.click('#create');await a.waitForSelector('#inviteFriends')
 await a.click('#inviteFriends')
 await a.waitForFunction(()=>document.querySelector('#shareQR')?.naturalWidth>0)
 const url=await a.locator('.shareURL').innerText()
 assert(url.includes('?join='))
 await a.click('#close')
 await b.click('#join');await b.fill('#pin',new URL(a.url()).searchParams.get('join'));await b.click('#joining button')
 await b.waitForSelector('#ready')
 await a.click('#addBot');await a.click('#addBot')
 await b.click('#ready')
 await shot(a,'lobby');await shot(b,'lobby-m')
 await a.click('#start');await a.waitForSelector('#roster')
 for(let i=0;i<4;i++){
   const p=await Promise.any([a,b].map(async p=>{await p.waitForSelector('.spot.village',{timeout:14000});return p}))
   const site=p.locator('.spot.village').nth(7)
   if(p===b){
     await p.locator('.spot.village').nth(6).tap()
     await site.tap()
     assert.equal(await p.locator('.spot.preview').count(),1)
     const preview=await p.locator('#siteInfo').innerText()
     const terrain=await site.getAttribute('title')
     if(i<2)assert.equal(preview,terrain)
     else{
       assert.match(preview,/^初始可领 · /)
       assert.equal(await site.getAttribute('aria-description'),preview+'。'+terrain)
     }
     assert(await p.locator('.adjacent').count()>0)
     await shot(p,'touch')
     await site.tap()
   }else await site.click()
   await p.waitForSelector('.spot.road')
   if(i===0){
     const list=await p.locator('.spot.road').evaluateAll(els=>els.map(x=>x.title))
     await p.reload();await p.waitForSelector('.spot.road')
     assert.deepEqual(await p.locator('.spot.road').evaluateAll(els=>els.map(x=>x.title)),list)
   }
   if(p===b)await shot(p,'opening-mobile')
   await p.locator('.spot.road').first().click()
   await p.waitForSelector('.spot.road',{state:'hidden'})
 }
 const turn=await Promise.any([a,b].map(async p=>{await p.waitForSelector('#roll',{timeout:15000});return p}))
 assert.equal(opening.seats.length,4)
 for(const seat of opening.seats){
   for(const pieces of [opening.houses,opening.roads])assert.equal(Object.values(pieces).filter(x=>x.owner===seat.id).length,2)
 }
 await turn.waitForSelector('#tableMotion',{state:'hidden'})
 await turn.click('#roll')
 await finishRoll(turn)
 await shot(a,'game');await shot(b,'game-m')
 if(await turn.locator('#road').getAttribute('aria-disabled')!=='true'){
   await turn.click('#road');await turn.locator('.spot.road').first().click()
   await turn.waitForFunction(()=>!document.querySelector('#turnBar').textContent.includes('2 / 2'))
 }
 await turn.waitForSelector('#end')
 await turn.reload();await turn.waitForSelector('#end')
 await turn.click('#end')
 await a.click('#profile');await a.click('#quit')
 await a.waitForSelector('#solo')
 await a.click('#solo');await a.click('#go')
 await a.waitForSelector('.spot.village')
 await shot(a,'setup')
 await a.locator('.spot.village').nth(6).click()
 await a.locator('.spot.road').first().click()
 await a.waitForSelector('.spot.village',{timeout:14000})
 await shot(a,'return-pass')
 await a.locator('.spot.village').nth(5).click()
 await a.waitForSelector('.spot.road')
 await shot(a,'return-road')
 await a.locator('.spot.road').first().click()
 await a.click('#roll',{timeout:12000})
 await finishRoll(a)
 await a.locator('.contestant').first().click()
 await a.waitForSelector('.scoreLine')
 await shot(a,'score')
 await a.click('#close')
 await shot(a,'act')
 await a.setViewportSize({width:390,height:844})
 await a.click('#swap')
 await a.fill('#giveQty','0')
 assert(await a.isDisabled('#quote'))
 await a.fill('#giveQty','1')
 await shot(a,'trade-mobile')
 if(await a.isEnabled('#bank'))await a.click('#bank');else await a.click('#close')
 await a.waitForSelector('#end')
 await a.click('#end');await a.waitForSelector('#roll,#unload',{timeout:18000})
 if(await a.locator('#unload').count()){await a.click('#unload');await a.click('#discard');await a.waitForSelector('#roll')}
 await a.click('#profile');await a.click('#quit')
 await a.click('#resume');await a.waitForSelector('#roll')
 assert.deepEqual(errors,[])
 console.log('PASS LAN lobby, QR, ready, two humans + two bots, placement, builds, reconnect, solo, bank, AI, resume')
}finally{await browser.close()}
