import {device,playerHand} from './device.js'
import * as T from 'three'
import {character} from './characters.js'
import {tavern} from './tavern.js'

export function table(){
 const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene(), cam=new T.PerspectiveCamera(43,1,.05,60)
 const tick=tavern(scene)
 const seats=[...document.querySelectorAll('.seat')]
 const actors=[-1,0,1].map((side,i)=>{
  const actor=character(i)
  actor.position.set(side*2.35,0,side?-1.32:-2.72)
  actor.rotation.y=-side*.74
  scene.add(actor)
  return actor
 })
 function resize(){
  const a=innerWidth/innerHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65))
  renderer.setSize(innerWidth,innerHeight,false)
  cam.aspect=a
  cam.position.set(0,1.85,4.35)
  cam.fov=Math.max(39,2*Math.atan(.54/a)*180/Math.PI)
  cam.lookAt(0,a<1?.02:.4,-.5)
  if(a<1)cam.setViewOffset(innerWidth,innerHeight,0,innerHeight*.055,innerWidth,innerHeight)
  else cam.clearViewOffset()
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  actors.forEach((actor,i)=>{
   const v=actor.position.clone()
   v.y=.05;v.z+=.65;v.x*=.88;v.project(cam)
   seats[i].style.left=(1+v.x)*50+'%'
   seats[i].style.top=(1-v.y)*50+'%'
  })
 }
 resize();addEventListener('resize',resize)
 const art=document.createElement('canvas')
 art.width=256;art.height=360
 const c=art.getContext('2d')
 c.fillStyle='#ffda97';c.fillRect(0,0,256,360)
 c.fillStyle='#562138';c.fillRect(7,7,242,346)
 c.strokeStyle='#efb969';c.lineWidth=4;c.strokeRect(16,16,224,328)
 c.translate(128,180)
 for(let i=0;i<12;i++){c.rotate(Math.PI/6);c.strokeRect(-57,-57,114,114)}
 c.fillStyle='#ffdb87';c.font='90px serif';c.textAlign='center';c.fillText('✦',0,210-180)
 const texture=new T.CanvasTexture(art);texture.colorSpace=T.SRGBColorSpace
 const cards=[0,1,2].map(()=>{
  const m=new T.Mesh(new T.PlaneGeometry(.5,.7),new T.MeshBasicMaterial({map:texture}))
  m.rotation.x=-Math.PI/2;scene.add(m);return m
 })
 const rig=device()
 scene.add(rig)
 const glove=playerHand()
 rig.add(glove)
 scene.add(cam)
 const smooth=T.MathUtils.smoothstep
 let state,last,start=0,shot=null
 const actions=actors.map(()=>({name:'idle',since:0}))
 renderer.setAnimationLoop(ms=>{
  const t=ms/1000
  tick(t)
  const age=shot?Math.max(0,t-shot.since):0
  const finished=shot && (shot.phase==='safe'||shot.phase==='hit')
  const lift=shot?smooth(t-shot.first,.55,1.42)*(finished?1-smooth(age,.02,.73):1):0
  rig.visible=lift>.01
  actors.forEach((actor,i)=>{
   const id=i+1, current=actions[i]
   let name='idle'
   if(!state.hp[id])name='out'
   else if(shot?.phase==='ready'&&shot.challenger===id&&age<.57)name='accuse'
   else if(shot?.loser===id)name={ready:'nervous',spin:'nervous',safe:'safe'}[shot.phase]||'idle'
   if(name!==current.name){current.name=name;current.since=t}
   const elapsed=t-current.since
   actor.userData.tick(t,!shot&&state.turn===id,name,elapsed,shot?.loser===id?lift:0)
  })
  if(rig.visible){
   const id=shot.loser
   glove.visible=id===0
   if(id){
    const actor=actors[id-1]
    if(rig.parent!==actor)actor.add(rig)
    rig.position.copy(actor.userData.grip.position)
    rig.scale.setScalar(.47)
    rig.rotation.set(0,id===3?.29:Math.PI-.29,.07+(1-lift)*.96,'YXZ')
   }else{
    if(rig.parent!==cam)cam.add(rig)
    const span=Math.tan(cam.fov*Math.PI/360), size=span*Math.min(cam.aspect,1.15)
    rig.scale.setScalar(.57*size)
    rig.position.set(.68*size,span*(-.39-1.15*(1-lift)+.006*Math.sin(13*t)),-1.18)
    rig.rotation.set(0,Math.PI+.84*lift,.18+.14*lift,'YXZ')
   }
   rig.userData.tick(t,shot.phase,age,shot.pulls)
  }
  if(state.last!==last){last=state.last;start=t}
  cards.forEach((m,i)=>{
   m.visible=!shot&&!!last&&i<last.cards.length
   if(!m.visible)return
   const f=Math.max(0,1-(t-start)*2.6)**3
   const from=last.player?actors[last.player-1].position:{x:0,z:2.6}
   const offset=i-(last.cards.length-1)/2
   m.position.set(offset*.45+from.x*f,.035+i*.009+f*.6,from.z*f-.48)
   m.rotation.z=-offset*.17+f
  })
  renderer.render(scene,cam)
 })
 return (game,info=null)=>{
  state=game
  const since=performance.now()/1000
  shot=info?{...info,since,first:shot?.first??since}:null
 }
}
