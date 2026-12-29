import * as T from 'three'
import {rollOf,ports,desert,terrain,ownsPort} from './voyage.js'
import {colors} from './island.js'
import {fields,goods,nodes,edges,radius,kinds} from './table.js'

export function die(n){
  const marks=['','4','08','048','0268','02468','023568'][n]
  return '<svg viewBox="0 0 20 20" aria-label="'+n+' 点"><rect x="0" y="0" width="20" height="20" rx="4" fill="#fff2cf"/>'+
    [...marks].map(i=>'<circle cx="'+(5+5*(i%3))+'" cy="'+(5+5*Math.floor(i/3))+'" r="1.85" fill="'+(n===1?'#cd4428':'#372313')+'"/>').join('')+'</svg>'
}

// Size UI markers in CSS pixels at the depth of their anchor.
function pixelsPerUnit(camera,width,depth=camera.position.length()){
  return width*.5*camera.projectionMatrix.elements[0]/(camera.isPerspectiveCamera?depth:1)
}
const surface=.46
const palettes=['#88bd5d','#f7cd63','#ec975c','#b8d96c','#a2b5ac']
const ink=['#18604a','#864606','#9f351c','#49642c','#3f5373']
export function createTableScene({scene,camera,canvas,model,plot,ball,soft}){
  const world=new T.Group()
  scene.add(world)
  const land=model()
  const overlay=document.createElement('div')
  overlay.id='locations'
  canvas.after(overlay)
  const badges=[],targets=[]
  const pieces=new Map()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let previousSerial,change
  function scenery(f){
    const {x,z,id,kind}=f
    const m=model()
    land.cyl('#72412b',x,.18,z,radius*.996,.37,6)
    land.cyl('#e3ab68',x,.325,z,radius*.985,.13,6,.969)
    land.cyl(palettes[kind],x,.407,z,radius*.95,.108,6,.972)
    const decorate=(k,dx,dz,size,i)=>{
      const o=plot({x:x+dx,z:z+dz,y:surface,kind:k,id:id*3+i})
      o.scale.setScalar(size)
      world.add(o)
    }
    if(kind===0){
      decorate('t',-.34,-.32,.94,1);decorate('f',.355,-.26,.88,2)
      decorate('t',.52,.32,.52,3);decorate('f',-.54,.29,.57,4)
    }else if(kind===1){
      for(let i=-4;i<=4;i++){
        const width=1.58-Math.abs(i)*.167
        m.box('#d19036',0,.035,i*.158,width+.045,.083,.134)
        for(let j=0;j<9;j++)m.box(['#ffe05d','#efad25','#ffd04a'][(i+j+6)%3],
          (j-4)*width/9,.12,i*.158,width/9-.01,.13+((j*3+i+6)%5)*.021,.121)
      }
      for(let i=-2;i<=2;i++)m.box('#fff3b4',i*.218,.13,.74,.035,.235,.035)
      m.box('#fff3b4',0,.17,.74,.95,.052,.031)
      m.cyl('#fff9da',-.48,.38,-.285,.165,.57,8,.83)
      m.cyl('#e65830',-.48,.735,-.285,.201,.17,8,.04)
      m.box('#85543a',-.48,.39,-.122,.072,.124,.023)
    }else if(kind===2){
      for(const [u,v,h,r] of [[-.34,-.26,.68,.418],[.32,-.35,.48,.36],[.53,.18,.295,.285],[-.57,.29,.2,.228]]){
        for(let i=0;i<4;i++)m.cyl(['#b14b2a','#e96132','#cc4827','#ff9c57'][i],
          u,(i+.5)*h/4,v,r*(1-i*.115),h/4+.002,7,.938)
      }
      for(const s of [-1,1])m.part(soft,'#c26737',s*.31,.08,.56,.132,.107,.106)
    }else if(kind===3){
      function sheep(u,v,s,angle){
        const head='#5c4030'
        for(const i of [-1,1])for(const j of [-1,1])m.box(head,u+i*s*.11,.085*s,v+j*.073*s,.04*s,.16*s,.045*s)
        m.part(soft,'#fffdf3',u,.225*s,v,.236*s,.171*s,.155*s)
        m.part(soft,head,u+.185*s*angle,.209*s,v+.08*s,.103*s,.119*s,.111*s)
        m.part(ball,'#fff6e6',u+.169*s*angle,.31*s,v+.067*s,.104*s,.071*s,.1*s)
      }
      sheep(-.32,-.298,1.22,1);sheep(.38,-.31,.91,-1);sheep(.48,.39,.79,1)
      for(let j=0;j<22;j++){
        const a=j*2.4,d=.46+((j+id)%5)*.08
        m.part(ball,j%3?'#fffba9':'#ffa454',Math.sin(a)*d,.042,Math.cos(a)*d,.034,.05,.035)
      }
      for(let i=0;i<4;i++)m.box('#fbebca',-.68+i*.18,.102,.44,.044,.204,.049)
      m.box('#fbebca',-.41,.138,.44,.605,.048,.043)
    }else{
      decorate('p',-.189,-.249,.89,1);decorate('p',.368,-.112,.628,2)
      for(let j=0;j<9;j++){
        const a=j*2.285
        m.part(soft,j%2?'#798391':'#eae2d9',Math.cos(a)*.668,.095,Math.sin(a)*.604,.148,.144,.161)
      }
    }
    const g=m.finish()
    g.position.set(x,surface,z);world.add(g)
    const label=document.createElement('div')
    label.className='harvest';label.style.setProperty('--tint',ink[kind])
    label.textContent=f.roll
    const small=document.createElement('span')
    small.textContent=goods[kind];label.append(small)
    overlay.append(label);badges.push({element:label,x,z,y:surface+.055})
  }
  fields.forEach(scenery)
  // The hollow in the original board already has a continuous ring of roads.
  const sand=model()
  sand.cyl('#81472d',0,.202,0,radius*.995,.39,6)
  sand.cyl('#efb568',0,.364,0,radius*.982,.115,6,.975)
  sand.cyl('#ffcc7e',0,.427,0,radius*.95,.075,6,.972)
  for(const [x,z,s] of [[-.5,-.32,.34],[.49,-.27,.29],[-.6,.23,.22],[.45,.4,.18]]){
    sand.part(soft,'#e69e52',x,.48,z,s,.12,s*.73)
    sand.part(soft,'#ffdd8d',x-.04,.527,z+.015,s*.83,.1,s*.64)
  }
  for(const [x,z,s] of [[-.68,.02,1],[.6,-.38,.76]]){
    sand.cyl('#567f47',x,.46+.21*s,z,.057,.42*s,7)
    sand.box('#739851',x+.056,.63,z,.18,.065,.065)
    sand.cyl('#739851',x+.137,.68,z,.038,.14,6)
  }
  const dunes=sand.finish()
  dunes.position.set(desert.x,0,desert.z)
  const bandit=model()
  bandit.cyl('#201e2a',0,.065,0,.39,.13,24,.94)
  bandit.cyl('#ecae55',0,.139,0,.367,.041,24)
  bandit.cyl('#292537',0,.365,0,.35,.436,16,.52)
  bandit.cyl('#a72b22',0,.561,0,.265,.147,16,1.1)
  bandit.part(soft,'#282739',0,.795,0,.37,.394,.343)
  bandit.cyl('#282739',0,1.07,-.035,.242,.25,12,.12)
  // Lift the face within the hood so it reads from the tabletop camera.
  bandit.part(soft,'#0d111c',0,.96,.233,.318,.251,.194,-.62)
  for(const s of [-1,1])bandit.part(soft,'#ffca60',s*.121,1.083,.397,.053,.077,.04,-.6,0,-s*.19)
  bandit.part(soft,'#c23324',0,.823,.366,.283,.112,.117,-.62)
  const marker=bandit.finish()
  world.add(dunes,marker)
  let hop,previousTile
  function moveRobber(f){
    marker.visible=!!f
    if(previousTile===f)return
    const at=new T.Vector3(f?.x||0,surface+.01,f?.z||0)
    hop=f&&previousTile&&!reduced.matches&&!document.hidden?{from:marker.position.clone(),at,start:performance.now()}:null
    if(!hop)marker.position.copy(at)
    previousTile=f
  }
  function animate(ms){
    const placed=motion.frame(ms)
    if(!hop)return placed
    const t=clamp01((ms-hop.start)/550)
    marker.position.lerpVectors(hop.from,hop.at,smooth(t))
    marker.position.y+=4*t*(1-t)*1.7
    if(t===1)hop=null
    return true
  }
  const sandLabel=document.createElement('span')
  sandLabel.className='desertLabel';sandLabel.textContent='沙漠'
  overlay.append(sandLabel)
  const piers=model()
  const svgNS='http://www.w3.org/2000/svg'
  const links=document.createElementNS(svgNS,'svg')
  links.classList.add('pierLinks')
  overlay.prepend(links)
  const landings=ports.map(port=>{
    const {x,z,ends,kind}=port
    const line=document.createElementNS(svgNS,'polyline')
    line.dataset.edge=port.edge
    links.append(line)
    for(const i of ends){
      const n=nodes[i],dx=x-n.x,dz=z-n.z
      // Brass sockets distinguish the two pier ends from ordinary junctions.
      piers.cyl('#763e19',n.x,.507,n.z,.143,.077,16)
      piers.cyl('#ffdf79',n.x,.551,n.z,.132,.025,16)
      piers.cyl(ink[kind]||'#1b5b66',n.x,.571,n.z,.083,.021,16)
      const angle=Math.atan2(-dz,dx),distance=Math.hypot(dx,dz)
      for(let j=1;j<8;j++){
        const k=j/8
        piers.box(j%2?'#cd8a48':'#edb46c',n.x+k*dx,.406-k*.23,n.z+k*dz,distance/8-.009,.073,.193,0,angle)
      }
      piers.cyl('#673621',n.x+.3*dx,.367,n.z+.3*dz,.055,.18,8)
    }
    piers.cyl('#623718',x,.087,z,.284,.19,12)
    piers.cyl('#e9bb7a',x,.198,z,.29,.061,12)
    const el=document.createElement('button')
    el.className='harbor';el.dataset.edge=port.edge
    el.style.setProperty('--port',ink[kind]||'#1b5b66')
    overlay.append(el)
    return {el,port,line}
  })
  const docks=piers.finish()
  world.add(docks)
  for(const e of edges)land.box('#ddb273',e.x,surface+.001,e.z,radius*.94,.028,.052,0,e.angle)
  for(const n of nodes)land.cyl('#ca9c6b',n.x,surface+.012,n.z,.092,.056,12)
  world.add(land.finish())
  function place(type,id,p){
    const m=model(),paint=colors[p.color]
    if(type==='road'){
      const e=edges[id]
      m.box('#835841',0,0,0,radius,.086,.18)
      m.box(paint,0,.056,0,radius*.965,.105,.143)
      for(const sign of [-1,1])m.box('#ffeab2',sign*.4,.11,0,.035,.009,.136)
      const o=m.finish();o.position.set(e.x,surface+.044,e.z);o.rotation.y=e.angle
      return o
    }
    const city=p.k==='city', n=nodes[id]
    m.cyl(paint,0,.074,0,city ? .378:.314,.15,12,.986)
    m.cyl('#ffedbb',0,.149,0,city ? .334:.269,.024,12)
    const o=m.finish();o.position.set(n.x,surface,n.z)
    const house=plot({id:+id,x:city?-.073:0,y:.163,z:0},{k:'house',h:city?2:1,color:p.color})
    house.scale.setScalar(city ? .65:.54);o.add(house)
    if(city){
      const turret=model()
      turret.cyl('#fff3db',.183,.55,.08,.115,.75,8)
      turret.cyl(paint,.183,1.017,.08,.167,.232,8,0)
      turret.box('lit',.183,.78,.196,.067,.123,.013)
      o.add(turret.finish())
    }
    return o
  }
  function sync(key,group,type){
    for(const [id,p] of Object.entries(group)){
      const label=key+id,old=pieces.get(label)
      if(old&&old.userData.kind===p.k&&old.userData.color===p.color)continue
      if(old)dispose(label,old)
      const g=place(type,id,p)
      g.userData={kind:p.k,color:p.color}
      pieces.set(label,g);world.add(g)
      change={where:(type==='road'?edges:nodes)[id],kind:p.k,color:p.color,model:g}
    }
  }
  function dispose(label,g){
    g.traverse(o=>o.geometry?.dispose());world.remove(g);pieces.delete(label)
  }
  const motion=tableMotion(canvas,camera,place,targets,badges,reduced)
  const v=new T.Vector3()
  let lit=[]
  function highlight(tiles){
    const ns='http://www.w3.org/2000/svg'
    const layer=document.createElementNS(ns,'svg')
    layer.classList.add('yieldHex')
    overlay.prepend(layer)
    lit=tiles.map(tile=>{
      const hex=document.createElementNS(ns,'polygon')
      layer.append(hex)
      badges[tile.id].element.classList.add('hit')
      return {tile,hex}
    })
    project()
    return ()=>{
      layer.remove()
      lit=[]
      for(const tile of tiles)badges[tile.id].element.classList.remove('hit')
    }
  }
  // Keep the sign near its actual pier. Project the shoreline before fitting
  // signs so rotating the board never swaps which two sites a port serves.
  function projectPorts(w,h,size){
    const small=size<45||w<540
    const tiny=size<27
    overlay.classList.toggle('compactPorts',small)
    const width=tiny?23:small?28:36,height=width
    overlay.style.setProperty('--portHit',width+'px')
    overlay.style.setProperty('--portSize',Math.round(width*.8)+'px')
    const r=canvas.getBoundingClientRect()
    const obstacles=Array.from(document.querySelectorAll('#turnBar,#roster,#playerAid,.diceRack,#supply #cards,#commands .wallet,#commands .order:not(:empty),.seatName:not([hidden]),#bar button,.viewTools'),el=>{
      const b=el.getBoundingClientRect()
      const arriving=el.id==='turnBar'&&el.classList.contains('arriving')
      return {x:b.x-r.left+b.width/2,y:b.y-r.top+b.height/2,dx:b.width/2+4,dy:b.height/2+(arriving?12:5)}
    })
    const hud=obstacles.slice()
    const margin=Math.min(16,Math.max(9,size*.25))
    const shore=nodes.map(n=>{
      v.set(n.x,surface+.097,n.z).project(camera)
      return {x:(1+v.x)*w/2,y:(1-v.y)*h/2,dx:margin,dy:margin}
    })
    obstacles.push(...shore)
    for(const {el,port,line} of landings){
      v.set(port.x,.28,port.z).project(camera)
      const x=(1+v.x)*w/2,y=(1-v.y)*h/2
      const [a,b]=port.ends.map(id=>shore[id])
      // When zoomed right in, don't pin a distant pier to an unrelated shore.
      el.hidden=x < -width/2||x > w+width/2||y < -height/2||y > h+height/2
      line.toggleAttribute('hidden',el.hidden)
      if(el.hidden)continue
      let px=x,py=y,best=Infinity
      const near=obstacles.filter(o=>Math.abs(o.x-x)<width/2+o.dx+50&&Math.abs(o.y-y)<height/2+o.dy+50)
      // Search outward only if the projected sign covers a road junction.
      for(let step=0;step<=10&&best>step*step*16;step++){
        for(let i=0;i<(step?16:1);i++){
          const angle=i*Math.PI/8
          const u=Math.min(w-width/2-3,Math.max(width/2+3,x+step*4*Math.cos(angle)))
          const t=Math.min(h-height/2-5,Math.max(height/2+3,y+step*4*Math.sin(angle)))
          let cost=(u-x)**2+(t-y)**2
          for(const o of near){
            const dx=width/2+o.dx-Math.abs(u-o.x),dy=height/2+o.dy-Math.abs(t-o.y)
            if(dx>0&&dy>0)cost+=35*Math.min(dx,dy)**2
          }
          if(cost<best){best=cost;px=u;py=t}
        }
      }
      el.style.left=px+'px';el.style.top=py+'px'
      // Fit the 100 × 30 hover label on the sea side when space allows.
      const gap=width/2+8,side=px<w/2?-1:1,dir=py<h/2?-1:1
      const tipX=Math.max(56,Math.min(w-56,px))-px
      const positions=[[tipX,dir*(gap+15)],[side*(gap+50),0],[tipX,-dir*(gap+15)],[-side*(gap+50),0]]
      const [tx,ty]=positions.find(([dx,dy])=>{
        const x=px+dx,y=py+dy
        if(x<52||x>w-52||y<18||y>h-18)return false
        return !hud.some(o=>Math.abs(o.x-x)<o.dx+50&&Math.abs(o.y-y)<o.dy+15)
      })||positions[2]
      el.style.setProperty('--tipX',tx+'px')
      el.style.setProperty('--tipY',ty+'px')
      line.setAttribute('points',a.x+','+a.y+' '+px+','+py+' '+b.x+','+b.y)
      obstacles.push({x:px,y:py,dx:width/2+4,dy:height/2+6})
    }
  }
  function project(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    const size=pixelsPerUnit(camera,w)
    // At room scale, shrink tokens and hit areas with the spacing of the sites.
    const tokenSize=(min,max,ratio)=>Math.min(max,size*.5,Math.max(min,size*ratio))
    overlay.style.setProperty('--label',tokenSize(12,21,.33)+'px')
    for(const {tile,hex} of lit){
      const pts=Array.from({length:6},(_,i)=>{
        const a=i*Math.PI/3
        v.set(tile.x+radius*.96*Math.sin(a),surface,tile.z+radius*.96*Math.cos(a)).project(camera)
        return (1+v.x)*w/2+','+(1-v.y)*h/2
      })
      hex.setAttribute('points',pts.join(' '))
    }
    marker.rotation.set(-.095,Math.atan2(camera.position.x,camera.position.z),0,'YXZ')
    if(docks.visible){
      v.set(desert.x,surface+.045,desert.z).project(camera)
      sandLabel.style.left=(1+v.x)*w/2+'px'
      sandLabel.style.top=(1-v.y)*h/2+Math.min(22,size*.52)+'px'
      projectPorts(w,h,size)
    }
    const dot=tokenSize(13,22,.354)
    overlay.style.setProperty('--dot',dot+'px')
    overlay.style.setProperty('--hit',Math.min(44,size*.78)+'px')
    for(const o of [...badges,...targets]){
      const {element,x,y,z}=o
      v.set(x,y,z)
      let ratio=1
      if(camera.isPerspectiveCamera){
        const depth=-v.applyMatrix4(camera.matrixWorldInverse).z
        ratio=Math.min(1.14,pixelsPerUnit(camera,w,depth)/size)
        element.style.scale=ratio
        v.set(x,y,z)
      }
      v.project(camera)
      o.px=(1+v.x)*w/2;o.py=(1-v.y)*h/2;o.offset=null
      element.style.left=o.px+'px'
      element.style.top=o.py+(element.classList.contains('blocked')?size*.48:0)+'px'
      if(o.kind==='road'){
        const a=nodes[o.where.a]
        v.set(a.x,y,a.z).project(camera)
        const dx=(1+v.x)*w/2-o.px,dy=(1-v.y)*h/2-o.py
        element.style.setProperty('--heading',Math.atan2(dy,dx)+'rad')
        element.style.setProperty('--length',Math.max(16,Math.hypot(dx,dy)*1.42/ratio)+'px')
      }
    }
  }
  function paint(t,buttons){
    change=null
    for(const [key,g] of pieces)if(!(key[0]==='e'?t.roads:t.houses)[key.slice(1)])dispose(key,g)
    sync('h',t.houses,'house');sync('e',t.roads,'road')
    overlay.style.setProperty('--active-player',colors[t.brushColor??t.seats?.[t.turn]?.color]||'#247756')
    const sum=t.dice[0]+t.dice[1]
    dunes.visible=docks.visible=!!t.ports
    sandLabel.hidden=!t.ports||t.phase==='pirate'&&t.pirate!==desert.id
    moveRobber(terrain[t.pirate])
    links.toggleAttribute('hidden',!t.ports)
    for(const {el,port,line} of landings){
      line.classList.remove('lit')
      el.classList.remove('prospect','peek')
      el.hidden=!t.ports
      if(!t.ports)continue
      const mine=ownsPort(t,t.localPlayer,port)
      const owner=port.ends.map(i=>t.houses[i]).find(Boolean)
      el.classList.toggle('myPort',mine)
      el.classList.toggle('taken',!!owner)
      el.style.setProperty('--owner',owner?colors[owner.color]:'transparent')
      const label=port.name+' '+port.rate+':1'+(mine?' · 你已开通':owner?' · '+t.seats[owner.color].name+' 已开通':' · 在任一栈桥端点建村开通')
      el.setAttribute('aria-label',label)
    }
    badges.forEach(({element},i)=>{
      const roll=t.phase?rollOf(fields[i]):fields[i].roll
      element.firstChild.nodeValue=roll
      element.dataset.pips='•'.repeat(Math.max(0,6-Math.abs(7-roll)))
      element.title=goods[fields[i].kind]+' · '+roll+' 点'
      element.classList.toggle('blocked',i===t.pirate)
      element.classList.toggle('likely',!!t.phase&&(roll===6||roll===8))
      element.classList.toggle('hit',i!==t.pirate&&roll===sum)
      element.classList.remove('adjacent')
    })
    for(const item of targets)item.element.remove()
    targets.length=0
    for(const {where,label,action,kind} of buttons){
      const element=document.createElement('button')
      element.className='spot '+kind
      element.setAttribute('aria-label',label)
      element.title=label
      if(kind==='pirate')element.textContent=where===desert?'沙':rollOf(where)
      element.onclick=action
      overlay.append(element)
      const entry={element,where,kind,x:where.x,z:where.z,y:surface+.097}
      targets.push(entry)
      element.addEventListener('focus',()=>motion.focused(entry))
      element.addEventListener('pointerenter',()=>motion.focused(entry))
      element.addEventListener('pointerdown',()=>motion.focused(entry))
    }
    project()
    motion.sync(t,t.serial===previousSerial+1?change:null)
    previousSerial=t.serial
  }
  return {overlay,paint,project,highlight,animate,liftPiece:motion.liftPiece,throwDice:motion.throwDice,finishRoll:motion.finishRoll}
}

