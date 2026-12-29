import * as T from 'three'
import {tiles,colors} from './island.js'

const pi=Math.PI, tau=2*pi
const cube=new T.BoxGeometry(), ball=new T.IcosahedronGeometry(1,0), soft=new T.DodecahedronGeometry(1,0)
const shapes=new Map()
function tube(n,ratio=1){
  const key=n+':'+ratio
  if(!shapes.has(key))shapes.set(key,new T.CylinderGeometry(ratio,1,1,n))
  return shapes.get(key)
}
const matte=new T.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true})
const windowMat=new T.MeshBasicMaterial({color:0x254459})
// Batch each plot into one solid mesh plus its lit windows.
function model(){
  const group=new T.Group(), batches=[[],[]]
  function part(g,c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const transform=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(w,h,d))
    batches[+(c==='lit')].push([g,new T.Color(c==='lit'?'white':c),transform])
  }
  const box=(...a)=>part(cube,...a)
  const cyl=(c,x,y,z,r,h,n=12,k=1)=>part(tube(n,k),c,x,y,z,r,h,r)
  function finish(){
    batches.forEach((list,i)=>{
      if(!list.length)return
      const p=[],rgb=[],v=new T.Vector3()
      for(const [g,c,m] of list){
        const pos=g.attributes.position
        for(let j=0;j<(g.index?.count??pos.count);j++){
          v.fromBufferAttribute(pos,g.index?g.index.getX(j):j).applyMatrix4(m)
          p.push(v.x,v.y,v.z);rgb.push(c.r,c.g,c.b)
        }
      }
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
      geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
      geo.computeVertexNormals()
      const mesh=new T.Mesh(geo,i?windowMat:matte)
      mesh.castShadow=!i;mesh.receiveShadow=!i
      group.add(mesh)
    })
    return group
  }
  return {group,part,box,cyl,finish}
}
function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
const cream='#fff3d5',wood='#965237', white='#fffbed',slate='#314a5a'
function plot(t,b){
  const m=model(),{box,cyl,part}=m,roll=random(2241+t.id*7951)
  const k=b?.k||t.kind, paint=colors[b?.color??0]
  function pine(x,z,s){
    cyl(wood,x,.19*s,z,.05*s,.36*s,6)
    const green=['#258569','#22745f','#44985d','#65ae58'][Math.floor(roll()*4)]
    cyl(green,x,.39*s,z,.27*s,.54*s,8,.05)
    cyl(green,x,.61*s,z,.218*s,.50*s,8,0)
    cyl('#6db655',x,.77*s,z,.14*s,.32*s,8,0)
  }
  function oak(x,z,s){
    cyl(wood,x,.15*s,z,.042*s,.35*s,7)
    part(soft,roll()>.4?'#86bd42':'#71af38',x,.35*s,z,.23*s,.245*s,.23*s)
    part(ball,'#a3cf49',x-.09*s,.49*s,z,.14*s,.14*s,.15*s)
  }
  function fence(x,z){
    for(let i=-1;i<=1;i++)box(cream,x+.21*i,.08,z,.035,.16,.036)
    box(cream,x,.095,z,.46,.04,.025)
  }
  if(k==='house'){
    const h=b.h*.34+.1
    box('#c5a181',0,.04,0,.74,.09,.64)
    box([cream,'#f6d499','#ffeedb'][t.id%3],0,h/2+.07,0,.68,h,.58)
    for(let j=0;j<b.h;j++){
      const y=.28+j*.34
      for(const side of [-1,1]){
        box('lit',side*.205,y,.293,.104,.145,.018)
        box(white,side*.205,y,.304,.014,.145,.013)
        box(paint,side*.205,y-.079,.302,.15,.028,.05)
        box('lit',side*.342,y,.088,.015,.133,.105)
        box('lit',side*.342,y,-.108,.015,.133,.105)
      }
      if(j)box(white,0,y-.17,0,.708,.036,.607)
    }
    box(wood,0,.2,.3,.145,.255,.043)
    box(cream,0,.065,.345,.19,.06,.11)
    box(cream,0,h+.11,0,.459,.459,.578,0,0,pi/4)
    for(const s of [-1,1])box(paint,s*.19,h+.245,0,.538,.066,.714,0,0,-s*.74)
    box(paint,0,h+.428,0,.08,.055,.72)
    box(cream,.196,h+.34,-.17,.095,.28,.11)
    box('#a54b35',.196,h+.48,-.17,.125,.05,.145)
    oak(-.36,.23,.58)
  }else if(k==='tower'){
    cyl('#b2987e',0,.08,0,.437,.16,10,.92)
    for(let i=0;i<5;i++)cyl(i%2?paint:white,0,.27+.23*i,0,.32-i*.024,.234,12,.93)
    cyl(slate,0,1.33,0,.322,.09)
    cyl('#ffbf3a',0,1.5,0,.19,.29)
    for(let i=0;i<8;i++){
      const x=Math.sin(i*pi/4),z=Math.cos(i*pi/4)
      cyl(slate,x*.196,1.51,z*.196,.018,.295,6)
      cyl(slate,x*.29,1.40,z*.29,.014,.15,6)
    }
    cyl(paint,0,1.75,0,.295,.228,12,.035);cyl(slate,0,1.91,0,.025,.13)
    for(let i=0;i<3;i++)box('lit',0,.36+.4*i,.312-.042*i,.071,.135,.032)
    box(wood,0,.264,.319,.13,.20,.033)
  }else if(k==='mill'){
    cyl(cream,0,.46,0,.34,.92,12,.68)
    cyl(paint,0,1.05,0,.349,.34,12,.04)
    box(wood,0,.13,.327,.15,.26,.04);box('lit',0,.47,.3,.097,.132,.052)
    const rotor=model()
    for(let i=0;i<4;i++){
      const a=i*pi/2,x=Math.cos(a),y=Math.sin(a)
      rotor.box(wood,x*.36,y*.36,0,.74,.045,.04,0,0,a)
      rotor.box(white,x*.46-y*.07,y*.46+x*.07,.002,.51,.123,.02,0,0,a)
      for(let j=0;j<4;j++){
        const u=.24+j*.139
        rotor.box('#d7a364',x*u-y*.07,y*u+x*.07,.015,.015,.125,.02,0,0,a)
      }
    }
    rotor.part(soft,wood,0,0,.045,.1,.1,.09)
    const hub=rotor.finish();hub.position.set(0,.91,.38);hub.userData.spin=true
    m.group.add(hub)
  }else if(k==='path'){
    cyl('#edcb94',0,.015,0,.564,.033,6)
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)box(i===0&&j===0?paint:'#fae0a7',i*.267,.04,j*.245,.24,.035,.219)
  }else if(k==='p'){
    for(let i=0;i<3;i++){
      const h=i===0?1.26+roll()*.6:.5+roll()*.43,x=[0,-.28,.26][i],z=[-.08,.18,.19][i],w=i?.299:.54
      cyl(['#7b8794','#a5a397','#91939d'][i],x,h/2,z,w,h,6,.06)
      if(!i)cyl('#fff8e8',x,h*.855,z,w*.344,h*.3,6,.15)
    }
  }else if(k==='t'||k==='tree'){
    pine(-.14,-.13,1.23+roll()*.33);pine(.214,.02,.85+roll()*.29);pine(-.142,.258,.78)
  }else if(k==='f'){
    oak(-.21,-.08,1.1+roll()*.4);oak(.19,.13,1+roll()*.33);oak(-.13,.25,.64)
  }else if(k==='g'){
    for(let i=-3;i<=3;i++){
      const w=.84-Math.abs(i)*.08
      box('#d69a35',0,.059,i*.112,w,.113,.10)
      for(let j=-3;j<=3;j++)box(roll()>.45?'#ffda50':'#fabc27',j*w/7,.13,i*.112,w/7.3,.12+roll()*.13,.092)
    }
    if(t.id%3===0)fence(0,.435)
  }else{
    for(let i=0;i<10;i++){
      const a=i*2.4,d=roll()*.445
      part(ball,i%3?'#f9f3ba':'#ffaa3d',Math.cos(a)*d,.037,Math.sin(a)*d,.035,.049,.035)
    }
    if(t.id%4===0)fence(0,-.34)
  }
  const g=m.finish()
  g.position.set(t.x,t.y,t.z)
  if(k==='house')g.rotation.y=[-.12,.12,.55,-.52][t.id%4]
  g.userData.tile=t.id
  return g
}
function land(){
  const m=model(),roll=random(787)
  for(const t of tiles){
    const {x,z,y}=t
    m.cyl('#d6a06a',x,y*.5-.08,z,.581,y+.1,6)
    m.cyl('#ffe1a2',x,y-.125,z,.585,.166,6)
    m.cyl(['#9dcd59','#afcf56','#93c953','#aed75a'][Math.floor(roll()*4)],x,y-.057,z,.582,.115,6,.966)
    if(!t.coast)continue
    for(let i=0;i<6;i++){
      const a=i*pi/3
      const dx=Math.cos(a),dz=Math.sin(a)
      if(t.near.some(id=>Math.hypot(tiles[id].x-x-dx,tiles[id].z-z-dz)<.1))continue
      m.cyl('#ffe1a1',x+dx*.48,.012,z+dz*.48,.435,.15,8,.81)
      if(roll()>.48)m.part(soft,'#a99581',x+dx*.7,.089,z+dz*.7,.18,.155,.148)
    }
  }
  return m.finish()
}
function yacht(sail){
  const m=model()
  m.cyl(wood,0,.32,0,.019,.93,8)
  for(let i=-2;i<=2;i++)m.box(i%2?'#f6d2a3':cream,i*.16,.095,0,.16,.18,.33-.038*Math.abs(i))
  m.box(wood,0,.188,0,.7,.035,.335)
  for(const s of [-1,1]){
    const g=new T.BufferGeometry()
    const a=[.021*s,.295,0,.34*s,.295,0,.021*s,s<0?.897:.751,0]
    g.setAttribute('position',new T.Float32BufferAttribute([...a,...a.slice(6),...a.slice(3,6),...a.slice(0,3)],3))
    m.part(g,s<0?white:sail,0,0,0,1,1,1)
  }
  return m.finish()
}
// One seamless walnut texture shared by the lobby and the play surface.
// Long grain follows warped growth rings. Offset each board independently.
function walnut(){
  const surface=document.createElement('canvas')
  const w=1280,h=896
  surface.width=w;surface.height=h
  const ctx=surface.getContext('2d'),im=ctx.createImageData(w,h)
  const roll=random(74537),lattice=Float32Array.from({length:65536},()=>roll()-.5)
  const mix=(a,b,t)=>a+(b-a)*t*t*(3-2*t)
  function noise(x,y,period){
    const i=Math.floor(x),j=Math.floor(y)
    const a=(i&(period-1))+((j&255)<<8),b=((i+1)&(period-1))+((j&255)<<8)
    return mix(mix(lattice[a],lattice[b],x-i),mix(lattice[(a+256)&65535],lattice[(b+256)&65535],x-i),y-j)
  }
  for(let y=0;y<h;y++){
    const seam=y%128,plank=y>>7,v=y+plank*271
    const tint=[-2,5,-5,4,0,-7,2][plank]
    for(let x=0;x<w;x++){
      const u=x/w
      const bend=v+noise(u*4,v*.009,4)*39+noise(u*8,v*.034,8)*5
      const ring=bend*.51+noise(u*4,bend*.026,4)*6
      const pore=noise(u*16,bend*1.2,16)*19+noise(u*64,bend*1.8,64)*12
      const grain=8*Math.sin(ring)-15*Math.pow(.5+.5*Math.cos(ring*2),7)
      const light=tint+noise(u*8,bend*.1,8)*25+noise(u*4,bend*.02,4)*34+grain+pore+(roll()-.5)*12
      const seamLight=seam===0?-52:seam===1?22:seam===127?-26:seam===126?-8:0
      const k=light+seamLight,j=(y*w+x)*4
      im.data[j]=133+k;im.data[j+1]=76+.76*k;im.data[j+2]=42+.49*k;im.data[j+3]=255
    }
  }
  ctx.putImageData(im,0,0)
  return surface
}

