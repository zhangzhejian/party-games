import {read,save,socketURL} from './network.js'
import {createScene} from './scene.js'
import {createTableScene,presentRolls,die} from './table-scene.js'
import {colors,welcome} from './island.js'
import {fields,nodes,goods,kinds,summary,roomLog,roomError} from './table.js'
import {actor,cards,canPlay,canBuy,capacity,excess,suggested,score,rollOf,victims,ports,desert,terrain,onDesert,tileName,ownsPort,rateFor,production} from './voyage.js'
import {cost,legal,counts,afford,target,setupPiece} from './strategy.js'

const $=id=>document.getElementById(id)
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const paths={

  robot:'M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2M12 7V3m-1 0h2M8 12v2m8-2v2m-6 3h4M1 12v3m22-3v3',
  friends:'M2 20a7 7 0 0 1 14 0M5 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0m11 2v6m-3-3h6',
  enter:'M3 12h14m-5-5 5 5-5 5M5 7V4h16v16H5v-3',
  edit:'M4 16 16 4l4 4L8 20H4zM14 6l4 4',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  home:'M3 10 12 2l9 8v11h-6v-7H9v7H3z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  dusk:'M3 18h18M6 22h12M2 14h20m-16 0a6 6 0 0 1 12 0M12 2v3M3 6l2 2m16-2-2 2',
  moon:'M21 14A9 9 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',
  road:'M2 16 14 3l8 5-12 13zM6 12l8 5m-4-9 8 5',
  village:'M2 11 12 2l10 9H2zm3 0v10h14V11m-9 10v-6h4v6',
  city:'M3 21V9h8v12m0-15h10v15H2M15 10h2m-2 4h2m-2 4h2M7 13v1m0 3v1m8-12V2h3',
  cards:'M8 3h12v16H8zM4 6v15h12M14 7l3 4-3 4-3-4z',
  trade:'M3 8h18l-5-5M21 16H3l5 5',
  log:'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h4',
  reset:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m6-3a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  medal:'M6 3h12v6a6 6 0 1 1-12 0zM6 5H2q0 8 5 7m11-7h4q0 8-5 7m-5 3v6m-5 0h10'
}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
const avatar=(p,i)=>'<span class="avatar" style="--player:'+colors[i]+'">'+(p.bot?icon('robot'):esc(Array.from(p.name)[0]))+'</span>'
const btn=(id,title,cls='',disabled=false)=>'<button id="'+id+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+title+'</button>'
const bind=(id,fn)=>{if($(id))$(id).onclick=fn}
const resumeKey='lantern-isles.resume'
const seatKey=room=>'lantern-isles.seat.'+room
const seatToken=room=>read(seatKey(room),'sessionStorage')||read(seatKey(room))
let name=Array.from(read('player.name')||'').slice(0,8).join('')||'小帆'+Math.floor(10+Math.random()*90)
let state,ws,leaving=false,notice,tone=0,selected='road',screen='home',reconnect,requested
const params=new URLSearchParams(location.search)
const view=createScene($('view'),()=>{})
view.setBoard(welcome())
function page(k){
  if(screen===k)return
  screen=document.body.dataset.screen=k
  if(k==='game'){
    $('menu').replaceChildren()
    $('view').classList.remove('showcase')
    $('profile').innerHTML=icon('home')+' 大厅'
    bind('profile',leave)
  }
  view.resize()
}
function toast(s){
  clearTimeout(notice);$('toast').textContent=s
  notice=setTimeout(()=>$('toast').textContent='',3200)
}
function modal(title,html){
  $('body').innerHTML='<h2>'+title+'</h2>'+html
  if(!$('sheet').open)$('sheet').showModal()
  $('sheet').scrollTop=0
}
const close=()=>$('sheet').close()
function lighting(){
  document.body.dataset.light=tone
  $('light').innerHTML=icon(['sun','dusk','moon'][tone])
  view.light(tone)
}
lighting()
bind('light',()=>{tone=(tone+1)%3;lighting()})
function guide(){
  modal('卡坦 · 游戏规则',`<p class="objective">自己的回合达到 10 分，立即获胜</p>
    <p><b>计分</b>　村庄 1 分，城市共 2 分，升级净增 1 分。点玩家栏查看分数明细和奖励归属。</p>
    <p><b>奖励</b>　最长道路和最大军队各值 2 分。连续修路至少 5 段可争夺最长道路，打出至少 3 张骑士卡可争夺最大军队。追平时原持有者保留奖励。道路不能重复计算，遇到对手建筑断开。</p>
    <p><b>选址</b>　每人免费建两座村庄和两条道路。第一圈顺序，第二圈倒序。每次先选路口建村，再点旁边的金色路段修路。第二座村庄可以独立选址。</p>
    <p><b>圆桌操作</b>　从自己的座位俯看棋盘。左右拖动环视，上下拖动调整俯仰，滚轮或双指缩放。点取景框回到自己的座位。</p>
    <p><b>放置棋子</b>　鼠标移到高亮位置即可预览，单击落子。触屏先点一下预览，再点同一处确认。悬浮标签颜色代表行动玩家。</p>
    <p><b>初始资源</b>　开局空手。放下第二座村庄时，每块相邻资源地各发一张对应的牌。同类地块分别计数，沙漠不发牌。</p>
    <p><b>掷骰</b>　无论谁掷骰，只有点数与骰子总和相同且未被强盗封锁的地块产出。每座相邻村庄收 1 张，城市收 2 张。没有相邻建筑就没有收获。</p>
    <p><b>扩建</b>　每回合通常可建造两次，最多持有 15 段道路。沿自己的路网扩建，不能穿过对手的村庄或城市。新村庄须接上自己的路。开局和扩建时，村庄或城市之间都至少隔一个路口。</p>
    <div class="recipes">${Object.keys(kinds).filter(k=>k!=='remove').map(k=>'<span>'+icon(k)+kinds[k]+'　'+cost(k)+'</span>').join('')}</div>
    <p><b>交易</b>　海岸的船锚代表通用港，资源图案代表专用港。悬停查看兑换比例，点按查看详情。无港口时同种资源 4 换 1。栈桥两端任一处有你的村庄或城市时，通用港 3 换 1，专用港按标记付出 2 张指定资源换 1 张其他资源，或自行填写付出和换取的数量，向全桌报价。最先接受的玩家成交。交易不消耗建造次数。完成后点「结束回合」。</p>
    <p><b>强盗</b>　开局位于不产资源的沙漠。掷出 7 点时停产。每人可保留 7 张资源卡，每座城市额外保留 2 张。依次弃掉超出的资源卡后，掷骰者将强盗移至另一地块，随机抽取一名相邻对手的 1 张资源卡。强盗所在的地块暂停生产。</p>
    <p><b>发展卡</b>　木材、羊毛、矿石各 1 张。每回合限购一张，限打一张。胜利分数卡立即计入本人的隐藏分，其他发展卡从你的下个回合起可以使用。</p>
    ${Object.values(cards).map(([title,desc])=>'<p><b>'+title+'</b>　'+desc+'</p>').join('')}`)
}
bind('guide',guide)
function profile(){
  $('profile').innerHTML=avatar({name},0)+esc(name)+icon('edit')
  bind('profile',()=>nickname())
}
function nickname(){
  modal('你的昵称','<form id="identity"><input aria-label="昵称" id="name" required maxlength="8" value="'+esc(name)+'"><button class="action">保存昵称</button></form>')
  $('name').select()
  $('identity').onsubmit=e=>{
    e.preventDefault()
    if(!$('name').value.trim())return
    name=$('name').value.trim()
    save('player.name',name)
    profile();close()
  }
}
function home(){
  profile()
  const last=read(resumeKey)
  $('menu').innerHTML=`<div class="wordmark"><img src="logo.svg" alt=""><h1>卡坦</h1></div>
    <div class="english">CATAN</div>
    <div class="choices">
      ${btn('solo',icon('robot')+'人机对战'+icon('arrow'),'entry dark')}
      ${btn('create',icon('friends')+'创建好友房'+icon('arrow'),'entry')}
      ${btn('join',icon('enter')+'加入好友房','joinRoom')}
    </div>
    ${last&&/^[A-Z2-9]{6}$/.test(last)?btn('resume','继续上次对局 · '+last,'resume'):''}
    <div class="others">${location.pathname!=='/'?'<a href="../">返回合集</a><span>·</span>':''}<a href="?free=1">自由建造</a><span>·</span><a href="?board=1">自由棋盘</a><span>·</span><a href="?race=1">两岸试航</a></div>`
  bind('solo',()=>{
    modal('人机对战','<p>选择电脑对手数量，你将先手选址。</p><div class="amounts">'+[1,2,3].map(n=>btn('ai'+n,n+' 位电脑')).join('')+'</div>'+btn('go','开始对战','action'))
    let n
    for(let x=1;x<=3;x++)bind('ai'+x,()=>{
      n=x
      for(let j=1;j<=3;j++)$('ai'+j).setAttribute('aria-pressed',x===j)
    })
    $('ai1').click()
    bind('go',()=>connect({arena:'solo',bots:n}))
  })
  bind('create',()=>connect({arena:'friends'}))
  bind('join',()=>join())
  bind('resume',()=>connect({arena:'friends',r:last}))
}
function join(value=''){
  modal('加入好友房','<p>连接同一 Wi-Fi 后，输入房主分享的六位房间码。</p><form id="joining"><input aria-label="房间码" id="pin" required maxlength="6" pattern="[A-Za-z2-9]{6}" placeholder="房间码" value="'+esc(value)+'"><button class="action">加入房间</button></form>')
  if(!value){
    $('body').insertAdjacentHTML('beforeend','<div class="lanHeader">局域网公开房间<button id="refreshRooms">刷新</button></div><div id="lanRooms" aria-live="polite"></div>')
    const list=$('lanRooms')
    const refresh=async()=>{
      list.textContent='正在查找…'
      try{
        const rooms=await (await fetch('./rooms',{cache:'no-store'})).json()
        list.textContent=rooms.length?'':'暂无公开房间，可输入房间码加入。'
        for(const room of rooms){
          const button=document.createElement('button')
          button.textContent=room.host+' 的房间 · '+room.seats+'/4　加入'
          button.onclick=()=>connect({arena:'friends',r:room.room})
          list.append(button)
        }
      }catch{list.textContent='暂时无法获取列表，请刷新或输入房间码。'}
    }
    bind('refreshRooms',refresh)
    refresh()
  }
  $('joining').onsubmit=e=>{e.preventDefault();connect({arena:'friends',r:$('pin').value.trim().toUpperCase()})}
}
function connect(opts){
  close()
  if(ws&&ws.readyState<=1)return
  clearTimeout(reconnect)
  requested=opts
  const q=new URLSearchParams({...opts,name,token:opts.r?(seatToken(opts.r)||''):''})
  const present=presentRolls(view,showMatch,(before,after)=>{
    const old=before.game,g=after.game
    if(!old||!g||old.phase!=='roll'||g.serial!==old.serial+1||g.dice.length!==2)return
    const s=g.seats[g.turn]
    return [g.dice,s.id===after.me?'你正在掷骰':s.name+' 正在掷骰',s.color,
      g.dice[0]+g.dice[1]===7?'强盗来袭 · 本次不生产':production(g).length?'即将分发资源':'本次无人收获']
  },deliver)
  const socket=ws=new WebSocket(socketURL(q))
  $('toast').textContent='正在连接…'
  socket.onmessage=({data})=>{
    if(socket!==ws||leaving)return
    const m=JSON.parse(data)
    if(m.error){
      if($('roll'))$('roll').disabled=false
      toast(roomError(m.error));return
    }
    if(m.fatal){
      ws=null;socket.close();$('toast').textContent=''
      if(!m.fatal.includes('另一个页面')&&read(resumeKey)===opts.r)save(resumeKey,null)
      modal('无法加入','<p>'+esc(m.fatal)+'</p>'+btn('againJoin',screen==='home'?'重新输入房间码':'返回大厅','action'))
      bind('againJoin',()=>screen==='home'?join():location.replace('./'))
      return
    }
    if(m.arena)present(m)
  }
  function showMatch(m){
    if(socket!==ws||leaving)return
    clearTimeout(notice);$('toast').textContent=''
    if(m.game)m.game.history=m.game.history.map(roomLog)
    const previous=state
    state=m
    requested={arena:'friends',r:m.room}
    history.replaceState(null,'','?join='+m.room)
    save(seatKey(m.room),m.token)
    save(seatKey(m.room),m.token,'sessionStorage')
    if(m.game&&m.game.phase!=='done')save(resumeKey,m.room)
    else if(read(resumeKey)===m.room)save(resumeKey,null)
    if(m.game){
      if(screen!=='game'||previous?.game?.phase==='done'&&m.game.phase!=='done')close()
      const trading=document.querySelector('#hud>.offerMat')?.getBoundingClientRect()
      game(m)
      // Keep an open reference card live while another seat builds or trades.
      const page=$('sheet').open&&document.querySelector('.aidSheet,.scoreLine')
      if(page&&m.game.phase!=='done'&&previous?.game?.serial!==m.game.serial){
        const scroll=$('sheet').scrollTop
        if(page.matches('.aidSheet')){
          aid(m.game,m.game.seats.find(s=>s.id===m.me),ports.find(port=>String(port.edge)===page.dataset.edge))
        }else scores(m.game)
        $('sheet').scrollTop=scroll
      }
      deal(previous,m,trading)
      if(previous?.game&&previous.room===m.room&&previous.game.serial<m.game.serial){
        const mine=match=>match.game.seats.find(s=>s.id===m.me)
        if(mine(m)?.cardCount>mine(previous)?.cardCount)toast('获得发展卡 · '+cards[mine(m).cards.at(-1).kind][0])
      }
      if(m.game.phase==='done'&&(previous?.game?.phase!=='done'||$('result')))result(m)
    }else{
      if(screen==='game'){
        close()
        $('hud').replaceChildren()
        $('view').classList.add('showcase')
        view.setTable({dice:[],houses:{},roads:{}},[],createTableScene)
        view.reset()
      }
      lobby(m)
    }
  }
  socket.onclose=()=>{
    if(ws!==socket||leaving)return
    view.finishRoll()
    $('toast').textContent='连接断开，正在重连…'
    reconnect=setTimeout(()=>connect(requested),1800)
  }
}
function send(m){
  if(ws?.readyState===1)ws.send(JSON.stringify({...m,serial:state.game?.serial}))
  else toast('请等待重新连接')
}
function leave(){
  if(!state.game||state.game.phase==='done')return exitGame()
  modal('返回大厅', '<p>'+(state.solo?'进度会保留在本机服务中，可从大厅继续。':'离开后，电脑会接管你的座位，其他玩家可以继续对局。')+'</p>'+btn('quit','确认返回','action')+btn('stay','继续对局','action alt'))
  bind('quit',exitGame);bind('stay',close)
}
function exitGame(){
  leaving=true
  if(!state.solo||state.game?.phase==='done'){
    if(read(resumeKey)===state.room)save(resumeKey,null)
    send({type:'leave'})
  }
  ws?.close()
  location.replace('./')
}
async function copy(value,b){
  try{await navigator.clipboard.writeText(value);b.textContent='已复制'}
  catch{
    const field=document.createElement('textarea')
    field.value=value
    const root=$('sheet').open?$('sheet'):document.body
    root.append(field);field.select()
    const copied=document.execCommand('copy')
    field.remove()
    if(copied)b.textContent='已复制'
    else window.prompt('复制邀请链接',value)
  }
}
function invite(){
  modal('邀请好友','<p>同一 Wi-Fi 下扫码加入，房间码 <b>'+state.room+'</b></p>'+(state.link?'<img id="shareQR" alt="局域网邀请二维码"><p class="shareURL">'+esc(state.link)+'</p>'+btn('copyLink','复制邀请链接','action'):'<p>未检测到局域网地址。请连接 Wi-Fi 后重启服务。</p>'))
  if(state.host===state.me){
    $('body').insertAdjacentHTML('beforeend','<label class="listRoom"><input type="checkbox" id="listRoom">在本局域网公开房间，允许直接加入</label>')
    $('listRoom').checked=!!state.listed
    $('listRoom').onchange=e=>send({type:'list',listed:e.target.checked})
  }
  if(state.link){
    $('shareQR').src=new URL('./qr?match=1&r='+state.room,location.href).href
    bind('copyLink',e=>copy(state.link,e.currentTarget))
  }
}
function lobby(m){
  page('lobby')
  $('profile').innerHTML=icon('home')+' 大厅'
  bind('profile',leave)
  const owner=m.me===m.host,me=m.roster.find(x=>x.id===m.me)
  const waiting=m.roster.some(x=>x.id!==m.host&&!x.ready)
  $('menu').innerHTML=`<section class="waiting">
    <h1>好友房 <span>${m.roster.length} / 4</span></h1>
    <div class="roomKey">房间码 <b>${m.room}</b>${btn('inviteFriends','邀请好友')}</div>
    ${m.roster.map((p,i)=>'<div class="person">'+avatar(p,i)+'<b>'+esc(p.name)+(p.id===m.me?' · 我':'')+'</b><span>'+(p.bot?'电脑':p.id===m.host?'房主':p.ready?'已准备':'准备中')+'</span>'+(owner&&p.bot?btn('remove'+i,'移除','smallBtn'):'')+'</div>').join('')}
    ${owner&&m.roster.length<4?btn('addBot','＋ 添加电脑','emptySlot'):''}
    ${owner?btn('start',m.roster.length<2?'还需要 1 位对手':waiting?'等待好友准备':'开始对战','action',m.roster.length<2||waiting):btn('ready',me.ready?'取消准备':'准备好了','action')}
  </section>`
  bind('inviteFriends',invite)
  for(const type of ['ready','start','add'])bind(type==='add'?'addBot':type,()=>send({type}))
  m.roster.forEach((p,i)=>bind('remove'+i,()=>send({type:'drop',id:p.id})))
}
function privateScore(g,p){
  const pts=score(g,p)
  return '<div class="ownTally"><small>仅自己可见</small><b>我的总分 '+pts.total+' / 10</b><div>账面 '+pts.visible+' 分　＋　隐藏 '+pts.secret+' 分</div></div>'
}
function aid(g,p,selectedPort){
  const mine=g.seats[g.turn].id===p.id
  const title=selectedPort?selectedPort.name+' · '+selectedPort.rate+':1':'计分与兑换'
  const holder=id=>esc(g.seats.find(s=>s.id===id)?.name||'暂无')
  const ratios=goods.map((_,i)=>rateFor(g,p.id,i))
  const rates=goods.map((name,i)=>'<button style="--suit:'+shade[i]+'" data-resource="'+i+'">'+prints[i]+'<b>'+name+'</b><strong>'+ratios[i]+':1</strong></button>').join('')
  const best=ratios.indexOf(Math.min(...ratios))
  const last=document.querySelector('.aidSheet .myRates [aria-pressed=true]')?.dataset.resource
  let chosen=last!==undefined&&$('sheet').open?Number(last):selectedPort?.kind??best
  const row=(k,label,rule,record,owner)=>'<div class="reward">'+icon(k)+'<div><b>'+label+'　＋2 分</b><small>'+rule+'</small><small>当前 '+record+'　·　持有者 '+holder(owner)+'</small></div></div>'
  const portsInfo=g.ports?'<p>无港口时用 4 张同种资源换 1 张。通用港降至 3 张，专用港只需付出 2 张指定资源。港口两端任一处有你的村庄或城市即可使用，系统自动选最优比例。</p>':'<p>这是旧版房间，海岸没有港口，固定 2 换 1。请从新版大厅新建对局体验港口。</p>'
  const owner=selectedPort&&g.seats.find(s=>ownsPort(g,s.id,selectedPort))
  const notes=selectedPort?'<p class="objective">'+(owner?owner.id===p.id?'你的港口已开通。':esc(owner.name)+' 已开通此港。':'在栈桥连接的任一路口建村即可开通。')+(selectedPort.kind===null?'可付出任意 3 张同种资源。':'可付出 2 张'+goods[selectedPort.kind]+'。')+'</p>':''
  const tradeNow=mine&&g.phase==='act'&&!g.offer
  const current=ports.filter(pt=>ownsPort(g,p.id,pt)).map(pt=>pt.name).join('、')
  modal(title,`<section class="aidSheet" data-edge="${selectedPort?.edge??''}"><div>
    ${notes}
    ${selectedPort?'':privateScore(g,p)}
    <h3>我的兑换比例</h3><div class="myRates">${rates}</div>
    ${g.ports?'<div class="portList">'+(current?'已开通　'+current:'暂无港口')+'</div>':''}
    ${portsInfo}
    <div class="rateExample"><small>兑换示例 · 点上方资源切换</small><div class="offerMat" id="exampleCards"></div></div>
    ${tradeNow?btn('startDeal','去交易','action'):''}
    </div><div><h3>得分速查</h3>
    <p>村庄 1 分，城市共 2 分。胜利分数卡属于发展卡，每张隐藏 1 分。自己回合总计达到 10 分获胜。</p>
    ${row('road','路王 · 最长道路','连续道路至少 5 段，同一路段只算一次。对手建筑会截断道路。',p.route+' 段',g.roadLeader)}
    ${row('medal','兵王 · 最大军队','累计打出至少 3 张骑士卡，手中未用的牌不算。',p.guards+' 张',g.guardLeader)}
    <p>追平时原持有者保留奖励，超过时转移。原持有者失去资格且最高者并列时，奖励暂时空缺。</p>
    <h3>建造费用</h3>
    ${['road','village','city'].map(k=>'<div class="costLine">'+pawn(k)+kinds[k]+'<b>'+cost(k)+'</b></div>').join('')}
    <div class="costLine">${icon('cards')}发展卡<b>木1 羊1 矿1</b></div></div>
  </section>`)
  const buttons=document.querySelectorAll('.myRates button')
  function example(index){
    chosen=index
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===chosen)))
    $('exampleCards').innerHTML=exchangeCards(chosen,ratios[chosen],(chosen+1)%goods.length,1)
  }
  buttons.forEach((button,i)=>button.onclick=()=>example(i))
  example(chosen)
  bind('startDeal',()=>trade(p,chosen))
}

