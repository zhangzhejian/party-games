// Coordinates are shared by the WebGL board, its HTML controls and the room.
export const goods=['木材','小麦','砖块','羊毛','矿石']
export const radius=1.16
export const fields=[],nodes=[],edges=[]
const points=new Map(),lines=new Map()
const layout=[
  [[0,4],[4,8],[2,5],null],
  [[3,9],[1,3],[0,10],[3,6],[4,11]],
  [[2,12],[1,8],null,[2,9]],
  [[0,6],[3,5],[4,4],[0,2],[1,10]],
  [null,[1,7],[3,11],null]
]
function meshPoint(x,z){
  const key=Math.round(x*100)+','+Math.round(z*100)
  if(!points.has(key)){
    points.set(key,nodes.length)
    nodes.push({id:nodes.length,x,z,fields:[],links:[]})
  }
  return nodes[points.get(key)]
}
for(const [r,row] of layout.entries()){
  for(const [c,item] of row.entries()){
    if(!item)continue
    const x=(c-(row.length-1)/2)*Math.sqrt(3)*radius,z=(r-2)*radius*1.5
    const [kind,roll]=item
    const field={x,z,kind,roll,id:fields.length}
    fields.push(field)
    const corners=Array.from({length:6},(_,i)=>{
      const a=i*Math.PI/3
      const node=meshPoint(x+radius*Math.sin(a),z+radius*Math.cos(a))
      node.fields.push(field.id)
      return node
    })
    corners.forEach((a,i)=>{
      const b=corners[(i+1)%6]
      const key=[a.id,b.id].sort((m,n)=>m-n).join('-')
      if(!lines.has(key)){
        lines.set(key,edges.length)
        a.links.push(edges.length);b.links.push(edges.length)
        edges.push({id:edges.length,a:a.id,b:b.id,x:(a.x+b.x)/2,z:(a.z+b.z)/2,angle:Math.atan2(a.z-b.z,b.x-a.x)})
      }
    })
  }
}
export const kinds={village:'村庄',city:'城市',road:'道路',remove:'移除'}
export function options(t,owner,k){
  if(k==='road')return edges.filter(e=>!t.roads[e.id])
  if(k==='village')return nodes.filter(n=>!t.houses[n.id])
  if(k==='city')return nodes.filter(n=>t.houses[n.id]?.owner===owner&&t.houses[n.id].k==='village')
  return []
}
export const summary=hand=>hand.map((num,i)=>num?goods[i]+' ×'+num:'').filter(Boolean).join('、')

// Rooms survive a client refresh. Normalize earlier server messages without
// renaming players or changing identifiers used by the live game.
export function roomLog(line){
  return line
    .replace(/ 买了一张航海牌$/,' 买了一张发展卡')
    .replace(/ 使用了护航艇$/,' 使用了骑士卡')
    .replace(/ 使用了浮船坞$/,' 使用了道路建设卡')
    .replace(/ 使用了潮市$/,' 使用了丰收卡')
    .replace(/ 掷出了 7，海盗来袭$/,' 掷出了 7，强盗来袭')
    .replace(/ 卸下了 (\d+) 份超载物资$/,' 弃掉了 $1 张资源卡')
    .replace(/ 取得 1 份物资$/,' 取得 1 张资源卡')
    .replace(/(\d+ | 点| 领取了| 交回了| 交换了 | 和 )(麦穗|陶土)(?=$| ×| 换|，)/g,
      (_,prefix,item)=>prefix+goods[item==='麦穗'?1:2])
}
export const roomError=line=>line.replaceAll('物资','资源').replaceAll('卸货','弃牌').replace('超载玩家','其他玩家').replace('两份同种资源','两张同种资源卡')
