// Controlled snapshot for a rare multi-seat discard. Use the actual rules and
// per-seat projection, while forcing the roll and the inventory in this test.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fresh,move} from '../public/strategy.js'
import {snapshot} from '../public/voyage.js'
import {computer} from '../opponents.js'
import {nodes} from '../public/table.js'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const base=(process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')
const g=fresh(['主帆','北风','春潮','风铃'].map((name,i)=>({id:'seat'+i,name})))
const roster=g.seats.map(({id,name})=>({id,name,ready:true,online:true}))
const errors=[]
const sockets=new Map()
function publish(){
  for(const [me,s] of sockets)s.send(JSON.stringify({arena:true,room:'VOYAGE',me,host:roster[0].id,token:'fixture',roster,game:snapshot(g,me)}))
}
async function open(i,width,height){
  const p=await browser.newPage({viewport:{width,height}})
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>errors.push(e))
  const me=roster[i].id
  await p.routeWebSocket('**/*',s=>{
    sockets.set(me,s)
    s.onClose(()=>{if(sockets.get(me)===s)sockets.delete(me)})
    s.onMessage(payload=>{
      const m=JSON.parse(payload)
      const dice=[4,3]
      const error=move(g,me,m,()=>dice.shift())
      if(error)errors.push(error)
      publish()
    })
    publish()
  })
  await p.goto(base)
  await p.waitForSelector('#create')
  assert.equal(await p.title(),'卡坦 · CATAN')
  assert.equal(await p.locator('h1').innerText(),'卡坦')
  await p.click('#guide')
  const guide=await p.locator('#body').innerText()
  for(const label of ['发展卡','骑士卡','道路建设卡','丰收卡','胜利分数卡','强盗','最大军队','最长道路'])assert(guide.includes(label),label)
  await p.click('#close')
  await p.click('#create')
  await p.waitForSelector('#roster')
  return p
}
try{
  while(g.phase==='settle')assert.equal(move(g,g.seats[g.turn].id,computer(g)),undefined)
  g.seats[0].hand=[3,2,3,1,1]
  g.seats[1].hand=[2,2,2,2,1]
  const a=await open(0,1366,768),b=await open(1,390,844)
  assert((await a.locator('#cards').innerText()).includes('发展卡'))
  assert.deepEqual(await a.locator('.wallet .resourceSet .suit:last-child').evaluateAll(els=>els.map(e=>e.innerText.trim().slice(0,2))),['木材','小麦','砖块','羊毛','矿石'])
  await a.click('#roll')
  await a.click('#unload')
  assert.equal(await a.locator('#body h2').innerText(),'弃牌')
  await a.click('#discard')
  await b.waitForSelector('#unload')
  assert.equal(await b.locator('.turnTag').innerText(),'请你弃牌')
  await b.reload()
  await b.click('#unload')
  await b.locator('[id^=less]:enabled').first().click()
  assert(await b.isDisabled('#discard'))
  await b.click('#more4')
  await b.screenshot({path:'/tmp/tide-unload.png'})
  await b.click('#discard')
  await a.waitForSelector('.spot.pirate')
  assert((await a.locator('#turnBar').innerText()).includes('移动强盗'))
  const field=nodes.find(n=>g.houses[n.id]?.color===1).fields[0]
  await a.locator('.spot.pirate[aria-label$=" '+(field+1)+'"]').click()
  await a.click('#steal1')
  await a.waitForSelector('#end')
  await b.waitForSelector('.harvest.blocked')
  assert.equal(g.phase,'act')
  assert.equal(g.pirate,field)
  assert.deepEqual(g.seats.slice(0,2).map(s=>s.hand.reduce((a,b)=>a+b,0)),[8,6])
  await a.setViewportSize({width:390,height:844})
  await a.waitForTimeout(350)
  await a.screenshot({path:'/tmp/tide-sea-phone.png'})
  assert(await a.locator('#end').evaluate(el=>el.getBoundingClientRect().right<=window.innerWidth))
  assert.deepEqual(errors,[])
  console.log('PASS two overloaded seats, reload, manual discard change, pirate selection and both inventories')
}finally{await browser.close()}
