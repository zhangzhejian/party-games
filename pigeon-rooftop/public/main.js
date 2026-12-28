import * as THREE from "three";
import { DRAW_TIME, FIRE_COOLDOWN, K, MAG, STEP, angleDiff, cameraPos, newBody, stepBody } from "./shared/sim.js";
import { Pigeon } from "./pigeon.js";
import { buildWorld } from "./world.js";
import { play, unlock } from "./audio.js";

const $ = (id) => document.getElementById(id);
const show = (el, on) => el.classList.toggle("hidden", !on);
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.08, 400);
camera.rotation.order = "YXZ";
buildWorld(scene);

const INTERP = 0.1; // 其他鸽子显示在 100ms 前，保证两帧快照之间有得插值
let ws, lobby = null, snaps = [], clockOffset = null, round = 0;
let me = null, body = null, pending = [], seq = 0, acc = 0;
let yaw = 0, pitch = -0.15, gun = false, aiming = false, wantShot = false, drawT = 0, fireCd = 0;
let wingsAt = 0, cooAt = 2, specIdx = 0, serverPhase = "lobby", smooth = { x: 0, y: 0, z: 0 };
const keys = new Set();
const birds = new Map();
const drops = [];
const fx = [];

// ---------- 网络 ----------
function connect(name) {
  ws = new WebSocket(new URL(".", location.href).href.replace("http", "ws"));
  ws.onopen = () => { $("status").textContent = ""; ws.send(JSON.stringify({ t: "join", name })); };
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.t === "s") onSnap(d);
    else if (d.t === "lobby") onLobby(d);
    else if (d.t === "full") { ws.onclose = null; $("status").textContent = "天台已满（最多 12 人）"; show($("join"), true); }
  };
  ws.onclose = () => {
    $("status").textContent = "与天台断开，正在重连…";
    show($("lobby"), false);
    show($("menu"), true);
    clearWorld();
    document.exitPointerLock();
    setTimeout(() => connect(name), 1500);
  };
}
const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

function clearWorld() {
  for (const b of birds.values()) scene.remove(b.root);
  birds.clear();
  snaps = []; pending = []; me = body = null; gun = aiming = wantShot = false; acc = 0;
  for (const d of drops.splice(0)) scene.remove(d);
  $("feed").replaceChildren();
}

function onLobby(d) {
  lobby = d;
  const inLobby = d.phase === "lobby";
  serverPhase = d.phase;
  if (inLobby) { clearWorld(); document.exitPointerLock(); }
  show($("join"), false);
  show($("lobby"), true);
  show($("menu"), inLobby);
  show($("hud"), !inLobby);
  $("count").textContent = `${d.players.length} / 12`;
  $("players").replaceChildren(...d.players.map((p) => {
    const li = document.createElement("li"), n = document.createElement("span"), s = document.createElement("span");
    n.textContent = p.name + (p.pid === d.host ? "（房主）" : "") + (p.pid === d.you ? " ← 你" : "");
    s.textContent = `${p.wins} 胜 · ${p.kills} 杀`;
    li.append(n, s);
    return li;
  }));
  const host = d.host === d.you;
  for (const [i, o, v] of [["fill", "fillOut", d.settings.fill], ["civ", "civOut", d.settings.civilians]]) {
    $(i).value = v; $(i).disabled = !host; $(o).textContent = v;
  }
  show($("start"), host);
  $("wait").textContent = host ? "" : "等房主开始…";
  renderResult(d.result);
}

function renderResult(r) {
  const box = $("result");
  box.replaceChildren();
  if (!r) return;
  const s = document.createElement("strong");
  s.textContent = r.winner ? `${r.winner} 获胜` : "本局无人获胜";
  const why = document.createElement("div");
  why.textContent = r.reason;
  const table = document.createElement("table");
  for (const row of r.table) {
    const tr = table.insertRow();
    tr.insertCell().textContent = row.name;
    tr.insertCell().textContent = row.alive ? "存活" : "阵亡";
    tr.insertCell().textContent = `${row.kills} 杀`;
  }
  box.append(s, why, table);
}

