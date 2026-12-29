import {read,save,socketURL} from './network.js'
import {roomLog,roomError} from './table.js'
let tableUI
import {choices,resources,describe,canPay} from './race.js'
import {createScene} from './scene.js'
import {colors,tools} from './island.js'
const $=id=>document.getElementById(id)
const paths={
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  dusk:'M3 18h18M6 22h12M2 14h20m-16 0a6 6 0 0 1 12 0M12 2v3M3 6l2 2m16-2-2 2',
  moon:'M21 14A9 9 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',
  undo:'M9 5 3 11l6 6M4 11h10q7 0 7 8',
  redo:'M15 5l6 6-6 6m5-6H10q-7 0-7 8',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',
  reset:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m6-3a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  invite:'M3 20a7 7 0 0 1 14 0M6 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0m13 0v6m-3-3h6'
}
const art=[
 '<path fill="#fff4ce" d="M6 29V15l10-10 10 10v14z"/><path fill="#dd542e" d="M2 16 16 2l14 14z"/><path fill="#906142" d="M13 28v-8h6v8"/><path d="M9 17h2m10 0h2"/>',
 '<path fill="#dfb67c" d="m2 23 14-19 14 6-14 19z"/><path d="m6 18 14 6M11 11l14 6M9 26l4-5m5-8 5-6m-5 6-5 8"/>',
 '<path fill="#ffefcc" d="M7 29 12 10h8l5 19z"/><path fill="#ee5738" d="M9 21h14l-1-5H10zM6 29h20v-4H6zM9 7l7-5 7 5z"/><path fill="#ffce51" d="M11 7h10v5H11z"/>',
 '<path d="M16 20v10" stroke-width="4"/><path fill="#368e62" d="m16 2 10 15h-4l6 8H4l6-8H6z"/><path fill="#80bb4f" d="m16 2 9 14H7z"/>',
 '<path fill="#fff4cd" d="M8 29 12 9h8l5 20z"/><path fill="#ea7142" d="M8 10l8-8 8 8z"/><path stroke-width="4" d="m6 4 20 20M6 24 26 4"/><path stroke="#fff5de" stroke-width="2" d="m6 4 20 20M6 24 26 4"/>',
 '<path fill="#f58e74" d="M3 18 18 3l11 11-14 14h-3z"/><path fill="#fff5de" d="m3 18 6-6 11 11-5 5h-3z"/><path d="M13 28h16"/>'
]
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
function button(parent,label,html,fn){
  const b=document.createElement('button')
  b.title=label;b.setAttribute('aria-label',label);b.innerHTML=html;b.onclick=fn;$(parent).append(b);return b
}
const press=(id,i)=>[...$(id).children].forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
let tool='house',color=0,room=new URLSearchParams(location.search).get('r')||'',state,socket,timer,stopped=false
let name=read('player.name')||['小帆','青柠','阿橘','海鸥','白鲸','麦芽'][Math.floor(Math.random()*6)]+Math.floor(10+Math.random()*90)

