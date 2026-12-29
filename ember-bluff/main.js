import {Game} from './game.js'
import {table} from './scene.js'
const $=id=>document.getElementById(id)
let online=null,deadline=0
const soloNames=['你','奥斯汀','格林','米娅']
let names=soloNames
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
  el.innerHTML='<b>'+names[i]+'</b> '+info(i)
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
 if(online){
  if(!game.hp[0])$('call').querySelector('span').textContent='已出局 · 观战中'
  $('call').insertAdjacentHTML('beforeend','<em class="clock"></em>')
  clock()
 }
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
 if(!online&&!$('room').open&&game.turn)timer=setTimeout(()=>act(game.bot()),1150)
}
function act(move){
 if(online){
  send(move==='challenge'?'challenge':'play',{cards:move==='challenge'?undefined:move})
  return
 }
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

const room=$('room')
let socket,retry,soloGame,lastPhase,readyTimer,blocked=false
const savedKey='ember-seat'
const saved=()=>JSON.parse(sessionStorage.getItem(savedKey)||'null')
const issue=text=>{$('notice').textContent=text}
function clock(){
 const el=document.querySelector('.clock')
 if(el)el.textContent=' · '+Math.max(0,Math.ceil((deadline-Date.now())/1000))+' 秒'
}
function send(type,fields={}){
 if(socket?.readyState!==1){issue('正在连接，请稍后重试');return}
 socket.send(JSON.stringify({type,version:online?.version,...fields}))
}
function showRoom(){
 clearTimeout(timer)
 if(!room.open)room.showModal()
}
function restore(){
 sessionStorage.removeItem(savedKey)
 clearTimeout(readyTimer)
 online=null;names=soloNames;selection=[];lastPhase=null
 $('lan').textContent='联机'
 $('result').close()
 $('heading').textContent='局域网联机'
 $('entry').hidden=false;$('inside').hidden=true
 $('back').hidden=false;$('back').textContent='返回单人牌桌'
 if(soloGame)game=soloGame
 soloGame=null
 draw()
 room.close()
 schedule()
}
function renderRoom(s){
 const lobby=s.phase==='lobby'
 const count=s.roster.filter(p=>p?.online).length
 $('heading').textContent='房间 '+s.code
 $('lan').textContent='房间 '+s.code
 $('entry').hidden=true;$('inside').hidden=false
 $('back').hidden=lobby
 $('back').textContent='回到牌桌'
 $('hint').textContent=lobby?count+' 人在线 · 至少 2 人开局，空位由电脑补齐':'退出后由电脑接管你的座位'
 $('roster').replaceChildren(...s.roster.map((p,i)=>{
  const item=document.createElement('div'),tag=document.createElement('small')
  item.textContent=p?p.name+(i===s.seat?'（你）':''):'电脑 '+(i+1)
  tag.textContent=p?p.online?p.host?'房主':'在线':'暂离':lobby?'等待加入':'电脑补位'
  item.append(tag)
  return item
 }))
 const link=new URL('.',location.href)
 link.searchParams.set('room',s.code)
 $('invite').value=link.href
 $('invite').hidden=$('copy').hidden=!lobby
 $('start').hidden=!lobby||!s.host
 $('start').disabled=count<2
 if(lobby)showRoom()
}
function networkReveal(s,changed){
 const panel=$('result'),r=s.reveal
 const {loser,challenger,player,cards,before,truth,hit}=r
 const who=names[loser]
 if(changed||!panel.open){
  clearTimeout(readyTimer)
  const phase={ready:'ready',spin:'spin',end:hit?'hit':'safe',result:hit?'hit':'safe'}[s.phase]
  update(game,{phase,loser,challenger,pulls:before})
  if(s.phase==='ready')effect(360)
  if(s.phase==='spin')burst(.12,.26,3900)
  if(s.phase==='end'||s.phase==='result'){
   burst(hit?.54:.14,hit?.75:.38,hit?1600:4900)
   if(hit)document.querySelector('canvas').animate([{filter:'brightness(0)'},{filter:'brightness(1)'}],850)
  }
  if(!panel.open){
   panel.innerHTML='<div class="faces"></div><div aria-live="polite"><h2></h2><p></p><div class="risk"></div></div><button class="proceed"></button><button class="exit">退出房间</button>'
   panel.querySelector('.faces').innerHTML=cards.map(c=>card(c,'div').replace('class="card"',`class="card${c===game.target||c==='Joker'?'':' bad'}"`)).join('')
   panel.querySelector('.exit').onclick=()=>send('leave')
   panel.showModal()
  }
 }
 seats(hit===undefined?loser:-1)
 panel.querySelector('p').textContent=names[challenger]+'质疑'+names[player]+' · '+(truth?'全部符合':'有牌不符')
 const button=panel.querySelector('.proceed')
 const title=panel.querySelector('h2')
 const risk=panel.querySelector('.risk')
 title.textContent=truth?'质疑失败':'抓到谎言'
 button.onclick=null;button.disabled=true
 risk.textContent=who+'开枪 · 命中率 1/'+(6-before)
 if(s.phase==='ready'){
  button.textContent=loser?'等待'+who:'扣动扳机'
  if(!loser){
   button.onclick=()=>{button.disabled=true;send('fire')}
   if(changed)readyTimer=setTimeout(()=>{button.disabled=false},1450)
   else button.disabled=false
  }
  risk.insertAdjacentHTML('beforeend','<span class="clock"></span>')
  clock()
 }else if(s.phase==='spin')button.textContent='转轮转动中…'
 else{
  const end=s.phase==='end'
  title.textContent=end?names[game.winner]+'赢下了牌局':hit?who+'已出局':'空响 · '+who+'安全'
  risk.textContent=hit?who+'被淘汰':who+'下次命中率 1/'+(5-before)
  button.textContent=end?s.host?'再玩一局':'等待房主重开':'即将发牌'
  if(end&&s.host){
   button.disabled=s.roster.filter(p=>p?.online).length<2
   if(button.disabled)button.textContent='等待朋友重连'
   button.onclick=()=>send('again')
  }
 }
}
function receive(s){
 if(s.type==='joined'){
  sessionStorage.setItem(savedKey,JSON.stringify({code:s.code,token:s.token}))
  history.replaceState(null,'',location.pathname)
  return
 }
 if(s.type==='left'||s.type==='expired'){
  restore()
  if(s.type==='expired'){showRoom();issue('座位已过期，请重新加入房间')}
  return
 }
 if(s.type==='busy'){
  if(!blocked)retry=setTimeout(()=>{if(saved())send('resume',saved())},1000)
  return
 }
 if(s.type==='error'){issue(s.message);return}
 const changed=s.version!==lastPhase
 if(!online){soloGame=game;clearTimeout(timer)}
 if((!online||online.phase==='lobby')&&s.phase!=='lobby')room.close()
 online=s;lastPhase=s.version
 deadline=Date.now()+s.remaining
 issue('')
 renderRoom(s)
 if(!s.game)return
 if($('rules').open&&s.reveal)$('rules').close()
 names=Array.from({length:4},(_,i)=>{
  const seat=(s.seat+i)%4,p=s.roster[seat]
  return i===0?'你':p?p.name+(p.online?'':'·离线'):'电脑'+(seat+1)
 })
 game=s.game
 if(changed)selection=[]
 if(s.reveal)networkReveal(s,changed)
 else{
  $('result').close()
  clearTimeout(readyTimer)
  draw()
 }
}
if(location.protocol==='http:'||location.protocol==='https:'){
 $('lan').hidden=false
 $('lan').onclick=()=>{issue('');showRoom()}
 $('nickname').value=localStorage.getItem('ember-name')||'酒客'+Math.floor(100+Math.random()*900)
 const invited=new URLSearchParams(location.search).get('room')
 if(invited){$('code').value=invited;showRoom()}
 for(const id of ['create','join'])$(id).onclick=()=>{
  const name=$('nickname').value.trim()
  localStorage.setItem('ember-name',name)
  send(id,{name,code:$('code').value.trim()})
 }
 $('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('invite').value);issue('已复制邀请链接')}
  catch{$('invite').select();issue(document.execCommand('copy')?'已复制邀请链接':'请长按复制链接')}
 }
 $('leave').onclick=()=>send('leave')
 $('start').onclick=()=>send('start')
 $('back').onclick=()=>room.close()
 room.oncancel=e=>{if(online?.phase==='lobby')e.preventDefault()}
 room.onclose=()=>{if(!online)schedule()}
 setInterval(clock,250)
 const url=new URL('.',location.href)
 url.protocol=location.protocol==='https:'?'wss:':'ws:'
 function connect(){
  blocked=false
  socket=new WebSocket(url)
  socket.onopen=()=>{
   if(saved()&&(online||!invited||saved().code===invited))send('resume',saved())
   else issue('')
  }
  socket.onmessage=e=>receive(JSON.parse(e.data))
  socket.onclose=()=>{
   clearTimeout(retry)
   if(online){$('lan').textContent='重连中';issue('连接中断，正在重连…')}
   if(!blocked)retry=setTimeout(connect,1000)
  }
 }
 addEventListener('pagehide',()=>{
  blocked=true
  clearTimeout(retry)
  if(socket){socket.onclose=null;socket.close()}
 })
 addEventListener('pageshow',connect)
}