function breakdown(g,s){
  const x=score(g,s)
  const parts=[x.village+' 村 × 1',x.city+' 城 × 2']
  if(x.route)parts.push('最长道路 +2')
  if(x.guard)parts.push('最大军队 +2')
  if(g.phase==='done'&&x.secret)parts.push('胜利分数卡 +'+x.secret)
  return '<div class="scoreLine"><div><b>'+esc(s.name)+'</b><strong>'+(g.phase==='done'?x.total:x.visible)+' 分</strong></div><small>'+parts.join('　')+'</small></div>'
}
function scores(g){
  modal('账面分数',privateScore(g,g.seats.find(s=>s.id===state.me))+g.seats.map(s=>breakdown(g,s)+
    '<div class="journey">资源卡 '+s.total+' 张　发展卡 '+s.cardCount+' 张　已出骑士 '+s.guards+' 张<br>已建道路 '+counts(g,s.id).road+' 段　连续道路 '+s.route+' 段</div>').join('')+
    '<p>账面分数只包含建筑与称号。隐藏分来自胜利分数卡，结算时才公开。</p>'+btn('readAid','查看计分与兑换','action'))
  bind('readAid',()=>aid(g,g.seats.find(s=>s.id===state.me)))
}
function developmentCards(g,p){
  const mine=g.seats[g.turn].id===p.id
  const list=p.cards.map((c,i)=>{
    const [title,desc]=cards[c.kind],ok=mine&&canPlay(g,c)
    const label=c.kind==='beacon'?'隐藏 +1':ok?'使用':c.round===g.round?'下回合':mine&&g.used?'已出牌':'等待'
    const face={escort:'medal',yard:'road',fair:'trade',beacon:'city'}
    return '<div class="seaCard '+c.kind+'"><i>'+icon(face[c.kind])+'</i><div><b>'+title+'</b><small>'+desc+'</small></div>'+btn('play'+i,label,'smallBtn',!ok)+'</div>'
  }).join('')
  const why=!mine?'等待自己回合':g.offer?'交易中':!['act','roll'].includes(g.phase)?'建造阶段可购买':g.phase==='roll'?'掷骰后可买牌':g.bought?'本回合已购买':!canBuy(g,p)?'资源不足':'购买发展卡'
  modal('发展卡',(list||'<p>骑士卡可移动强盗，道路建设卡可增加建造次数，丰收卡提供资源，胜利分数卡直接计分。</p>')+
    '<p class="journey">本叠余 '+g.left+' 张 · 每叠 10 张，抽完后补充</p>')
  $('body').insertAdjacentHTML('beforeend','<p>每回合限购一张，限打一张。胜利分数卡立即计入本人的隐藏分，其他发展卡从你的下个回合起可在掷骰前后打出。</p><p class="objective">木材 1　羊毛 1　矿石 1</p>'+btn('buy',why,'action',!mine||!canBuy(g,p)))
  bind('buy',()=>{close();send({type:'buy'})})
  p.cards.forEach((c,index)=>bind('play'+index,()=>{close();send({type:'play',index})}))
}
function unload(g,p){
  const qty=excess(g,p),drop=suggested(g,p)
  modal('弃牌','<p>本次可保留 '+capacity(g,p)+' 张资源卡，请弃掉 '+qty+' 张。已优先选中手牌较多的资源。</p>'+
    goods.map((name,i)=>'<div class="unload"><b>'+name+' ×'+p.hand[i]+'</b>'+btn('less'+i,'−','smallBtn')+'<strong id="qty'+i+'"></strong>'+btn('more'+i,'+','smallBtn')+'</div>').join('')+
    btn('discard','确认弃牌','action'))
  function refresh(){
    const total=drop.reduce((a,b)=>a+b,0)
    drop.forEach((v,i)=>{
      $('qty'+i).textContent=v
      $('less'+i).disabled=!v
      $('more'+i).disabled=v===p.hand[i]||total>=qty
    })
    $('discard').disabled=total!==qty
    $('discard').textContent='确认弃牌 · '+total+' / '+qty
  }
  drop.forEach((v,i)=>{
    bind('less'+i,()=>{drop[i]--;refresh()})
    bind('more'+i,()=>{drop[i]++;refresh()})
  })
  refresh()
  bind('discard',()=>{close();send({type:'discard',drop})})
}
function chooseRobber(g,f){
  const options=victims(g,f.id)
  const raid=victim=>{close();send({type:'pirate',index:f.id,victim})}
  modal(f===desert?'返回沙漠':'封锁'+tileName(f), '<p>'+(f===desert?'沙漠不生产资源，原地块恢复生产。':'强盗停留期间，这块地暂停生产。')+(options.length?'选择一名相邻对手，随机抽取 1 张资源卡。':'这里没有可夺取资源的对手。')+'</p>'+
    (options.length?options.map(s=>btn('steal'+s.color,esc(s.name)+' · 资源卡 '+s.total+' 张','action')).join(''):btn('block','确认封锁','action')))
  bind('block',()=>raid())
  for(const s of options)bind('steal'+s.color,()=>raid(s.color))
}
function result(m){
  const g=m.game
  const win=g.winners.includes(m.me)
  const owner=m.host===m.me
  const ranked=[...g.seats].sort((a,b)=>Number(g.winners.includes(b.id))-Number(g.winners.includes(a.id))||score(g,b).total-score(g,a).total)
  const rows=ranked.map(s=>breakdown(g,s)).join('')
  modal(win?(g.winners.length>1?'并列获胜':'你赢了！'):'本局结束',
    '<div id="result"><div class="award">'+icon('medal')+'第 '+g.round+' 轮 · '+g.winners.map(id=>esc(g.seats.find(s=>s.id===id).name)).join('、')+' 获胜</div>'+rows+'</div>'+
    (owner?btn('restart',m.solo?'再来一局':'返回准备室','action'):'<p>等待房主开启下一局</p>')+btn('quitMatch','返回大厅','action alt'))
  bind('restart',()=>send({type:'again'}));bind('quitMatch',exitGame)
}
function trade(p,initial){
  const g=state.game
  const items=goods.map((name,i)=>'<option value="'+i+'">'+name+' ('+p.hand[i]+')</option>').join('')
  const outgoing=goods.map((name,i)=>'<option value="'+i+'">'+name+' ('+p.hand[i]+') · '+rateFor(g,p.id,i)+':1</option>').join('')
  modal('资源交易',`

    <div class="deal">
      <label>我付出<select id="offer">${outgoing}</select></label>
      <label>我换取<select id="request">${items}</select></label>
    </div>
    <p id="exchangeTip">括号中是你的库存</p>
    ${btn('bank','','action alt')}
    <h3 class="dealTitle">与玩家议价</h3><div id="offerPrint" class="offerMat"></div>
    <div class="deal">
      <label>付出张数<input id="giveQty" type="number" min="1" inputmode="numeric" value="1" required></label>
      <label>换取张数<input id="getQty" type="number" min="1" inputmode="numeric" value="1" required></label>
    </div>
    ${btn('quote','','action')}`)
  const give=$('offer'),get=$('request'),qty=$('giveQty'),ask=$('getQty')
  give.value=initial??p.hand.indexOf(Math.max(...p.hand))
  get.value=(give.selectedIndex+1)%goods.length
  function valid(){
    const stock=p.hand[give.value],same=give.value===get.value
    const a=goods[give.value],b=goods[get.value]
    $('offerPrint').innerHTML=exchangeCards(+give.value,Math.max(0,+qty.value),+get.value,Math.max(0,+ask.value))
    qty.max=stock
    const rate=rateFor(g,p.id,+give.value)
    const via=!g.ports?'旧版港口':rate===2?a+'港':rate===3?'通用港':'银行'
    $('exchangeTip').textContent=same?'请选两种不同资源':via+' · '+rate+':1　'+(stock<rate?'还缺 '+(rate-stock)+' 张'+a:'可立即兑换')
    $('bank').textContent=via+' · '+rate+' '+a+' 换 1 '+b
    $('bank').disabled=same||stock<rate
    const enough=qty.checkValidity()&&ask.checkValidity()&&Number.isSafeInteger(+ask.value)
    $('quote').disabled=same||!enough
    $('quote').textContent=+qty.value>stock?'付出数量超过库存':!enough?'请填写正整数':'报价 · '+qty.value+' '+a+' 换 '+ask.value+' '+b
  }
  for(const el of [give,get,qty,ask])el.oninput=valid
  valid()
  for(const type of ['bank','quote'])bind(type,()=>{
    const amounts=type==='quote'?{giveQty:+qty.value,getQty:+ask.value}:{}
    send({type,give:+give.value,get:+get.value,...amounts});close()
  })
}
// Small original prints for the five suits. Reuse the same faces during
// production, in the player's hand, and on both sides of an offer.
const shade=['#236044','#af6819','#a23d24','#60813f','#475d73']
const scenes=[
  ['#a5d5be','#629a73','#315c48','#1d4939'],
  ['#f5d38a','#cca357','#df9032','#955319'],
  ['#f1bc85','#ce6941','#9f422c','#7e3929'],
  ['#b8d7c5','#859d54','#82a736','#35583b'],
  ['#9ebcce','#77899a','#465568','#25384e']
]
function vignette(i,seal=false){
  const [sky,hills,ground,ink]=scenes[i]
  const trees=[[9,52,.78],[23,45,.65],[78,45,.56],[91,55,1],[41,50,.48],[62,47,.39]].map(([x,y,s])=>
    `<path transform="translate(${x} ${y}) scale(${s})" d="M-2 3V-5H-14L-7-17H-11L-5-28H-8L0-47 8-28H5L11-17H7L14-5H2V3Z"/>`).join('')
  const log=(x,y)=>`<g transform="translate(${x} ${y})"><path fill="#98572f" d="M-5-8L33-21Q45-24 44-8L4 10Z"/><path stroke="#edac57" d="M6-6L34-17M16-4L40-13"/><circle fill="#fcc577" r="10"/><circle r="5" fill="none" stroke="#ae6330"/></g>`
  const wheat=Array.from({length:5},(_,n)=>`<g transform="rotate(${n*15-30} 50 67) translate(50 ${n%2?32:23})"><path stroke="#7c4114" stroke-width="3" d="M0 0V48"/><path fill="#ffdd62" d="M0-12Q-7-5 0 1Q7-5 0-12M0 7Q-8 6-7-4Q0 0 0 7Q8 6 7-4Q0 0 0 7M0 15Q-9 14-8 4Q0 8 0 15Q9 14 8 4Q0 8 0 15M0 23Q-8 22-7 12Q0 16 0 23Q8 22 7 12Q0 16 0 23"/></g>`).join('')
  const brick=(x,y)=>`<g transform="translate(${x} ${y})"><path fill="#d9542a" d="M0 0L28-8 43-1V12L15 21 0 14Z"/><path fill="#ffab60" d="M0 0L28-8 43-1 15 8Z"/><path fill="#94321e" d="M0 0L15 8V21L0 14Z"/></g>`
  const focus=[
    log(31,66)+log(50,70)+log(39,51),
    wheat+'<path d="M40 61L60 59 61 65 42 68Z" fill="#a1401b"/>',
    brick(14,53)+brick(42,60)+brick(25,37)+brick(40,23),
    '<path d="M32 59V76H38L40 60M59 58V76H65L66 58" fill="#493125"/><path fill="#fff8e2" d="M29 57C10 55 15 33 27 33C25 21 39 18 45 23C55 12 72 22 69 30C87 34 83 51 75 53C79 67 62 69 56 64C48 75 27 70 29 57Z"/><path fill="#43322b" d="M56 39Q42 30 43 42L53 46Q58 69 70 57L76 44Q91 41 83 36L72 38Z"/><path fill="#fff9da" d="M54 40C49 32 58 28 63 31C70 26 79 32 75 40Q64 45 54 40Z"/><path stroke="#fff" stroke-width="3" d="M60 47V50M70 46V49"/>',
    '<path fill="#7d96ab" d="M12 61L35 35 61 21 80 39 89 67 54 79 23 73Z"/><path fill="#dbe5e0" d="M12 61L35 35 61 21 57 45 38 53Z"/><path fill="#465e72" d="M38 53L57 45 54 79 23 73Z"/><path fill="#33465a" d="M57 45L80 39 89 67 54 79Z"/><path fill="#a0b8c5" d="M52 70L70 52 81 57 86 71 69 78Z"/>'
  ][i]
  if(seal)return `<svg aria-hidden="true" viewBox="9 5 82 82"><g stroke="#472a19" stroke-width="3.2" stroke-linejoin="round">${focus}</g></svg>`
  return `<svg aria-hidden="true" viewBox="0 0 100 86" preserveAspectRatio="xMidYMid slice">
    <path fill="${sky}" d="M0 0H100V86H0Z"/><circle fill="#fff3bc" cx="69" cy="20" r="14"/>
    <path fill="#fff6d6" opacity=".8" d="M0 15H20Q23 6 32 14Q42 10 46 18H0M49 26Q53 20 60 22H98V26Z"/>
    <path fill="${hills}" d="M0 44L18 13 38 37 62 11 88 41 100 27V86H0Z"/>
    <path fill="#fff4d9" d="M9 28L18 13 29 26 19 21 17 25 15 22ZM50 23L62 11 76 28 62 19 60 23 57 20Z"/>
    <path fill="${ground}" d="M0 39Q49 64 100 31V86H0Z"/><g fill="${ink}">${trees}<path d="M0 54Q58 40 100 63V86H0Z"/></g>
    <ellipse cx="51" cy="72" rx="36" ry="5" fill="#211b16" opacity=".4"/>
    <g stroke="${i===1?'#995213':'#41281c'}" stroke-width="1.8" stroke-linejoin="round">${focus}</g></svg>`
}
const anchor='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="4" r="2"/><path d="M10 6v12 M6 8h8 M2 12Q3 16 10 18Q17 16 18 12 M2 15v-3l3 1 M18 15v-3l-3 1"/></svg>'
const portSigns=ports.map(({kind,name,rate})=>
  `<span class="portSeal">${kind===null?anchor:vignette(kind,true)}</span><span class="portInfo" aria-hidden="true"><small>${name}</small><b>${rate}:1</b></span>`)
