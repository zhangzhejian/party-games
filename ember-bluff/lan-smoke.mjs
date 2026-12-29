import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--no-proxy-server']})
const errors=[]
const url=process.argv[2]||'http://127.0.0.1:4178/'
try{
 const a=await b.newPage(),c=await b.newPage({viewport:{width:390,height:844}})
 for(const p of [a,c]){
  p.setDefaultTimeout(13000)
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 }
 await a.goto(url)
 await a.click('#lan')
 await a.fill('#nickname','雪松')
 await a.click('#create')
 await a.waitForSelector('#invite:visible')
 const link=await a.inputValue('#invite')
 await c.goto(link)
 await c.fill('#nickname','橘子')
 await c.click('#join')
 await c.waitForSelector('#roster div')

 console.log('同桌',link)
 await a.click('#start')
 await a.waitForSelector('#room:not([open])',{state:'attached'})
 await a.locator('#hand button').first().click()
 await a.click('#play')
 await c.waitForSelector('#doubt:enabled')

 const hand=await c.locator('#hand button').allTextContents()
 await c.reload()
 await c.waitForSelector('#doubt:enabled')
 assert.deepEqual(await c.locator('#hand button').allTextContents(),hand)
 console.log('重连成功')
 await c.click('#doubt')
 await a.waitForSelector('#result[open]')
 await c.waitForSelector('#result[open]')
 const clicker=await a.locator('.proceed').textContent()==='扣动扳机'?a:c
 await clicker.click('.proceed')
 for(const p of [a,c])await p.waitForFunction(()=>document.querySelector('#target').innerText.includes('第 2 轮'))
 assert.equal(await a.innerText('#target'),await c.innerText('#target'))
 console.log('翻牌与下一轮同步')
 await c.click('#lan')
 await c.click('#leave')
 await c.waitForSelector('#lan:has-text("联机")')
 await a.click('#lan')
 await a.click('#leave')
 await a.waitForSelector('#lan:has-text("联机")')
 assert.deepEqual(errors,[])
}finally{await b.close()}