// Rounded edges have continuous normals, and the six faces keep their physical
// relationship throughout the throw. The pips are part of each rotating die.
function makeDie(color){
  const root=new T.Group(),shell=new T.BoxGeometry(1,1,1,12,12,12)
  const {position,normal}=shell.attributes
  const vertex=new T.Vector3(),corner=new T.Vector3()
  for(let i=0;i<position.count;i++){
    vertex.fromBufferAttribute(position,i)
    corner.copy(vertex).clampScalar(-.395,.395)
    vertex.sub(corner).normalize()
    normal.setXYZ(i,vertex.x,vertex.y,vertex.z)
    corner.addScaledVector(vertex,.105)
    position.setXYZ(i,corner.x,corner.y,corner.z)
  }
  root.add(new T.Mesh(shell,new T.MeshStandardMaterial({color,roughness:.37})))
  const ink=new T.MeshStandardMaterial({color:0x38251e})
  const red=new T.MeshStandardMaterial({color:0xca3524})
  const dot=new T.CircleGeometry(1,24)
  const pips=['','4','08','048','0268','02468','023568']
  const faces=[null,[0,0],[0,1],[-1,0],[1,0],[0,-1],[0,2]]
  const top=[]
  for(let n=1;n<=6;n++){
    const face=new T.Group()
    face.rotation.set(...faces[n].map(a=>a*Math.PI/2),0)
    root.add(face)
    top[n]=face.quaternion.clone().invert()
    for(const i of pips[n]){
      const mark=new T.Mesh(dot,n===1?red:ink)
      mark.position.set((i%3-1)*.257,(1-Math.floor(i/3))*.257,.501)
      mark.scale.setScalar(n===1?.119:.082)
      face.add(mark)
    }
  }
  return {root,top}
}