function onSnap(d) {
  const now = performance.now() / 1000, off = d.time - now;
  if (clockOffset === null || Math.abs(off - clockOffset) > 0.5) clockOffset = off;
  else clockOffset += (off - clockOffset) * 0.08;
  if (d.round !== round) { round = d.round; clearWorld(); }
  serverPhase = d.phase;
  d.map = new Map(d.e.map((e) => [e[0], e]));
  snaps.push(d);
  if (snaps.length > 30) snaps.shift();

  const wasAlive = me && me.body;
  me = d.me;
  if (me.body) {
    if (!body) { body = newBody(0, 0, 0, 0); yaw = me.look; pitch = -0.15; smooth = { x: 0, y: 0, z: 0 }; Object.assign(body, me.body); }
    // 以服务端为准，重放尚未确认的输入；残差在画面上慢慢抹平
    const old = { x: body.x, y: body.y, z: body.z };
    Object.assign(body, me.body);
    pending = pending.filter((i) => i.q > me.seq);
    for (const i of pending) stepBody(body, i.k, i.y, STEP);
    for (const a of ["x", "y", "z"]) {
      smooth[a] += old[a] - body[a];
      if (Math.abs(smooth[a]) > 3) smooth[a] = 0;
    }
  } else {
    if (wasAlive) toast("你被识破了。观战中，左键切换视角");
    body = null; gun = aiming = false;
  }
  for (const e of d.ev) onEvent(e, d);
  syncDrops(d.d);
  updateHud(d);
}

const camInfo = () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y });

function onEvent(e) {
  if (e.t === "shot") {
    const a = new THREE.Vector3(...e.a), b = new THREE.Vector3(...e.b);
    const h = Math.atan2(-(b.x - a.x), -(b.z - a.z)); // 判定从身体中线出发，画面上挪到枪口
    a.x += Math.cos(h) * 0.36 - Math.sin(h) * 0.85;
    a.z += -Math.sin(h) * 0.36 - Math.cos(h) * 0.85;
    play("shot", a, camInfo());
    const now = performance.now();
    if (now - wingsAt > 1500) { wingsAt = now; setTimeout(() => play("wings", a, camInfo()), 250); }
    tracer(a, b);
    puff(a, 0xffffff, 6, 0.28);
    if (e.hit) feathers(b, 22); else puff(b, 0xb9b2a8, 6, 0.35);
    const bird = birds.get(e.id);
    if (bird) bird.recoil = 1;
  } else if (e.t === "hit") {
    play("hit");
    $("cross").classList.add("hit");
    setTimeout(() => $("cross").classList.remove("hit"), 160);
    if (e.head && e.dead) toast("爆头");
  } else if (e.t === "hurt") {
    play("hurt");
    $("hurt").style.opacity = 0.9;
    setTimeout(() => ($("hurt").style.opacity = 0), 120);
  } else if (e.t === "pickup") { play("click"); toast("捡到左轮，子弹补满"); }
  else if (e.t === "kill") {
    const row = document.createElement("div");
    row.textContent = e.by ? `${e.by} ⟶ ${e.name}` : `${e.name} ${e.note ?? ""}`;
    row.classList.toggle("civ", e.civ);
    $("feed").append(row);
    setTimeout(() => row.remove(), 7000);
    while ($("feed").children.length > 6) $("feed").firstChild.remove();
  }
}

// ---------- 特效 ----------
const cube = new THREE.BoxGeometry(1, 1, 1);
function particle(pos, color, size, vel, life, gravity) {
  const m = new THREE.Mesh(cube, new THREE.MeshBasicMaterial({ color, transparent: true }));
  m.position.copy(pos);
  m.scale.set(...size);
  scene.add(m);
  fx.push({ m, vel, life, max: life, gravity });
}
const rnd = (s) => (Math.random() - 0.5) * s;
function puff(p, color, n, size) {
  for (let i = 0; i < n; i++) particle(p, color, [size * Math.random(), size * Math.random(), size * Math.random()], new THREE.Vector3(rnd(2), Math.random() * 1.6, rnd(2)), 0.5, 0);
}
function feathers(p, n) {
  for (let i = 0; i < n; i++) particle(p, Math.random() < 0.6 ? 0x8b9bb0 : 0x3f4957, [0.05, 0.015, 0.22], new THREE.Vector3(rnd(6), Math.random() * 4.5, rnd(6)), 1.8, 4);
}
function tracer(a, b) {
  const m = new THREE.Mesh(cube, new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true }));
  m.position.copy(a).lerp(b, 0.5);
  m.lookAt(b);
  m.scale.set(0.025, 0.025, a.distanceTo(b));
  scene.add(m);
  fx.push({ m, vel: new THREE.Vector3(), life: 0.12, max: 0.12, gravity: 0 });
}
function stepFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.life -= dt;
    f.vel.y -= f.gravity * dt;
    f.m.position.addScaledVector(f.vel, dt);
    if (f.gravity) { f.m.rotation.x += dt * 5; f.m.rotation.y += dt * 4; }
    if (f.gravity && f.m.position.y < 0.03) { f.m.position.y = 0.03; f.vel.set(0, 0, 0); }
    f.m.material.opacity = Math.max(0, f.life / f.max);
    if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); fx.splice(i, 1); }
  }
}
const dropMat = new THREE.MeshLambertMaterial({ color: 0x343a45, emissive: 0x4a3510 });
function syncDrops(list) {
  while (drops.length < list.length) {
    const g = new THREE.Group();
    const barrel = new THREE.Mesh(cube, dropMat), grip = new THREE.Mesh(cube, dropMat);
    barrel.scale.set(0.5, 0.1, 0.1);
    grip.scale.set(0.1, 0.1, 0.25);
    grip.position.set(0.22, 0, 0.12);
    g.add(barrel, grip);
    scene.add(g);
    drops.push(g);
  }
  while (drops.length > list.length) scene.remove(drops.pop());
  list.forEach((d, i) => drops[i].position.set(d[0], d[1] + 0.08, d[2]));
}