function tip(msg){
  clearTimeout(timer);$('tip').textContent=msg||'点击建造，拖动旋转 · 再点房屋可加层'
  $('tip').classList.toggle('active',!!msg)
  if(msg)timer=setTimeout(()=>tableUI?tableUI.update(state):state?.race?match(state):tip(),2700)
}
function send(m){
  if(socket?.readyState===1)socket.send(JSON.stringify(m))
  else tip('正在连接，请稍候')
}
let chosen='path'
const view=createScene($('view'),id=>{
  const g=state?.game
  if(state?.race&&!g)return tip('等待房主开局')
  if(g&&(!['settle','act'].includes(g.phase)||g.seats[g.turn].id!==state.me))return
  send({type:'build',id,k:g?(g.phase==='settle'?'tower':chosen):tool,color})
})
const labels=['房屋','石路','灯塔','树林','风车','拆除']
tools.forEach((k,i)=>button('tools',labels[i],'<svg viewBox="0 0 32 32" stroke="#543723" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.5">'+art[i]+'</svg>'+labels[i],()=>{
  tool=k;press('tools',i);tip(['点击空地建房，同色房屋可加至五层','选择一格铺设石路','点击建造灯塔','点击种下一片松林','点击建造风车','点击拆除建筑，恢复原地貌'][i])
}))
colors.forEach((c,i)=>{
  const b=button('paints',['珊瑚红','海湾蓝','松石绿','金盏黄','丁香紫','蔷薇粉'][i],'',()=>{
    color=i;press('paints',i)
    if(!['house','tower','mill'].includes(tool))$('tools').firstChild.click()
    tip(b.title+' · 点击岛上位置建造')
  })
  b.style.setProperty('--color',c)
})
;['sun','dusk','moon'].forEach((k,i)=>button('time',['晴昼','晚霞','星夜'][i],icon(k),()=>{
  document.body.dataset.light=i;press('time',i);view.light(i)
}))
for(const id of ['time','tools','paints'])press(id,0)
const undo=button('history','撤销',icon('undo'),()=>send({type:'undo'}))
const redo=button('history','重做',icon('redo'),()=>send({type:'redo'}))
undo.disabled=redo.disabled=true
button('zoom','缩小',icon('minus'),()=>view.magnify(.86))
button('zoom','重置视角',icon('reset'),view.reset)
button('zoom','放大',icon('plus'),()=>view.magnify(1.16))
document.onkeydown=e=>{
  if($('dialog').open||state?.race||state?.table)return
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?redo:undo).click()}
  if(+e.key>=1&&+e.key<=6)$('tools').children[+e.key-1].click()
}
function show(html){
  $('content').innerHTML=html;$('dialog').showModal()
}
$('help').onclick=()=>show(`<h2>卡坦 · 自由建造</h2>
<p><b>转动小岛</b>　拖动可旋转或俯视，滚轮和双指捏合可缩放。用右下角的取景框回到全景。</p>
<p><b>自由建造</b>　选择工具，点一下地块即可替换原有景物。重复点同色房屋可以加层。拆除会恢复原地貌。数字键 1–6 可切换工具。</p>
<p><b>一起玩</b>　同一局域网内最多 8 人共享海岛。左下角可撤销自己本次连接内的修改。房间在最后一人离开 6 小时后或服务关闭时清空。</p>
<button class="action" id="back">回到海岛</button>`)||($('back').onclick=()=>$('dialog').close())
$('invite').innerHTML=icon('invite')+'邀请好友'
function joinForm(){
  return '<form class="join" id="join"><input required pattern="[a-zA-Z2-9]{6}" maxlength="6" placeholder="输入其他房间码" aria-label="房间码"><button class="action">加入</button></form><button class="action alt" id="new">创建新岛</button>'
}
function bindJoin(){
  $('join').onsubmit=e=>{e.preventDefault();location.href='?r='+$('join').elements[0].value.toUpperCase()}
  $('new').onclick=()=>{location.href='./'}
}
$('room').onclick=$('invite').onclick=()=>{
  if(!state)return tip('请等待连接完成')
  show('<h2>邀请好友 · '+room+'</h2><p id="names"></p>'+
  (state.link?'<img alt="邀请二维码" id="qr"><span id="link">'+state.link+'</span><button class="action" id="copy">复制邀请链接</button>':'<p>未检测到局域网地址，请接入 Wi-Fi 后重启服务。</p>')+
  '<p>好友连上相同 Wi-Fi，扫码即可加入。</p>'+joinForm())
  if($('qr'))$('qr').src=new URL('./qr?r='+room,location.href).href
  names();bindJoin()
  if($('copy'))$('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(state.link);$('copy').textContent='已复制'}
    catch{
      const r=document.createRange();r.selectNodeContents($('link'));getSelection().removeAllRanges();getSelection().addRange(r)
      $('copy').textContent=document.execCommand('copy')?'已复制':'请长按上方链接复制'
    }
  }
}
function names(){
  if($('names'))$('names').textContent=state.players.map(p=>p.name+(p.id===state.me?'（我）':'')).join('、')
}
function connect(){
  const params=new URLSearchParams({r:room,name,token:read('isles:'+room,'sessionStorage')||read('table:'+room)||''})
  if(!room&&new URLSearchParams(location.search).has('race'))params.set('race','1')
  if(!room&&new URLSearchParams(location.search).has('board'))params.set('board','1')
  socket=new WebSocket(socketURL(params))
  socket.onmessage=async({data})=>{
    const msg=JSON.parse(data)
    if(msg.fatal){stopped=true;show('<h2>'+msg.fatal+'</h2>'+joinForm());bindJoin();return}
    if(msg.error)return tip(roomError(msg.error))
    if(state&&msg.seq!==state.seq&&msg.notice?.actor!==msg.me)tip(msg.notice.name+' 刚刚'+(msg.notice.kind?'建造了'+labels[tools.indexOf(msg.notice.kind)]:'拆除了一处建筑'))
    state=msg
    room=msg.room
    history.replaceState(null,'','?r='+room)
    $('room').classList.add('online');$('population').textContent=msg.players.length+' 人在线';$('code').textContent='· '+room
    names();undo.disabled=!msg.undo;redo.disabled=!msg.redo
    save('isles:'+room,msg.token,'sessionStorage')
    if(msg.table){
      msg.table.log=roomLog(msg.table.log)
      msg.table.history=msg.table.history.map(roomLog)
      clearTimeout(timer)
      save('table:'+room,msg.token)
      if(!tableUI){
        const {makeTableUI}=await import('./table-ui.js')
        if(msg!==state)return
        tableUI=makeTableUI({view,send,show})
      }
      tableUI.update(msg)
      return
    }
    view.setBoard(msg.board)
    if(msg.race)match(msg)
  }
  socket.onclose=()=>{
    $('room').classList.remove('online');$('population').textContent=stopped?'未加入':'正在重连'
    if(!stopped)setTimeout(connect,1600)
  }
}

