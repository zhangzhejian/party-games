import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fresh,move,legal} from '../public/strategy.js'
import {snapshot} from '../public/voyage.js'


const base=(process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[],roster=['红枫','蓝莓'].map((name,i)=>({name,id:'player'+i,ready:true,online:true}))
const g=fresh(roster)
g.phase='roll';g.setup=null
for(const p of g.seats)p.hand.fill(4)
g.houses[0]={owner:roster[0].id,color:0,k:'village'}
g.houses[14]={owner:roster[1].id,color:1,k:'village'}
for(const i of [0,1])g.roads[i]={owner:roster[0].id,color:0,k:'road'}
g.houses[7]={owner:roster[1].id,color:1,k:'city'}
g.houses[33]={owner:roster[0].id,color:0,k:'village'}
g.seats[0].cards.push({kind:'beacon',round:0})
const sockets=[]
let fixedDice
function publish(){
  sockets.forEach((ws,i)=>{
    const me=roster[i].id
    ws.send(JSON.stringify({arena:true,me,room:'MOTION',roster,host:roster[0].id,token:'test',game:snapshot(g,me)}))
  })
}
async function open(i){
  const p=await browser.newPage({viewport:i?{width:390,height:844}:{width:1320,height:820},hasTouch:!!i})
  p.on('pageerror',e=>errors.push(e))
  p.setDefaultTimeout(6500)
  await p.routeWebSocket('**/*',ws=>{
    sockets[i]=ws
    ws.onMessage(raw=>{
      const dice=fixedDice?.slice()??(i?[5,1]:[2,6])
      const err=move(g,roster[i].id,JSON.parse(raw),()=>dice.shift())
      if(err)errors.push(err)
      publish()
    })
    publish()
  })
  await p.goto(base);await p.click('#create')
  await p.waitForSelector('#roster')
  return p
}
const shot=(p,key)=>p.screenshot({path:'/tmp/turn-'+key+'.png'})
try{
  const a=await open(0),b=await open(1)
  assert.equal(await a.locator('.turnTag').innerText(),'你的回合')
  assert.equal(await b.locator('.turnTag').innerText(),'对手回合')
  for(const page of [a,b]){
    assert.equal(await page.locator('.contestant strong').first().innerText(),'2/10')
    assert.equal(await page.locator('.harbor:visible').count(),9)
    assert.equal(await page.locator('.harbor .portSeal svg').count(),9)
    const sizes=await page.locator('.harbor').first().evaluate(el=>[el.offsetWidth,el.querySelector('.portSeal').offsetWidth])
    assert.deepEqual(sizes,page===a?[36,29]:[28,22])
    assert.equal(await page.locator('.harbor .portInfo:visible').count(),0)
    assert.equal(await page.locator('.harbor[title]').count(),0)
    assert.equal(await page.locator('.harbor[aria-label^="通用港 3:1"]').count(),4)
    assert.equal(await page.locator('.harbor .portInfo b').filter({hasText:'3:1'}).count(),4)
    await page.click('#playerAid')
    assert.match(await page.locator('.ownTally').innerText(),page===a?/隐藏 1 分/:/隐藏 0 分/)
    assert.equal(await page.locator('.reward').count(),2)
    assert.equal(await page.locator('.myRates strong').nth(1).innerText(),page===b?'2:1':'4:1')
    await shot(page,page===a?'aid':'aid-mobile')
    await page.locator('.myRates button').nth(1).click()
    assert.equal(await page.locator('#exampleCards b').first().innerText(),page===b?'2':'4')
    await page.click('#close')
  }
  const initial=await a.locator('.wallet').innerText()
  const original=await a.locator('.wallet').boundingBox()
  assert.equal(await a.locator('.wallet .resourceSet').count(),5)
  assert.equal(await a.locator('.wallet .suit svg').count(),20)
  assert.equal(await a.locator('#supply #cards .backPrint').count(),1)
  assert.equal(await a.locator('.diceRack #roll').count(),1)
  await a.click('#roll')
  await Promise.all([a,b].map(p=>p.waitForSelector('[data-rolling=throw]')))
  assert.equal(await a.locator('.wallet').innerText(),initial)
  assert.equal(await a.locator('.dice,.hit,.income,#end').count(),0)
  assert.equal(await a.locator('.callout b').innerText(),'掷骰中…')
  await a.waitForTimeout(200)
  await shot(a,'rolling')
  await a.waitForSelector('[data-rolling=result]')
  assert.equal(await a.locator('.callout b').innerText(),'掷出 8 点')
  await Promise.all([shot(a,'result'),shot(b,'opponent')])
  await a.waitForSelector('[data-producing=highlight]')
  assert.equal(await a.locator('.yieldHex polygon').count(),2)
  assert.equal(await a.locator('.wallet').innerText(),initial)
  await shot(a,'yield')
  await a.waitForSelector('[data-producing=cards]')
  assert.equal(await a.locator('.delivery').count(),2)
  assert.equal(await a.locator('.delivery[data-source="1"][data-seat="1"] b').innerText(),'2')
  assert.equal(await a.locator('.delivery[data-source="9"][data-seat="0"] b').innerText(),'1')
  await a.waitForTimeout(180)
  await shot(a,'cards')
  await a.waitForSelector('#end')
  assert.equal(await a.locator('.flying,.yieldHex').count(),0)
  const current=await a.locator('.wallet').boundingBox()
  assert(Math.abs(original.x-current.x)<1)
  await a.locator('.wallet .resourceSet[data-kind="2"] .suit').last().click()
  assert.equal(await a.inputValue('#offer'),'2')
  await a.fill('#giveQty','2')
  assert.equal(await a.locator('#offerPrint b').first().innerText(),'2')
  await a.click('#close')
  assert.notEqual(await a.locator('.wallet').innerText(),initial)
  for(const kind of ['village','city','road']){
    assert(legal(g,kind).length)
    await a.click('#'+kind)
    await a.waitForSelector('#tableMotion[data-brush='+kind+']')
    await a.locator('.spot.'+kind).first().hover()
    await a.waitForTimeout(500)
    const label={road:'道路',village:'村庄',city:'城市'}[kind]
    assert.equal(await a.locator('#pieceCaption:visible').innerText(),label)
    assert(await a.locator('#placeShadow').isVisible())
    if(kind==='road'){
      const directions=await a.locator('.spot.road').evaluateAll(els=>els.map(el=>getComputedStyle(el).rotate))
      assert(new Set(directions).size>1)
    }
    await shot(a,kind)
  }
  await a.locator('.spot.road').first().click()
  await b.waitForSelector('#tableMotion')
  await b.waitForTimeout(580)
  await shot(b,'waiting')
  await a.click('#end')
  await b.waitForSelector('#roll')
  assert.equal(await b.locator('.turnTag').innerText(),'你的回合')
  await b.locator('.resting svg').first().tap()
  await b.waitForSelector('[data-rolling=throw]')
  await b.waitForSelector('[data-rolling=result]')
  assert.equal(await b.locator('.callout b').innerText(),'掷出 6 点')
  await b.waitForSelector('#end')
  await b.tap('.harbor.myPort')
  assert.match(await b.locator('#body h2').innerText(),/小麦港 · 2:1/)
  await b.click('#startDeal')
  assert.equal(await b.inputValue('#offer'),'1')
  assert.match(await b.locator('#bank').innerText(),/2 小麦/)
  await b.click('#close')
  await b.waitForTimeout(780)
  await shot(b,'mobile')
  const road=b.locator('.spot.road').first()
  const before=g.serial
  await road.tap()
  await b.waitForSelector('.spot.road.preview')
  assert.equal(g.serial,before)
  await b.waitForTimeout(360)
  assert.equal(await b.locator('#pieceCaption:visible').innerText(),'道路')
  await shot(b,'touch-road')
  await road.tap()
  await b.waitForFunction(()=>document.querySelector('#turnBar').innerText.includes('1 / 2'))
  assert.equal(g.serial,before+1)
  await a.reload()
  await a.waitForSelector('#roster')
  assert.equal(await a.locator('[data-rolling]').count(),0)
  await Promise.all([a,b].map(p=>p.emulateMedia({reducedMotion:'reduce'})))
  await b.click('#end')
  await a.click('#roll')
  await a.waitForSelector('#end')
  assert.equal(await a.locator('[data-rolling],.flying').count(),0)
  for(const [width,height] of [[320,568],[390,844],[667,375],[834,1194],[1024,768],[1440,900]]){
    await a.setViewportSize({width,height})
    const issues=await a.evaluate(()=>{
      const keys=['.wallet','#roster','.order','#cards','.diceRack','#turnBar','.viewTools']
      const rect=key=>document.querySelector(key).getBoundingClientRect()
      const result=[]
      for(const [i,key] of keys.entries()){
        const b=rect(key)
        if(b.left<0||b.right>innerWidth||b.top<0||b.bottom>innerHeight)result.push(key)
        for(const other of keys.slice(i+1)){
          const k=rect(other)
          if(b.bottom>k.top&&k.bottom>b.top&&b.right>k.left&&k.right>b.left)result.push([key,other])
        }
      }
      return result
    })
    assert.deepEqual(issues,[],width+'px: '+JSON.stringify(issues))
  }
  Object.assign(g,fresh(roster))
  publish()
  await a.waitForSelector('.spot.village')
  for(const [width,height] of [[320,568],[390,844],[568,320],[667,375],[844,390],[900,900],[1024,768],[1440,900]]){
    await a.setViewportSize({width,height})
    await a.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const hidden=await a.locator('.spot.village').evaluateAll(els=>els.filter(el=>{
      const rect=el.getBoundingClientRect()
      return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)!==el
    }).length)
    const hiddenPorts=await a.locator('.harbor,#playerAid').evaluateAll(els=>els.filter(el=>{
      const r=el.getBoundingClientRect()
      return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(el=>el.getAttribute('aria-label')||el.id))
    const underHand=await a.locator('.harbor').evaluateAll(ports=>{
      const hand=document.querySelector('.wallet').getBoundingClientRect()
      return ports.filter(el=>{
        const b=el.getBoundingClientRect()
        return b.right>hand.left&&b.left<hand.right&&b.bottom>hand.top&&b.top<hand.bottom
      }).map(el=>el.getAttribute('aria-label'))
    })
    assert.deepEqual(underHand,[],'Hand overlaps a port at '+width+' × '+height)
    assert.deepEqual(hiddenPorts,[],'Covered ports at '+width+' × '+height)
    assert.equal(hidden,0,'Covered intersections at '+width+' × '+height)
  }
  const timber=a.locator('.harbor[data-edge="9"]')
  const generic=a.locator('.harbor[aria-label^="通用港"]').first()
  await a.mouse.move(1,1)
  await a.keyboard.press('Tab')
  await generic.focus()
  assert.equal(await generic.locator('.portInfo:visible b').innerText(),'3:1')
  await timber.hover()
  assert.equal(await a.locator('.portInfo:visible').count(),1)
  await a.mouse.move(1,1)
  await a.keyboard.press('Tab')
  await generic.focus()
  await a.keyboard.press('Escape')
  assert.equal(await a.locator('.portInfo:visible').count(),0)
  await timber.hover()
  assert.equal(await timber.locator('.portInfo:visible b').innerText(),'2:1')
  await a.mouse.move(1,1)
  assert.equal(await a.locator('.portInfo:visible,.spot.dockTarget').count(),0)
  await timber.hover()
  assert.equal(await timber.locator('.portInfo small').innerText(),'木材港')
  assert.equal(await a.locator('.spot.dockTarget').count(),2)
  assert.equal(await a.locator('.pierLinks .lit[data-edge="9"]').count(),1)
  await timber.click()
  assert.match(await a.locator('#body h2').innerText(),/木材港 · 2:1/)
  await a.click('#close')
  // Only blue borders a 9. A roll must have the same recipients in both views.
  for(const p of [a,b])await p.emulateMedia({reducedMotion:'no-preference'})
  g.phase='roll';g.setup=null
  g.houses[9]={owner:roster[0].id,color:0,k:'village'}
  g.houses[33]={owner:roster[0].id,color:0,k:'village'}
  g.houses[14]={owner:roster[1].id,color:1,k:'village'}
  g.houses[7]={owner:roster[1].id,color:1,k:'city'}
  fixedDice=[4,5]
  publish()
  const wallet=page=>page.locator('.wallet .resourceSet').evaluateAll(groups=>{
    const totals=[0,0,0,0,0]
    for(const el of groups){
      const {kind,count}=el.dataset
      if(count<=0||totals[kind]||el.querySelector('.spent'))throw Error('Invalid stack '+kind)
      totals[kind]=Number(count)
    }
    return totals
  })
  assert.equal(await a.locator('.wallet .suit').count(),0)
  for(const [i,page] of [a,b,a].entries()){
    await page.click('#roll')
    await Promise.all([a,b].map(async viewer=>{
      await viewer.waitForSelector('[data-producing=cards]')
      assert.equal(await viewer.locator('.delivery').count(),1)
      assert.equal(await viewer.locator('.delivery[data-source="3"][data-seat="1"] b').innerText(),'1')
      await viewer.waitForSelector('[data-producing]',{state:'detached'})
    }))
    assert.deepEqual(await wallet(a),[0,0,0,0,0])
    assert.deepEqual(await wallet(b),[0,0,0,i+1,0])
    assert.equal(await a.locator('.income').textContent(),'本次没有收获')
    await page.click('#end')
  }
  fixedDice=[6,6]
  await b.click('#roll')
  await b.waitForSelector('[data-producing=cards]')
  assert.equal(await b.locator('.delivery').count(),1)
  await b.click('#end')
  fixedDice=[1,1]
  await a.click('#roll')
  await a.waitForSelector('[data-producing=highlight]')
  assert.match(await a.locator('.turnDesc').innerText(),/无人收获/)
  await a.waitForSelector('#end')
  assert.deepEqual(await wallet(a),[0,0,0,0,0])
  assert.deepEqual(await wallet(b),[0,0,1,3,0])
  // A sparse hand must trade by kind, even when its only card is the last kind.
  g.seats[0].hand=[0,0,0,0,4]
  publish()
  const ore=a.locator('.wallet .resourceSet[data-kind="4"]')
  await ore.click()
  assert.equal(await a.inputValue('#offer'),'4')
  await a.selectOption('#request','1')
  await a.click('#bank')
  await a.waitForSelector('.wallet .resourceSet[data-kind="1"]')
  assert.deepEqual(await wallet(a),g.seats[0].hand)
  assert.equal(await ore.count(),0)
  await a.waitForSelector('.flying',{state:'detached'})
  console.log('PASS empty hand and last-stack exchange into a new kind')
  console.log('PASS three rolls of 9, only adjacent village receives cards, no payout on empty 2')
  assert.deepEqual(errors,[])
  console.log('PASS tabletop layout, resource exchange, both turns, delayed dice, wallet, three floating models, accessible intersections, opponent placement, touch confirmation, reconnect, reduced motion')
}finally{await browser.close()}