// ---------- HUD ----------
let toastTimer;
function toast(s) {
  $("toast").textContent = s;
  $("toast").style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").style.opacity = 0), 2600);
}
function updateHud(d) {
  const s = Math.ceil(d.left);
  $("time").textContent = d.phase === "countdown" ? s : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  $("phase").textContent = d.phase === "countdown" ? "先混进鸽群，马上开火" : d.phase === "ended" ? "回合结束" : me.body ? `击杀 ${me.kills}` : "";
  if ($("faces").children.length !== d.total) $("faces").replaceChildren(...Array.from({ length: d.total }, () => document.createElement("i")));
  [...$("faces").children].forEach((f, i) => f.classList.toggle("out", i >= d.alive));
  $("alive").textContent = d.alive;
  $("alive").classList.toggle("low", d.alive <= 3);
  show($("bottom"), !!me.body);
  if (me.body) {
    $("hp").style.width = `${me.hp}%`;
    $("ammo").innerHTML = `${me.ammo}<small> / ${MAG}</small>`;
  }
  if (d.phase === "ended" && lobby?.result && !lobby.result.shown) {
    lobby.result.shown = true;
    toast(lobby.result.winner ? `${lobby.result.winner} 获胜 · ${lobby.result.reason}` : lobby.result.reason);
    if (lobby.result.winnerId === me.id) play("win");
  }
  const spec = me.spec;
  show($("spectate"), !!spec?.length);
  if (spec?.length) $("spectate").textContent = `观战：${spec[specIdx % spec.length][1]}（左键切换）`;
}

// ---------- 输入 ----------
const locked = () => document.pointerLockElement === canvas;
canvas.addEventListener("mousedown", (e) => {
  unlock();
  if (!locked()) { canvas.requestPointerLock()?.catch?.(() => {}); return; }
  if (e.button === 2) aiming = true;
  if (e.button !== 0) return;
  if (!body) { specIdx++; return; }
  if (!gun) gun = true; else wantShot = true;
});
addEventListener("mouseup", (e) => { if (e.button === 2) aiming = false; });
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("mousemove", (e) => {
  if (!locked()) return;
  const s = aiming ? (gun ? 0.0012 : 0.0006) : 0.0023;
  yaw -= e.movementX * s;
  pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * s));
});
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || !lobby || serverPhase === "lobby") return;
  if (["Space", "Tab"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "Digit1" && body) { gun = !gun; play("click"); }
  if (e.code === "KeyH") $("keys").classList.toggle("hidden");
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); aiming = false; });

const BIND = {
  KeyW: K.FWD, KeyS: K.BACK, KeyA: K.LEFT, KeyD: K.RIGHT, ArrowUp: K.FWD, ArrowDown: K.BACK, ArrowLeft: K.LEFT, ArrowRight: K.RIGHT,
  Space: K.UP, ShiftLeft: K.RUN, ShiftRight: K.RUN, KeyX: K.ROLL, KeyE: K.PECK, KeyF: K.PREEN, KeyC: K.FLAP,
};
function inputStep(viewTime) {
  let k = 0;
  for (const c of keys) k |= BIND[c] ?? 0;
  if (gun) k |= K.GUN;
  if (aiming && !gun) k |= K.BINOC;
  drawT = gun ? drawT + STEP : 0;
  fireCd = Math.max(0, fireCd - STEP);
  if (wantShot && drawT >= DRAW_TIME && fireCd <= 0) {
    wantShot = false;
    if (serverPhase !== "playing") toast("还没开始，先别急");
    else if (me.ammo <= 0) { play("click"); toast("没子弹了，去捡掉落的左轮"); }
    else { k |= K.SHOOT; fireCd = FIRE_COOLDOWN; }
  }
  const m = { t: "i", q: ++seq, k, y: yaw, p: pitch, r: viewTime };
  send(m);
  pending.push(m);
  if (pending.length > 120) pending.shift();
  stepBody(body, k, yaw, STEP);
}