$('mode').onclick=()=>{location.href='?race=1'}
$('toTable').onclick=()=>{
  const url=new URL('?board=1',location.href)
  location.href=url.href
}
const escapeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const resourceText=a=>a.map((v,i)=>resources[i]+v).join(' · ')
function rules(){
  show(`<h2>试航 · 两岸灯火</h2>
  <p><b>2–4 人</b>　轮流在海边免费建一座灯塔。沿相连地块扩建，先拥有房屋，并在离自己起点至少 3 格直线距离的海岸建起第二座灯塔获胜。</p>
  <p><b>收获</b>　每人起始有 2 木、2 石、1 麦。回合开始掷两颗骰子，1 或 4 产木，2 或 5 产石，3 或 6 产麦。每颗骰子全员收获一份，4–6 点每座房再加一份。</p>
  <p><b>扩建</b>　所有人的建筑与路都能通行。从你的灯塔出发，点亮点扩建。石路花 1 木 1 石，房屋花 2 木 2 麦，灯塔花 3 石 2 麦。每回合可多次建造。</p>
  <p>24 轮内无人点亮两岸则平局。如遇断线，请在原标签页刷新重连。</p>
  <p><b>交易</b>　可与其他玩家等量换一份资源，或拿三份相同资源与港口换一份。结束回合自动撤回报价。</p>
  <button class="action" id="back">知道了</button>`)
  $('back').onclick=()=>$('dialog').close()
}
function trade(){
  const selects=resources.map((r,i)=>'<option value="'+i+'">'+r+'</option>').join('')
  show('<h2>交易所</h2><p>拿出 <select id="give">'+selects+'</select> 换取 <select id="get">'+selects+'</select></p><button class="action" id="trade">向伙伴提议交换 1 换 1</button><button class="action alt" id="bank">向港口交换 3 换 1</button>')
  $('get').value='1'
  for(const type of ['trade','bank'])$(type).onclick=()=>{
    send({type,give:+$('give').value,get:+$('get').value});$('dialog').close()
  }
}
function match(msg){
  document.body.classList.add('race')
  $('help').onclick=rules
  $('mode').textContent='新建自由岛 ↗'
  $('mode').onclick=()=>window.open('./','_blank','noopener')
  const g=msg.game,host=msg.players[0].id===msg.me
  const a=$('actions'),info=$('match')
  a.hidden=info.hidden=false;a.replaceChildren()
  const people=g?.seats??msg.players
  info.innerHTML='<strong>两岸灯火　'+(g?'第 '+g.round+' 轮':'试航 · 2–4 人')+'</strong>'+people.map((p,i)=>{
    const on=msg.players.some(o=>o.id===p.id)
    return '<div><i style="background:'+colors[i]+'"></i>'+escapeText(p.name)+(p.id===msg.me?' (我)':'')+(on?'':' · 离线')+(g?.turn===i?' ◀':'')+'</div>'
  }).join('')
  function act(title,fn,disabled=false){
    const b=button('actions',title,title,fn);b.disabled=disabled;return b
  }
  function status(line,sub){
    $('tip').classList.remove('active');clearTimeout(timer)
    $('tip').innerHTML='<b>'+escapeText(line)+'</b><br>'+escapeText(sub)
  }
  view.mark([])
  if(!g){
    status('先在两岸点亮灯塔的人获胜','邀请朋友加入，至少 2 人开局')
    act('玩法',rules)
    if(host)act('开始试航',()=>send({type:'start'}),people.length<2)
    act('分享房间',$('invite').onclick)
    return
  }
  const me=g.seats.find(p=>p.id===msg.me),p=g.seats[g.turn],mine=p===me
  const offline=!msg.players.some(o=>o.id===p.id)
  let prompt=mine?'轮到你了':'等待 '+p.name
  if(offline)prompt=p.name+' 已离线，等待重连'
  if(g.phase==='done'){
    status(g.log,'本局结束')
    if(host)act('再来一局',()=>send({type:'start'}),msg.players.length<2)
    else act('等待房主再开',()=>{},true)
    return
  }
  if(g.phase==='settle'&&mine){
    prompt='选择海岸亮点，免费放置灯塔'
    view.mark(choices(g,'tower'))
  }
  const dice=g.dice.length?'骰子 '+g.dice.join('、')+'　':''
  if(g.offer){
    const o=g.offer
    prompt=p.name+' 用 1'+resources[o.give]+' 换 1'+resources[o.get]
    if(mine)act('撤回交易',()=>send({type:'cancel'}))
    else act('接受交易',()=>send({type:'accept',key:o.key}),!me.hand[o.get])
  }else if(mine&&g.phase==='act'){
    const kinds=['path','house','tower']
    const eligible=k=>canPay(me.hand,k)&&choices(g,k).length>0
    if(!eligible(chosen))chosen=kinds.find(eligible)||'path'
    for(const k of kinds){
      const title=labels[tools.indexOf(k)]
      const b=act(title,()=>{chosen=k;match(msg)},!eligible(k))
      b.innerHTML=title+'<small>'+describe(k)+'</small>'
      b.setAttribute('aria-pressed',chosen===k&&eligible(k))
    }
    if(eligible(chosen))view.mark(choices(g,chosen))
    prompt=eligible(chosen)?'点击亮点建造':'可交易或结束回合'
    act('交易',trade);act('结束回合',()=>send({type:'end'}))
  }else if(mine&&g.phase==='roll')act('掷骰收获',()=>send({type:'roll'}))
  else act('查看玩法',rules)
  info.innerHTML+='<div class="hand">'+resourceText(me.hand)+'</div>'
  status(dice+prompt,g.phase==='settle'&&mine?'房屋连通两岸，灯塔相距至少 3 格':g.log)
}
tip();connect()
