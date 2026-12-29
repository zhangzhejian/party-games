import {chromium} from 'playwright'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  p.on('pageerror',e=>console.log('PAGE',e))
  p.on('console',m=>console.log(m.text().slice(0,300)))
  p.setDefaultTimeout(5000)
  await p.goto((process.env.BASE_URL||'http://localhost:4179').replace(/\/+$/,'')+'/?board=1')
  await p.waitForSelector('.spot')
  await p.waitForTimeout(550)
  await p.screenshot({path:'/tmp/tb.png'})
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(350)
  await p.screenshot({path:'/tmp/tb-m.png'})
}finally{await browser.close()}
