import {nodes,edges,fields,goods,kinds} from './table.js'
import {deck,counts,checkWin,awards,canBuy,canPlay,cardCost,cards,actor,excess,raid,terrain,tileName,desert,rateFor,production} from './voyage.js'
export {target,counts} from './voyage.js'
export const prices={road:[1,0,1,0,0],village:[1,1,0,1,0],city:[0,2,0,1,3]}
const shortNames=['木','麦','砖','羊','矿']
export const cost=k=>prices[k].map((n,i)=>n?shortNames[i]+n:'').filter(Boolean).join(' ')
export const afford=(p,k)=>prices[k].every((n,i)=>p.hand[i]>=n)
export function fresh(roster){
  return {seats:roster.map(({id,name},color)=>({id,name,color,hand:goods.map(()=>0),gain:[],cards:[],guards:0,route:0})),
    pile:deck(),used:false,bought:false,bonus:0,roadLeader:null,guardLeader:null,ports:true,pirate:desert.id,discard:[],
    turn:0,first:0,round:1,phase:'settle',setup:{pass:1,anchor:null},moves:0,roads:{},houses:{},dice:[],history:[],offer:null,serial:0}
}
const touches=(g,n,id)=>n.links.some(i=>g.roads[i]?.owner===id)
export const freeSite=(g,n)=>!g.houses[n.id]&&n.links.every(i=>{
  const {a,b}=edges[i]
  return !g.houses[a]&&!g.houses[b]
})
export const setupPiece=g=>g.setup.anchor===null?'village':'road'
export function legal(g,k){
  const id=g.seats[g.turn].id
  if(g.phase==='settle'){
    if(k!==setupPiece(g))return []
    if(k==='village')return nodes.filter(n=>freeSite(g,n))
    return nodes[g.setup.anchor].links.filter(i=>!g.roads[i]).map(i=>edges[i])
  }
  if(g.phase!=='act'||!g.moves||g.offer)return []
  if(k==='city')return nodes.filter(n=>g.houses[n.id]?.owner===id&&g.houses[n.id].k==='village')
  if(k==='village')return nodes.filter(n=>freeSite(g,n)&&touches(g,n,id))
  if(k==='road'){
    if(counts(g,id).road>=15)return []
    const connects=i=>g.houses[i]?g.houses[i].owner===id:touches(g,nodes[i],id)
    return edges.filter(e=>!g.roads[e.id]&&(connects(e.a)||connects(e.b)))
  }
  return []
}
function setupStep(g,p,k,index){
  const setup=g.setup
  if(k==='village'){
    setup.anchor=index
    if(setup.pass===2){
      for(const f of nodes[index].fields)p.hand[fields[f].kind]++
    }
    return
  }
  // Advance only after the matching road. The last seat opens the reverse pass.
  setup.anchor=null
  const n=g.seats.length
  if(setup.pass===1){
    const next=(g.turn+1)%n
    if(next===g.first)setup.pass=2
    else g.turn=next
  }else if(g.turn===g.first){
    g.setup=null
    g.phase='roll'
  }else g.turn=(g.turn+n-1)%n
}
function advance(g){
  g.turn=(g.turn+1)%g.seats.length
  if(g.turn===g.first)g.round++
  g.phase='roll'
  g.dice=[]
  g.offer=null;g.moves=0
  g.used=false;g.bought=false;g.bonus=0
  checkWin(g)
}
export function move(g,id,m,die=()=>1+Math.floor(Math.random()*6),random=Math.random){
  const p=g.seats[g.turn],buyer=g.seats.find(s=>s.id===id)
  if(!buyer||g.phase==='done')return '对局已经结束'
  const {type,k,index,give,get}=m
  const o=g.offer
  const log=s=>{g.history.unshift(s);g.history.length=Math.min(g.history.length,50);g.serial++}
  if(type==='accept'||type==='decline'){
    if(!o||o.key!==m.key||buyer===p||o.declined.includes(id))return '此报价已失效'
    if(type==='decline'){
      o.declined.push(id)
      if(o.declined.length===g.seats.length-1)g.offer=null
      log(g.offer?buyer.name+' 拒绝了报价':'无人接受本次报价')
      return
    }
    if(buyer.hand[o.get]<o.getQty||p.hand[o.give]<o.giveQty)return '资源不足'
    buyer.hand[o.get]-=o.getQty;buyer.hand[o.give]+=o.giveQty
    p.hand[o.get]+=o.getQty;p.hand[o.give]-=o.giveQty
    g.offer=null
    log(p.name+' 用 '+o.giveQty+' '+goods[o.give]+' 换了 '+buyer.name+' 的 '+o.getQty+' '+goods[o.get])
    return
  }
  if(g.phase==='discard'){
    if(type!=='discard'||g.seats[actor(g)]!==buyer)return '请等待其他玩家弃牌'
    const qty=excess(g,buyer)
    if(!Array.isArray(m.drop)||m.drop.length!==goods.length||
      !m.drop.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=buyer.hand[i])||
      m.drop.reduce((a,b)=>a+b,0)!==qty)return '请核对弃牌数量'
    buyer.hand=buyer.hand.map((v,i)=>v-m.drop[i])
    g.discard.shift()
    if(!g.discard.length)g.phase='pirate'
    log(buyer.name+' 弃掉了 '+qty+' 张资源卡')
    return
  }
  if(p!==buyer)return '还没轮到你'
  if(type==='end'&&g.phase==='act'){advance(g);log(p.name+' 结束回合');return}
  if(type==='cancel'&&o){g.offer=null;log(p.name+' 撤回报价');return}
  if(o)return '请先撤回报价'
  if(type==='pirate'&&g.phase==='pirate'){
    const error=raid(g,p,m,random)
    if(error)return error
    const f=terrain[m.index]
    const s=g.seats[m.victim]
    log(p.name+' 封锁了 '+tileName(f)+(s&&Number.isInteger(m.victim)?'，从 '+s.name+' 取得 1 张资源卡':''))
    return
  }
  if(type==='buy'){
    if(!canBuy(g,p))return '本回合无法再购牌或资源不足'
    if(!g.pile.length)g.pile=deck()
    p.hand=p.hand.map((v,i)=>v-cardCost[i])
    p.cards.push({kind:g.pile.pop(),round:g.round})
    g.bought=true
    log(p.name+' 买了一张发展卡')
    checkWin(g)
    return
  }
  if(type==='play'){
    const card=Number.isInteger(index)&&p.cards[index]
    if(!card||!canPlay(g,card))return '这张牌暂时不能使用'
    if(card.kind==='escort'){
      p.guards++
      g.afterRaid=g.phase
      g.phase='pirate'
      awards(g)
    }else if(card.kind==='yard'){
      p.hand[0]++;p.hand[1]++;p.hand[2]++
      g.bonus=1
      if(g.phase==='act')g.moves++
    }else if(card.kind==='fair'){
      p.hand[3]+=2;p.hand[4]+=2
    }
    p.cards.splice(index,1)
    g.used=true
    log(p.name+' 使用了'+cards[card.kind][0])
    checkWin(g)
    return
  }
  if(type==='roll'&&g.phase==='roll'){
    g.dice=[die(),die()]
    const sum=g.dice[0]+g.dice[1]
    for(const s of g.seats)s.gain=goods.map(()=>0)
    g.moves=2+g.bonus
    if(sum===7){
      g.discard=g.seats.filter(s=>excess(g,s)>0).map(s=>s.color)
      g.phase=g.discard.length?'discard':'pirate'
      log(p.name+' 掷出了 7，强盗来袭')
      return
    }
    for(const e of production(g))g.seats[e.seat].gain[e.kind]+=e.count
    for(const s of g.seats)s.hand=s.hand.map((v,i)=>v+s.gain[i])
    g.phase='act';log(p.name+' 掷出 '+g.dice.join(' + ')+' = '+sum);return
  }
  if(g.phase==='act'&&['bank','quote'].includes(type)){
    const {giveQty=1,getQty=1}=m
    if(![give,get].every(i=>Number.isInteger(i)&&i>=0&&i<goods.length)||give===get)return '请选择两种不同资源'
    if(type==='bank'){
      const rate=rateFor(g,id,give)
      if(p.hand[give]<rate)return '兑换需要 '+rate+' 张'+goods[give]
      p.hand[give]-=rate;p.hand[get]++
      log(p.name+' 用 '+rate+' '+goods[give]+' 换了 1 '+goods[get])
    }else{
      if(![giveQty,getQty].every(n=>Number.isSafeInteger(n)&&n>0)||p.hand[give]<giveQty)return '检查交易数量和库存'
      g.offer={give,get,giveQty,getQty,key:g.serial+1,declined:[]}
      log(p.name+' 想用 '+giveQty+' '+goods[give]+' 换 '+getQty+' '+goods[get])
    }
    return
  }
  if(type!=='place'||typeof k!=='string'||!Object.hasOwn(prices,k)||!legal(g,k).some(l=>l.id===index))return '请选择高亮的建造位置'
  const free=g.phase==='settle'
  if(!free){
    if(!afford(p,k))return '资源不足，可以先交易'
    p.hand=p.hand.map((v,i)=>v-prices[k][i]);g.moves--
  }
  const group=k==='road'?g.roads:g.houses
  group[index]={k,color:p.color,owner:p.id}
  awards(g)
  if(free){
    log(p.name+' 放置了第 '+g.setup.pass+(k==='road'?' 条道路':' 座村庄'))
    setupStep(g,p,k,index)
    return
  }
  log(p.name+(k==='city'?' 升级了':' 建造了')+kinds[k])
  checkWin(g)
}