const prints=goods.map((_,i)=>vignette(i))
function resource(i,n,pose=''){
  return `<span class="suit ${n?'':'spent'}" style="--suit:${shade[i]};${pose}" data-kind="${i}">${prints[i]}<strong>${goods[i]}</strong><b>${n}</b></span>`
}

// Coordinates are in card widths, relative to the middle of the hand.
// Keep each resource legible as the fan fills. Extra cards overlap more closely.
function handLayout(hand){
  const groups=[]
  hand.forEach((count,kind)=>{
    if(count>0)groups.push({kind,count,extra:Math.min(count-1,5)})
  })
  const gaps=Math.max(0,groups.length-1)
  const copies=groups.reduce((n,g)=>n+g.extra,0)
  const gap=Math.max(.64,Math.min(.89,(3.12-copies*.32)/Math.max(gaps,1)))
  const step=Math.min(.45,(3.12-gaps*gap)/Math.max(copies,1))
  let x=-(gap*gaps+copies*step)/2
  for(const group of groups){
    group.slots=Array.from({length:group.extra+1},(_,j)=>x+j*step)
    x=group.slots.at(-1)+gap
  }
  return groups
}
function renderHand(hand){
  const groups=handLayout(hand)
  const cards=groups.map(({kind,count,slots},index)=>{
    const next=groups[index+1]
    const shift=next?(next.slots[0]-slots.at(-1)-1)*.45:0
    const faces=slots.map(x=>resource(kind,count,
      `--offset:${x-slots[0]};--tilt:${x*7}deg;--rise:${x*x*.05}`)).join('')
    const span=slots.at(-1)-slots[0]
    return `<div class="resourceSet" role="img" data-kind="${kind}" data-count="${count}" aria-label="${goods[kind]} ${count} 张" style="--start:${slots[0]};--spread:${span};--shift:${shift}">${faces}</div>`
  }).join('')
  return `<div class="wallet" role="group" aria-label="资源手牌，${summary(hand)||'空手'}">${cards}</div>`
}
// Incoming cards can introduce a new kind, and outgoing cards can empty a stack.
// Use the layout at arrival or departure even if that face isn't on screen yet.
function handTargets(hand){
  const rect=document.querySelector('.wallet').getBoundingClientRect()
  const width=rect.height*.725
  const targets=new Map()
  for(const {kind,slots} of handLayout(hand)){
    targets.set(kind,slots.map(x=>({
      left:rect.left+rect.width/2+(x-.5)*width,top:rect.top+x*x*.05*width,width,height:rect.height
    })))
  }
  return targets
}
function exchangeCards(give,n,get,m){
  return resource(give,n)+icon('trade')+resource(get,m)
}
const compass=`<svg viewBox="0 0 80 80" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="40" cy="40" r="27"/><circle cx="40" cy="40" r="23" stroke-dasharray="1 3"/>${Array.from({length:8},(_,i)=>`<g transform="rotate(${i*45} 40 40)"><path d="M40 ${i%2?15:3}L46 35 40 40 34 35Z"/><path fill="currentColor" d="M40 ${i%2?15:3}L46 35 40 40Z"/></g>`).join('')}<circle cx="40" cy="40" r="5" fill="#173f45"/></svg>`
function pawn(k){
  const house='<path d="M3 22L17 7 31 19V38L17 44 3 38Z" fill="currentColor"/><path d="M3 22L17 7 32 3 46 15 31 21 17 10Z" fill="currentColor"/><path d="M17 7L32 3 46 15 31 21Z" fill="#fff" opacity=".3"/><path d="M31 21L46 15V32L31 38Z" fill="currentColor"/><path d="M31 21L46 15V32L31 38Z" opacity=".25"/><path d="M12 40V28L20 29V43" fill="#ffe4ac"/>'
  const road='<path fill="currentColor" d="M2 29L36 8 47 13V24L13 45 2 40Z"/><path d="M2 29L36 8 47 13 13 34Z" fill="#fff" opacity=".38"/><path d="M13 34L47 13V24L13 45Z" opacity=".24"/>'
  const tower='<path d="M24 12L33 2 44 6 47 13V34L32 41 24 37Z" fill="currentColor"/><path d="M34 16L47 13V34L34 40Z" opacity=".28"/><path d="M24 12L33 2 44 6 47 13 34 16Z" fill="#fff" opacity=".32"/><path d="M30 21V26M39 20V24M39 28V32" stroke="#ffe5ac" stroke-width="3"/>'
  return '<svg class="pawn" viewBox="0 0 50 49" aria-hidden="true">'+(k==='road'?road:k==='village'?house:tower+'<g transform="translate(0 11) scale(.8)">'+house+'</g>')+'</svg>'
}

