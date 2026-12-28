// 舞台：镜头、灯光、动画，把桌上的板块和米宝画出来。不懂规则，也不管网络。
import * as THREE from "three";
import { areasOf, regionAt, turn } from "./shared/areas.js";
import { artOf } from "./shared/tiles.js";
import { COLORS, Meeples } from "./meeples.js";
import { THICK, Tiles, loadTiles, makeTable } from "./tiles.js";

const LIGHT = new THREE.Color("#fff0b0"); // 没有归属的地方打这种光
const CAPACITY = 72, FOV = 30, NEAREST = 4.2, FARTHEST = 64;
const CLOSE = 190; // 凑近看时，一块板块大约占多少像素宽
/** 米宝略微侧身，农夫横躺着。偏多少由格子定，预览和落下后一致 */
const facing = (x, y, region, kind) => 0.45 * Math.sin(x * 12.9 + y * 78.2 + region * 37.7) - (kind === "field" ? Math.PI / 2 : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = {
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  drop: (t) => (t < 0.62 ? (t / 0.62) ** 2.4 : 1 - 0.09 * Math.sin(((t - 0.62) / 0.38) * Math.PI)),
};

export async function loadArt() {
  const [tiles, table] = await Promise.all([loadTiles(), makeTable(), document.fonts.load("700 20px Song", "卡")]);
  return { tiles, table };
}

export class Stage {
  constructor(canvas, art) {
    this.canvas = canvas;
    this.clock = { value: 0 };
    this.tweens = new Set();
    this.pads = { top: 0, right: 0, bottom: 0, left: 0 };
    this.eye = { x: 0, z: 0, d: 9 };
    this.goal = { ...this.eye };
    this.before = null;
    this.steeredAt = -9;
    this.onFrame = this.onTap = this.onHover = () => {};

    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.LinearToneMapping; // 插画印出来是什么颜色，桌上就是什么颜色
    renderer.toneMappingExposure = 0.86;
    this.scene = new THREE.Scene();
    this.scene.environment = roomLight(renderer);
    this.scene.environmentIntensity = 0.5;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 160);
    this.sun = new THREE.DirectionalLight("#fff1d6", 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = 2.4;

    this.ground = new Tiles(art.tiles, this.clock, CAPACITY);
    this.meeples = new Meeples();
    this.board = new THREE.Group(); // 桌上的米宝，换局时一起清掉
    this.scene.add(this.sun, this.sun.target, art.table, this.ground.mesh, this.board);
    this.dust = new Dust(this.scene);
    this.spots = new Spots(this.scene);
    this.ghost = new Ghost(this, art.tiles);
    this.clear();

    this.gestures();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.ratio = Math.min(devicePixelRatio, 2);
    this.resize();
    this.slow = 0;
    this.timer = new THREE.Timer();
    this.timer.connect(document);
    renderer.setAnimationLoop((t) => this.frame(t));
  }

  get now() { return this.clock.value; }

  // ---------- 桌上的东西 ----------

  clear() {
    this.tweens.clear(); // 没演完的一律作废，免得动到新一局的东西
    this.follow = true; // 镜头跟着整张桌面走，玩家自己动过以后就停下
    this.tiles = [];
    this.byCell = new Map();
    this.standing = new Map(); // "第几块:区域" -> 米宝
    this.lit = new Set();
    this.board.clear();
    this.ground.clear();
    this.ghost.hide();
    this.spots.show([]);
  }

  /** 接下来放的这种板块会用哪幅插画。只看桌上已有几块同类的，所以每个人看到的都一样 */
  artOf(type) { return artOf(type, this.tiles.filter((t) => t.type === type).length); }

  /** 放下一块。drop 为真时从空中落下，held 表示已经拿在那一格上方；返回落稳的 Promise */
  addTile(x, y, type, rot, { drop = false, held = false } = {}) {
    const index = this.tiles.length, tile = { x, y, type, rot, index, art: this.artOf(type) }, angle = (-rot * Math.PI) / 2;
    this.tiles.push(tile);
    this.byCell.set(`${x},${y}`, tile);
    this.ground.set(index, tile.art);
    this.ground.pose(index, x, 0, y, angle);
    if (!drop) return Promise.resolve();
    const height = held ? 0.15 : 1.5;
    return this.tween(held ? 0.24 : 0.46, (t) => this.ground.pose(index, x, (1 - ease.drop(t)) * height, y, angle + (held ? 0 : (1 - t) ** 2 * 0.12)), (t) => t)
      .then(() => this.dust.ring(x, y));
  }

  /** 板块上某个区域里米宝站的位置，换算成桌面坐标 */
  spot({ x, y, art, rot }, region) {
    const [u, v] = turn(areasOf(art).stands[region], rot);
    return new THREE.Vector3(x + u - 0.5, 0, y + v - 0.5);
  }

  addMeeple(index, region, color, { drop = false, held = false } = {}) {
    const tile = this.tiles[index], { kind } = tile.type.regions[region], meeple = this.meeples.make(kind, COLORS[color].hex, facing(tile.x, tile.y, region, kind));
    meeple.position.copy(this.spot(tile, region));
    this.board.add(meeple);
    this.standing.set(`${index}:${region}`, meeple);
    this.leanBack(meeple);
    if (drop) this.tween(held ? 0.24 : 0.5, (t) => { meeple.userData.figure.position.y = (1 - ease.drop(t)) * (held ? 0.15 : 1.1); }, (t) => t);
  }
  leanBack({ userData: { figure, lying } }) { if (!lying) figure.rotation.x = this.lean; }
  /** 米宝收工，跳回玩家手里。home 是那位玩家的牌子在屏幕上的位置 */
  removeMeeple(index, region, home) {
    const key = `${index}:${region}`, meeple = this.standing.get(key);
    if (!meeple) return;
    this.standing.delete(key);
    const { x, z } = meeple.position, { figure, shade } = meeple.userData, from = figure.rotation.y;
    shade.visible = false;
    this.tween(0.95, (t) => {
      const to = this.under(home.x, home.y);
      meeple.position.set(mix(x, to.x, t), Math.sin(t * Math.PI) * 1.1, mix(z, to.z, t));
      figure.rotation.y = from + t * Math.PI * 2;
      meeple.scale.setScalar(1 - 0.5 * t ** 3);
    }, ease.inOut).then(() => this.board.remove(meeple));
  }

  /** 一处地形计分：光从 from 向外荡开，color 是得分玩家的颜色 */
  flash(parts, color, from, sparks) {
    const light = color === null ? LIGHT : new THREE.Color(COLORS[color].hex).lerp(LIGHT, 0.4);
    for (const [index, region] of parts) {
      const tile = this.tiles[index], wait = Math.min(1.2, Math.hypot(tile.x - from.x, tile.y - from.y) * 0.09);
      this.tween(1.7, (t) => this.ground.glow(index, region, light, Math.sin(Math.PI * t) ** 0.7), (t) => t, wait);
      const at = this.spot(tile, region);
      this.tween(0.001, () => {}, ease.out, wait + 0.15).then(() => this.dust.burst(at.x, at.z, sparks));
    }
  }
  /** 照亮一处地形，再次调用时上一处熄灭 */
  highlight(parts, color = null) {
    const next = new Set(parts.map(([i, r]) => `${i}:${r}`)), light = color === null ? LIGHT : new THREE.Color(COLORS[color].hex).lerp(LIGHT, 0.25);
    for (const key of this.lit) if (!next.has(key)) this.ground.glow(...key.split(":").map(Number), LIGHT, 0);
    for (const [i, r] of parts) this.ground.glow(i, r, light, 0.7);
    this.lit = next;
  }

  // ---------- 镜头 ----------

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.aim();
  }
  aim() {
    const { top, right, bottom, left } = this.pads, { width: w, height: h, camera } = this;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    const { x, z, d } = this.eye, tilt = mix(0.94, 1.12, clamp((d - NEAREST) / 16, 0, 1)); // 越远越俯视
    this.lean = -0.42 * tilt; // 站着的米宝跟着镜头后仰一点，从高处看也认得出
    for (const m of this.standing.values()) this.leanBack(m);
    camera.position.set(x, Math.sin(tilt) * d, z + Math.cos(tilt) * d);
    camera.lookAt(x, 0, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const span = [5, 8, 12, 18, 28].find((s) => s > d * 0.62) ?? 28, shadow = this.sun.shadow;
    // 影子的范围跟着镜头走，按格取整，移动时影子边缘不会抖
    const sx = Math.round(x), sz = Math.round(z);
    this.sun.position.set(sx - 5.5, 11, sz + 4.4);
    this.sun.target.position.set(sx, 0, sz);
    if (this.span !== span) {
      this.span = span;
      Object.assign(shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 44 });
      shadow.camera.updateProjectionMatrix();
    }
  }
  /** 镜头退到 d 时，屏幕上一个像素相当于桌面多长 */
  unit(d) { return (d * 2 * Math.tan((FOV / 2) * (Math.PI / 180))) / this.height; }
  /** 让宽 w、深 h 的区域放进没被界面挡住的地方，镜头要退多远 */
  distance(w, h) {
    const { top, right, bottom, left } = this.pads, k = this.unit(1);
    return clamp(Math.max(w / (k * (this.width - left - right)), (h * 0.95) / (k * (this.height - top - bottom))), NEAREST, FARTHEST);
  }
  /** 看全所有板块，四周留出 margin 格。近大远小不好直接算，就对着四个角反复修正 */
  overview({ snap = false, margin = 3 } = {}) {
    const xs = this.tiles.map((t) => t.x), ys = this.tiles.map((t) => t.y), m = margin / 2;
    const [x0, x1, y0, y1] = [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...ys) - m, Math.max(...ys) + m];
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => ({ x, y })), range = (list) => [Math.min(...list), Math.max(...list)];
    this.look((x0 + x1) / 2, (y0 + y1) / 2, this.distance(x1 - x0, y1 - y0));
    for (let i = 0; i < 7; i++) {
      const at = corners.map((c) => this.placeOf(c)), [u0, u1] = range(at.map((p) => p.u)), [v0, v1] = range(at.map((p) => p.v));
      const { x, z, d } = this.goal, { top, right, bottom, left } = this.pads, unit = this.unit(d);
      this.look(x + ((u0 + u1) / 2 - 0.5) * unit * (this.width - left - right), z + ((v0 + v1) / 2 - 0.5) * unit * 1.1 * (this.height - top - bottom), d * Math.max(u1 - u0, v1 - v0));
    }
    this.look(this.goal.x, this.goal.z, Math.max(this.goal.d, 1 / (CLOSE * this.unit(1))), snap); // 刚开局时别凑得太近
  }
  look(x, z, d = this.goal.d, snap = false) {
    this.goal = { x, z, d: clamp(d, NEAREST, FARTHEST) };
    if (snap) { this.eye = { ...this.goal }; this.aim(); }
  }
  /** 镜头停稳以后这一格的位置，横竖都是 0–1，超出就是在画面外或被界面挡住 */
  placeOf({ x, y }) {
    const { eye, pads } = this;
    this.eye = this.goal;
    this.aim();
    const p = this.project(new THREE.Vector3(x, 0, y));
    this.eye = eye;
    this.aim();
    return { u: (p.x - pads.left) / (this.width - pads.left - pads.right), v: (p.y - pads.top) / (this.height - pads.top - pads.bottom) };
  }
  /** 让这一格看得见：平时框住所有板块；玩家自己动过镜头后，只在它不在中央一带时才挪。closer 时凑近看，之后用 back() 退回 */
  reveal(x, y, { closer = false } = {}) {
    if (!closer && this.follow) return this.overview();
    if (!closer && this.busy) return;
    const { top, right, bottom, left } = this.pads, { u, v } = this.placeOf({ x, y });
    const near = this.distance((this.width - left - right) / CLOSE, (this.height - top - bottom) / CLOSE);
    const lean = closer && this.goal.d > near * 1.08;
    if (lean) this.before ??= { ...this.goal };
    if (lean || u < 0.2 || u > 0.8 || v < 0.22 || v > 0.78) this.look(x, y, lean ? near : this.goal.d);
  }
  /** 玩家刚自己动过镜头 */
  get busy() { return this.now - this.steeredAt < 6; }
  /** 退回凑近之前的镜头；期间自己动过镜头就保持不变 */
  back() {
    if (this.before) this.goal = this.before;
    this.before = null;
    const last = this.tiles.at(-1);
    if (last) this.reveal(last.x, last.y);
  }
  /** 有格子在画面外时，退到看得见所有板块 */
  ensure(cells) {
    if (this.busy) return;
    const inside = (n) => n > 0.04 && n < 0.96;
    if (!cells.every((c) => { const { u, v } = this.placeOf(c); return inside(u) && inside(v); })) this.overview();
  }
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (0.5 - p.y * 0.5) * this.height };
  }
  /** 屏幕上的一点落在桌面的哪里 */
  under(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect(), { position } = this.camera;
    const ray = new THREE.Vector3(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2, 0.5).unproject(this.camera).sub(position);
    const k = -position.y / ray.y;
    return { x: position.x + ray.x * k, z: position.z + ray.z * k };
  }
  pick(clientX, clientY) {
    const { x, z } = this.under(clientX, clientY), cx = Math.round(x), cy = Math.round(z), tile = this.byCell.get(`${cx},${cy}`);
    return { x: cx, y: cy, tile, region: tile ? regionAt(tile.art, tile.rot, x - cx + 0.5, z - cy + 0.5) : null, clientX, clientY };
  }

  /** 单指或左键拖动平移，双指或滚轮缩放，轻点选择 */
  gestures() {
    const { canvas } = this, fingers = new Map();
    let moved = 0, pinch = null;
    const pan = (dx, dy) => {
      const k = this.unit(this.eye.d);
      this.goal.x -= dx * k;
      this.goal.z -= dy * k * 1.12;
      this.steered();
    };
    const zoom = (factor, clientX, clientY) => {
      const d = clamp(this.goal.d * factor, NEAREST, FARTHEST), p = this.under(clientX, clientY), k = 1 - d / this.goal.d;
      this.goal.x += (p.x - this.goal.x) * k;
      this.goal.z += (p.z - this.goal.z) * k;
      this.goal.d = d;
      this.steered();
    };
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (!fingers.size) moved = 0;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      pinch = null;
    });
    canvas.addEventListener("pointermove", (e) => {
      const last = fingers.get(e.pointerId);
      if (!last) return void (e.pointerType === "mouse" && this.onHover(this.pick(e.clientX, e.clientY)));
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.hypot(dx, dy);
      if (moved < 7) return;
      pan(dx / fingers.size, dy / fingers.size);
      if (fingers.size !== 2) return;
      const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(pinch / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinch = gap;
    });
    const lift = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      pinch = null;
      if (e.type === "pointerup" && !fingers.size && moved < 7) this.onTap(this.pick(e.clientX, e.clientY), e);
    };
    canvas.addEventListener("pointerup", lift);
    canvas.addEventListener("pointercancel", lift);
    canvas.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") this.onHover(null); });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      zoom(Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.010 : 0.0016)), e.clientX, e.clientY);
    }, { passive: false });
  }
  /** 玩家自己动了镜头：不能跑到离板块太远的地方，接下来几秒也不去挪它 */
  steered() {
    this.before = null;
    this.follow = false;
    this.steeredAt = this.now;
    const xs = this.tiles.map((t) => t.x), ys = this.tiles.map((t) => t.y);
    this.goal.x = clamp(this.goal.x, Math.min(...xs) - 2, Math.max(...xs) + 2);
    this.goal.z = clamp(this.goal.z, Math.min(...ys) - 2, Math.max(...ys) + 2);
  }

  // ---------- 动画 ----------

  tween(time, step, shape = ease.out, delay = 0) {
    return new Promise((done) => this.tweens.add({ start: this.now + delay, time, step, shape, done }));
  }

  frame(t) {
    this.timer.update(t);
    if (!this.tiles.length) return; // 在大厅里，桌面被封面盖着
    const dt = Math.min(0.05, this.timer.getDelta());
    this.watch(this.timer.getDelta());
    this.clock.value += dt;
    for (const w of this.tweens) {
      if (this.now < w.start) continue;
      const k = Math.min(1, (this.now - w.start) / w.time);
      w.step(w.shape(k));
      if (k === 1) { this.tweens.delete(w); w.done(); }
    }
    const { eye, goal } = this, pull = 1 - Math.exp(-dt * 7);
    if (Math.abs(goal.x - eye.x) + Math.abs(goal.z - eye.z) + Math.abs(goal.d - eye.d) > 0.0005) {
      for (const k of ["x", "z", "d"]) eye[k] += (goal[k] - eye[k]) * pull;
      this.aim();
    }
    this.dust.update(dt);
    this.ghost.update();
    this.spots.update(this.now);
    this.onFrame();
    this.renderer.render(this.scene, this.camera);
  }
  /** 画得太慢就降低清晰度，保住流畅 */
  watch(dt) {
    if (dt > 0.3) return;
    this.slow = this.slow * 0.97 + (dt > 0.03 ? 1 : 0) * 0.03;
    if (this.slow < 0.75 || this.ratio <= 1) return;
    this.slow = 0;
    this.ratio = Math.max(1, this.ratio * 0.75);
    this.resize();
  }
}