// Local practice only. Keep scripted dice and example positions outside move():
// the multiplayer server never accepts a lesson step or a roll from a client.
export function practiceTable(){
  const place=(k,index)=>({type:'place',k,index})
  const village=i=>place('village',i),road=i=>place('road',i)
  const roll=(a,b)=>({type:'roll',dice:[a,b]}),end={type:'end'}
  const steps=[
    [village(14)],
    [road(16),village(10),road(15),village(42),road(52)],
    [village(19)],
    [road(26)],
    [roll(3,5)],
    [{type:'bank',give:1,get:2}],
    [road(17)],
    [end,roll(4,5),end],
    [roll(4,6)],
    [village(0)],
    [end,roll(2,3),end],
    [roll(3,4)],
    [{type:'pirate',index:6,victim:1}],
    [{type:'finale'}],
    [{type:'buy'}],
    [place('city',0)]
  ]
  const roster=[{id:'learner',name:'红枫',online:true},{id:'guide',name:'小满',bot:true}]
  let board,step,part
  function finale(){
    // A separate late-game exercise. The player has 6 building points
    // and a continuous nine-edge route. The next card is a hidden point.
    const p=board.seats[0]
    const piece=k=>({k,color:p.color,owner:p.id})
    board.houses[14]=piece('city')
    for(const id of [33,44])board.houses[id]=piece('village')
    for(const id of [0,10,22,41,57,56])board.roads[id]=piece('road')
    board.round=18
    board.moves=2
    board.dice=[3,5]
    board.pirate=desert.id
    board.history=['终局练习 · 还差 2 分']
    board.serial+=2
    p.hand=[1,2,0,2,4]
    for(const s of board.seats)s.gain=[]
    board.pile=['yard','escort','beacon']
    awards(board)
  }
  function advance(input){
    const expected=steps[step]?.[part]
    if(!expected)return '练习已完成'
    const {dice,...action}=expected
    if(input&&Object.keys(action).some(key=>input[key]!==action[key]))return '请按本步提示操作'
    if(action.type==='finale')finale()
    else{
      let i=0
      const error=move(board,part?roster[1].id:roster[0].id,action,()=>dice[i++],()=>0)
      if(error)throw Error('教学步骤 '+step+' · '+error)
    }
    if(++part===steps[step].length){step++;part=0}
  }
  function seek(index){
    board=fresh(roster)
    board.pile.sort()
    step=part=0
    if(Number.isInteger(index)&&index>=0&&index<=steps.length)while(step<index)advance()
  }
  seek(0)
  return {roster,seek,advance,get board(){return board},get step(){return step},
    get automatic(){return part>0},get action(){return steps[step]?.[part]},length:steps.length}
}
