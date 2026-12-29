import {createTableScene,presentRolls,die} from './table-scene.js'
import {goods,kinds,options,nodes,edges,summary} from './table.js'
import {colors} from './island.js'

const $=id=>document.getElementById(id)
const text=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const drawings=[
  '<path fill="#ffe4ba" d="M6 28V14l10-9 10 9v14z"/><path fill="#ee6136" d="M2 16 16 2l14 14z"/><path fill="#95492b" d="M13 28v-8h6v8"/>',
  '<path fill="#d59654" d="m3 21 15-17 11 7-15 17z"/><path d="m8 15 11 7m-6-13 11 7m-4-3 4-5m-9 11 5-6m-5 6-6 6"/>',
  '<path fill="#fff4db" d="M4 29V14h11V9h10v20z"/><path fill="#3b85b6" d="M12 11 20 1l8 10zM1 16l9-9 9 9z"/><path d="M9 29v-7h4v7m6-12h3m-3 5h3"/>',
  '<path fill="#f49d85" d="M3 17 17 3l12 11-14 14h-2z"/><path fill="#fff7df" d="m3 17 6-6 12 11-6 6h-2z"/><path d="M14 28h15"/>',
  '<path stroke-width="3" d="M3 10h24l-6-6M29 22H5l6 6"/>'
]
const glyph=i=>'<svg viewBox="0 0 32 32" stroke="#442517" stroke-linejoin="round" stroke-linecap="round" fill="none" stroke-width="1.7">'+drawings[i]+'</svg>'
const hints={village:'点路口建村庄',road:'点金色路段修路',city:'选择自己的村庄升级',remove:'只可移除自己的棋子'}
const badges=['#2b8562','#eead18','#e26535','#96b44b','#687f94']
export function makeTableUI({view,send,show}){
  document.body.classList.add('table')
  document.title='卡坦 · 自由棋盘'
  $('mode').textContent='自由建造 ↗'
  $('mode').onclick=()=>window.open('?free=1','_blank','noopener')
  $('help').onclick=()=>show(`<h2>自由棋盘</h2>
    <p>1–4 人共享一张 3D 棋盘，随时放置棋子。邀请好友后，每人有自己的颜色和资源。刷新原标签页可重连。</p>
    <p><b>建造</b>　选择村庄后点击路口。路放在两处路口之间，城市从自己的村庄升起。移除工具只对自己的棋子生效。拖动可旋转，滚轮或双指可缩放。</p>
    <p><b>收获</b>　掷两颗骰子，点数之和匹配的地块亮起。相邻村庄收获一张资源卡，城市收获两张。点资源栏可手工增减库存，初始每种两张。</p>
    <p><b>交易</b>　可向同桌所有玩家提出报价，第一位接受者成交。只有自己能看到资源明细。</p>
    <p>这是自由摆放的棋盘，建造不自动扣费，行动顺序与结算由同桌玩家决定。关闭服务会清空棋盘。</p>`)
  const panel=document.createElement('section')
  panel.id='tablePanel'
  panel.innerHTML='<div id="seats"></div><button type="button" id="journal">动态记录</button><div id="stock"></div><div id="bid"></div><nav id="pieces"></nav>'
  document.body.append(panel)
  let tool='village',data
  const controls={}
  for(const [i,k] of ['village','road','city','remove'].entries()){
    const b=document.createElement('button')
    b.innerHTML=glyph(i)+kinds[k];b.title=hints[k]
    b.onclick=()=>{tool=k;update(data)}
    controls[k]=b
    $('pieces').append(b)
  }
  function add(id,label,fn){
    const b=document.createElement('button')
    b.id=id;b.innerHTML=label;b.onclick=fn;$('pieces').append(b)
  }
  add('exchange',glyph(4)+'交易',trade)
  add('throw','掷骰',()=>send({type:'roll'}))
  $('journal').onclick=()=>show('<h2>棋盘动态</h2>'+(data.table.history.map(l=>'<p>'+text(l)+'</p>').join('')||'<p>暂无操作记录</p>'))
  function trade(){
    const choices=goods.map((g,i)=>'<option value="'+i+'">'+g+'</option>').join('')
    function line(k,key,title){
      return '<label class="swap">'+title+'<select id="'+k+'">'+choices+'</select><input aria-label="'+title+'数量" id="'+key+'" min="1" max="99" type="number" required value="1"></label>'
    }
    show('<h2>与同桌交易</h2><p>'+text(summary(self().hand)||'当前没有资源')+'</p><form id="quote">'+line('give','num','付出')+line('get','want','换取')+'<p id="problem"></p><button class="action">发出报价</button></form>')
    $('get').value='1'
    $('quote').onsubmit=e=>{
      e.preventDefault()
      const m={type:'quote',give:+$('give').value,get:+$('get').value,num:+$('num').value,want:+$('want').value}
      if(m.give===m.get||m.num>self().hand[m.give]){$('problem').textContent='请选择不同类型，付出数量不能超过库存';return}
      send(m);$('dialog').close()
    }
  }
  function stock(i){
    show('<h2>'+goods[i]+'库存</h2><p>手动领取或交回一张资源卡，变动会记入棋盘动态。</p><div class="adjust"><button id="less" aria-label="交回一张">−</button><b id="qty" data-i="'+i+'"></b><button id="more" aria-label="领取一张">+</button></div>')
    for(const [key,num] of [['more',1],['less',-1]])$(key).onclick=()=>send({type:'stock',index:i,num})
    qty()
  }
  function qty(){
    if(!$('qty'))return
    const i=+$('qty').dataset.i,n=self().hand[i],o=data.table.offer
    $('qty').textContent=n
    $('less').disabled=n<1||(o?.owner===data.me&&o.give===i&&n<=o.num)
  }
  function self(){return data.table.seats.find(s=>s.id===data.me)}
  function update(msg){
    data=msg
    const {table:t,players,me}=msg,p=self(),o=t.offer
    const targets=[]
    function mark(where,road){
      const label=(road?'路段':'路口')+' '+(where.id+1)+' · '+kinds[tool]
      targets.push({where,label,kind:tool,action:()=>send({type:'place',index:where.id,k:tool,road})})
    }
    if(tool==='remove'){
      for(const [i,h] of Object.entries(t.houses))if(h.owner===me)mark(nodes[i],false)
      for(const [i,r] of Object.entries(t.roads))if(r.owner===me)mark(edges[i],true)
    }else for(const item of options(t,me,tool))mark(item,tool==='road')
    view.setTable({...t,brushColor:p.color},targets,createTableScene)
    for(const k of Object.keys(kinds))controls[k].setAttribute('aria-pressed',k===tool)
    $('seats').innerHTML='<strong>自由棋盘</strong>'+t.seats.map(s=>{
      const online=players.some(o=>o.id===s.id)
      return '<div><i style="background:'+colors[s.color]+'"></i>'+text(s.name)+(s.id===me?' · 我':'')+'<span>'+(online?s.count+' 张':'离线')+'</span></div>'
    }).join('')
    $('stock').innerHTML=p.hand.map((q,i)=>'<button title="调整'+goods[i]+'库存"><i style="background:'+badges[i]+'"></i>'+goods[i]+' <b>'+q+'</b></button>').join('')
    Array.from($('stock').children).forEach((b,i)=>b.onclick=()=>stock(i))
    qty()
    $('throw').innerHTML='<span>'+(t.dice.length?t.dice:[3,5]).map(die).join('')+'</span>掷骰'
    $('exchange').disabled=!!o
    $('bid').replaceChildren()
    if(o){
      const mine=o.owner===me
      $('bid').textContent=(mine?'你':o.name)+' 出 '+o.num+' '+goods[o.give]+'，换 '+o.want+' '+goods[o.get]
      const b=document.createElement('button')
      b.textContent=mine?'撤回报价':p.hand[o.get]>=o.want?'接受交易':'库存不足'
      b.disabled=!mine&&p.hand[o.get]<o.want
      b.onclick=()=>send({type:mine?'cancel':'accept',key:o.key})
      $('bid').append(b)
    }
    $('tip').classList.remove('active')
    const hint=targets.length?hints[tool]:(tool==='city'?'先建一座村庄':tool==='remove'?'没有可移除的棋子':'暂无空位')
    const gain=t.dice.length&&t.lastAction==='roll'?summary(p.gain||[]):''
    $('tip').textContent=(t.serial?t.log+(gain?'　收获 '+gain:'')+'　·　':'')+hint
  }
  const present=presentRolls(view,update,(before,msg)=>{
    const t=msg.table
    if(t.serial!==before.table.serial+1||t.lastAction!=='roll')return
    const player=t.seats.find(s=>t.log.startsWith(s.name+' 掷出 '))
    const gain=summary(t.seats.find(s=>s.id===msg.me).gain||[])
    return [t.dice,player?.id===msg.me?'你正在掷骰':(player?.name||'玩家')+' 正在掷骰',player?.color??0,gain?'你获得 '+gain:'你本次没有收获']
  })
  return {update:present}
}