const clamp01=x=>Math.min(1,Math.max(0,x))
const smooth=x=>x*x*(3-2*x)
function tumble(die,n,i,t){
  const s=i?1:-1
  // Three successively shorter flights, then a final wobble as the die settles.
  const arcs=[[0,.60,113],[.60,.85,20],[.85,.96,4]]
  let rise=0
  for(const [lo,hi,h] of arcs){
    const u=clamp01((t-lo)/(hi-lo))
    rise+=4*h*u*(1-u)
  }
  const travel=(1-t)**2
  const scale=91+rise*.12
  const spin=Math.PI*2*(1-t)**1.45
  const wobble=Math.sin(35*t)*Math.max(0,1-t)*.35
  // At the first landing the dice glance off each other, then separate.
  const contact=Math.max(0,1-Math.abs(t-.60)/.24)
  const recoil=contact*contact
  die.root.position.set(s*(66+39*travel-14*recoil),-20+rise-109*travel+s*16*recoil,0)
  die.root.scale.setScalar(scale)
  die.root.rotation.set(.24+spin*(i?1.7:2.1)+wobble,s*.23+spin*(i?1.4:-1.75),s*-.14+s*spin*.76+s*.26*recoil)
  die.root.quaternion.multiply(die.top[n])
  return rise
}