/** 环境光：暖色的房间，头顶两块柔光，让漆面的米宝有东西可反射 */
function roomLight(renderer) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: "varying float h; void main() { h = normalize(position).y * .5 + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying float h; void main() { gl_FragColor = vec4(mix(vec3(.34, .25, .17), vec3(1., .95, .88), smoothstep(.3, .75, h)), 1.); }",
  })));
  for (const [x, y, z, s, power] of [[-8, 12, 7, 7, 8], [10, 9, -5, 5, 4]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power * 0.93, power * 0.82), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return map;
}

/** 计分时的金色光点，和板块落桌时扬起的一圈灰 */
class Dust {
  constructor(scene, count = 600) {
    this.count = count;
    this.next = 0;
    this.life = new Float32Array(count);
    this.speed = new Float32Array(count * 3);
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aFade", new THREE.BufferAttribute(new Float32Array(count), 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute float aFade; varying float v; void main() { v = aFade; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = (26. + 40. * aFade) / -p.z * step(.01, aFade); }",
      fragmentShader: "varying float v; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .78, .36) * (1.2 - d), smoothstep(1., .1, d) * min(1., v * 1.6)); }",
    }));
    points.frustumCulled = false;
    points.renderOrder = 5;
    scene.add(points);
  }
  spawn(x, y, z, vx, vy, vz, life) {
    const i = this.next = (this.next + 1) % this.count;
    this.geometry.attributes.position.setXYZ(i, x, y, z);
    this.speed.set([vx, vy, vz], i * 3);
    this.life[i] = life;
  }
  burst(x, z, n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, r = Math.random() * 0.34;
      this.spawn(x + Math.cos(a) * r, 0.05, z + Math.sin(a) * r, Math.cos(a) * 0.12, 0.25 + Math.random() * 0.6, Math.sin(a) * 0.12, 0.7 + Math.random() * 0.8);
    }
  }
  ring(x, z) {
    for (let k = 0; k < 32; k++) {
      const s = Math.random() - 0.5, [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k % 4];
      this.spawn(x + (dx ? dx * 0.5 : s), -0.03, z + (dz ? dz * 0.5 : s), dx * (0.2 + Math.random() * 0.5), 0.08 + Math.random() * 0.2, dz * (0.2 + Math.random() * 0.5), 0.2 + Math.random() * 0.3);
    }
  }
  update(dt) {
    const p = this.geometry.attributes.position, f = this.geometry.attributes.aFade;
    let any = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const s = i * 3, drag = 1 - dt * 1.8;
      for (let k = 0; k < 3; k++) { p.array[s + k] += this.speed[s + k] * dt; this.speed[s + k] *= drag; }
      f.array[i] = Math.max(0, this.life[i]);
    }
    if (any || this.was) p.needsUpdate = f.needsUpdate = true;
    this.was = any;
  }
}

