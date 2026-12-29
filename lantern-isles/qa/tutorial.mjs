// Exercise the actual controls on both mouse and touch with no match socket.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const base=(process.env.BASE_URL||'http://localhost:8000/lantern-isles').replace(/\/+$/,'')+'/'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--mute-audio']})
try{
  for(const touch of [false,true]){
    const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},hasTouch:touch,reducedMotion:touch?'reduce':'no-preference'})
    if(touch)await p.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}))
    const errors=[]
    p.on('pageerror',e=>{console.log(e.message,e.stack);errors.push(e.message)})
    p.on('websocket',()=>errors.push('unexpected game connection'))
    p.setDefaultTimeout(18000)
    const shot=async label=>{
      if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+(touch?'mobile':'desk')+'-'+label+'.png'})
    }
    const hit=selector=>touch?p.tap(selector):p.click(selector)
    const step=async i=>{
      if(i===16){await p.waitForSelector('.lessonWin');return}
      await p.waitForSelector('body:not(.learningBusy) #mentor[data-step="'+i+'"]')
      const target=p.locator('.lessonTarget:visible').first()
      if(i<16)assert(await target.isVisible(),'missing target '+i)
      if(i<16&&i!==13){
        await p.waitForFunction(()=>{
          const spot=document.querySelector('.lessonTarget'),beam=document.getElementById('spotlight')
          if(!spot||beam.hidden)return false
          const a=spot.getBoundingClientRect(),b=beam.getBoundingClientRect()
          const cx=a.x+a.width/2,cy=a.y+a.height/2
          const box=document.querySelector('#mentor').getBoundingClientRect()
          return Math.abs(cx-b.x-b.width/2)<2&&Math.abs(cy-b.y-b.height/2)<2&&
            box.x>=0&&box.y>=0&&box.bottom<=innerHeight&&box.right<=innerWidth&&
            spot.contains(document.elementFromPoint(cx,cy))&&
            (box.right<a.left||box.bottom<a.top||box.left>a.right||box.top>a.bottom)
        })
      }
      await shot(i)
    }
    async function place(){
      await hit('.spot.lessonTarget')
      if(touch){
        assert.match(await p.locator('.lessonWords span').innerText(),/再点同一个位置/)
        await hit('.spot.lessonTarget')
      }
    }
    try{
      await p.goto(base)
      await p.waitForSelector('#tutorial')
      await p.evaluate(()=>localStorage.setItem('lantern-isles.resume','QWERTY'))
      await shot('home')
      await hit('#tutorial')
      const playing=async n=>p.waitForFunction(n=>{
        const audio=document.querySelector('#lessonVoice')
        return +audio.dataset.clip===n&&!audio.paused&&audio.currentTime>0
      },n)
      await playing(31)
      assert.equal(await p.getAttribute('#coachVoice','aria-pressed'),'true')
      assert.equal(await p.getAttribute('#autoPages','aria-pressed'),'true')
      const next=()=>hit('#nextPage')
      assert.equal(await p.locator('.islePlan [data-land]').count(),19)
      assert.equal(await p.locator('.landKey>div').count(),6)
      assert.equal(await p.locator('.dmTable button:not(#nextPage),.dmTable [role=button]').count(),0)
      await shot('map')
      await hit('#autoPages')
      assert.equal(await p.getAttribute('#autoPages','aria-pressed'),'false')
      await next();await playing(32);await shot('coast')
      assert.equal(await p.locator('.siteInfo').count(),2)
      assert.match(await p.locator('.siteInfo').first().innerText(),/羊毛/)
      assert.match(await p.locator('.siteInfo').last().innerText(),/木材/)
      await hit('#previousPage');await playing(31)
      await hit('#autoPages')
      await p.evaluate(()=>{const audio=document.querySelector('#lessonVoice');audio.currentTime=audio.duration-.15})
      await playing(32)
      await hit('#coachVoice')
      assert.equal(await p.getAttribute('#autoPages','aria-pressed'),'false')
      await hit('#autoPages');await playing(32)
      assert.equal(await p.getAttribute('#coachVoice','aria-pressed'),'true')
      await next();await playing(33);await shot('harvest')
      assert.match(await p.locator('article').innerText(),/拿不到砖块/)
      await next();await playing(34);await shot('points')
      assert.equal(await p.locator('.earned').count(),3)
      await next();await playing(35);await shot('road')
      await next();await playing(36);await shot('startOrder')
      await next();await playing(37);await shot('turnOrder')
      assert.equal(await p.locator('.costList>div').count(),4)
      assert.match(await p.locator('.costList').innerText(),/矿石 × 3/)
      await p.evaluate(()=>{const audio=document.querySelector('#lessonVoice');audio.currentTime=audio.duration-.15})
      await p.waitForFunction(()=>document.querySelector('#lessonVoice').ended)
      await p.waitForTimeout(1300)
      assert.equal(await p.locator('#nextPage').innerText(),'开始练习')
      await next();await step(0);await playing(27)
      await hit('#coachVoice')
      assert(await p.evaluate(()=>document.querySelector('#lessonVoice').paused))
      await p.mouse.click(4,260)
      assert.equal(await p.locator('#mentor').getAttribute('data-step'),'0')
      await place();await step(1)
      await hit('#listenAgain');await playing(1)
      await hit('#coachVoice')
      await hit('#coachBack');await step(0)
      await place();await step(1);await place();await step(2)
      await hit('#profileCoach');await hit('#quitCoach')
      await p.waitForSelector('#tutorial')
      assert.match(await p.locator('#tutorial').innerText(),/继续教程/)
      await hit('#tutorial');await step(2)
      assert.equal(await p.getAttribute('#coachVoice','aria-pressed'),'false')
      await place();await step(3)
      assert.equal(await p.locator('.wallet .suit').count(),3)
      await place()
      await step(4)
      await hit('#roll');await step(5)
      assert.equal(await p.locator('.wallet [data-kind="1"].resourceSet').getAttribute('data-count'),'3')
      await hit('#swap')
      await p.selectOption('#request','0')
      assert(await p.isDisabled('#bank'))
      await p.selectOption('#request','2')
      await shot('trade')
      await hit('#bank');await step(6)
      await hit('#road');await step(6);await place();await step(7)
      await hit('#end');await step(8)
      assert.equal(await p.locator('.wallet .resourceSet[data-kind="3"]').count(),1)
      await hit('#roll');await step(9)
      await hit('#village');await step(9);await place();await step(10)
      await hit('#end');await step(11)
      await hit('#roll');await step(12)
      await hit('.spot.pirate.lessonTarget')
      await hit('#steal1');await step(13)
      await hit('#toFinale');await step(14)
      await hit('#cards');await hit('#buy');await step(15);await shot('finalPoint')
      await p.reload();await step(15)
      assert.match(await p.locator('.contestant strong').first().innerText(),/8\/10/)
      await hit('#city');await step(15);await place();await step(16)
      await p.waitForSelector('.lessonWin')
      await shot('win')
      assert.match(await p.locator('.lessonWin').innerText(),/10/)
      assert.equal(await p.evaluate(()=>localStorage.getItem('lantern-isles.resume')),'QWERTY')
      await hit('#replayCoach');await step(0)
      await hit('#coachMenu');await hit('#reviewStory')
      await p.waitForSelector('.dmTable');await hit('#leaveStudy');await step(0)
      await hit('#coachMenu');await hit('#reviewCosts')
      await p.waitForSelector('.turnOrder');await hit('#leaveStudy');await step(0)
      await hit('#coachMenu');await hit('#chapter3');await step(14)
      await hit('#cards');await hit('#buy');await step(15);await shot('finalPoint')
      await hit('#city');await step(15);await place();await step(16)
      await hit('#close')
      assert.equal(await p.locator('#again').innerText(),'重新练习')
      await hit('#showWin')
      await hit('#soloCoach')
      await p.waitForSelector('#go')
      await p.goto(base+'?tutorial=1&intro=1')
      await p.waitForSelector('.landKey')
      assert.equal(await p.getAttribute('#autoPages','aria-pressed'),'false')
      await hit('#beginLesson');await step(0)
      assert.deepEqual(errors,[])
      console.log('PASS',touch?'touch':'desktop','map, site comparison, dice reasoning, turn, costs, automatic and manual paging, review, Xiaohe narration, mute, replay, spotlight, 16 actions, wrong target, rewind, resume, trade, robber, hidden point, win, replay, chapters, no sockets')
    }catch(e){
      await shot('error')
      console.log(await p.locator('#mentor').textContent({timeout:1000}).catch(()=>p.url()))
      throw e
    }finally{await p.close()}
  }
}finally{await browser.close()}