// A small transparent foreground viewport keeps the floating piece above the
// HTML labels and projects back onto a real junction after a camera move.
function tableMotion(canvas,camera,place,targets,badges,reduced){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
  renderer.setPixelRatio(Math.min(1.7,devicePixelRatio))
  renderer.setSize(480,360,false)
  const layer=renderer.domElement,scene=new T.Scene()
  // Three.js sets inline display:block, which otherwise overrides hidden after a handoff.
  layer.style.removeProperty('display')
  layer.id='tableMotion';layer.hidden=true;layer.setAttribute('aria-hidden','true')
  const lens=new T.OrthographicCamera(-240,240,180,-180,.1,1200)
  lens.position.z=600
  const key=new T.DirectionalLight(0xfff3dd,2.1)
  key.position.set(-4,8,6)
  const rim=new T.DirectionalLight(0xffddba,1.3)
  rim.position.set(1,3,-4)
  scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xe2b797,1.78))
  const preview=new T.Group(),rotation=new T.Quaternion()
  const pair=[makeDie(0xfff1cf),makeDie(0xffbc43)]
  scene.add(preview,...pair.map(d=>d.root))
  const veil=document.createElement('section')
  veil.id='diceStage';veil.hidden=true;veil.setAttribute('role','status')
  veil.innerHTML='<div class="thrower"><i></i><b></b></div><div class="diceSpace"><i></i><i></i></div><div class="callout"><b></b><span></span></div>'
  const shadow=document.createElement('div')
  shadow.id='placeShadow';shadow.hidden=true
  const caption=document.createElement('div')
  caption.id='pieceCaption';caption.hidden=true
  caption.setAttribute('aria-hidden','true')
  document.body.append(veil,shadow,layer,caption)
  const outlines=new Map()
  const cache=new Map()
  let brush,drop,roll,point,last=0,started=0,x=0,y=0
  const reducedMotion=()=>reduced.matches
  function select(kind,color){
    const label=kind+color
    if(preview.name===label)return
    if(!cache.has(label)){
      const o=place(kind==='road'?'road':'house',0,{k:kind,color})
      o.position.set(0,0,0);o.rotation.set(0,0,0)
      cache.set(label,o)
      const corners=[]
      o.updateMatrixWorld()
      o.traverse(child=>{
        if(!child.isMesh)return
        child.geometry.computeBoundingBox()
        const {min,max}=child.geometry.boundingBox
        for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
          corners.push(new T.Vector3(x,y,z).applyMatrix4(child.matrixWorld))
      })
      outlines.set(label,corners)
    }
    preview.clear();preview.add(cache.get(label));preview.name=label
    caption.textContent=kinds[kind]
    caption.style.setProperty('--player',colors[color])
    started=performance.now()
  }
  function sync(t,change){
    const kind=targets[0]?.kind
    const color=t.brushColor??t.seats?.[t.turn]?.color
    const before=brush
    brush=['village','city','road'].includes(kind)&&color!=null?{kind,color}:null
    if(before?.kind!==kind||change||!brush){point=null;pickup=null}
    else if(point?.where)point=targets.find(o=>o.where===point.where)
    if(change&&!reducedMotion()){
      if(drop)drop.model.visible=true
      drop={...change,when:performance.now(),offset:point?.offset}
      change.model.visible=false
    }
    if(!before&&brush&&!change)liftPiece(document.getElementById(kind)||document.querySelector('.setupSteps .placing'))
    if(!brush)delete layer.dataset.brush
    else layer.dataset.brush=kind
  }
  let pickup
  function liftPiece(el){
    if(!el||!brush||reducedMotion()||document.hidden)return
    const r=el.getBoundingClientRect()
    pickup={x:r.left+r.width/2,y:r.top+r.height/2,when:performance.now()}
  }
  const pointerRay=new T.Raycaster(),boardPlane=new T.Plane(new T.Vector3(0,1,0),-surface)
  function aim(e){
    if(!brush||roll)return
    if(e.buttons){point=null;return}
    if(e.pointerType==='touch')return
    const r=canvas.getBoundingClientRect()
    if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom||
      !(e.target===canvas||e.target.classList.contains('spot'))){point=null;return}
    const px=e.clientX-r.left,py=e.clientY-r.top
    pointerRay.setFromCamera({x:px/r.width*2-1,y:1-py/r.height*2},camera)
    const onBoard=pointerRay.ray.intersectPlane(boardPlane,v)&&Math.hypot(v.x,v.z)<6.5
    point=targets.find(o=>o.element===e.target)||(onBoard?{px,py}:null)
  }
  document.addEventListener('pointermove',aim)
  canvas.addEventListener('pointerdown',()=>{point=null})
  document.addEventListener('pointerleave',()=>{point=null})
  const v=new T.Vector3(),q=new T.Quaternion(),axis=new T.Vector3(0,1,0)
  const focused=o=>{point=o}
  // Prefer the space just above the anchor. Score the two sides and lower
  // corners too, so a large preview can move clear of other choices.
  function offsetFor(r,px,py,half,height,pad,banner){
    const obstacles=[...document.querySelectorAll('#roster,#cards,.diceRack,.viewTools,#commands,#seats,.seatName:not([hidden]),.harbor:not([hidden]),#playerAid')].map(el=>el.getBoundingClientRect())
    const side=half+pad*.72
    const candidates=[[0,-pad],[-side,-pad],[side,-pad],[-side,height*.42],[side,height*.42],[-side,height*.86],[side,height*.86],[0,height+pad]]
    let best=Infinity,result
    for(const [dx,dy] of candidates){
      const cx=Math.max(half+4,Math.min(innerWidth-half-4,px+dx))
      const limit=banner&&banner.top<innerHeight/2&&cx+half>banner.left&&cx-half<banner.right?banner.bottom+9:7
      const bottom=Math.max(limit+height,Math.min(r.bottom-28,py+dy))
      const left=cx-half,right=cx+half,top=bottom-height,base=bottom+24
      let score=Math.abs(dx)*.018+(dy>0?2:0)
      function covers(x,y,d){return x>left-d&&x<right+d&&y>top-d&&y<base+d}
      if(covers(px,py,11))score+=500
      for(const o of badges){
        if(covers(r.left+o.px,r.top+o.py,14))score+=o.element.classList.contains('adjacent')?14:4
      }
      for(const o of targets){
        if(covers(r.left+o.px,r.top+o.py,10))score+=3
      }
      for(const rect of obstacles){
        if(right>rect.left&&left<rect.right&&top<rect.bottom&&base>rect.top)score+=90
      }
      if(score<best){best=score;result={x:cx-px,y:bottom-py}}
    }
    return result
  }
  // The preview follows a screen-space anchor. Keep the selected junction
  // visible, even when the piece would hit the turn banner at the far coast.
  function drawPreview(ms){
    const dt=ms-last
    last=ms
    const t=drop?clamp01((ms-drop.when)/345):0
    if(drop&&t>=1){drop.model.visible=true;drop=null}
    const active=drop||brush
    if(!active||document.querySelector('dialog[open]')||!canvas.clientWidth){
      layer.hidden=shadow.hidden=caption.hidden=true
      return
    }
    const {kind,color}=active
    select(kind,color)
    const r=canvas.getBoundingClientRect()
    const depth=drop&&camera.isPerspectiveCamera?-v.copy(drop.model.position).applyMatrix4(camera.matrixWorldInverse).z:undefined
    const zoom=pixelsPerUnit(camera,r.width,depth)
    const compact=r.width<690||r.height<410
    const size=Math.min(compact ? .62:1,Math.max(.46,zoom/59))
    const road=kind==='road'
    const target=drop?.where||point?.where
    const bob=reducedMotion()?0:Math.sin(ms*.003)*3*size
    let px=r.left+r.width/2+Math.min(r.width*.348,r.height*.58)
    let py=r.top+r.height*.81
    if(document.body.dataset.screen==='game'){
      const tall=r.width<=850&&r.height>r.width
      px=r.left+r.width*(tall ? .87 : .735)
      py=r.bottom-(tall?Math.min(218,Math.max(185,r.height*.292)):Math.max(181,r.height*.23))
      if(!tall&&r.height<=630)py=r.bottom-94
    }else if(compact&&r.width<360){px=innerWidth-40;py=r.bottom-27}
    if(drop){
      v.copy(drop.model.position).project(camera)
      px=r.left+(1+v.x)*r.width/2;py=r.top+(1-v.y)*r.height/2
    }else if(point){px=r.left+point.px;py=r.top+point.py}
    if(pickup){
      const k=smooth(clamp01((ms-pickup.when)/325))
      if(drop||point||k>=1)pickup=null
      else{
        px=k*px+(1-k)*pickup.x
        py=k*py+(1-k)*pickup.y-30*Math.sin(Math.PI*k)
      }
    }
    const contact=drop?smooth(t):0
    const initial=road?99:kind==='city'?101:112
    const scale=initial+(zoom/size-initial)*contact
    preview.rotation.set(road ? .58:.42,road?0:-.48,road ? .12:0)
    if(target){
      q.copy(camera.quaternion).invert()
      if(road){
        const a=target.angle-Math.PI*Math.round(target.angle/Math.PI)
        q.multiply(rotation.setFromAxisAngle(axis,a))
      }
      preview.quaternion.slerp(q,road?1:.12+.88*contact)
    }
    preview.scale.setScalar(scale)
    if(road){
      preview.scale.y*=1+.62*(1-contact)
      preview.scale.z*=1+.44*(1-contact)
    }
    const intro=reducedMotion()?1:clamp01((ms-started)/180)
    preview.scale.multiplyScalar(.8+.2*smooth(intro))
    // Project the model's bounding boxes. In particular, a nearly vertical
    // road needs more headroom than one parallel to the bottom of the screen.
    let low=Infinity,high=-Infinity,wide=0
    for(const vertex of outlines.get(preview.name)){
      v.copy(vertex).multiply(preview.scale).applyQuaternion(preview.quaternion)
      wide=Math.max(wide,Math.abs(v.x))
      low=Math.min(low,v.y);high=Math.max(high,v.y)
    }
    const height=(high-low)*size
    const banner=document.getElementById('turnBar')?.getBoundingClientRect()
    const ceiling=banner&&banner.top<innerHeight/2&&px>banner.left-70*size&&px<banner.right+70*size?banner.bottom+8:Math.max(9,r.top)
    const pad=compact?36:48
    const anchor=drop||point
    if(target&&!anchor.offset){
      const half=Math.max(compact?27:35,wide*size)
      anchor.offset=offsetFor(r,px,py,half,height,pad,banner)
    }
    const margin=Math.max(41,70*size)
    const cx=target?px+anchor.offset.x:Math.max(margin,Math.min(innerWidth-margin,px))
    const bottom=(target?py+anchor.offset.y:Math.max(ceiling+height+3,py-(point?pad-8:6)))+bob
    const goalX=cx+(px-cx)*contact
    const goalY=bottom+low*size+(py-bottom-low*size)*contact
    const slide=layer.hidden||dt>180||reducedMotion()?1:1-Math.exp(-dt/(drop?22:38))
    x+=(goalX-x)*slide;y+=(goalY-y)*slide
    preview.position.set(0,0,0)
    preview.visible=true
    pair.forEach(d=>d.root.visible=false)
    layer.hidden=false
    layer.style.width=480*size+'px'
    layer.style.transform='translate3d('+(x-240*size)+'px,'+(y-180*size)+'px,0)'
    caption.hidden=!!drop
    shadow.hidden=!target||!!drop
    if(!drop){
      const labelY=y-low*size+4
      caption.style.transform='translate3d('+x+'px,'+labelY+'px,0)'
      if(target){
        const dx=x-px,dy=labelY+(compact?9:12)-py
        shadow.style.transform='translate3d('+px+'px,'+py+'px,0) rotate('+Math.atan2(dy,dx)+'rad)'
        shadow.style.width=Math.max(0,Math.hypot(dx,dy)-8)+'px'
      }
    }
    renderer.render(scene,lens)
  }
  function finishRoll(){
    if(!roll)return
    const {resolve}=roll
    clearTimeout(roll.timer)
    roll=null
    veil.hidden=layer.hidden=true
    document.body.append(layer)
    document.body.removeAttribute('data-rolling')
    document.querySelectorAll('[data-roll-lock]').forEach(el=>{el.inert=false;delete el.dataset.rollLock})
    resolve()
  }
  function throwDice(dice,who,color,resultText){
    if(document.hidden||reducedMotion()||document.querySelector('dialog[open]'))return Promise.resolve()
    finishRoll()
    if(drop){drop.model.visible=true;drop=null}
    preview.visible=false;caption.hidden=true
    pair.forEach(d=>d.root.visible=true)
    shadow.hidden=true
    veil.querySelector('.diceSpace').append(layer)
    layer.removeAttribute('style')
    veil.querySelector('.thrower b').textContent=who
    veil.style.setProperty('--player',colors[color])
    veil.querySelector('.callout b').textContent='掷骰中…'
    veil.querySelector('.callout span').textContent=''
    document.body.dataset.rolling='throw'
    document.querySelectorAll('#hud,#locations,#tablePanel,#bar').forEach(el=>{
      if(!el.inert){el.inert=true;el.dataset.rollLock=''}
    })
    veil.hidden=layer.hidden=false
    return new Promise(resolve=>{
      roll={dice,caption:resultText,resolve,start:performance.now(),timer:setTimeout(finishRoll,2600)}
      drawRoll(roll.start)
    })
  }
  const shadows=veil.querySelectorAll('.diceSpace i')
  function drawRoll(ms){
    const age=ms-roll.start
    for(let i=0;i<2;i++){
      const t=clamp01((age-85*i)/1000)
      const height=tumble(pair[i],roll.dice[i],i,t)
      const sh=shadows[i]
      sh.style.left=(50+pair[i].root.position.x/4.8)+'%'
      sh.style.opacity=.43-height*.0027
      sh.style.transform='translateX(-50%) scale('+(1+height/230)+')'
    }
    renderer.render(scene,lens)
    if(age>=1085&&!roll.revealed){
      roll.revealed=ms
      document.body.dataset.rolling='result'
      veil.querySelector('.thrower b').textContent=veil.querySelector('.thrower b').textContent.replace(/ *正在掷骰$/,'的点数')
      veil.querySelector('.callout b').textContent='掷出 '+(roll.dice[0]+roll.dice[1])+' 点'
      veil.querySelector('.callout span').textContent=roll.caption
    }
    if(roll.revealed&&ms-roll.revealed>820)finishRoll()
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishRoll()})
  return {sync,focused,liftPiece,throwDice,finishRoll,frame(ms){
    const placing=drop&&!drop.model.visible
    if(roll)drawRoll(ms)
    else drawPreview(ms)
    return placing&&(!drop||drop.model.visible)
  }}
}

// Only animate a newly observed roll. While it plays, keep the previous
// snapshot on screen, including the wallet, history and board production.
export function presentRolls(view,show,describe,distribute){
  const queue=[]
  let previous,busy=false
  return async function receive(msg){
    queue.push(msg)
    if(busy)return
    busy=true
    try{
      while(queue.length){
        const next=queue.shift()
        const roll=previous&&describe(previous,next)
        if(roll){
          await view.throwDice(...roll)
          await distribute?.(previous,next)
        }
        previous=next
        show(next)
        // A bot may already have acted. Keep each placement visible without
        // allowing an obsolete action to be sent from a buffered snapshot.
        if(queue.length&&!document.hidden){
          const blocked=document.querySelectorAll('#hud,#locations,#tablePanel')
          blocked.forEach(el=>el.inert=true)
          await new Promise(resolve=>setTimeout(resolve,queue.length>4?45:180))
          blocked.forEach(el=>el.inert=false)
        }
      }
    }finally{
      busy=false
    }
  }
}