// Keep the previous hands on screen until every public production event has landed.
async function deliver(before,after){
  const g=after.game,sum=g.dice[0]+g.dice[1]
  if(sum===7||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches||$('sheet').open||state!==before)return
  const events=production(g)
  const fieldsHit=fields.filter(f=>rollOf(f)===sum&&f.id!==g.pirate)
  const badges=document.querySelectorAll('.harvest'),players=document.querySelectorAll('.contestant')
  const incoming=handTargets(g.seats.find(s=>s.id===after.me).hand)
  const locked=[...document.querySelectorAll('#hud,#locations,#bar,#view')].filter(el=>!el.inert)
  const flights=[],title=document.querySelector('#turnBar b'),sub=document.querySelector('.turnDesc')
  const cleanup=view.highlight(fieldsHit)
  const total=events.reduce((n,e)=>n+e.count,0)
  const myCount=events.reduce((n,e)=>n+(g.seats[e.seat].id===after.me?e.count:0),0)
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  try{
    locked.forEach(el=>el.inert=true)
    document.body.dataset.producing='highlight'
    const action=document.querySelector('.order .action:disabled')
    if(action)action.textContent=total?'分发资源':'无人收获'
    const rack=document.querySelector('.diceRack')
    rack.querySelector('.resting').innerHTML=g.dice.map(die).join('')
    rack.lastElementChild.outerHTML='<b>'+sum+' 点</b>'
    title.textContent=sum+' 点 · '+(fieldsHit.length?'地块生产':'生产受阻')
    sub.textContent=total?'全桌收获 '+total+' 张　·　'+(myCount?'你获得 '+myCount+' 张':'你没有收获'):fieldsHit.length?'没有相邻建筑，本次无人收获':'强盗封锁了本次命中的地块'
    await delay(480)
    if(!total||document.hidden||state!==before)return
    document.body.dataset.producing='cards'
    title.textContent=sum+' 点 · 分发资源'
    const groups=new Map()
    const compact=innerWidth<740||innerHeight<470
    for(const {field,seat,kind,count} of events){
      const mine=g.seats[seat].id===after.me
      const from=badges[field].getBoundingClientRect()
      const label=$('seatName'+seat)
      const to=label&&!label.hidden?label:players[seat]
      const avatar=to.querySelector('.avatar')
      const dest=mine?incoming.get(kind).at(-1):(avatar?.offsetWidth?avatar:to).getBoundingClientRect()
      const index=groups.get(field)||0
      groups.set(field,index+1)
      const siblings=events.filter(e=>e.field===field).length
      const dx=(index-(siblings-1)/2)*(compact?34:56)
      const card=document.createElement('div')
      card.className='flying delivery'
      card.dataset.seat=seat
      card.dataset.source=field
      card.setAttribute('aria-hidden','true')
      card.style.setProperty('--recipient',colors[seat])
      card.innerHTML=resource(kind,count)
      document.body.append(card)
      flights.push(card)
      const pos=(box,x,y,s,r)=>'translate('+(box.left+box.width/2-32+x)+'px,'+(box.top+box.height/2-44+y)+'px) rotate('+r+'deg) scale('+(s*(compact?.59:1))+')'
      const lift=from.top<(compact?145:100)?48:-42
      card.animate([
        {opacity:0,transform:pos(from,0,0,.2,-12)},
        {opacity:1,transform:pos(from,dx,lift,.94,dx*.1),offset:.22},
        {opacity:1,transform:pos(from,dx,lift-6,.94,dx*.1),offset:.42,easing:'cubic-bezier(.45,.06,.36,.95)'},
        {opacity:1,transform:pos(dest,0,0,mine?.9:.46,0),offset:.94},
        {opacity:0,transform:pos(dest,0,0,.45,0)}
      ],{duration:960,delay:index*65,fill:'both'})
    }
    await Promise.race([Promise.allSettled(flights.map(el=>el.getAnimations()[0]?.finished)),delay(1650)])
  }finally{
    cleanup()
    flights.forEach(el=>el.remove())
    locked.forEach(el=>el.inert=false)
    delete document.body.dataset.producing
  }
}

