import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {nodes} from '../public/table.js'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[],states=[],pages=[]
const base=(process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')
async function until(fn){
  for(let i=0;i<120;i++){
    if(fn())return
    await new Promise(resolve=>setTimeout(resolve,70))
  }
  throw Error('timeout '+fn)
}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).first().click()
const spot=(p,k,index)=>p.locator('.spot.'+k+'[aria-label*=" '+(index+1)+' ·"]').click()
const shot=async(p,name)=>{await p.waitForTimeout(600);await p.screenshot({path:'/tmp/table-'+name+'.png'})}
try{
  for(let i=0;i<4;i++){
    const p=await browser.newPage({viewport:i===1?{width:390,height:844}:{width:1440,height:900}})
    pages.push(p)
    p.on('pageerror',e=>{console.log(e);errors.push(e)})
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    p.on('websocket',w=>w.on('framereceived',({payload})=>{
      const msg=JSON.parse(payload)
      if(msg.table)states[i]=msg
    }))
    p.setDefaultTimeout(9000)
    await p.goto(i?states[0].link:base+'/?board=1')
    await p.waitForSelector('.spot.village')
  }
  const [a,b,c,d]=pages
  await until(()=>states.every(s=>s.players.length===4))
  const spots=nodes.filter(n=>n.fields.length===3).map(n=>n.id)
  const clash=spots[0]
  // Submit both claims before the first broadcast replaces either button.
  await Promise.all([a,b].map(p=>p.evaluate(i=>document.querySelector('.spot[aria-label*=" '+(i+1)+' ·"]')?.click(),clash)))
  await until(()=>states.every(s=>s.table.houses[clash]))
  assert(states.every(s=>s.table.serial===1))
  for(const [i,p] of pages.entries()){
    const at=spots[2+i*4]
    await spot(p,'village',at)
    await click(p,'道路')
    await spot(p,'road',nodes[at].links[0])
    if(i%2===0){
      await click(p,'城市')
      await spot(p,'city',at)
    }
    await click(p,'村庄')
  }
  await until(()=>states.every(s=>s.table.serial===11))
  assert.equal(Object.keys(states[0].table.houses).length,5)
  assert.equal(Object.keys(states[0].table.roads).length,4)
  await a.click('#exchange')
  await a.fill('#num','2')
  await a.click('#quote button')
  await click(b,'接受交易')
  await until(()=>states.every(s=>s.table.serial===13))
  assert.equal(states[0].table.seats[1].hand,undefined)
  assert.deepEqual(states[1].table.seats[1].hand,[4,1,2,2,2])
  const id=states[1].me
  await b.reload()
  await b.waitForSelector('.spot.village')
  assert.equal(states[1].me,id)
  await c.click('#throw')
  await until(()=>states.every(s=>s.table.serial===14))
  assert(states.every(s=>s.table.seats.filter(p=>p.hand).length===1))
  await d.locator('#stock button').first().click()
  await d.click('#more')
  await until(()=>states.every(s=>s.table.serial===15))
  await d.click('#close')
  await a.click('#zoom button:last-child')
  await a.mouse.move(525,377);await a.mouse.down();await a.mouse.move(625,428,{steps:5});await a.mouse.up()
  await spot(a,'village',spots[8]);await until(()=>states.every(s=>s.table.serial===16))
  await a.click('#zoom button:nth-child(2)')
  await shot(a,'desktop');await shot(b,'mobile')
  await click(a,'星夜');await shot(a,'night')
  await click(a,'移除')
  await spot(a,'remove',spots[8])
  await until(()=>states.every(s=>s.table.serial===17))
  for(const s of states)assert.deepEqual(s.table.houses,states[0].table.houses)
  assert.deepEqual(errors,[])
  console.log('4 clients passed: shared claims, ownership, paths, upgrades, exchange, reconnect, privacy, roll, stock, rotate, zoom, remove')
}finally{await browser.close()}
