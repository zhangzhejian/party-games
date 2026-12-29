import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  const timer=window.setTimeout
  window.setTimeout=(fn,ms,...args)=>timer(fn,[1150,1500,1050,440,650,1750].includes(ms)?100:ms,...args)
 })
 await p.goto(new URL('余烬酒馆.html',import.meta.url).href)
 await p.click('#help')
 await p.click('#close')
 await p.locator('#hand button').first().click()
 await p.click('#play')
 let ended=false
 for(let i=0;i<180;i++){
  await p.waitForSelector('#result[open] button:enabled, #doubt:enabled:visible, #call:visible:has-text("由你先出牌")',{timeout:15000})
  if(await p.isVisible('#result[open]')){
   if(await p.textContent('#result button')==='扣动扳机'){
    await p.click('#result button')
    continue
   }
   ended=await p.textContent('#result button')==='再玩一局'
   console.log(await p.textContent('#result'))
   await p.click('#result button')
   if(ended)break
  }else if(await p.isEnabled('#doubt'))await p.click('#doubt')
  else {
   await p.locator('#hand button').first().click()
   await p.click('#play')
  }
 }
 assert(ended)
 assert.equal(await p.locator('#hand button').count(),5)
 assert.deepEqual(errors,[])
 console.log('重开成功，手牌 5 张，无页面异常')
}finally{await browser.close()}