function deal(previous,m,trading){
  if(document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches||previous?.room!==m.room)return
  const g=m.game,old=previous.game
  if(!old||g.serial!==old.serial+1||old.phase==='roll'&&g.dice.length===2)return
  const hand=s=>s.seats.find(p=>p.id===m.me)?.hand
  const before=hand(old),after=hand(g)
  if(!before||!after)return
  const badges=document.querySelectorAll('.harvest')
  const origins=handTargets(before),targets=handTargets(after)
  const boat=view.supplyPoint()
  let index=0
  function fly(i,diff,from,to,face){
    const card=document.createElement('div')
    card.className='flying'
    card.innerHTML=resource(i,Math.abs(diff))
    document.body.append(card)
    const pos=(box,s,r)=>'translate('+(box.left+box.width/2-32)+'px,'+(box.top+box.height/2-44)+'px) rotate('+r+'deg) scale('+s+')'
    const path=[{transform:pos(from,.52,-12),opacity:0},{transform:pos(from,.86,7),opacity:1,offset:.22},{transform:pos(to,1,0),opacity:1}]
    const duration=560,delay=index++*66
    face?.animate([{opacity:0},{opacity:1}],{duration:100,delay:duration+delay-50,fill:'backwards'})
    const anim=card.animate(path,{duration,delay,easing:'cubic-bezier(.26,.44,.35,1)',direction:diff>0?'normal':'reverse'})
    anim.onfinish=anim.oncancel=()=>card.remove()
  }
  if(old.phase==='settle'&&old.setup.pass===2){
    const site=Object.keys(g.houses).find(key=>!old.houses[key]&&g.houses[key].owner===m.me)
    if(site!==undefined){
      // Two adjacent hexes of one kind still supply two separate cards.
      for(const id of nodes[site].fields){
        const kind=fields[id].kind
        const slots=targets.get(kind)
        const face=document.querySelectorAll(`.wallet .resourceSet[data-kind="${kind}"] .suit`)[after[kind]-slots.length]
        fly(kind,1,badges[id].getBoundingClientRect(),slots.shift(),face)
      }
    }
    return
  }
  after.forEach((n,i)=>{
    const diff=n-before[i]
    if(!diff)return
    const slots=(diff>0?targets:origins).get(i)
    fly(i,diff,trading||boat,slots.at(-1))
  })
}

