import {Game} from './game.js'
import {table} from './scene.js'
const $=id=>document.getElementById(id)
const names=['你','奥斯汀','格林','米娅']
const ink={A:'#95291d',K:'#173c57',Q:'#8f2745',Joker:'#523375'}
const labels={A:'Ace',K:'King',Q:'Queen',Joker:'万能牌'}
const emblems={
 A:'<path d="M0 -11 10 0 0 11 -10 0Z"/>',
 K:'<path d="M-17 -7 -8 0 0 -11 8 0 17 -7 13 6H-13Z M-13 8H13V11H-13Z"/>',
 Q:'<path d="M-17 -6 -9 2 0 -10 9 2 17 -6 12 8H-12Z"/><circle cy="2" r="3" fill="#ffe8b9"/>',
 Joker:'<path d="M-12 8Q-13 -7 -21 -2Q-14 -15 -5 -4Q0 -18 5 -4Q14 -15 21 -2Q13 -7 12 8Z"/><circle cx="-21" r="3"/><circle cx="21" r="3"/><circle cy="-12" r="3"/>'
}
function card(s,tag='button'){
 const joker=s==='Joker'
 return `<${tag} class="card" data-rank="${joker?'★':s}" aria-label="${s} ${labels[s]}" style="--ink:${ink[s]}">
 <svg viewBox="-50 -56 100 112" fill="currentColor" aria-hidden="true">
 <circle cy="5" r="45" fill="none" stroke="currentColor" stroke-dasharray="2 3"/>
 <g transform="translate(0 -32)">${emblems[s]}</g>
 <text text-anchor="middle" y="${joker?16:29}" font-family="Georgia,serif" font-weight="bold" font-size="${joker?26:64}">${s}</text>
 </svg><span>${labels[s]}</span></${tag}>`
}
let game=new Game(),selection=[],timer,audio,sound=true
function effect(freq){
 if(!sound)return
 audio??=new AudioContext()
 const o=audio.createOscillator(),g=audio.createGain()
 o.frequency.value=freq;g.gain.value=.09
 g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.18)
 o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.2)
}
$('sound').onclick=()=>{sound=!sound;$('sound').textContent=sound?'音效开':'音效关';effect(600)}
$('seats').innerHTML='<div class="seat"></div>'.repeat(3)
const update=table()
function seats(active){
 const {hp,hands,pulls}=game
 const info=i=>hp[i]?`<i class="${pulls[i]>=4?'danger':''}" title="下次命中概率">◉ 1/${6-pulls[i]}</i> <em>${hands[i].length} 张</em>`:'<em>已出局</em>'
 document.querySelectorAll('.seat').forEach((el,j)=>{
  const i=j+1
  el.className='seat'+(active===i?' active':'')+(!hp[i]?' out':'')
  el.innerHTML=names[i]+' '+info(i)
 })
 $('me').innerHTML='我的手牌<br>'+info(0)
}
function draw(){
 const {last,hands,turn,target,round,mustChallenge}=game
 update(game)
 $('target').innerHTML=`<small>第 ${round} 轮 · 目标牌</small>${target} · ${labels[target]}`
 seats(turn)
 const msg=last?names[last.player]+' 声称出了 '+last.cards.length+' 张'+target:'本轮由'+names[turn]+'先出牌'
 $('call').innerHTML=msg+'<span>'+(turn?names[turn]+' 正在思考…':mustChallenge?'只剩你有手牌，必须质疑':last?'轮到你了 · 跟牌或质疑':'选 1–3 张牌，可以说谎')+'</span>'
 $('hand').innerHTML=hands[0].map(s=>card(s)).join('')
 const buttons=[...$('hand').children]
 buttons.forEach((el,i)=>{
  let x=i-(buttons.length-1)/2
  el.style.setProperty('--angle',x*5+'deg')
  el.style.setProperty('--y',x*x*.48+'vh')
  el.classList.toggle('selected',selection.includes(i))
  el.setAttribute('aria-pressed',selection.includes(i))
  el.onclick=()=>{
   if(turn||mustChallenge)return
   if(selection.includes(i))selection=selection.filter(n=>n!==i)
   else if(selection.length<3)selection.push(i)
   effect(420+selection.length*60);draw()
  }
 })
 $('play').textContent=selection.length?'出 '+selection.length+' 张'+target:'出牌'
 $('play').disabled=!!turn||!selection.length||mustChallenge
 $('doubt').disabled=!!turn||!last
}
function schedule(){
 clearTimeout(timer)
 if(game.turn)timer=setTimeout(()=>act(game.bot()),1150)
}
function act(move){
 selection=[]
 if(move!=='challenge'){
  game.play(move);effect(230);draw();schedule();return
 }
 reveal(game.challenge())
}
// Short noise bursts give the mechanism a click and a distinct impact.
function burst(seconds,level,frequency){
 if(!sound)return
 audio??=new AudioContext()
 const buf=audio.createBuffer(1,Math.floor(audio.sampleRate*seconds),audio.sampleRate)
 const samples=buf.getChannelData(0)
 for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*level*(1-i/samples.length)**4
 const src=audio.createBufferSource(),filter=audio.createBiquadFilter()
 filter.frequency.value=frequency
 src.buffer=buf;src.connect(filter).connect(audio.destination);src.start()
}
function reveal({player,cards,challenger,loser,truth}){
 const pulls=game.pulls[loser], who=names[loser], panel=$('result')
 const phase=name=>update(game,{phase:name,loser,challenger,pulls})
 $('doubt').disabled=true
 phase('ready')
 seats(loser)
 effect(360)
 const faces=cards.map((s,i)=>card(s,'div')
  .replace('class="card"',`class="card${s===game.target||s==='Joker'?'':' bad'}"`)
  .replace('--ink:',`--delay:${i*.16}s;--ink:`)).join('')
 panel.innerHTML=`<div>${faces}</div><div aria-live="polite"><h2>${truth?'质疑失败':'抓到谎言'}</h2>
 <p>${names[challenger]}质疑${names[player]} · ${truth?'全部符合':'有牌不符'}</p>
 <div class="risk">${who}开枪 · 命中率 1/${6-pulls}</div></div><button disabled>${loser?who+' 准备中':'翻牌中…'}</button>`
 panel.showModal()
 const button=panel.querySelector('button'),risk=panel.querySelector('.risk')
 function trigger(){
  button.disabled=true
  button.onclick=null
  button.textContent='转轮转动中…'
  phase('spin')
  burst(.12,.26,3900)
  setTimeout(()=>burst(.09,.35,2700),440)
  setTimeout(()=>{
   const {hit}=game.fire()
   phase(hit?'hit':'safe')
   seats(-1)
   if(hit){
    burst(.54,.75,1600)
    effect(68)
    document.querySelector('canvas').animate([{filter:'brightness(0)'},{filter:'brightness(0)',offset:.48},{filter:'brightness(1)'}],850)
   }else burst(.14,.38,4900)
   const end=game.winner!==null||!game.hp[0]
   const title=panel.querySelector('h2')
   title.className=hit?'hit':'safe'
   title.textContent=game.winner===0?'你赢下了牌局':hit?who+'已出局':'空响 · '+who+'安全'
   risk.textContent=hit?'命中 · '+who+'被淘汰':who+'下次命中率 1/'+(5-pulls)
   button.textContent=end?'再玩一局':'下一轮'
   setTimeout(()=>{
    button.disabled=false
    button.onclick=()=>{
     button.disabled=true
     panel.close()
     if(end)game=new Game()
     else game.nextRound()
     draw();schedule()
    }
   },1050)
  },650)
 }
 if(loser)setTimeout(trigger,1750)
 else setTimeout(()=>{
  button.textContent='扣动扳机'
  button.disabled=false
  button.onclick=trigger
 },1500)
}
$('result').oncancel=e=>e.preventDefault()
$('play').onclick=()=>act(selection)
$('doubt').onclick=()=>act('challenge')
$('help').onclick=()=>{clearTimeout(timer);$('rules').showModal()}
$('rules').onclose=schedule
$('close').onclick=()=>$('rules').close()
draw()

// The standalone HTML runs completely offline.
if(location.protocol==='http:'||location.protocol==='https:'){
 const url=new URL('.',location.href)
 url.protocol=location.protocol==='https:'?'wss:':'ws:'
 let socket,retry
 function connect(){
  socket=new WebSocket(url)
  socket.onclose=()=>{retry=setTimeout(connect,5000)}
 }
 addEventListener('pagehide',()=>{
  clearTimeout(retry)
  if(socket){socket.onclose=null;socket.close()}
 })
 addEventListener('pageshow',connect)
}