// ---------- 渲染 ----------
const lerp = (a, b, t) => a + (b - a) * t;
function sample(t) {
  let a = snaps[0], b = snaps[0];
  for (const s of snaps) { if (s.time <= t) a = b = s; else { b = s; break; } }
  return { a, b, f: b.time > a.time ? Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time))) : 0 };
}

let last = performance.now() / 1000;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000, dt = Math.min(0.1, now - last);
  last = now;
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }
  const viewTime = now + (clockOffset ?? 0) - INTERP;

  if (body) {
    acc = Math.min(acc + dt, 0.2);
    while (acc >= STEP) { inputStep(viewTime); acc -= STEP; }
    for (const a of ["x", "y", "z"]) smooth[a] *= Math.exp(-dt * 12);
  }

  let fov = 65, scope = false;
  if (snaps.length) {
    const { a, b, f } = sample(viewTime);
    for (const [id, eb] of b.map) {
      const ea = a.map.get(id) ?? eb;
      let bird = birds.get(id);
      if (!bird) { bird = new Pigeon(id); birds.set(id, bird); scene.add(bird.root); }
      const mine = body && me.id === id;
      if (mine) {
        bird.root.position.set(body.x + smooth.x, body.y + smooth.y, body.z + smooth.z);
        bird.root.rotation.y = body.yaw;
        bird.pose(body.anim, (gun ? 1 : 0) | (aiming && !gun ? 2 : 0), gun ? pitch : 0, now, dt);
      } else {
        bird.root.position.set(lerp(ea[1], eb[1], f), lerp(ea[2], eb[2], f), lerp(ea[3], eb[3], f));
        bird.root.rotation.y = ea[4] + angleDiff(eb[4], ea[4]) * f;
        bird.pose(ea[5], ea[6], ea[7], now, dt);
      }
      bird.root.visible = true;
    }
    if (now > cooAt) {
      cooAt = now + 1 + Math.random() * 3;
      const list = [...birds.values()].filter((x) => !x.dead);
      const x = list[Math.floor(Math.random() * list.length)];
      if (x) play("coo", x.root.position, camInfo());
    }
  }

  if (body) {
    const p = { x: body.x + smooth.x, y: body.y + smooth.y, z: body.z + smooth.z };
    scope = aiming && !gun;
    const bird = birds.get(me.id);
    if (scope) {
      fov = 14;
      if (bird) bird.root.visible = false;
      camera.position.set(p.x, p.y + 1.3, p.z);
    } else {
      if (aiming) fov = 42;
      const c = cameraPos(p, yaw, pitch);
      camera.position.set(c.x, c.y, c.z);
      if (bird && c.dist < 0.9) bird.root.visible = false;
    }
    camera.rotation.set(pitch, yaw, 0);
  } else if (me?.spec?.length && birds.get(me.spec[specIdx % me.spec.length][0])) {
    const c = cameraPos(birds.get(me.spec[specIdx % me.spec.length][0]).root.position, yaw, pitch);
    camera.position.set(c.x, c.y, c.z);
    camera.rotation.set(pitch, yaw, 0);
  } else if (!me) { // 大厅背景：绕着天台慢慢转
    const t = now * 0.05;
    camera.position.set(Math.sin(t) * 27, 9, Math.cos(t) * 20);
    camera.lookAt(0, 2, 0);
  }
  camera.fov = scope ? fov : lerp(camera.fov, fov, Math.min(1, dt * 14));
  camera.updateProjectionMatrix();

  show($("binoc"), scope);
  $("cross").classList.toggle("gun", gun);
  show($("cross"), !!body && !scope);
  show($("revealed"), !!body && (gun || scope));
  $("slot").classList.toggle("on", gun);
  if (body) $("stamina").style.width = `${body.stamina * 100}%`;
  show($("resume"), serverPhase !== "lobby" && !!lobby && !locked());

  stepFx(dt);
  renderer.render(scene, camera);
}
frame();

// ---------- 菜单 ----------
$("name").value = localStorage.getItem("player.name") ?? "";
$("join").addEventListener("submit", (e) => {
  e.preventDefault();
  unlock();
  const name = $("name").value.trim();
  localStorage.setItem("player.name", name);
  show($("join"), false);
  $("status").textContent = "正在连接…";
  connect(name);
});
show($("more"), location.pathname.length > 1); // 挂在游戏平台下面时才有别的游戏可去
const pushSettings = () => send({ t: "set", fill: +$("fill").value, civilians: +$("civ").value });
$("fill").addEventListener("input", pushSettings);
$("civ").addEventListener("input", pushSettings);
$("start").addEventListener("click", () => {
  send({ t: "start" });
  canvas.requestPointerLock()?.catch?.(() => {});
});
