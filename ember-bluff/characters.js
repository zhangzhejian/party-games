import * as THREE from 'three'

const ball = new THREE.SphereGeometry(1, 24, 16)
const barrel = new THREE.CylinderGeometry(1, 1, 1, 32)
const point = new THREE.ConeGeometry(1, 1, 16)
const ring = new THREE.TorusGeometry(1, .085, 8, 40)
const box = new THREE.BoxGeometry()
const brass = 0xe7a248, gold = 0xffce6f, ink = 0x211823, ivory = 0xffe6bd
const leather = 0x54322a, cherry = 0xa72b40
const finishes = new Map()
function finish(color) {
  if (!finishes.has(color)) {
    const metal = color === brass || color === gold
    const gloss = color === ink || color === 0x2b9399
    finishes.set(color, new THREE.MeshStandardMaterial({
      color, metalness: metal ? .54 : .04, roughness: gloss ? .18 : metal ? .31 : .68,
      emissive: color === 0xffffff ? 0xffffff : 0x000000, emissiveIntensity: .6,
    }))
  }
  return finishes.get(color)
}

// Batch repeated pieces within each rigid part, preserving independent head and eyelid motion.
function joint(parent, x=0, y=0, z=0) {
  const obj = new THREE.Group()
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
function sculpt(parent) {
  const parts = new Map()
  function shape(geometry, color, x,y,z, w,h,d, roll=0, pitch=0, yaw=0) {
    const key = geometry.id + '/' + color
    if (!parts.has(key)) parts.set(key,{geometry,color,matrices:[]})
    parts.get(key).matrices.push(new THREE.Matrix4().compose(
      new THREE.Vector3(x,y,z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll)),
      new THREE.Vector3(w,h,d)
    ))
  }
  return {
    oval: (...p) => shape(ball,...p),
    disc: (...p) => shape(barrel,...p),
    spike: (...p) => shape(point,...p),
    rim: (c,x,y,z,r) => shape(ring,c,x,y,z,r,r,r),
    card: (...p) => shape(box,...p),
    build() {
      for (const { geometry,color,matrices } of parts.values()) {
        const mesh = new THREE.InstancedMesh(geometry,finish(color),matrices.length)
        matrices.forEach((m,i) => mesh.setMatrixAt(i,m))
        mesh.castShadow = mesh.receiveShadow = true
        parent.add(mesh)
      }
    }
  }
}

