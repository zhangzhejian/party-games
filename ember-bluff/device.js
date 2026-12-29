import * as THREE from 'three'

// Local origin at the grip, shared by the third-person and camera rigs.
export function device(){
  const root=new THREE.Group(), gun=new THREE.Group(), drum=new THREE.Group()
  root.add(gun)
  gun.position.set(.955,-.367,0)
  gun.add(drum)
  drum.position.set(-.61,.58,0)
  const dark=0x23303c, bronze=0xb76531, brass=0xf5b856, wood=0x68302a, black=0x110e17
  const shapes={
    box:new THREE.BoxGeometry(),
    tube:new THREE.CylinderGeometry(1,1,1,28),
    ball:new THREE.SphereGeometry(1,20,12),
    ring:new THREE.TorusGeometry(1,.14,8,32)
  }
  const solid=new THREE.MeshStandardMaterial({metalness:.36,roughness:.34})
  const art=new Map(), matrix=new THREE.Object3D()
  function piece(parent,shape,color,x,y,z,w,h,d,angle=0){
    if(!art.has(parent))art.set(parent,{})
    const list=art.get(parent)[shape]??=[]
    matrix.position.set(x,y,z)
    matrix.rotation.z=angle
    matrix.scale.set(w,h,d)
    matrix.updateMatrix()
    list.push([matrix.matrix.clone(),new THREE.Color(color)])
  }
  const barrel=(c,x,y,r,w)=>piece(gun,'tube',c,x,y,0,r,w,r,Math.PI/2)
  piece(gun,'box',wood,-.955,.367,0,.203,.403,.165,-.41)
  piece(gun,'box',bronze,-.955,.367,0,.148,.32,.174,-.41)
  for(const y of [.29,.42])piece(gun,'ball',brass,-.955+(y-.367)*.43,y,.09,.025,.025,.01)
  piece(gun,'box',dark,-.722,.54,0,.53,.226,.168)
  piece(gun,'box',brass,-.65,.754,0,.526,.035,.165)
  piece(gun,'box',bronze,-.9,.692,0,.089,.135,.11,-.63)
  barrel(dark,-.1,.624,.096,.75)
  barrel(bronze,-.128,.51,.041,.571)
  for(const x of [-.378,-.325,.181,.24])barrel(brass,x,.624,.112,.035)
  barrel(black,.277,.624,.073,.01)
  piece(gun,'box',brass,.196,.746,0,.047,.079,.04)
  piece(gun,'ring',brass,-.788,.399,0,.119,.103,.087)
  const trigger=new THREE.Mesh(new THREE.BoxGeometry(.031,.115,.053).translate(0,-.053,0),new THREE.MeshStandardMaterial({color:brass}))
  trigger.position.set(-.77,.48,0)
  gun.add(trigger)
  piece(drum,'tube',bronze,0,0,0,.17,.352,.17,Math.PI/2)
  for(const x of [-.17,.17])piece(drum,'tube',brass,x,0,0,.185,.034,.185,Math.PI/2)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    piece(drum,'ball',dark,0,.163*Math.sin(a),.163*Math.cos(a),.127,.044,.044)
  }
  for(const [parent,batches] of art)for(const [shape,list] of Object.entries(batches)){
    const mesh=new THREE.InstancedMesh(shapes[shape],solid,list.length)
    list.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)})
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
  }

  root.userData.tick=(t,phase,elapsed,pulls=0)=>{
    const hit=phase==='hit',done=hit||phase==='safe'
    const u=done?1:phase==='spin'?Math.min(1,elapsed/.65):0
    const kick=hit?Math.exp(-elapsed*9):0
    drum.rotation.x=(pulls+u*u*(3-2*u))*Math.PI/3
    trigger.rotation.z=-.68*(done?Math.exp(-elapsed*8):u*u)
    gun.position.x=.955-.075*kick
    gun.rotation.z=.06*kick
  }
  return root
}

export function playerHand(){
  const hand=new THREE.Group()
  const sphere=new THREE.SphereGeometry(1,24,16)
  function pad(color,x,y,z,w,h,d,angle=0){
    const mesh=new THREE.Mesh(sphere,new THREE.MeshStandardMaterial({color,roughness:.65}))
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    mesh.rotation.z=angle
    hand.add(mesh)
  }
  const leather=0x63342b
  pad(0x21404a,-.568,-1.05,0,.25,1.055,.23,-.49)
  pad(0xb48542,-.143,-.252,0,.221,.072,.2,-.49)
  pad(leather,-.048,-.071,-.05,.206,.213,.146,-.38)
  for(let i=0;i<3;i++)pad(0x86462e,.057-i*.033,.006-i*.073,.083,.127,.05,.092,.04)
  pad(leather,.134,.09,.068,.119,.045,.071,.05)
  pad(0x9c573a,-.043,.04,.117,.144,.064,.066,.32)
  return hand
}
