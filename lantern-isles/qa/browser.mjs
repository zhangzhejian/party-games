import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const a=await browser.newPage({viewport:{width:1366,height:768}}),b=await browser.newPage({viewport:{width:390,height:844}})
const errors=[]
let A,B
for(const p of [a,b]){
  p.setDefaultTimeout(6500)
  p.on('pageerror',e=>{console.log(e);errors.push(e)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,300));errors.push(m.text())}})
  p.on('websocket',w=>w.on('framereceived',({payload})=>{const s=JSON.parse(payload);if(p===a)A=s;else B=s}))
}
const shot=async(p,key)=>{await p.waitForTimeout(400);await p.screenshot({path:'/tmp/'+key+'.png'})}
const click=(p,key)=>p.getByRole('button',{name:key,exact:true}).first().click()
async function until(f){for(let n=0;n<100;n++){if(f())return;await a.waitForTimeout(65)}throw Error('timeout '+f)}
try{
await a.goto((process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')+'/?free=1')
await a.waitForSelector('.online');await a.click('#invite')
await a.waitForFunction(()=>document.querySelector('dialog img')?.naturalWidth>0)
await b.goto(await a.locator('#link').innerText());await b.waitForSelector('.online')
await a.click('#close')
await until(()=>A.players.length===2)
await click(a,'风车');await a.mouse.click(680,369)
await until(()=>A.seq===1&&B.seq===1)
assert.deepEqual(A.board,B.board)
await click(a,'撤销');await until(()=>B.seq===2);await click(a,'重做');await until(()=>B.seq===3)
await click(b,'星夜');await shot(b,'mobile-night')
console.log('sandbox passed',A.room,A.link)
await a.click('#mode');await a.waitForSelector('#actions:not([hidden])')
await b.goto(A.link);await b.waitForSelector('#actions:not([hidden])')
await click(a,'开始试航');await until(()=>A.game?.phase==='settle'&&B.game?.phase==='settle')
await shot(a,'race-a');await shot(b,'race-b')
await a.mouse.click(529,445)
await a.waitForTimeout(500)

assert.equal(A.game?.turn,1);{
  const old=B.me;await b.reload();await b.waitForSelector('#actions:not([hidden])')
  assert.equal(B.me,old)
  await b.mouse.click(292,391)
  await a.waitForTimeout(500)

  assert.equal(A.game?.phase,"roll");{
    await click(a,'掷骰收获');await click(a,'交易');await a.click('#trade')
    await click(b,'接受交易');await click(a,'结束回合');await click(b,'掷骰收获')
    await shot(b,'race-act');assert.deepEqual(A.game,B.game)
    console.log('race flow passed')
  }
}
assert.deepEqual(errors,[])
}finally{await browser.close()}
