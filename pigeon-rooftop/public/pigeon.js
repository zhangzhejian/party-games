import * as THREE from "three";
import { ANIM } from "./shared/sim.js";

// 模型面朝 -z，脚底在 y=0，与 shared/sim.js 的朝向约定一致。
const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
const black = new THREE.MeshLambertMaterial({ color: 0x15171c, flatShading: true });
const steel = new THREE.MeshLambertMaterial({ color: 0x3b404a, flatShading: true });

/** 沿环放样：每个环 [z, y, 半宽, 半高, 颜色]。 */
function loft(rings, seg = 9) {
  const pos = [], col = [], c = new THREE.Color();
  const pt = ([z, y, w, h], i) => {
    const a = (i / seg) * Math.PI * 2;
    return [Math.sin(a) * w, y + Math.cos(a) * h, z];
  };
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < seg; i++) {
      const A = pt(rings[r], i), B = pt(rings[r], i + 1), C = pt(rings[r + 1], i + 1), D = pt(rings[r + 1], i);
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      const shade = 0.93 + ((i * 7 + r * 5) % 5) * 0.03;
      c.set(rings[r][4]).multiplyScalar(shade);
      for (let n = 0; n < 6; n++) col.push(c.r, c.g, c.b);
    }
  }
  return { pos, col };
}

function tris(list, color) {
  const c = new THREE.Color(color), pos = list.flat(2), col = [];
  for (let i = 0; i < pos.length / 3; i++) col.push(c.r, c.g, c.b);
  return { pos, col };
}

function geo(...parts) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts.flatMap((p) => p.pos), 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(parts.flatMap((p) => p.col), 3));
  g.computeVertexNormals();
  return g;
}

function eye(x) {
  const g = new THREE.OctahedronGeometry(0.035);
  const p = [...g.attributes.position.array].map((v, i) => v + [x, 0.44, -0.2][i % 3]);
  return tris([p], 0xff9a2e);
}

function build(base, wing, dark) {
  const body = geo(
    loft([ // 尾 → 胸
      [0.78, 0.4, 0.13, 0.025, dark], [0.45, 0.47, 0.17, 0.08, base], [0.2, 0.55, 0.27, 0.23, base],
      [-0.08, 0.6, 0.31, 0.3, base], [-0.3, 0.66, 0.26, 0.28, base], [-0.44, 0.74, 0.15, 0.19, base], [-0.5, 0.78, 0.01, 0.02, base],
    ]),
  );
  const head = geo( // 原点在颈根
    loft([
      [0.1, -0.12, 0.17, 0.12, 0x2f8f7c], [0.02, 0.06, 0.16, 0.13, 0x3aa38a], [-0.04, 0.22, 0.125, 0.11, 0x56957f],
      [-0.07, 0.34, 0.115, 0.1, base], [-0.11, 0.44, 0.125, 0.115, base], [-0.2, 0.45, 0.1, 0.09, base], [-0.26, 0.43, 0.035, 0.035, 0xe9e6df], [-0.4, 0.39, 0.004, 0.004, 0x2a2a2e],
    ]),
    eye(0.105), eye(-0.105),
  );
  const wingGeo = (s) => geo( // 原点在肩，收拢时贴着身体向后
    tris([[[0, 0, -0.18], [0.05 * s, -0.24, 0.05], [0.03 * s, 0.02, 0.3]], [[0.05 * s, -0.24, 0.05], [0.02 * s, -0.17, 0.42], [0.03 * s, 0.02, 0.3]]], wing),
    tris([[[0.03 * s, 0.02, 0.3], [0.02 * s, -0.17, 0.42], [-0.05 * s, -0.12, 0.72]]], dark),
    tris([[[0.056 * s, -0.2, 0.12], [0.05 * s, -0.19, 0.2], [0.045 * s, 0.0, 0.22]]], dark),
  );
  return { body, head, left: wingGeo(-1), right: wingGeo(1) };
}

const PLUMAGE = [
  build(0x9fb0bf, 0xaebccb, 0x4a5563), build(0x7f90a3, 0x8b9bb0, 0x3c4655), build(0xb9c3cc, 0xc6ced6, 0x5a6472),
];
const flight = (s) => geo( // 展开的翅膀
  tris([[[0, 0, -0.2], [0.75 * s, 0.02, -0.16], [0.7 * s, 0, 0.24]], [[0, 0, -0.2], [0.7 * s, 0, 0.24], [0, 0, 0.32]]], 0x95a5b6),
  tris([[[0.75 * s, 0.02, -0.16], [1.2 * s, 0, 0.2], [0.7 * s, 0, 0.24]]], 0x465160),
);
const OPEN_L = flight(-1), OPEN_R = flight(1);
const LEG = geo(tris([
  [[-0.02, 0, 0], [0.02, 0, 0], [0.02, -0.34, 0]], [[-0.02, 0, 0], [0.02, -0.34, 0], [-0.02, -0.34, 0]],
  [[0, -0.33, 0.07], [0.09, -0.34, -0.15], [0.02, -0.34, -0.03]], [[0, -0.33, 0.07], [-0.09, -0.34, -0.15], [-0.02, -0.34, -0.03]],
  [[-0.02, -0.33, 0], [0.02, -0.33, 0], [0, -0.34, -0.2]],
], 0xc8323c));

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
const part = (g, m, s, p) => {
  const x = new THREE.Mesh(g, m);
  x.scale.set(...s);
  x.position.set(...p);
  x.castShadow = true;
  return x;
};