function game(m){
  page('game')
  const g=m.game,p=g.seats.find(x=>x.id===m.me),a=g.seats[g.turn],owner=m.host===m.me
  const step=actor(g),acting=g.seats[step]
  const mine=acting.id===m.me,done=g.phase==='done',active=mine&&!done
  const choices=['road','village','city']
  const available=k=>k&&g.moves&&afford(p,k)&&legal(g,k).length
  let buttons=[],hint='',sub='',tools='',main='',canBuild=active&&g.phase==='act'&&!g.offer
  const opening=g.phase==='settle'
  const stage=opening?(g.setup.pass===1?'开局 · 顺序':'开局 · 倒序'):'第 '+g.round+' 轮'
  if(!active){
    hint=acting.name+' · '+(opening?'开局放置':g.phase==='roll'?'准备掷骰':g.phase==='pirate'?'移动强盗':'行动中')
    const current=m.roster[step]
    sub=current.away?(Date.now()-current.away>29000?'电脑正在代管':'离线满 30 秒后由电脑接管'):current.bot?'电脑正在行动…':'等待对方行动'
  }else if(opening){
    selected=setupPiece(g)
    const second=g.setup.pass===2
    if(selected==='village'){
      hint=second?'选择第二座村庄':'选择第一座村庄'
      sub=second?'可独立选址，紧邻地块各提供一张初始资源卡':'点击加号圆点建村，随后在村旁免费修路'
    }else{
      hint=second?'铺设第二条路':'铺设第一条路'
      sub='点击新村庄旁的金色路段，选择延伸方向'
    }
  }else if(g.phase==='discard'){
    hint='强盗来袭 · 弃牌 '+excess(g,p)+' 张'
    sub='可保留 '+capacity(g,p)+' 张资源卡，每城多保留 2 张'
    main=btn('unload','选择要弃的牌','action')
  }else if(g.phase==='pirate'){
    hint='移动强盗'
    sub='选择强盗的新位置，从相邻对手抽取资源卡'
    buttons=(g.ports?terrain:fields).filter(f=>f.id!==g.pirate).map(where=>({where,kind:'pirate',label:'封锁 '+(where===desert?'沙漠':goods[where.kind])+' '+(where.id+1),action:()=>chooseRobber(g,where)}))
  }else if(g.phase==='roll'){
    selected='road'
    hint='掷骰阶段';sub='掷出两颗骰子，决定本次资源产出'
  }else if(canBuild){
    if(!choices.includes(selected)||!available(selected))selected=choices.find(available)
    hint=g.moves?'建造机会 '+g.moves+' / '+(2+g.bonus):'建造次数已用完'
    sub=selected?'点击高亮位置建造'+kinds[selected]:canBuy(g,p)?'可购买发展卡，或与其他玩家交易':g.moves?'资源不足时，可先交易':'可以继续交易或结束回合'
    tools=choices.map(k=>btn(k,pawn(k)+'<span>'+kinds[k]+'<small>'+cost(k)+'</small></span>',selected===k?'chosen':'',!available(k))).join('')
    tools+=btn('swap',icon('trade')+'交易')
    main=btn('end','结束回合','action')
  }
  if(active&&(g.phase==='settle'||canBuild&&selected)){
    const k=selected
    buttons=legal(g,k).map(where=>({where,kind:k,label:kinds[k]+' '+(where.id+1),action:()=>send({type:'place',k,index:where.id})}))
  }
  if(g.offer){
    const o=g.offer
    const declined=o.declined.includes(p.id),enough=p.hand[o.get]>=o.getQty
    hint=a.name+' 用 '+o.giveQty+' '+goods[o.give]+' 换 '+o.getQty+' '+goods[o.get]
    sub=mine?'等待回应 · '+o.declined.length+' 人已拒绝':declined?'你已拒绝本次报价':'你付出 '+o.getQty+' '+goods[o.get]+'，收到 '+o.giveQty+' '+goods[o.give]
    if(mine)main=btn('cancel','撤回报价','action')
    else if(!declined)main=btn('decline','拒绝')+btn('accept',enough?'接受交易':'资源不足','action',!enough)
  }
  if(done){
    hint=g.winners.map(id=>g.seats.find(s=>s.id===id).name).join('、')+(g.winners.length>1?' 并列获胜':' 获胜！')
    sub='共 '+g.round+' 轮 · 本局结束'
    main=owner?btn('again',m.solo?'再来一局':'返回准备室','action'):btn('backHome','返回大厅','action')
  }
  const ranked=g.seats.map((s,i)=>{
    const meta=m.roster[i],tally=counts(g,s.id),on=step===i&&!done
    const status=meta.bot?'电脑':meta.away?(Date.now()-meta.away>29000?'托管':'离线'):s.id===m.me?'我':'在线'
    const points=score(g,s)
    const shown=done?points.total:points.visible
    const badges=(points.route?'<small>最长道路</small>':'')+(points.guard?'<small>最大军队</small>':'')
    const track='<div class="scoreTrack" aria-hidden="true">'+Array.from({length:target},(_,j)=>'<i class="'+(j<shown?'filled':'')+'"></i>').join('')+'</div>'
    return '<button class="contestant '+(on?'active':'')+'" style="--c:'+colors[i]+'" title="查看账面分数">'+avatar(meta,i)+'<div><b>'+esc(s.name)+'</b><em>'+status+'</em><div class="inventory">'+s.total+' 张 · '+tally.village+'村 '+tally.city+'城 '+tally.road+'路</div>'+track+'</div><strong>'+shown+'/'+target+badges+'</strong></button>'
  }).join('')
  const built=counts(g,p.id)
  // Leave the cost reference and the player's wooden pieces on the table
  // while the other player acts. Only real commands get actionable IDs.
  if(!opening&&!done&&!main&&!tools){
    tools=choices.map(k=>'<button disabled>'+pawn(k)+'<span>'+kinds[k]+'<small>'+cost(k)+'</small></span></button>').join('')
    tools+='<button disabled>'+icon('trade')+'交易</button>'
    const wait=active?(g.phase==='roll'?'等待掷骰':'选择位置'):g.offer?'已拒绝':'等待对手'
    main='<button class="action" disabled>'+wait+'</button>'
  }
  const progress=built.village+built.road
  const setupSteps=opening?'<div class="setupSteps" aria-label="我的开局进度">'+['village','road','village','road'].map((k,i)=>
    '<span class="'+(i<progress?'placed':i===progress&&mine?'placing':'')+'">'+icon(k)+kinds[k]+(i<2?' 1':' 2')+'</span>'
  ).join('')+'</div>':''
  const last=g.history[0]
  if(!mine&&!done&&!g.offer&&!m.roster[step].away){
    if(g.phase==='roll')sub='等待掷骰'
    if(g.phase==='act')sub=last||'正在交易或建造'
  }
  if(opening&&!mine&&!m.roster[step].away)sub='正在'+(setupPiece(g)==='road'?'修路':'选址')+' · '+(g.setup.pass===1?'第一圈':'第二圈')
  if(mine&&last==='无人接受本次报价')sub=last
  if(!mine&&g.phase==='discard')hint='等待 '+acting.name+' 弃牌'
  if(!mine&&g.phase==='pirate')sub='正在选择强盗的位置'
  const myTurn=a.id===m.me
  const reply=g.offer&&!myTurn&&!g.offer.declined.includes(p.id)
  const needed=reply||g.phase==='discard'&&mine
  const tag=done?'已结束':reply?'请回应交易':g.phase==='discard'&&mine?'请你弃牌':myTurn?'你的回合':'对手回合'
  if(g.phase==='discard'&&!mine)sub=(myTurn?'你的回合':a.name+' 的回合')+' · 弃牌后继续'
  if(g.phase==='discard'&&mine&&!myTurn)sub=a.name+' 的回合 · 可保留 '+capacity(g,p)+' 张资源卡'
  const mode=done?'done':needed?'reply':myTurn?'mine':'other'
  const changeTurn=$('turnBar')?.dataset.actor!==String(a.id)||needed&&$('turnBar')?.dataset.mode!=='reply'
  if(buttons.length&&choices.includes(selected)&&g.phase!=='pirate'&&(navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches)){
    sub='轻点预览'+kinds[selected]+'，再点同一处确认'
  }
  const label='<em class="turnTag"><i></i>'+tag+'</em>'
  const descriptionRow='<span class="turnDesc">'+esc(sub)+'</span>'
  const canRoll=active&&g.phase==='roll'
  const dice=g.dice.length?g.dice:[3,5]
  const rack='<div class="diceRack" style="--owner:'+colors[a.color]+'"><div class="resting">'+dice.map(die).join('')+'</div>'+
    (canRoll?btn('roll','掷骰','action'):'<b>'+(opening?'准备中':g.dice.length?dice[0]+dice[1]+' 点':esc(a.name)+' 掷骰')+'</b>')+'</div>'
  const deck=btn('cards','<div class="backPrint">'+compass+'</div><b>发展卡</b><small>手中 '+p.cardCount+' 张</small>',mine&&p.cards.some(c=>canPlay(g,c))?'readyCard':'')
  const offer=g.offer
  const swap=offer?'<div class="offerMat">'+(myTurn?exchangeCards(offer.give,offer.giveQty,offer.get,offer.getQty):exchangeCards(offer.get,offer.getQty,offer.give,offer.giveQty))+'</div>':''
  const seatNames=g.seats.map((s,i)=>`<span id="seatName${i}" class="seatName${!done&&i===step?' acting':''}" style="--player:${colors[i]}" aria-hidden="true"><i></i><b>${esc(s.name)}${s.id===m.me?' · 我':''}</b></span>`).join('')
  const priorRack=document.querySelector('.resting')?.getBoundingClientRect()
  const changed=changeTurn&&!needed||$('roster')?.classList.contains('starting')
  $('hud').innerHTML=`${seatNames}<section id="roster" class="${opening?'starting':''}" data-score="${done?'总分':'账面'}"><h3>${stage}<span> ${done?'总分':'账面分'} / 10</span></h3>${ranked}
    <button id="playerAid">${icon('medal')}<b>速查卡</b><small>${g.ports?'路王 5 段　兵王 3 张':'旧版房间 · 无港口'}</small></button></section>
    <div class="viewTools">${btn('journalBtn',icon('log'))}${btn('look',icon('reset'))}</div>
    <div id="turnBar" role="status" aria-atomic="true" class="${changeTurn?'arriving':''}" data-actor="${esc(a.id)}" data-mode="${mode}" style="--actor:${colors[a.color]}"><div>${label}<span class="miniRound">${stage}</span>${!done&&g.dice.length?'<span class="dice">'+(g.dice[0]+g.dice[1])+' 点</span>':''}<b>${esc(hint)}</b></div>${descriptionRow}</div>
    <aside id="supply">${rack}${deck}</aside>${swap}
    <section id="commands" style="--mine:${colors[p.color]}">
    ${renderHand(p.hand)}
    <div class="myBoard">
    ${g.phase==='act'&&!g.offer?'<div class="income">'+esc(summary(p.gain)?'本次收获 '+summary(p.gain):'本次没有收获')+'</div>':''}
    ${setupSteps}
    ${opening?'<div id="siteInfo" aria-live="polite"></div>':''}
    <div class="order ${tools?'withPieces':''}">${tools}${main}</div></div></section>`
  if(changed&&priorRack&&!opening&&!done&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const diceEl=document.querySelector('.resting')
    const start=document.querySelector(myTurn?'.myBoard':'.contestant.active').getBoundingClientRect()
    const end=diceEl.getBoundingClientRect()
    const translate=(x,y)=>'translate('+x+'px,'+y+'px) scale(.68) rotate(-22deg)'
    const fly=translate(start.left+start.width/2-end.left-end.width/2,start.top-end.top)
    diceEl.animate([{transform:translate(priorRack.left-end.left,priorRack.top-end.top)},{transform:fly,offset:.42},{transform:fly,offset:.58},{transform:'none'}],{duration:860,easing:'ease-in-out'})
  }
  view.setTable({...g,localPlayer:m.me,localIndex:p.color},buttons,createTableScene)
  bind('playerAid',()=>aid(g,p))
  const pierLines=document.querySelectorAll('.pierLinks polyline')
  const harbors=document.querySelectorAll('.harbor')
  let peek=-1
  harbors.forEach((el,i)=>{
    if(!el.firstChild)el.innerHTML=portSigns[i]
    const mark=show=>{
      if(!show&&peek!==i)return
      if(show&&peek!==-1&&peek!==i){
        harbors[peek].classList.remove('peek')
        pierLines[peek].classList.remove('lit')
      }
      peek=show?i:-1
      el.classList.toggle('peek',show)
      pierLines[i].classList.toggle('lit',show)
      document.querySelectorAll('.spot.village').forEach((spot,j)=>{
        spot.classList.toggle('dockTarget',show&&ports[i].ends.includes(buttons[j].where.id))
      })
    }
    el.onpointerenter=e=>{if(e.pointerType!=='touch')mark(true)}
    el.onfocus=()=>{if(el.matches(':focus-visible'))mark(true)}
    el.onpointerleave=el.onblur=()=>mark(false)
    el.onkeydown=e=>{if(e.key==='Escape')mark(false)}
    el.onclick=()=>{mark(false);aid(g,p,ports[i])}
  })
  const info=$('siteInfo')
  const base=opening&&built.village===2?'初始资源 · '+summary(p.hand):'第 2 座村庄落下后领取资源'
  if(info)info.textContent=base
  let preview
  for(const [i,el] of document.querySelectorAll('#locations .spot').entries()){
    const {where,kind}=buttons[i]
    if(!choices.includes(kind))continue
    const neighbors=where.fields||[]
    const desc=neighbors.map(j=>goods[fields[j].kind]+'（'+rollOf(fields[j])+'点）')
    const port=g.ports&&kind!=='road'&&ports.find(pt=>pt.ends.includes(where.id))
    if(port)desc.push(port.name+' '+port.rate+':1')
    if(g.ports&&kind!=='road'&&onDesert(where))desc.push('沙漠')
    const starting=opening&&g.setup.pass===2&&kind==='village'
    const grant=goods.map(()=>0)
    if(starting)for(const id of neighbors)grant[fields[id].kind]++
    const description=desc.join(' · ')
    const siteHint=starting?'初始可领 · '+summary(grant):description
    if(description){
      el.title=description
      el.setAttribute('aria-description',starting?siteHint+'。'+description:description)
    }
    const highlight=show=>{
      if(info){
        info.textContent=show&&siteHint?siteHint:base
        info.classList.toggle('grant',!!show&&starting)
      }
      harbors.forEach((el,i)=>{
        const matched=!!show&&+el.dataset.edge===port?.edge
        el.classList.toggle('prospect',matched)
        pierLines[i].classList.toggle('lit',matched)
      })
      document.querySelectorAll('.harvest').forEach((badge,j)=>badge.classList.toggle('adjacent',show&&neighbors.includes(j)))
    }
    const place=el.onclick
    let touch=false
    el.onpointerdown=e=>{touch=e.pointerType==='touch'}
    el.onclick=e=>{
      if(!touch||!e.detail||preview===el)return place()
      preview?.classList.remove('preview')
      preview=el
      el.classList.add('preview')
      highlight(true)
      document.querySelector('.turnDesc').textContent='再点此处确认'+(kind==='city'?'升级城市':'建造'+kinds[kind])+'，或换个位置预览'
    }
    el.onpointerenter=el.onfocus=()=>{if(!preview)highlight(true)}
    el.onpointerleave=el.onblur=()=>{if(!preview)highlight(false)}
  }
  $('journalBtn').title='对局记录';$('look').title='重置视角 · 拖动环视，滚轮或双指缩放'
  $('look').setAttribute('aria-label','重置视角')
  bind('look',view.reset)
  bind('journalBtn',()=>modal('对局记录','<p>房间 '+m.room+'</p>'+(g.history.map(h=>'<p>'+esc(h)+'</p>').join('')||'等待第一座村庄落成')))
  for(const k of choices){
    bind(k,()=>{selected=k;game(m);view.liftPiece($(k))})
    const b=$(k)
    if(!b?.disabled)continue
    const reason=!g.moves?'建造次数已用完':k==='road'&&built.road>=15?'已经铺满 15 段道路':!legal(g,k).length?(k==='city'?'需要一座自己的村庄':k==='village'?'先延长道路，选址须与其他建筑隔一个路口':'没有相连的空路段'):'缺少资源，可前往交易'
    b.title=reason
    b.disabled=false
    b.setAttribute('aria-disabled','true')
    b.onclick=()=>toast(reason)
  }
  bind('swap',()=>trade(p))
  if(canBuild)document.querySelectorAll('.wallet .resourceSet').forEach(el=>{
    const i=Number(el.dataset.kind)
    el.title='用'+goods[i]+'交易'
    el.tabIndex=0;el.setAttribute('role','button')
    el.onclick=()=>trade(p,i)
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();trade(p,i)}}
  })
  document.querySelectorAll('.contestant').forEach(el=>el.onclick=()=>scores(g))
  bind('cards',()=>developmentCards(g,p))
  $('cards').title='查看发展卡，牌堆剩余 '+g.left+' 张'
  if(canRoll)document.querySelector('.diceRack').onclick=e=>{
    if(!e.target.closest('#roll'))$('roll')?.click()
  }
  bind('unload',()=>unload(g,p))
  bind('roll',e=>{
    e.currentTarget.disabled=true
    send({type:'roll'})
  })
  for(const type of ['end','cancel','accept','decline','again'])bind(type,()=>send({type,key:g.offer?.key}))
  bind('backHome',exitGame)
}
home()
const code=params.get('join')?.toUpperCase()
if(code&&/^[A-Z2-9]{6}$/.test(code)){
  if(seatToken(code))connect({r:code,arena:'friends'})
  else join(code)
}
