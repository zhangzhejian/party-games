// An offset hex grid. World coordinates are shared by the renderer and room logic.
const rows = [
  '    tpp  t  ',
  '  ttfpptpt  ',
  ' ttf.g..ppf ',
  ' tf.g...ggf ',
  'ff...g...gf ',
  ' fgg...ff.  ',
  '  gg.f.t... ',
  '  .gff  .t  ',
  '   .f   .   '
]
export const tiles = []
rows.forEach((row,r)=>[...row].forEach((kind,c)=>{
  if(kind===' ')return
  const x=c-5.4+(r%2)*.5, z=(r-4)*Math.sqrt(.75)
  const y=.32+({p:.29,t:.12,f:.048,g:.02,'.':0})[kind]
  tiles.push({id:tiles.length,x,z,y,kind,r,c})
}))
for(const t of tiles){
  t.near=tiles.filter(o=>o!==t && Math.hypot(t.x-o.x,t.z-o.z)<1.01).map(o=>o.id)
  t.coast=t.near.length<6
}
export const colors=['#e45432','#2878b6','#18a487','#f6ae19','#9561ba','#f38b97']
export const tools=['house','path','tower','tree','mill','erase']
export function welcome(){
  const board={}
  for(const [r,c,k,color=0,h=1] of [
    [2,4,'house',0],[2,6,'mill'],[3,4,'house',1,2],[3,5,'house',0,3],[3,6,'path'],[3,7,'house',3,2],
    [4,3,'house',0],[4,4,'path'],[4,5,'path'],[4,6,'path'],[4,7,'house',2],[4,8,'house',0,2],
    [5,4,'mill'],[5,5,'house',3,2],[5,6,'path'],[5,9,'house',1],[6,4,'house',0],[6,8,'house',0],
    [6,9,'house',3],[7,2,'tower',0],[7,8,'house',1,2],[8,8,'tower',0]
  ]){
    const t=tiles.find(t=>t.r===r&&t.c===c)
    if(t)board[t.id]={k,color,h}
  }
  return board
}