function ocean(scene){
  const size=7.65
  const m=model()
  // Turned wooden base, brass inlay, lacquered teal inner lip.
  m.cyl('#432218',0,-.57,0,7.91,.22,160,1.012)
  m.cyl('#885033',0,-.355,0,8,.24,160)
  m.cyl('#efb85b',0,-.248,0,8.005,.049,160)
  m.cyl('#522b1c',0,-.13,0,8,.19,160,.995)
  m.cyl('#d6974e',0,-.022,0,7.965,.08,160,.995)
  m.cyl('#204949',0,.008,0,7.895,.063,160)
  m.cyl('#eabe73',0,.011,0,7.717,.07,160)
  m.cyl('#144b52',0,.009,0,7.683,.063,160)
  for(let i=0;i<96;i++){
    const a=i*tau/96
    m.box('#fbe3a9',7.79*Math.sin(a),.044,7.79*Math.cos(a),i%12?.018:.066,.012,i%4?.056:.144,0,a)
  }
  const base=m.finish()
  base.position.y=-.05
  scene.add(base)
  const sea=new T.Mesh(new T.CircleGeometry(size-.025,160),new T.ShaderMaterial({
    uniforms:{time:{value:0},dim:{value:1}},
    vertexShader:`varying vec2 v;
      void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v; uniform float time,dim;
    vec2 hash(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*4375.5453);}
    void main(){
      vec2 w=v*2.3+.18*vec2(sin(v.y*3.+time),sin(v.x*2.-time));
      vec2 a=floor(w),f=fract(w);
      float d=2.,e=2.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 b=vec2(float(i),float(j));
        vec2 q=b+.5+.38*sin(6.283*hash(a+b)+time*.64)-f;
        float h=dot(q,q);e=min(e,max(d,h));d=min(d,h);
      }
      float shallow=1.-smoothstep(3.,7.5,length(v*vec2(.92,1.15))+.21*sin(v.x*2.5));
      vec3 c=mix(vec3(.044,.35,.42),vec3(.21,.78,.74),shallow);
      float glint=smoothstep(.78,1.,sin(v.x*3.+time)*cos(v.y*3.6+time));
      c+=vec3(.5,.32,.26)*((.12+glint*.38)*(1.-smoothstep(0.,.105,e-d))+.12*d);
      c+=.04*sin(v.y*3.+v.x+time*.7);
      c=mix(c,vec3(.3,.69,.68),smoothstep(7.51,7.63,length(v)));
      gl_FragColor=vec4(c*vec3(dim,dim,.22+.78*dim),1.);
    }`
  }))
  sea.rotation.x=-pi/2;sea.position.y=.003;scene.add(sea)
  return {...sea.material.uniforms,fitTable(){
    // Keep the brass rim and the water concentric, leaving a narrow channel.
    for(const mesh of [base,sea])mesh.scale.multiplyScalar(.8)
  }}
}
export function createScene(canvas,place){
  let timber
  function setWood(){
    timber=walnut()
    document.body.style.setProperty('--timber','url('+timber.toDataURL('image/webp',.91)+')')
  }
  if(document.body.matches('.arena,.table'))setWood()
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene()
  let camera=new T.OrthographicCamera(-10,10,8,-8,.1,100)
  const sky=new T.HemisphereLight(0xfffaff,0xffd3b8,1.86)
  const sun=new T.DirectionalLight(0xfff5df,2.24)
  sun.position.set(-6,11,5);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-9,right:9,bottom:-9,top:9,near:.1,far:34})
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00032;sun.shadow.normalBias=.023
  const terrain=land()
  scene.add(sun,sky,terrain)
  const sea=ocean(scene)
  const boats=[]
  for(const [x,z,angle,color] of [[-5.35,3.27,.36,colors[0]],[5.95,1.98,-.58,colors[3]],[-.25,5.41,-.65,colors[1]],[-4.98,-3.56,.4,colors[2]],[4.96,-3.92,-.56,colors[0]]]){
    const g=yacht(color);g.position.set(x,0,z);g.rotation.y=angle
    boats.push(g);scene.add(g)
  }
  const foam=model(),roll=random(375)
  for(let i=0;i<205;i++){
    const a=roll()*tau,d=4.6+roll()*2.7,x=Math.sin(a)*d,z=Math.cos(a)*d
    foam.part(soft,'#b6f9ea',x,.017,z,.05+roll()*.138,.009,.018)
  }
  const wake=foam.finish()
  scene.add(wake)
  const gulls=Array.from({length:7},(_,i)=>{
    const m=model()
    for(const s of [-1,1]){
      m.box(white,.086*s,0,0,.199,.026,.067,0,0,s*.49)
      m.box(white,.236*s,.013,0,.14,.022,.048,0,0,-s*.5)
    }
    const g=m.finish();scene.add(g);return g
  })
  const models=[],keys=[],pops=new Map()
  const hits=tiles.map(t=>{
    const mesh=new T.Mesh(tube(6),matte)
    mesh.scale.set(.579,t.y,.579);mesh.position.set(t.x,t.y/2,t.z)
    mesh.userData.tile=t.id;mesh.updateMatrixWorld()
    return mesh
  })
  const markers=tiles.map(t=>{
    const dot=new T.Mesh(new T.CircleGeometry(.121,24),new T.MeshBasicMaterial({depthTest:false,transparent:true,color:'#fff8c9'}))
    const ring=new T.Mesh(new T.RingGeometry(.109,.145,24),new T.MeshBasicMaterial({depthTest:false,transparent:true,color:'#6b451c'}))
    dot.renderOrder=3;ring.renderOrder=4
    dot.add(ring);dot.position.set(t.x,t.y+.17,t.z);dot.visible=false
    scene.add(dot);return dot
  })
  function mark(ids){markers.forEach((m,i)=>m.visible=ids.includes(i))}
  const halo=new T.Mesh(new T.RingGeometry(.41,.55,6,1,pi/6),new T.MeshBasicMaterial({color:0xfffbd1,depthTest:false,transparent:true,opacity:.92,side:T.DoubleSide}))
  halo.rotation.x=-pi/2;halo.visible=false;halo.renderOrder=5;scene.add(halo)
  let yaw=.265,pitch=.606,zoom=1,dirty=true,night=false
  let playWidth=Infinity,handTop=Infinity,gathering
  const playPitch=.88
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h,false)
    // On square screens, the two side trays can extend over the coast.
    playWidth=Infinity
    const roster=document.getElementById('roster'),tray=document.querySelector('.diceRack')
    handTop=document.querySelector('#commands .wallet')?.getBoundingClientRect().top??Infinity
    if(roster&&tray&&!matchMedia('(max-width:850px) and (orientation:portrait)').matches){
      const center=canvas.getBoundingClientRect().left+w/2
      const space=Math.min(center-roster.getBoundingClientRect().right,tray.getBoundingClientRect().left-center)
      if(space>100)playWidth=space*2-42
    }
    gathering?.arrange(w<=850&&w<=h)
    frameBoard(w,h)
  }
  function frameBoard(w,h){
    // Frame the playable coastline. The lobby model has a separate footprint.
    let scale=canvas.classList.contains('showcase')?Math.min(w/16.7,h/11.6):Math.min(w/(w<640?16.05:18.9),h/13.45)
    if(tabletop&&!gathering?.room.visible){
      const aspect=w<850&&w<h*1.4?11.28:13.35
      const edge=Math.min(5.72,5.03*Math.abs(Math.cos(yaw))+4.65*Math.abs(Math.sin(yaw)))
      scale=Math.min(w/aspect,h/11.46,Math.min(w-32,playWidth)/(2*edge))
    }
    let center=tabletop?1.012:.96
    const portrait=w<=850&&w<=h
    if(gathering?.room.visible){
      const roomScale=Math.min(w/29,h/27)
      // Fit the island between the side trays. Reserve space below the near
      // port for the hand, then recenter the room as the player pulls back.
      const compact=h<=630&&!portrait
      const boardScale=portrait?Math.min(w/12.35,(h-(h<700?310:348))/11.2)
        :Math.min(w/17.9,h/(compact?14.45:13.75),playWidth/11.4)
      scale=Math.max(roomScale,boardScale)
      zoom=Math.max(roomScale/scale,zoom)
      const fitCenter=portrait
        ? Math.min(.525,(handTop-5*scale-(scale<45?23:31))/h)
        : Math.min(.5,(compact ? .774 : .82)-5.5*scale/h)
      center=1+(2*fitCenter-1)*T.MathUtils.smoothstep(zoom,.52,1)
    }
    if(camera.isPerspectiveCamera){
      // Pull the eye back and up with a wider framing so the near chair comes into view.
      const back=Math.max(0,1-zoom)
      const distance=(portrait?22:18.5)/(1-back)
      const elevation=Math.min(1.42,pitch+back*.05+(portrait ? .025 : 0))
      const radius=distance*Math.cos(elevation)
      camera.position.set(Math.sin(yaw)*radius,Math.sin(elevation)*distance,Math.cos(yaw)*radius)
      camera.lookAt(0,0,0)
      camera.updateMatrixWorld()
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(h/(2*scale*zoom*distance)))
      camera.setViewOffset(w,h,0,h*(1-center)/2,w,h)
    }else{
      const cx=w/(scale*zoom)/2,cy=h/(scale*zoom)/2
      Object.assign(camera,{left:-cx,right:cx,top:cy*center,bottom:cy*(center-2)})
      camera.updateProjectionMatrix()
    }
    if(gathering?.room.visible)gathering.project(camera,w,h)
    tabletop?.project()
  }
  function view(){
    if(!camera.isPerspectiveCamera){
      camera.position.set(Math.sin(yaw)*Math.cos(pitch)*24,Math.sin(pitch)*24,Math.cos(yaw)*Math.cos(pitch)*24)
      camera.lookAt(0,0,0);camera.updateMatrixWorld();markers.forEach(m=>m.quaternion.copy(camera.quaternion))
    }
    if(tabletop)frameBoard(canvas.clientWidth,canvas.clientHeight)
  }
  function setBoard(board){
    for(const t of tiles){
      const key=JSON.stringify(board[t.id])??'land',i=t.id
      if(keys[i]===key)continue
      const old=models[i]
      if(old){
        scene.remove(old);old.traverse(o=>o.geometry?.dispose());pops.delete(old)
      }
      const g=plot(t,board[i])
      models[i]=g;keys[i]=key;scene.add(g)
      if(old&&board[i])pops.set(g,performance.now())
    }
    dirty=true
  }
  function light(mode){
    night=mode===2
    sky.color.set([0xfffaff,0xffc69b,0x829efa][mode]);sky.groundColor.set(night?0x473a87:0xffd3b8)
    sun.color.set([0xfff5df,0xffb04d,0xa2c7ff][mode]);sun.intensity=[2.24,2.65,1.05][mode]
    sun.position.set(-6,[11,4,8][mode],5)
    windowMat.color.set(night?0xffdd75:0x274151);sea.dim.value=[1,.88,.44][mode];dirty=true
  }
  let tabletop
  function setTable(t,buttons,createTableScene){
    if(!tabletop){
      for(const g of models){
        scene.remove(g);g.traverse(o=>o.geometry?.dispose())
      }
      models.length=0;keys.length=0;pops.clear()
      if(!timber)setWood()
      terrain.visible=false
      halo.visible=false
      sea.fitTable()
      wake.scale.set(.8,1,.8)
      const moorings=[[-4.52,3.27],[5.55,.98],[-.81,5.4],[-4.94,-2.84],[1.16,-5.46]]
      boats.forEach((b,i)=>{
        const [x,z]=moorings[i]
        b.position.set(x,0,z)
        b.scale.setScalar(.83)
      })
      if(document.body.classList.contains('arena'))camera=new T.PerspectiveCamera(44,1,.1,220)
      tabletop=createTableScene({scene,camera,canvas,model,plot,ball,soft})
      bindGestures(tabletop.overlay)
      yaw=0;pitch=.98;zoom=1
      resize();view()
    }
    const seated=!!t.seats&&t.localIndex!=null
    const entering=seated&&!gathering?.room.visible
    if(seated){
      gathering??=makeGathering(scene,timber)
      gathering.update(t)
      gathering.project(camera,canvas.clientWidth,canvas.clientHeight)
    }
    if(entering||(!seated&&gathering?.room.visible)){
      gathering.room.visible=seated
      const d=seated?17:9
      Object.assign(sun.shadow.camera,{left:-d,right:d,top:d,bottom:-d,far:seated?45:34})
      sun.shadow.camera.updateProjectionMatrix()
      reset()
    }
    tabletop.paint(t,buttons)
    dirty=true
  }
  const ray=new T.Raycaster()
  function pick(e){
    if(tabletop)return
    const r=canvas.getBoundingClientRect()
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera)
    const marked=ray.intersectObjects(markers.filter(m=>m.visible),false)[0]
    if(marked)return markers.indexOf(marked.object)
    let o=ray.intersectObjects([...hits,...models],true)[0]?.object
    while(o&&o.userData.tile==null)o=o.parent
    return o?.userData.tile
  }
  const pointers=new Map()
  let drag=false,dist=0,origin
  function reset(){
    yaw=tabletop?0:.265
    pitch=gathering?.room.visible?playPitch:tabletop ? .98 : .606
    zoom=1
    resize();view()
  }
  const gap=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
  function magnify(factor){
    zoom=Math.min(2.4,Math.max(gathering?.room.visible?0:.72,zoom*factor))
    frameBoard(canvas.clientWidth,canvas.clientHeight)
  }
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0017))}
  canvas.onpointerdown=e=>{
    const target=e.target.closest('button')||canvas
    target.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,e)
    if(pointers.size===1){origin=e;drag=false}
    else{dist=gap();drag=true}
  }
  canvas.onpointermove=e=>{
    const last=pointers.get(e.pointerId)
    if(last){
      pointers.set(e.pointerId,e)
      if(pointers.size>1){const d=gap();magnify(d/Math.max(dist,1));dist=d;return}
      if(Math.hypot(e.clientX-origin.clientX,e.clientY-origin.clientY)>5)drag=true
      if(drag){
        yaw-=(e.clientX-last.clientX)*.007
        pitch=Math.max(gathering?.room.visible ? .39 : tabletop ? .56 : .25,Math.min(1.43,pitch+(e.clientY-last.clientY)*.006))
        view();halo.visible=false
      }
      return
    }
    if(canvas.classList.contains('showcase'))return
    const t=tiles[pick(e)]
    halo.visible=!!t
    canvas.style.cursor=t?'pointer':'grab'
    if(t)halo.position.set(t.x,t.y+.035,t.z)
  }
  canvas.onpointerleave=()=>halo.visible=false
  canvas.onpointercancel=e=>pointers.delete(e.pointerId)
  canvas.onpointerup=e=>{
    pointers.delete(e.pointerId)
    if(!drag&&e.button===0){const id=pick(e);if(id!=null)place(id)}
  }
  function bindGestures(locations){
    // Let a gesture start on a port or a build site without also placing a piece.
    for(const key of ['onwheel','onpointerdown','onpointermove','onpointerup','onpointercancel'])locations[key]=canvas[key]
    // A network update can remove a captured button mid-gesture.
    document.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId))
    locations.addEventListener('click',e=>{
      if(drag&&e.detail){e.stopPropagation();e.preventDefault()}
    },true)
  }
  window.addEventListener('resize',resize)
  resize();view()
  let prev=-100
  function frame(ms){
    requestAnimationFrame(frame)
    if(document.body.dataset.study)return
    if(ms-prev<30&&!dirty&&!pops.size)return
    prev=ms
    const t=ms/1000
    if(gathering?.room.visible)gathering.animate(t,yaw,camera)
    sea.time.value=t
    boats.forEach((b,i)=>{b.position.y=.025*Math.sin(t*1.8+i);b.rotation.z=.058*Math.sin(t+i)})
    gulls.forEach((g,i)=>{
      const a=t*.102+i*.21+Math.floor(i/3)*2.78
      g.position.set(Math.sin(a)*(6.8+i*.19),1.9+.16*i+.11*Math.sin(t*2+i),Math.cos(a)*6.3)
      if(tabletop){g.position.x*=.8;g.position.z*=.8}
      g.rotation.y=a+pi/2;g.rotation.z=.23*Math.sin(2*t+i)
    })
    for(const g of models)if(g.children[0]?.userData.spin)g.children[0].rotation.z=t*.83
    for(const [g,start] of pops){
      const p=Math.min(1,(ms-start)/420)
      g.scale.y=.04+.96*(1+2.6*(p-1)**3+1.6*(p-1)**2)
      if(p>=1)pops.delete(g)
      dirty=true
    }
    if(tabletop?.animate(ms))dirty=true
    if(dirty){renderer.shadowMap.needsUpdate=true;dirty=false}
    renderer.render(scene,camera)
  }
  requestAnimationFrame(frame)
  // Supply follows the nearest visible boat even after a spin or a zoom.
  function supplyPoint(){
    const r=canvas.getBoundingClientRect()
    const projected=boats.map(b=>b.position.clone().project(camera))
    const visible=projected.filter(v=>Math.abs(v.x)<.95&&Math.abs(v.y)<.95)
    const v=visible.sort((a,b)=>a.y-b.y)[0]||{x:0,y:-.7}
    return {left:r.left+(1+v.x)*r.width/2,top:r.top+(1-v.y)*r.height/2,width:0,height:0}
  }
  return {setBoard,setTable,mark,light,magnify,resize,supplyPoint,reset,highlight:tiles=>tabletop.highlight(tiles),
    liftPiece:el=>tabletop?.liftPiece(el),throwDice:(...args)=>tabletop?.throwDice(...args),finishRoll:()=>tabletop?.finishRoll()}
}