export function character(index) {
  const owl = index === 0, frog = index === 1
  const fur = [0xb5532c,0x76aa57,0x42506b][index]
  const light = [0xffcb83,0xd9e78d,0xaab5cd][index]
  const suit = [0x334372,0x912c3a,0x166562][index]
  const trim = [0x536899,0xc35443,0x36978b][index]
  const iris = [0xffae32,0xfbd35f,0x75eddb][index]
  const root = new THREE.Group()
  const torso = joint(root)
  const head = joint(torso,0,.92,.04)
  const {oval,disc,build} = sculpt(torso)
  oval(suit,0,.17,0,.52,.5,.35)
  oval(ivory,0,.33,.09,.32,.34,.29)
  disc(leather,0,.59,0,.29,.24,.25)
  for(const s of [-1,1]) {
    oval(trim,.235*s,.325,.265,.105,.317,.062,-s*.57)
    oval(brass,.181*s,.236,.329,.011,.18,.015,-s*.57)
    oval(suit,.475*s,.22,.062,.179,.289,.178,.62*s)
  }
  for(let i=0;i<3;i++) oval(brass,0,.236-i*.094,.387-i*.01,.034,.034,.021)
  if (owl) {
    for(const s of [-1,1]) {
      oval(cherry,.126*s,.468,.392,.119,.103,.06,.33*s)
      oval(0x73152d,.093*s,.47,.444,.068,.027,.014,.23*s)
    }
    oval(cherry,0,.469,.435,.069,.078,.049)
    oval(gold,0,.47,.48,.028,.03,.012)
  } else if(frog) {
    oval(0xd68a35,0,.375,.374,.095,.183,.06,-.15)
    oval(gold,0,.455,.413,.084,.082,.057)
    oval(0x216566,0,.455,.456,.054,.054,.028)
  } else {
    oval(cherry,0,.51,0,.44,.14,.397)
    oval(0xd04644,0,.437,.033,.414,.09,.395)
    oval(cherry,-.21,.267,.35,.101,.228,.056,-.325)
    oval(gold,-.206,.392,.416,.058,.058,.02)
  }
  build()

  const arms = []
  for(const s of [-1,1]) {
    const hand = joint(root,s*.405,.089,.568)
    // The forearm spans elbow to wrist. The cuff follows the wrist without stretching.
    const sleeve = joint(root)
    const cuff = joint(root)
    const cloth = sculpt(sleeve)
    cloth.oval(suit,0,0,0,.155,.147,.58)
    cloth.build()
    const band = sculpt(cuff)
    band.oval(leather,0,0,0,.157,.139,.081)
    band.oval(brass,0,0,.023,.156,.138,.046)
    band.oval(gold,.022*s,.119,.036,.036,.025,.034)
    band.build()
    arms.push({s,hand,sleeve,cuff,elbow:new THREE.Vector3(.566*s,.125,.104)})
    const p = sculpt(hand)
    p.oval(fur,0,0,0,.155,.105,.14)
    for(let i=-1;i<=1;i++) {
      const x = i*.076, z = .09-i*i*.025
      p.oval(fur,x,-.016,z,.063,.073,.103)
      if(owl) p.spike(ivory,x,-.046,z+.1,.033,.091,.033,0,2.25)
      if(frog) p.oval(light,x,-.041,z+.09,.05,.039,.052)
    }
    p.oval(fur,-.121*s,.017,.018,.07,.075,.085)
    p.build()
  }

  const h = sculpt(head)
  const eyes = []
  function eye(s,x,y,z,r) {
    const socket = joint(head,s*x,y,z)
    eyes.push(socket)
    const e = sculpt(socket)
    e.oval(ink,0,0,0,r,r,.068)
    const dx = -.014*s
    e.oval(iris,dx,0,.033,r*.822,r*.847,.061)
    e.oval(ink,dx,.002,.061,r*(owl?.585:frog?.655:.354),r*(frog?.449:.725),.051)
    e.oval(0xffffff,dx-.038,.039,.106,.026,.026,.012)
    e.oval(0xffffff,dx+.021,.014,.112,.011,.011,.007)
    e.build()
  }
  if(owl) {
    h.oval(fur,0,.062,0,.515,.478,.39)
    for(const s of [-1,1]) {
      h.spike(fur,s*.363,.371,.015,.154,.474,.137,-s*.536)
      h.spike(0xe9984d,s*.347,.375,.092,.103,.326,.088,-s*.536)
      h.oval(light,s*.188,.055,.275,.256,.307,.126,-s*.405)
      h.oval(ivory,s*.186,.096,.342,.21,.221,.079)
      eye(s,.188,.104,.403,.144)
      h.oval(0x783026,s*.212,.272,.402,.24,.053,.055,s*.344)
      for(let j=0;j<3;j++) h.oval(0xd78845,s*(.164+.065*j),-.137+.021*j,.386-.012*j,.022,.039,.014,s*.4)
    }
    h.spike(0xcd6823,0,-.067,.438,.077,.192,.074,Math.PI,-.3)
    h.oval(gold,0,-.016,.447,.079,.074,.085)
    h.rim(brass,.188,.104,.506,.182)
    h.oval(gold,.359,.048,.508,.032,.036,.022)
    for(let i=0;i<10;i++) h.oval(brass,.368+.015*Math.sin(.52*i),.028-.036*i,.495-.021*i,.014,.02,.013)
    // Miniature academic cap
    h.disc(suit,0,.465,0,.224,.162,.21)
    h.disc(brass,0,.434,0,.231,.032,.216)
    h.card(suit,0,.56,0,.446,.051,.446,0,.065,.65)
    h.oval(brass,0,.595,0,.035,.022,.035)
  } else if(frog) {
    h.oval(fur,0,-.02,0,.548,.359,.409)
    h.oval(light,0,-.158,.126,.485,.223,.329)
    h.oval(0x446032,0,-.084,.125,.5,.161,.351)
    h.oval(fur,0,-.031,.133,.527,.186,.348)
    for(const s of [-1,1]) {
      h.oval(fur,.267*s,.152,.114,.218,.241,.211)
      h.oval(light,.267*s,.176,.218,.181,.177,.126)
      eye(s,.267,.176,.303,.148)
      h.oval(0x345532,s*.084,.038,.459,.021,.026,.017,-s*.36)
      h.oval(0xda9865,s*.354,-.054,.394,.078,.039,.024,0,0,.56*s)
      for(let i=0;i<3;i++) h.oval(0x426f40,s*(.414+.033*i),.004-.031*i,.339-.044*i,.022,.021,.018)
    }
    h.oval(ink,0,.392,-.082,.332,.247,.286)
    h.disc(leather,0,.35,-.073,.339,.093,.294)
    h.disc(gold,0,.309,-.068,.348,.028,.302)
    h.oval(ink,0,.291,-.069,.447,.036,.37)
    h.card(ivory,-.189,.469,.157,.154,.21,.011,.325,0,-.39)
    h.card(cherry,-.189,.476,.166,.06,.06,.011,1.11,0,-.39)
  } else {
    h.oval(fur,0,.035,0,.481,.43,.378)
    for(const s of [-1,1]) {
      h.spike(fur,s*.337,.354,.045,.2,.531,.149,-s*.372)
      h.spike(0xe4868a,s*.348,.358,.102,.129,.364,.111,-s*.372)
      h.oval(light,s*.089,-.105,.322,.16,.114,.085)
      h.oval(light,s*.21,.213,.339,.104,.029,.026,-s*.258)
      eye(s,.19,.066,.323,.128)
      for(let i=0;i<3;i++) {
        h.oval(ink,s*.123,-.104+i*.025,.402,.009,.009,.01)
        h.oval(ivory,s*.377,-.098+i*.043,.356,.184,.006,.008,s*(i-1)*.192,0,.245*s)
        h.oval(ink,s*.417,.016-i*.052,.176,.088,.017,.025,s*.19,0,s*.73)
      }
    }
    h.oval(0xea8684,0,-.052,.411,.057,.038,.036)
    h.oval(ink,0,-.118,.405,.008,.04,.01)
    h.oval(leather,0,.346,-.036,.381,.211,.341)
    h.oval(0x86442e,0,.344,.011,.409,.069,.336)
    for(const s of [-1,1]) {
      h.oval(brass,s*.134,.377,.325,.134,.134,.069)
      h.oval(0x2b9399,s*.134,.377,.349,.111,.111,.069)
      h.rim(gold,s*.134,.377,.381,.107)
      h.oval(0xc7fff7,s*.134-.031,.423,.405,.048,.013,.011,.518)
    }
  }
  h.build()
  const side = index===2 ? -1 : 1
  root.userData.grip=arms.find(a=>a.s===side).hand
  const axis = new THREE.Vector3(0,0,1)
  const delta = new THREE.Vector3()
  let lean = 0, lastTime
  root.userData.tick = (t,active,action='idle',elapsed=0,liftGun=0) => {
    const dt = lastTime === undefined ? 0 : Math.max(0,t-lastTime)
    lastTime = t
    lean += ((active && action==='idle' ? 1 : 0)-lean)*(1-Math.exp(-6*dt))
    const phase = t*1.7+index*2.7
    const ramp = (a,b) => THREE.MathUtils.smoothstep(elapsed,a,b)
    const beat = (a,b,c,d) => ramp(a,b)-ramp(c,d)
    const accuse = action==='accuse' ? beat(0,.16,.61,.98) : 0
    const thrust = action==='accuse' ? beat(.11,.24,.48,.78) : 0
    const wait = action==='nervous' ? ramp(0,.24) : 0
    const tremble = wait*Math.sin(t*31)
    const relief = action==='safe' ? beat(0,.17,.24,.88) : 0
    const sigh = action==='safe' ? beat(.22,.58,.64,1) : 0
    const away = action==='out' ? ramp(0,.38) : 0
    const bow = action==='out' ? ramp(.18,.84) : 0
    const recoil = action==='out' ? beat(0,.17,.18,.52) : 0

    torso.position.y = .012*Math.sin(phase)*(1-bow)+.028*lean+.09*accuse
      + wait*(.054+.027*Math.sin(t*8))+.13*relief-.08*sigh+.09*recoil-.17*bow
    torso.position.z = .085*thrust-.08*relief-.34*away
    torso.rotation.x = lean*.081+.17*thrust-.09*wait-.23*relief+.12*sigh-.21*recoil+.16*bow
    head.rotation.y = Math.sin(phase*.53)*.106*(1-lean)*(1-bow)+wait*.32*Math.tanh(Math.sin(t*5)*3)+.018*tremble
    head.rotation.z = .031*Math.sin(phase*.77)+lean*(frog?-.069:.069)+.14*accuse-.16*sigh-.21*bow
    head.rotation.x = -.077+.023*Math.sin(phase)+lean*.045*Math.cos(phase*3)
      -.17*accuse+.21*thrust+.24*wait-.27*relief+.24*sigh+.63*bow
    const blink = (t + index*.77) % (3.52+index*.4)
    const open = Math.min(1,.045+Math.abs(blink-.11)*10)
    for(const eye of eyes) eye.scale.y = Math.max(.04,open*(1-.93*bow-.96*relief-.51*sigh)+.13*wait)
    torso.updateMatrix()
    for(const {s,hand,cuff,sleeve,elbow} of arms) {
      const signal = s<0 ? accuse : 0
      const point = s<0 ? thrust : 0
      const lift = s===side ? liftGun : 0
      hand.position.set(
        s*(.405+.2*signal-.31*point+.165*relief+.083*away)+.017*tremble,
        .089+(s<0 ? lean*.034*(1+Math.sin(phase*4)) : 0)+.56*signal-.16*point
          +.18*relief+.064*wait+.024*tremble,
        .568+(s>0 ? lean*.064 : 0)+.31*point-.279*away-.091*relief
      )
      if(lift){
        hand.position.x+=(side*(1.045+.016*Math.sin(t*11))-hand.position.x)*lift
        hand.position.y+=(.86+.014*Math.sin(t*13)-hand.position.y)*lift
        hand.position.z+=(.28-hand.position.z)*lift
      }
      hand.rotation.set(-1.08*signal+1.01*point-.34*lift-.54*relief,.24*point,.17*signal+.08*tremble)
      sleeve.position.copy(elbow).applyMatrix4(torso.matrix)
      delta.subVectors(hand.position,sleeve.position)
      sleeve.scale.z = delta.length()
      sleeve.position.addScaledVector(delta,.5)
      sleeve.quaternion.setFromUnitVectors(axis,delta.normalize())
      cuff.position.copy(hand.position).addScaledVector(delta,-.119)
      cuff.quaternion.copy(sleeve.quaternion)
    }
  }
  root.userData.tick(0,false)
  return root
}
