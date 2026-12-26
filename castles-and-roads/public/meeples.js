// 米宝：木头小人。界面上的图标和三维模型用同一个轮廓。
import * as THREE from "three";

/** 六种颜色。原版基础盒是前 5 种，粉色来自扩展 */
export const COLORS = [
  { name: "红", hex: "#c8261b" }, { name: "黄", hex: "#f2b91d" }, { name: "绿", hex: "#2d8c3a" },
  { name: "蓝", hex: "#1f62b8" }, { name: "黑", hex: "#2b2a2e" }, { name: "粉", hex: "#ee86ae" },
];

// 右半边轮廓，从头顶到两脚之间，坐标 0–100，y 向下。每段是三次贝塞尔曲线的两个控制点和终点
const HALF = [
  [59, 5, 66, 12, 66, 21], [66, 27, 64, 31, 61, 34], [72, 37, 91, 44, 95, 52], [98, 59, 93, 65, 85, 65], [79, 65, 73, 64, 69, 63],
  [72, 73, 82, 84, 86, 92], [87, 95, 85, 97, 82, 97], [75, 97, 67, 97, 61, 97], [58, 97, 57, 95, 56, 93], [55, 87, 53, 83, 50, 83],
];
/** 全身的曲线：右半边顺着走，左半边对称地倒着走回头顶 */
function outline() {
  const flip = (x) => 100 - x, curves = [...HALF];
  for (let i = HALF.length - 1; i >= 0; i--) {
    const [ax, ay, bx, by] = HALF[i], [ex, ey] = i ? HALF[i - 1].slice(4) : [50, 5];
    curves.push([flip(bx), by, flip(ax), ay, flip(ex), ey]);
  }
  return curves;
}
export const MEEPLE_PATH = `M50 5${outline().map((c) => `C${c.join(" ")}`).join("")}Z`;

const TALL = 0.36, DEEP = 0.15; // 一格宽为 1，和实物的比例差不多

export class Meeples {
  constructor() {
    const s = new THREE.Shape(), u = (x, y) => [((x - 50) / 92) * TALL, ((97 - y) / 92) * TALL];
    s.moveTo(...u(50, 5));
    for (const [a, b, c, d, e, f] of outline()) s.bezierCurveTo(...u(a, b), ...u(c, d), ...u(e, f));
    const bevel = 0.014;
    this.body = new THREE.ExtrudeGeometry(s, { depth: DEEP - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 7 }).translate(0, 0, -DEEP / 2 + bevel);
    this.grain = grain();
    this.paints = new Map();
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blot(), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  }

  paint(hex) {
    if (!this.paints.has(hex)) this.paints.set(hex, new THREE.MeshPhysicalMaterial({ color: hex, map: this.grain, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.35 }));
    return this.paints.get(hex);
  }

  /** 脚下在原点的一个米宝。农夫躺着，其他人站着；turn 是朝向 */
  make(kind, hex, turn) {
    const group = new THREE.Group(), figure = new THREE.Group(), body = new THREE.Mesh(this.body, this.paint(hex)), shade = this.shade.clone();
    body.castShadow = body.receiveShadow = true;
    if (kind === "field") {
      body.rotation.x = -Math.PI / 2;
      body.position.set(0, DEEP / 2, TALL / 2);
      shade.scale.set(1, 1, 1.35);
    }
    figure.add(body);
    figure.rotation.y = shade.rotation.y = turn;
    shade.position.y = 0.003;
    shade.renderOrder = 1;
    group.add(shade, figure);
    group.userData = { figure, shade, lying: kind === "field" };
    return group;
  }
}

/** 木纹：深浅相间的细条 */
function grain() {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), g = c.getContext("2d");
  g.fillStyle = "#f4f0ea";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${i % 3 ? "90,60,30" : "255,255,255"},${0.03 + (i % 7) * 0.012})`;
    g.fillRect(0, (i * 47) % 128, 128, 1 + (i % 3));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(4);
  return t;
}
/** 脚下的一团软影子，让米宝从花哨的插画上跳出来 */
function blot() {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, "rgba(25,14,4,1)");
  r.addColorStop(1, "rgba(25,14,4,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