// Seated pieces are built in chair space. The origin is level with the table,
// +Z points inward. Only joints that move have separate draw calls.
const round=new T.SphereGeometry(1,16,12)
const oval=(m,c,x,y,z,w,h,d,...r)=>m.part(round,c,x,y,z,w,h,d,...r)
const bead=(m,c,x,y,z,s)=>oval(m,c,x,y,z,s,s,s)
const brass='#edb65c', navy='#173546', ebony='#36232a'
function beam(m,c,a,b,r,shape=round){
  const start=new T.Vector3(...a),end=new T.Vector3(...b)
  const mid=start.clone().lerp(end,.5),axis=end.sub(start)
  const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.clone().normalize())
  const e=new T.Euler().setFromQuaternion(q)
  m.part(shape,c,mid.x,mid.y,mid.z,r,axis.length()/2+r*.42,r,e.x,e.y,e.z)
}
function makeGuest(i){
  const seat=new T.Group(),fixed=model(),shirt=model(),face=model(),eyes=model()
  const paint=colors[i],skin=['#ffbe88','#ffd09a','#ad6041','#f3a87c'][i]
  const hair=['#66321f','#ca6b23','#291e2c','#482634'][i]
  const dark=['#9e2824','#173d72','#0c675d','#b76914'][i]
  const pink=['#f48365','#ef896b','#974233','#de715e'][i]
  const metal='#e6a447',ink='#251b29'
  // Mortised chair legs, slatted back and a buttoned, upholstered cushion.
  for(const side of [-1,1]){
    for(const z of [-1,1]){
      fixed.box(wood,side*1.15,-2.67,z*.99,.29,2.06,.29,-z*.09,0,side*.083)
      fixed.box('#593026',side*1.23,-3.54,z*1.06,.32,.22,.32)
    }
    fixed.box('#783a23',side*1.17,-.33,-1.12,.28,2.97,.31,-.1)
    fixed.cyl(brass,side*1.17,1.14,-1.27,.172,.13)
    bead(fixed,wood,side*1.17,1.27,-1.27,.18)
    for(const x of [.26,.72])fixed.box('#a0572f',side*x,-.47,-1.12,.16,2.1,.2,-.1)
  }
  fixed.box(wood,0,-1.79,0,2.83,.29,2.47)
  fixed.box('#72321f',0,.78,-1.21,2.6,.69,.32,-.1)
  fixed.box('#c57941',0,1.094,-1.26,2.61,.12,.37)
  fixed.box(paint,0,.78,-1.397,1.58,.4,.064,-.1)
  for(const x of [-.62,.62])bead(fixed,brass,x,.78,-1.443,.065)
  oval(fixed,dark,0,-1.55,0,1.49,.3,1.34)
  for(const s of [-1,1]){
    oval(fixed,navy,s*.5,-1.17,.73,.508,.49,1.19)
    beam(fixed,navy,[s*.54,-1.2,1.69],[s*.61,-2.82,1.78],.44)
    fixed.cyl(cream,s*.61,-2.82,1.78,.35,.45)
    oval(fixed,'#422927',s*.61,-3.22,2.01,.47,.357,.7)
    oval(fixed,'#241f2a',s*.61,-3.47,2.04,.48,.134,.7)
    // Sleeves taper into cream knitted cuffs just above the wrist.
    beam(shirt,paint,[s*.8,.79,.02],[s*1.35,.25,.96],.45)
    oval(shirt,paint,s*1.3,.26,.88,.435,.405,.42)
    beam(shirt,paint,[s*1.3,.26,.77],[s*1.08,.21,1.56],.365)
    shirt.part(tube(12),cream,s*1.1,.24,1.48,.345,.23,.345,pi/2,-s*.19)
    oval(fixed,skin,s*.994,.211,1.85,.322,.23,.395,0,-s*.27)
    bead(fixed,skin,s*.74,.262,1.79,.147)
  }
  oval(shirt,paint,0,-.19,0,1.14,1.44,.87)
  shirt.cyl(dark,0,-.89,0,1.01,.22,18)
  oval(shirt,cream,0,1.04,0,.722,.229,.69)
  shirt.cyl(skin,0,1.15,0,.476,.44)
  for(const s of [-1,1])oval(shirt,dark,s*.364,.89,.592,.2,.476,.144,0,0,-s*.79)
  for(const y of [.55,.22])bead(shirt,brass,0,y,.86,.078)
  // Hand-painted faces. A separate pair of eyes scales around the eyelid line.
  oval(face,skin,0,0,0,1.336,1.256,1.238)
  oval(face,hair,0,.2,-.295,1.414,1.29,1.18)
  for(const s of [-1,1]){
    bead(face,skin,s*1.295,-.13,.072,.246)
    oval(face,pink,s*1.416,-.13,.225,.093,.111,.062)
    oval(face,hair,s*1.196,.347,.316,.195,.55,.36,0,0,s*.18)
    oval(face,pink,s*.741,-.32,.956,.173,.087,.043,0,s*.62)
    oval(eyes,ink,s*.477,0,1.152,.092,.146,.065,0,s*.39)
    bead(eyes,white,s*.477-.014,.055,1.212,.026)
    oval(face,hair,s*.487,.329,1.105,.169,.045,.047,0,s*.4,-s*.12)
  }
  oval(face,skin,0,-.215,1.234,.121,.098,.098)
  for(const s of [-1,1])beam(face,'#82372e',[0,-.46,1.153],[s*.171,-.386,1.176],.03)
  if(i===0){
    // Ribbed fisherman's cap, pompom and an enamel pin.
    for(const s of [-1,1])oval(face,hair,s*.864,.646,.759,.393,.344,.228,0,0,s*.29)
    oval(face,paint,0,1.012,-.1,1.39,.956,1.34)
    face.cyl('#ba3424',0,.81,0,1.438,.38,28,.97)
    for(let j=0;j<38;j++){
      const a=tau*j/38
      face.box(paint,1.413*Math.sin(a),.81,1.413*Math.cos(a),.18,.38,.073,0,a)
    }
    bead(face,cream,-.14,1.97,-.14,.355)
    face.box(cream,0,.827,1.473,.398,.311,.051)
    face.box(dark,0,.827,1.516,.148,.145,.042,0,0,pi/4)
  }else if(i===1){
    // Sailor's cap over a blond fringe.
    for(const s of [-1,1])oval(face,hair,s*.65,.709,.826,.619,.326,.32,0,0,s*.33)
    face.cyl(navy,0,.953,0,1.412,.364,24)
    face.cyl(brass,0,.853,0,1.426,.077,24)
    oval(face,cream,0,1.295,-.119,1.563,.574,1.517)
    oval(face,navy,0,.815,1.128,1.168,.115,.711,.056)
    oval(face,navy,0,1.285,1.371,.373,.367,.094)
    face.box(brass,0,1.263,1.482,.338,.07,.035)
    face.box(brass,0,1.31,1.482,.075,.346,.035)
    bead(face,brass,0,1.49,1.469,.079)
    for(const s of [-1,1])oval(face,hair,s*.198,-.343,1.206,.234,.098,.079,0,0,-s*.19)
  }else if(i===2){
    // Curly hair, high bun and brass wire spectacles.
    for(let j=0;j<13;j++){
      const a=tau*j/13
      bead(face,hair,1.093*Math.sin(a),.83+.09*Math.cos(3*a),1.051*Math.cos(a),.414)
    }
    oval(face,paint,0,1.318,-.3,.946,.291,.894)
    for(let j=0;j<6;j++)bead(face,hair,.428*Math.cos(j*pi/3),1.747,-.389+.41*Math.sin(j*pi/3),.496)
    const rim=new T.TorusGeometry(.397,.049,6,20)
    for(const s of [-1,1]){
      face.part(rim,brass,s*.497,-.035,1.227,1,1,1,0,s*.276)
      beam(face,brass,[s*.875,.014,1.119],[s*1.31,.026,.279],.04)
      bead(face,brass,s*1.33,-.391,.225,.107)
    }
    face.box(brass,0,-.015,1.344,.25,.072,.074)
  }else{
    // Round yellow beret, side-swept bangs and two short braids.
    for(const s of [-1,1]){
      for(let j=0;j<4;j++)bead(face,hair,s*(1.18+.083*Math.sin(j*2)),-.39-j*.25,-.061+j*.17,.291)
      bead(face,paint,s*1.182,-1.238,.493,.238)
    }
    oval(face,hair,-.435,.829,1.008,.887,.4,.32,0,0,.42)
    oval(face,hair,.747,.71,.814,.555,.405,.343,0,0,-.61)
    face.cyl(dark,0,1,0,1.343,.23,24)
    oval(face,paint,.169,1.345,-.106,1.604,.623,1.518,0,0,.12)
    bead(face,dark,.29,1.96,-.15,.158)
    for(let j=0;j<5;j++)bead(face,white,.99+.155*Math.sin(j*tau/5),1.14+.155*Math.cos(j*tau/5),1.11,.119)
    bead(face,'#d35c23',.99,1.14,1.231,.124)
  }
  const body=shirt.finish(),head=face.finish(),lid=eyes.finish()
  lid.position.y=-.05;head.add(lid);body.add(head)
  seat.add(fixed.finish(),body)
  return {seat,body,head,lid}
}

