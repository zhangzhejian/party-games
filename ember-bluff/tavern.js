import * as THREE from 'three'

const tau = Math.PI * 2
function texture(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d'), size)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function tabletop(ctx, n, random) {
  const r = n / 2
  ctx.translate(r, r)
  const disc = (rad, color) => {
    ctx.beginPath()
    ctx.arc(0,0,rad,0,tau)
    ctx.fillStyle = color
    ctx.fill()
  }
  const ring = (rad, width, color) => {
    ctx.beginPath()
    ctx.arc(0,0,rad,0,tau)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  disc(r, '#653324')
  for(let i=0; i<1200; i++) {
    ctx.beginPath()
    ctx.ellipse(0,0,r*(.8+random()*.5),r*(.8+random()*.5),0,0,tau)
    ctx.strokeStyle = random()>.6 ? '#e48c442e' : '#1b0b0b42'
    ctx.stroke()
  }
  const velvet = ctx.createRadialGradient(0,20,40,0,0,910)
  velvet.addColorStop(0,'#247069')
  velvet.addColorStop(.8,'#125454')
  velvet.addColorStop(1,'#092e34')
  disc(913,velvet)
  const grain = ctx.getImageData(0,0,n,n)
  for(let j=0; j<grain.data.length; j+=4) {
    const a=(random()-.5)*25
    for(let k=0; k<3; k++) grain.data[j+k]+=a
  }
  ctx.putImageData(grain,0,0)
  const gold='#d9ac61', ink='#bcaa6899'
  for(const [rad,w] of [[1014,5],[997,2],[935,3],[910,12],[887,3],[822,3],[810,1]]) ring(rad,w,gold)
  ctx.setLineDash([8,6])
  ring(799,2,ink)
  ctx.setLineDash([])
  ring(550,2,'#e7ca8c44')
  ring(539,1,'#e7ca8c44')
  for(let i=0;i<96;i++) {
    ctx.rotate(tau/96)
    ctx.strokeStyle=gold
    ctx.lineWidth=2
    ctx.beginPath()
    ctx.moveTo(-28,852)
    ctx.lineTo(0,832)
    ctx.lineTo(28,852)
    ctx.lineTo(0,873)
    ctx.closePath()
    ctx.stroke()
    ctx.fillStyle=gold
    ctx.fillRect(-4,848,8,8)
    if(i%4===0){
      ctx.fillStyle='#2c1814'
      ctx.fillRect(-2,917,4,105)
      ctx.save()
      ctx.translate(0,964)
      disc(12,'#321714')
      disc(9,gold)
      disc(5,'#aa6b31')
      ctx.restore()
    }
    if(i%12===0){
      ctx.strokeStyle=ink
      ctx.beginPath()
      ctx.moveTo(-110,787)
      ctx.bezierCurveTo(-20,760,-55,707,-15,748)
      ctx.lineTo(0,675)
      ctx.lineTo(15,748)
      ctx.bezierCurveTo(55,707,20,760,110,787)
      ctx.stroke()
      ctx.fillStyle=ink
      ctx.fillRect(-5,765,10,10)
    }
  }
}

// Moonlit rooftops behind the brass window mullions.
function skyline(ctx,n,random,moon) {
  const sky=ctx.createLinearGradient(0,0,0,n)
  sky.addColorStop(0,'#122047')
  sky.addColorStop(.5,'#4c8eb9')
  sky.addColorStop(1,'#1f3e59')
  ctx.fillStyle=sky
  ctx.fillRect(0,0,n,n)
  ctx.fillStyle='#dceaff'
  for(let i=0;i<130;i++) ctx.fillRect(random()*n,random()*n,2,2)
  ctx.shadowColor='#80ecff'
  ctx.shadowBlur=36
  ctx.beginPath()
  if(moon) ctx.arc(170,148,43,0,tau)
  ctx.fill()
  ctx.shadowBlur=0
  for(let layer=0;layer<2;layer++) {
    for(let x=0;x<n;x+=34) {
      const y=200+random()*100+layer*110
      ctx.fillStyle=layer===0?'#244266':'#18283e'
      ctx.fillRect(x,y,34,n)
      ctx.beginPath()
      ctx.moveTo(x-3,y)
      ctx.lineTo(x+17,y-random()*110)
      ctx.lineTo(x+37,y)
      ctx.fill()
      ctx.fillStyle='#ffd795'
      for(let j=0;j<6;j++) if(random()>.55) ctx.fillRect(x+9,y+j*20+5,5,9)
    }
  }
}

export function tavern(scene) {
  let seed=3749
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  scene.background=new THREE.Color(0x191428)
  scene.fog=new THREE.Fog(0x120e20,6.65,14.5)
  const basic = color=>new THREE.MeshBasicMaterial({color})
  const paint = (color,metalness=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.58})
  const wood=paint(0x703a26), dark=paint(0x381f1e), gold=paint(0xd89545,.44)
  const black=paint(0x231a20), copper=paint(0x9d5224,.3), glow=basic(0xffcd69)
  const batches=new Map()
  const dummy=new THREE.Object3D()
  function put(shape,mat,x,y,z,w,h,d,rz=0,rx=0) {
    if(!batches.has(shape)) batches.set(shape,new Map())
    const byMat=batches.get(shape)
    if(!byMat.has(mat)) byMat.set(mat,[])
    dummy.position.set(x,y,z)
    dummy.scale.set(w,h,d)
    dummy.rotation.set(rx,0,rz)
    dummy.updateMatrix()
    byMat.get(mat).push(dummy.matrix.clone())
  }
  const cube=new THREE.BoxGeometry(), cylinder=new THREE.CylinderGeometry(1,1,1,20)
  const sphere=new THREE.SphereGeometry(1,14,10), torus=new THREE.TorusGeometry(1,.065,8,48)
  const box=(...args)=>put(cube,...args)
  const drum=(m,x,y,z,r,h)=>put(cylinder,m,x,y,z,r,h,r)
  const loop=(m,x,y,z,r,rx=0)=>put(torus,m,x,y,z,r,r,r,0,rx)
  const table=new THREE.Mesh(new THREE.CircleGeometry(2.55,128),new THREE.MeshStandardMaterial({
    map:texture(2048,(ctx,n)=>tabletop(ctx,n,random)),roughness:.91
  }))
  table.rotation.x=-Math.PI/2
  table.receiveShadow=true
  scene.add(table)
  put(new THREE.CylinderGeometry(1,1,1,128),wood,0,-.138,0,2.55,.27,2.55)
  put(new THREE.TorusGeometry(2.51,.042,8,128),gold,0,-.018,0,1,1,1,0,Math.PI/2)
  drum(dark,0,-.72,0,.6,1.2)
  const boards = [paint(0x341f21),paint(0x311a18),paint(0x2a181c)]
  for(let i=-20;i<=20;i++) {
    box(boards[Math.floor(random()*3)],i*.44,-1.23,0,.428,.2,18)
  }
  const velvet=paint(0x631d2c)
  for(const side of [-1,1]){
    const back=side*3.05
    for(let j=-3;j<=3;j++){
      put(sphere,velvet,back+j*.21,-.36,-2.16,.15,1.02-Math.abs(j)*.05,.14)
      put(sphere,gold,back+j*.21,.29-Math.abs(j)*.05,-2.04,.03,.03,.03)
    }
    for(const dx of [-.82,.82]){
      drum(wood,back+dx,-.25,-2.16,.095,1.53)
      put(sphere,copper,back+dx,.54,-2.16,.11,.14,.11)
    }
    box(dark,side*5.4,-.6,-3.2,3.1,1.12,1.6)
    box(wood,side*5.4,0,-3.2,3.18,.16,1.72)
    box(gold,side*5.4,.04,-2.33,3.18,.02,.02)
  }
  box(black,0,1,-6.55,18,6,.1)
  for(let i=-18;i<=18;i++) box(i%3===0?wood:dark,i*.43,1,-6.46,.407,6,.12)

  const bottles=[paint(0x1e7053),paint(0x872c2c),paint(0x225778),paint(0xa64f17)]
  const label=paint(0xdba55e)
  for(const sign of [-1,1]) {
    const sky=new THREE.MeshBasicMaterial({map:texture(512,(ctx,n)=>skyline(ctx,n,random,sign<0))})
    const x=3.2*sign
    box(sky,x,1.22,-6.28,2.05,3.08,.04)
    for(let j=-2;j<=2;j++) box(black,x+j*.51,1.22,-6.18,.048,3.2,.07)
    for(let j=0;j<4;j++) box(black,x,.12+j*.75,-6.18,2.12,.048,.08)
    for(const dx of [-1.09,1.09]) {
      box(wood,x+dx,1.12,-6.12,.18,4,.26)
      box(copper,x+dx,1.12,-5.97,.05,4,.05)
    }
    box(wood,x,-.12,-6.05,2.37,.22,.46)
    loop(copper,x,1.58,-6.04,.84)
    loop(gold,x,1.58,-6.01,.76)
    for(let i=0;i<8;i++) box(black,x,1.58,-6.09,1.63,.017,.04,i*tau/16)
    for(const cx of [1.07*sign,5.72*sign]) {
      for(let i=0;i<4;i++) {
        const y=-.58+i*.84
        box(wood,cx,y,-6,2.06,.13,.68)
        box(copper,cx,y+.025,-5.65,2.06,.03,.04)
        for(let j=-3;j<=3;j++) {
          if(random()<.17)continue
          const m=bottles[Math.floor(random()*4)], bx=cx+j*.266
          const h=.22+random()*.27, by=y+.07
          drum(m,bx,by+h/2,-5.96,.105,h)
          put(sphere,m,bx,by+h,-5.96,.105,.084,.105)
          drum(m,bx,by+h+.09,-5.96,.044,.16)
          drum(copper,bx,by+h+.18,-5.96,.054,.05)
          if(random()>.35) drum(label,bx,by+h*.5,-5.96,.107,.115)
        }
      }
    }
    for(const bx of [2,4.55,6.92]) {
      drum(copper,bx*sign,1,-5.69,.066,5)
      for(let k=-1;k<4;k++) drum(gold,bx*sign,k,-5.69,.092,.083)
    }
  }
  const halo=texture(128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#fff2c7')
    g.addColorStop(.22,'#fd9e47a0')
    g.addColorStop(1,'#f7520800')
    ctx.fillStyle=g
    ctx.fillRect(0,0,128,128)
  })
  const lanterns=[]
  function lightAt(x,y,z,intensity,range) {
    const lamp=new THREE.PointLight(0xff973e,intensity,range)
    lamp.position.set(x,y,z)
    scene.add(lamp)
    return lamp
  }
  for(const sign of [-1,1]) {
    for(const [offset,y,z,s] of [[1.62,1.61,-4.05,1],[4.19,1.24,-3.18,1.22],[1.49,.26,-1.13,.53]]) {
      const x=sign*offset
      if(s>.6) drum(black,x,y+1.3,z,.024,2.1)
      loop(gold,x,y+.355*s,z,.095*s)
      drum(glow,x,y,z,.174*s,.43*s)
      for(const dir of [-1,1]) {
        drum(gold,x,y+dir*.22*s,z,.216*s,.058*s)
        drum(copper,x,y+dir*.29*s,z,.148*s,.08*s)
        for(const dz of [-1,1])drum(black,x+dir*.13*s,y,z+dz*.13*s,.016*s,.44*s)
      }
      if(s<.6) drum(copper,x,.046,z,.164,.09)
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:halo,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}))
      sprite.position.set(x,y,z+s*.21)
      sprite.scale.setScalar(1.65*s)
      scene.add(sprite)
      const strength=s<.6?.53:3.2
      lanterns.push([sprite,lightAt(x,y,z+.03,strength,s*4),strength])
    }
    // Tankards, foam and scattered brass stakes.
    const mx=2.02*sign
    drum(wood,mx,.182,.46,.155,.36)
    for(const y of [.045,.294,.355])drum(gold,mx,y,.46,.16,.029)
    loop(copper,mx+sign*.155,.185,.46,.115)
    for(let i=0;i<18;i++) {
      const angle=random()*tau, r=.103*random()
      put(sphere,label,mx+Math.cos(angle)*r,.364,.46+Math.sin(angle)*r,.053,.03,.053)
    }
    for(let i=0;i<4;i++) {
      const x=(1.63+(i%2)*.188)*sign,z=.053+Math.floor(i/2)*.185+.02*random()
      for(let j=0;j<=i;j++)drum(j%2===0?gold:copper,x,j*.022+.013,z,.084,.021)
    }
  }
  for(const [shape,materials] of batches) for(const [mat,list] of materials) {
    const batch=new THREE.InstancedMesh(shape,mat,list.length)
    list.forEach((matrix,i)=>batch.setMatrixAt(i,matrix))
    batch.castShadow=!mat.isMeshBasicMaterial
    batch.receiveShadow=true
    scene.add(batch)
  }
  scene.add(new THREE.HemisphereLight(0xffeadb,0x976777,1.01))
  const key=new THREE.DirectionalLight(0xffd6ab,1.93)
  key.position.set(-2.1,5,3)
  key.castShadow=true
  Object.assign(key.shadow.camera,{left:-4,right:4,bottom:-4,top:4,near:.1,far:14})
  key.shadow.mapSize.set(1536,1536)
  key.shadow.normalBias=.014
  key.shadow.bias=-.0003
  scene.add(key)
  const rim=new THREE.DirectionalLight(0x79b5ff,1.67)
  rim.position.set(2,2,-4)
  scene.add(rim)
  const motes=new THREE.BufferGeometry()
  const coords=[]
  for(let i=0;i<124;i++)coords.push(random()*10-5,random()*3-.3,random()*4-5.5)
  motes.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
  const sparks=new THREE.Points(motes,new THREE.PointsMaterial({color:0xffd784,size:.024,transparent:true,opacity:.63,depthWrite:false,map:halo}))
  scene.add(sparks)
  return function tick(t) {
    sparks.position.y=.15*Math.sin(t*.42)
    sparks.position.x=.31*Math.cos(t*.27)
    lanterns.forEach(([sprite,lamp,strength],i)=>{
      const pulse=Math.sin(t*5+i)+.45*Math.sin(t*13+i*3)
      sprite.material.opacity=.51+pulse*.046
      lamp.intensity=strength*(1+pulse*.052)
    })
  }
}