export class Pigeon {
  constructor(id) {
    const look = PLUMAGE[(id * 7) % PLUMAGE.length];
    const mesh = (g) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
    this.root = new THREE.Group();
    this.tilt = new THREE.Group(); // 翻滚、死亡、俯身都绕身体中心
    this.tilt.position.y = 0.5;
    this.root.add(this.tilt);
    this.torso = new THREE.Group();
    this.torso.position.y = -0.5;
    this.tilt.add(this.torso);
    this.torso.add(mesh(look.body));
    this.head = new THREE.Group();
    this.head.position.set(0, 0.82, -0.33);
    this.head.add(mesh(look.head));
    this.torso.add(this.head);
    this.wings = [[look.left, OPEN_L, -1], [look.right, OPEN_R, 1]].map(([fold, open, s]) => {
      const m = mesh(fold);
      m.position.set(0.29 * s, 0.72, -0.08);
      this.torso.add(m);
      return { m, fold, open, s };
    });
    this.legs = [-1, 1].map((s) => {
      const m = mesh(LEG);
      m.position.set(0.11 * s, 0.35, 0);
      this.torso.add(m);
      return m;
    });

    this.disguise = new THREE.Group(); // 礼帽和墨镜，拔枪后才出现
    this.disguise.add(
      part(cyl, black, [0.19, 0.025, 0.19], [0, 0.54, -0.12]), part(cyl, black, [0.12, 0.13, 0.12], [0, 0.61, -0.12]),
      part(boxGeo, black, [0.25, 0.06, 0.05], [0, 0.45, -0.21]),
    );
    this.head.add(this.disguise);
    this.binoc = new THREE.Group();
    this.binoc.add(part(boxGeo, black, [0.1, 0.1, 0.2], [-0.07, 0.45, -0.33]), part(boxGeo, black, [0.1, 0.1, 0.2], [0.07, 0.45, -0.33]));
    this.head.add(this.binoc);
    this.gun = new THREE.Group();
    this.gun.position.set(0.36, 1.0, -0.4);
    this.gun.add(
      part(boxGeo, steel, [0.06, 0.07, 0.42], [0, 0.04, -0.2]), part(cyl, steel, [0.06, 0.13, 0.06], [0, 0.02, 0]),
      part(boxGeo, black, [0.06, 0.2, 0.08], [0, -0.1, 0.07]),
    );
    this.torso.add(this.gun);
    this.phase = id * 1.7;
    this.recoil = 0;
    this.dead = 0;
  }

  pose(anim, props, pitch, t, dt) {
    const a = t + this.phase, gun = !!(props & 1);
    const k = Math.min(1, dt * 12);
    const flap = anim === ANIM.FLY || anim === ANIM.FLAP;
    let tiltX = 0, headX = 0, headY = 0, headZ = -0.33, headTilt = 0, y = 0, legA = 0;

    if (anim === ANIM.WALK || anim === ANIM.RUN) {
      const w = a * (anim === ANIM.RUN ? 20 : 10);
      legA = Math.sin(w) * 0.6;
      headZ += Math.sin(w * 2) * 0.05; // 走路时一探一探的头
      y = Math.abs(Math.sin(w)) * 0.02;
    } else if (anim === ANIM.PECK) {
      tiltX = -0.75;
      headX = -0.75 - Math.max(0, Math.sin(a * 9)) * 0.55;
    } else if (anim === ANIM.PREEN) {
      headY = 2.3 + Math.sin(a * 6) * 0.15;
      headX = -0.5 + Math.sin(a * 14) * 0.08;
    } else if (anim === ANIM.FLY) {
      tiltX = -0.12;
      legA = 1.1;
    } else if (anim === ANIM.IDLE) {
      headY = Math.sin(a * 0.9) > 0.3 ? 0.5 : Math.sin(a * 0.7) < -0.5 ? -0.55 : 0;
    }
    if (gun) headX = pitch * 0.5;

    if (anim === ANIM.ROLL) this.tilt.rotation.x -= dt * 13;
    else if (anim === ANIM.DEAD) {
      this.dead = Math.min(1, this.dead + dt * 4);
      this.tilt.rotation.x = this.dead * Math.PI; // 四脚朝天
    } else this.tilt.rotation.x += (tiltX - this.tilt.rotation.x) * (Math.abs(this.tilt.rotation.x) > 2 ? 1 : k);
    this.tilt.position.y = 0.5 + y - (anim === ANIM.DEAD ? 0.2 * this.dead : 0);

    const h = this.head.rotation;
    h.x += (headX - h.x) * k;
    h.y += (headY - h.y) * k;
    this.head.position.z = headZ;
    this.legs[0].rotation.x = legA;
    this.legs[1].rotation.x = anim === ANIM.FLY ? legA : -legA;
    for (const w of this.wings) {
      w.m.geometry = flap ? w.open : w.fold;
      w.m.rotation.z = flap ? Math.sin(a * 24) * 0.85 * w.s : 0;
    }
    this.recoil = Math.max(0, this.recoil - dt * 5);
    this.gun.rotation.x = pitch + this.recoil * 0.9;
    this.gun.visible = this.disguise.visible = gun;
    this.binoc.visible = !!(props & 2);
  }
}