// The reading room surrounds the table. Reuse two sections so orbiting
// reveals furniture beyond the other seats without extra light passes.
function readingRoom(room,floor){
  const wallRadius=18,span=2*wallRadius*Math.tan(pi/10)
  const glow=document.createElement('canvas')
  glow.width=glow.height=96
  const ctx=glow.getContext('2d'),halo=ctx.createRadialGradient(48,48,0,48,48,48)
  halo.addColorStop(0,'#ffbf58b0');halo.addColorStop(.45,'#ff943c48');halo.addColorStop(1,'#ff732000')
  ctx.fillStyle=halo;ctx.fillRect(0,0,96,96)
  const light=new T.SpriteMaterial({map:new T.CanvasTexture(glow),transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const lamp=new T.MeshBasicMaterial({color:'#ffe3a0'})
  const trim='#79432b',dark='#40282a',gold='#bb8049'
  const roll=random(153)
  function section(hasWindow){
    const m=model()
    m.box('#382632',0,5,0,span,10,.25)
    for(let i=-4;i<=4;i++)m.box('#503031',i*span/9,5,.13,span/9-.045,10,.08)
    for(const y of [.32,1.53,7.95])m.box(trim,0,y,.22,span,.23,.31)
    const x=span/2-.1
    m.box(dark,x,5,.28,.61,10,.76)
    m.box(trim,x,5,.67,.34,10,.08)
    m.box(gold,x,3.42,1,.85,.13,.94)
    m.cyl(gold,x,4.73,1,.65,.43,6,.33)
    for(const s of [-1,1])m.box(dark,x+s*.37,4.01,1.32,.059,1.07,.059)
    if(hasWindow){
      const y=4.96
      // Porthole, distant water, wooded hills and a crescent moon.
      m.part(tube(48),'#25445d',0,y,.32,2.88,.18,2.88,pi/2)
      for(let j=0;j<21;j++){
        const a=roll()*tau,r=roll()*2.58
        bead(m,'#d6d4b9',r*Math.sin(a),y+r*Math.cos(a),.42,.035)
      }
      for(let j=0;j<2;j++){
        const r=2.83
        for(let i=-13;i<=13;i++){
          const x=i*.2,bottom=y-Math.sqrt(r*r-x*x)
          const top=y-(j?1.05:.63)+Math.cos(i*.41+j)*.28
          m.box(j?'#163743':'#31586b',x,(bottom+top)/2,.46+j*.07,.204,Math.max(.1,top-bottom),.06)
        }
      }
      for(const [r,w,c] of [[2.88,.25,dark],[2.71,.062,gold],[3.12,.07,trim]])
        m.part(new T.TorusGeometry(r,w,6,48),c,0,y,.54,1,1,1)
      for(const s of [-1,1])m.box(trim,s*1.65,y,.59,.102,4.4,.14)
      m.box(trim,0,y-.76,.59,5.29,.112,.14)
    }else{
      const covers=['#713733','#244448','#3d5058','#865538','#794348','#294556']
      for(const s of [-1,1])m.box(dark,s*4.72,4.53,.55,.35,7.2,1.01)
      for(const y of [1,3.05,5.1,7.15]){
        m.box(trim,0,y,.64,9.74,.235,1.18)
        m.box('#976140',0,y+.08,1.24,9.74,.056,.064)
        for(let i=-9;i<=9;i++){
          const h=1+roll()*.74,x=i*.46
          m.box(covers[Math.floor(roll()*covers.length)],x,y+.12+h/2,.74,.429,h,.7)
          if(i%3)m.box(gold,x,y+h-.15,1.102,.346,.048,.03)
        }
      }
    }
    const panel=m.finish()
    panel.traverse(o=>{o.castShadow=false})
    const glass=new T.Mesh(tube(8),lamp)
    glass.position.set(x,4.02,1.05);glass.scale.set(.443,1.07,.443)
    const shine=new T.Sprite(light)
    shine.position.set(x,4.06,1.64);shine.scale.setScalar(4.35)
    panel.add(glass,shine)
    return panel
  }
  const shelf=section(false),porthole=section(true),walls=[]
  const moon=model()
  moon.part(tube(28),'#fff3bf',.98,5.91,.47,.51,.06,.51,pi/2)
  moon.part(tube(28),'#25445d',1.18,6.04,.51,.474,.052,.474,pi/2)
  const upperWall=new T.Mesh(new T.CylinderGeometry(19.6,19.6,32,40,1,true),
    new T.MeshBasicMaterial({color:'#241920',side:T.BackSide}))
  upperWall.position.y=12
  room.add(upperWall)
  for(let j=0;j<10;j++){
    const a=j*tau/10,wall=(j%2?porthole:shelf).clone()
    wall.position.set(-Math.sin(a)*wallRadius,floor,-Math.cos(a)*wallRadius)
    wall.rotation.y=a
    if(j===9)wall.add(moon.finish())
    walls.push(wall)
    room.add(wall)
  }
  // Cut away only the panels between the camera and the playing area.
  return camera=>{
    for(const wall of walls){
      const dot=wall.position.x*camera.position.x+wall.position.z*camera.position.z
      wall.visible=dot<wallRadius*(wallRadius-1.5)
    }
  }
}

function makeGathering(scene,timber){
  const room=new T.Group(),table=model(),felt='#18514e',oak='#8e4a2d'
  scene.add(room)
  const top=-.62,floor=top-3.62
  function disc(radius,y,paint,texture){
    const material=new T.MeshStandardMaterial({color:paint,map:texture,roughness:.9})
    const mesh=new T.Mesh(new T.CircleGeometry(radius,112),material)
    mesh.rotation.x=-pi/2;mesh.position.y=y;mesh.receiveShadow=true;room.add(mesh)
    return mesh
  }
  function woodgrain(times){
    const map=new T.CanvasTexture(timber)
    map.colorSpace=T.SRGBColorSpace
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.repeat.set(times,times*1.43)
    return map
  }
  const frameWalls=readingRoom(room,floor)
  const boards=woodgrain(11)
  boards.rotation=pi/6
  disc(108,floor-.1,'#877d83',boards)
  // A sea-green rug with a woven compass border.
  table.cyl('#282430',0,floor-.06,0,15.48,.052,128)
  table.cyl('#b9824f',0,floor-.033,0,15.29,.017,128)
  table.cyl('#264246',0,floor-.02,0,15.17,.015,128)
  table.cyl('#cd9050',0,floor-.006,0,13.78,.014,128)
  table.cyl(felt,0,floor+.005,0,13.64,.011,128)
  for(let j=0;j<96;j++){
    const a=j*tau/96,s=Math.sin(a),c=Math.cos(a)
    table.box(j%2?'#ce8951':'#f4d391',14.46*s,floor+.006,14.46*c,.47,.021,.47,0,a+pi/4)
    table.box('#284649',14.46*s,floor+.024,14.46*c,.238,.01,.238,0,a+pi/4)
    table.box('#9cb389',13.11*s,floor+.022,13.11*c,.24,.019,.039,0,a)
  }
  // Furniture at the edge of the rug gives a moving camera a sense of scale.
  const nook=model()
  function plant(x,z,pot){
    nook.cyl('#442a21',x,floor+.102,z,.994,.185,16)
    nook.cyl(pot,x,floor+.79,z,.751,1.37,16,1.32)
    nook.cyl(cream,x,floor+1.35,z,1.024,.185,16)
    nook.cyl(pot,x,floor+1.527,z,1.05,.196,16)
    nook.cyl('#553126',x,floor+1.63,z,.917,.041,16)
    for(let j=0;j<14;j++){
      const a=j*2.39,r=j<7?.84:.446
      const leaf=['#317359','#4e9864','#96b654','#246451'][j%4]
      nook.part(soft,leaf,x+Math.cos(a)*r,floor+2.34+j*.064,z+Math.sin(a)*r,.52,1.45+j*.02,.295,j<7?.97:.41,pi/2-a,.09)
    }
  }
  function books(x,z){
    const stack=model()
    for(let j=0;j<3;j++){
      const y=floor+.23+j*.47,a=[.28,-.065,.164][j],color=['#254551','#b75a36','#42786c'][j]
      stack.box('#debc82',0,y,0,2.045,.308,2.626,0,a)
      for(const s of [-1,1])stack.box(color,0,y+s*.187,0,2.214,.113,2.745,0,a)
      stack.box(color,-1.04*Math.cos(a),y,1.04*Math.sin(a),.2,.415,2.75,0,a)
    }
    stack.box(brass,0,floor+1.43,0,.829,.045,1.094,0,.164)
    stack.box('#2c5654',0,floor+1.46,0,.71,.028,.99,0,.164)
    stack.box(brass,0,floor+1.48,0,.413,.029,.416,0,.949)
    const prop=stack.finish();prop.position.set(x,0,z);room.add(prop)
  }
  plant(-12.3,-11.15,'#d77841')
  plant(14.12,-8.36,'#24938a')
  plant(6.01,15.13,'#ae4e33')
  books(10.32,-12.41);books(-12.481,10.72)
  room.add(nook.finish())
  // Turned pedestal, walnut playing surface and a raised brass lip.
  table.cyl('#502618',0,floor+.16,0,3.5,.33,40,.93)
  table.cyl(wood,0,-2.59,0,1.426,2.85,28,.81)
  for(const [y,r,h,c] of [[-1.52,8.8,.37,'#51251d'],[-1.31,9.31,.17,'#68331d'],[-1.21,9.406,.09,brass],[-.975,9.45,.4,oak],[-.735,9.5,.11,'#5a2d1f'],[-.659,9.483,.066,'#d88f48']]){
    table.cyl(c,0,y,0,r,h,112)
  }
  disc(9.3,top,'#fff3d2',woodgrain(1.28))
  for(let j=0;j<144;j++){
    const a=j*tau/144
    table.box(j%3?'#ffc771':cream,9.085*Math.sin(a),top+.016,9.085*Math.cos(a),.29,.018,j%3?.031:.073,0,a)
  }
  room.add(table.finish())
  const cupHandle=new T.TorusGeometry(.202,.058,6,14)
  function placeSetting(i){
    const m=model(),paint=colors[i],base=1.97
    m.box('#572d22',0,.037,base,2.74,.065,1.035)
    m.box(paint,0,.076,base,2.695,.033,.965)
    m.box('#213d40',0,.1,base,2.59,.022,.852)
    const x=2.275,z=2.55
    m.cyl('#522f1c',x,.048,z,.513,.079,20)
    m.cyl(cream,x,.392,z,.325,.602,16,1.156)
    m.cyl(paint,x,.564,z,.366,.135,16,1.035)
    m.cyl('#ffeed6',x,.693,z,.379,.042,16)
    m.cyl('#472617',x,.719,z,.301,.018,16)
    m.part(cupHandle,cream,x+.367,.418,z,1,1,1)
    for(let j=0;j<3;j++){
      const u=-2.414+j*.435,v=2.45+j*.017
      m.box(paint,u,.255,v,.35,.385,.4)
      m.box(paint,u,.459,v,.31,.31,.44,0,0,.785)
    }
    for(let j=0;j<3;j++)m.box(paint,-1.98,.092+.116*j,2.961,.965,.104,.125,0,j*.11)
    return m.finish()
  }
  // Only the public hand size is needed for the face-down cards at each seat.
  const back=model()
  back.box(cream,0,0,0,.607,.045,.827)
  back.box('#234c60',0,.026,0,.545,.013,.767)
  back.box(brass,0,.037,0,.195,.013,.195,0,pi/4)
  back.box('#fff3bf',0,.047,0,.05,.01,.455)
  const cardGeometry=back.finish().children[0].geometry
  function showBacks(cards,total){
    if(cards.userData.total===total)return
    cards.userData.total=total
    cards.count=Math.min(total,cards.instanceMatrix.count)
    const pose=new T.Object3D()
    for(let j=0;j<cards.count;j++){
      const t=j-(cards.count-1)/2
      const x=t*Math.min(.435,1.86/Math.max(1,cards.count-1))
      pose.position.set(x,.146+j*.042,1.97-.17*x*x)
      pose.rotation.y=-x*.32
      pose.updateMatrix()
      cards.setMatrixAt(j,pose.matrix)
    }
    cards.instanceMatrix.needsUpdate=true
    cards.computeBoundingSphere()
  }
  const guests=colors.slice(0,4).map((_,i)=>{
    const guest=makeGuest(i)
    // Only the seated figure can obscure the board. Keep the place setting solid.
    guest.paint=matte.clone()
    guest.seat.traverse(mesh=>{if(mesh.material===matte)mesh.material=guest.paint})
    guest.backs=new T.InstancedMesh(cardGeometry,matte,7)
    guest.seat.add(placeSetting(i),guest.backs)
    room.add(guest.seat)
    return guest
  })
  let count=0,active=-1,local=0,portrait=false
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function update(g){
    count=g.seats.length
    local=g.localIndex
    guests.forEach((guest,i)=>{
      guest.nameplate=document.getElementById('seatName'+i)
      showBacks(guest.backs,g.seats[i]?.total??0)
    })
    active=g.phase==='done'?-1:g.discard?.[0]??g.turn
    arrange(portrait)
  }
  function arrange(tall){
    portrait=tall
    // Keep the local seat nearest the camera, in the same order as the turns.
    const angles=portrait
      ? {2:[0,pi],3:[0,-2.66,2.66],4:[0,-2.54,pi,2.54]}[count]
      : {2:[0,-1.99],3:[0,-1.99,1.99],4:[0,-1.915,pi,1.915]}[count]
    guests.forEach(({seat},i)=>{
      seat.visible=i<count
      if(!seat.visible)return
      const a=angles[(i-local+count)%count]
      seat.position.set(Math.sin(a)*10.59,top,Math.cos(a)*10.59)
      seat.rotation.y=a+pi
    })
  }
  const anchor=new T.Vector3()
  function project(camera,w,h){
    frameWalls(camera)
    const banner=portrait?document.getElementById('turnBar'):null
    const top=banner?banner.offsetTop+banner.offsetHeight+16:22
    for(const {seat,nameplate} of guests){
      if(!nameplate)continue
      const a=seat.rotation.y-pi
      anchor.set(Math.sin(a)*9.48,.64,Math.cos(a)*9.48).project(camera)
      const x=w*(1+anchor.x)*.5,y=h*(1-anchor.y)*.5
      const localHidden=seat===guests[local].seat&&ownVisibility(camera)<.8
      // The far player's hands can still be in frame after their head is cropped.
      nameplate.hidden=localHidden||x<33||x>w-33||y<top-22-h*.06||y>h*.78||anchor.z>1
      nameplate.style.left=x+'px';nameplate.style.top=Math.max(top,y)+'px'
    }
  }
  function ownVisibility(camera){
    const forward=camera.position.z/Math.hypot(camera.position.x,camera.position.z)
    const pullback=camera.position.length()/(portrait?22:18.5)-1
    return T.MathUtils.smoothstep(Math.max(1-forward,pullback),.03,.28)
  }
  function animate(t,yaw,camera){
    for(let i=0;i<count;i++){
      const {head,lid,body,seat,paint}=guests[i],turn=active===i
      // Cast the sightline through the top of each head onto the island.
      const a=seat.rotation.y-pi-yaw
      const eye=Math.hypot(camera.position.x,camera.position.z)
      const k=(camera.position.y-.45)/Math.max(.1,camera.position.y-3.95)
      const x=Math.max(0,10.59*Math.abs(Math.sin(a))-1.12)*k
      const z=eye+(10.59*Math.cos(a)-eye)*k
      paint.opacity=Math.cos(a)<=0?1:T.MathUtils.smoothstep(Math.hypot(x,Math.max(0,z)),4.6,5.62)
      // At the home seat, look through our own figure. Reveal it while orbiting or backing away.
      if(i===local)paint.opacity*=ownVisibility(camera)
      guests[i].backs.visible=i!==local||paint.opacity>.5
      paint.visible=paint.opacity>0
      if(paint.transparent!==(paint.opacity<1)){
        paint.transparent=paint.opacity<1
        paint.needsUpdate=true
      }
      const time=reduced.matches?0:t,phase=time*(1.95+.13*i)+2.38*i
      const blink=(time+i*1.45)%(3.81+i*.33)
      lid.scale.y=!reduced.matches&&blink<.184?Math.max(.068,Math.abs(blink-.092)/.092):1
      body.position.y=.026*Math.sin(phase)
      body.rotation.x=(turn?.093:.015)+.013*Math.sin(phase)
      head.position.set(0,2.423+.025*Math.sin(phase-.4),.049)
      head.rotation.set((turn ? -.04 : -.16)+.042*Math.sin(phase*.71),.205*Math.sin(phase*.46)+.056*Math.cos(phase*1.13),.052*Math.sin(phase*.53))
    }
  }
  return {room,update,animate,arrange,project}
}