/** 能放的格子：桌面上发亮的空位 */
class Spots {
  constructor(scene) {
    const c = Object.assign(document.createElement("canvas"), { width: 192, height: 192 }), g = c.getContext("2d");
    g.strokeStyle = "#fff3c4";
    g.fillStyle = "rgba(255,236,170,.30)";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(10, 10, 172, 172, 12);
    g.fill();
    g.stroke();
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    this.material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.material, 256);
    this.mesh.frustumCulled = false;
    this.mesh.position.y = -THICK + 0.004;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  show(cells) {
    const m = new THREE.Matrix4();
    cells.forEach(({ x, y }, i) => this.mesh.setMatrixAt(i, m.makeTranslation(x, 0, y)));
    this.mesh.count = cells.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(t) { this.material.opacity = 0.72 + 0.24 * Math.sin(t * 2.6); }
}

/** 拿在手里、还没落下的那块：浮在桌面上方，可以转 */
class Ghost {
  constructor(stage, tiles) {
    this.stage = stage;
    this.what = null;
    this.tile = new Tiles(tiles, stage.clock, 1);
    this.group = new THREE.Group();
    const frame = new THREE.Shape().moveTo(-0.545, -0.545).lineTo(0.545, -0.545).lineTo(0.545, 0.545).lineTo(-0.545, 0.545);
    frame.holes.push(new THREE.Path().moveTo(-0.505, -0.505).lineTo(-0.505, 0.505).lineTo(0.505, 0.505).lineTo(0.505, -0.505));
    this.frame = new THREE.Mesh(new THREE.ShapeGeometry(frame).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.group.add(this.tile.mesh, this.frame);
    this.group.visible = false;
    stage.scene.add(this.group);
  }
  /** what 为 { x, y, type, rot, at, color }，at 是米宝要放的区域 */
  show(what) {
    const { stage, group } = this, { x, y, type, rot, at = null, color } = what, old = this.what, art = stage.artOf(type);
    this.what = { ...what, art, at };
    if (!old) {
      this.tile.set(0, art);
      this.angle = this.toward = (-rot * Math.PI) / 2;
      group.position.set(x, 0.5, y);
      group.visible = true;
    } else this.toward -= (((rot - old.rot + 4) % 4) * Math.PI) / 2; // 总是顺着时针转过去
    if (!old || old.at !== at || old.rot !== rot || old.x !== x || old.y !== y) {
      group.remove(this.meeple);
      this.meeple = null;
      if (at !== null) {
        const { kind } = type.regions[at];
        this.meeple = stage.meeples.make(kind, COLORS[color].hex, facing(x, y, at, kind));
        this.meeple.position.copy(stage.spot({ x: 0, y: 0, art, rot }, at));
        this.meepleAt = stage.now;
        stage.leanBack(this.meeple);
        group.add(this.meeple);
      }
    }
    this.frame.material.color.set(COLORS[color].hex).lerp(LIGHT, 0.2);
  }
  /** 块内某个区域亮起来，null 为全灭 */
  glow(region) { for (let r = 0; r < 8; r++) this.tile.glow(0, r, LIGHT, r === region ? 0.8 : 0); }
  hide() {
    this.group.visible = false;
    this.what = null;
    this.glow(null);
  }
  update() {
    if (!this.what) return;
    const t = this.stage.now, p = this.group.position;
    p.set(mix(p.x, this.what.x, 0.24), mix(p.y, 0.15 + Math.sin(t * 2.2) * 0.012, 0.2), mix(p.z, this.what.y, 0.24));
    this.angle = mix(this.angle, this.toward, 0.24);
    this.tile.pose(0, 0, 0, 0, this.angle);
    if (this.meeple) this.meeple.userData.figure.position.y = (1 - ease.out(clamp((t - this.meepleAt) / 0.3, 0, 1))) * 0.4;
  }
}
