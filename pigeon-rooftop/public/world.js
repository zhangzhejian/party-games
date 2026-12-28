import * as THREE from "three";
import { BOXES, HX, HZ } from "./shared/sim.js";

function rng(seed) { // 固定种子，所有人看到同一座城
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 8;
  return t;
}

function noise(g, w, h, base, spread, cell, r) {
  for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
    const v = (r() - 0.5) * spread;
    g.fillStyle = `rgb(${base.map((b) => Math.round(b + v)).join()})`;
    g.fillRect(x, y, cell, cell);
  }
}

const lam = (o) => new THREE.MeshLambertMaterial(o);

export function buildWorld(scene) {
  const r = rng(20261);
  scene.fog = new THREE.Fog(0xc3d6e4, 60, 230);

  const sky = canvasTex(1024, 512, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h / 2);
    s.addColorStop(0, "#4f8fce"); s.addColorStop(1, "#c3d6e4");
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { // 被风拉长的薄云
      g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.1})`;
      g.beginPath();
      g.ellipse(r() * w, 60 + r() * 170, 30 + r() * 90, 3 + r() * 9, -0.12, 0, 7);
      g.fill();
    }
  });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.magFilter = THREE.LinearFilter;
  scene.background = sky;

  scene.add(new THREE.HemisphereLight(0xcfe3f5, 0x8d8478, 3.1));
  const sun = new THREE.DirectionalLight(0xfff0d6, 3.1);
  sun.position.set(-26, 38, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 36, bottom: -36, near: 5, far: 100 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const floorTex = canvasTex(256, 256, (g, w, h) => {
    noise(g, w, h, [112, 113, 118], 20, 8, r);
    g.fillStyle = "#56575c"; g.fillRect(0, 0, 4, h);
    g.fillStyle = "#85868b"; g.fillRect(4, 0, 2, h);
  }, 11, 6);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), lam({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const brick = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#a88a80"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
      const v = r() * 34;
      g.fillStyle = `rgb(${142 + v},${78 + v * 0.6},${68 + v * 0.5})`;
      g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14);
    }
  });
  const concrete = canvasTex(128, 128, (g, w, h) => noise(g, w, h, [168, 178, 188], 14, 8, r));
  const louver = canvasTex(64, 128, (g, w, h) => {
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = "#c2ccd4"; g.fillRect(0, y, w, 9);
      g.fillStyle = "#4b5560"; g.fillRect(0, y + 9, w, 7);
    }
  });
  const wood = canvasTex(64, 64, (g, w, h) => noise(g, w, h, [190, 180, 155], 16, 8, r));

  const solid = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const tiled = (tex, x, y) => { const t = tex.clone(); t.repeat.set(x, y); return lam({ map: t }); };
  const cap = lam({ color: 0xc9d0d4 }), metal = lam({ color: 0x7d8894 });

  for (const b of BOXES) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0;
    const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, z = (b.z0 + b.z1) / 2;
    const g = new THREE.BoxGeometry(w, h, d);
    if (b.type === "parapet" || b.type === "chimney") {
      const sx = tiled(brick, d / 3, h / 3), sz = tiled(brick, w / 3, h / 3);
      solid(g, [sx, sx, cap, cap, sz, sz], x, y, z);
      if (b.type === "chimney") solid(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), cap, x, b.y1 - 0.15, z);
    } else if (b.type === "shed") {
      solid(g, tiled(concrete, 2, 2), x, y, z);
      solid(new THREE.BoxGeometry(w + 0.5, 0.35, d + 0.5), metal, x, b.y1 - 0.18, z);
      solid(new THREE.BoxGeometry(2.4, 4.4, 0.12), lam({ color: 0x5d5148 }), x - 1.5, 2.2, b.z1 + 0.03);
      solid(new THREE.BoxGeometry(0.12, 2, 2.4), lam({ color: 0x39424e }), b.x1 + 0.03, 3.8, z);
    } else if (b.type === "ac" || b.type === "vent") {
      const side = tiled(louver, 1, 1);
      solid(g, [side, side, metal, metal, side, side], x, y, z);
      solid(new THREE.BoxGeometry(w + 0.25, 0.18, d + 0.25), metal, x, b.y1 - 0.09, z);
    } else if (b.type === "tank") {
      solid(g, tiled(wood, 3, 3), x, y, z);
      for (const o of [0.8, 2.7, 4.6]) solid(new THREE.BoxGeometry(w + 0.1, 0.15, d + 0.1), metal, x, b.y0 + o, z);
    } else if (b.type === "bench") {
      for (const s of [-1, 1]) solid(new THREE.BoxGeometry(1.5, 1, 0.4), cap, x, 0.5, z + s * 1.8);
      for (const o of [-0.6, 0, 0.6]) solid(new THREE.BoxGeometry(0.45, 0.12, d), lam({ color: 0x7b5f45 }), x + o, 1.04, z);
      person(solid, x, z);
    } else solid(g, b.type === "leg" ? metal : tiled(wood, 1, 1), x, y, z);
  }

  // 天线与电线（纯装饰）
  const line = new THREE.LineBasicMaterial({ color: 0x23272e });
  const pole = (x, z, y0, h) => { solid(new THREE.CylinderGeometry(0.08, 0.1, h, 6), metal, x, y0 + h / 2, z); return new THREE.Vector3(x, y0 + h - 0.3, z); };
  const pts = [pole(-31.4, -23.4, 1.7, 8), pole(-13, -7, 7, 5), pole(18, 13, 5.5, 6), pole(31.4, 23.4, 1.7, 8)];
  for (let i = 0; i < 3; i++) {
    const mid = pts[i].clone().lerp(pts[i + 1], 0.5);
    mid.y -= 1.8;
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(pts[i], mid, pts[i + 1]).getPoints(24)), line));
  }

  // 地上的谷粒
  const grain = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.05), lam({ color: 0xe6d28f }), 420);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 420; i++) {
    const c = i % 14, cx = Math.sin(c * 2.4) * 22, cz = Math.cos(c * 3.7) * 16;
    m4.setPosition(cx + (r() + r() - 1) * 6, 0.03, cz + (r() + r() - 1) * 5);
    grain.setMatrixAt(i, m4);
  }
  scene.add(grain);

  city(scene, r);
}

function person(solid, x, z) { // 长椅上发呆的铜像老太太
  const m = lam({ color: 0x8fb096, flatShading: true });
  solid(new THREE.BoxGeometry(0.9, 1.5, 1.1), m, x - 0.2, 1.85, z);
  solid(new THREE.BoxGeometry(1.4, 0.5, 1), m, x + 0.5, 1.35, z);
  solid(new THREE.BoxGeometry(0.4, 1.3, 0.9), m, x + 1.1, 0.65, z);
  solid(new THREE.IcosahedronGeometry(0.42, 1), m, x - 0.1, 3, z);
}

function city(scene, r) {
  const tones = [[205, 198, 178], [176, 104, 90], [150, 178, 170], [186, 192, 200], [214, 160, 120]];
  const mats = tones.map((c) => {
    const tex = canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = `rgb(${c})`; g.fillRect(0, 0, w, h);
      g.fillStyle = `rgb(${c.map((v) => Math.round(v * 0.62))})`; g.fillRect(18, 14, 28, 36);
      g.fillStyle = `rgb(${c.map((v) => Math.min(255, Math.round(v * 1.08)))})`; g.fillRect(14, 50, 36, 4);
    });
    return { tex, roof: lam({ color: new THREE.Color(`rgb(${c.map((v) => Math.round(v * 0.8))})`) }) };
  });
  const block = (x, z, w, d, top) => {
    const m = mats[Math.floor(r() * mats.length)], h = top + 60;
    const side = (len) => { const t = m.tex.clone(); t.repeat.set(Math.round(len / 5), Math.round(h / 6)); return lam({ map: t }); };
    const a = side(d), b = side(w);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [a, a, m.roof, m.roof, b, b]);
    mesh.position.set(x, top - h / 2, z);
    scene.add(mesh);
  };
  for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) {
    if (Math.abs(gx) < 2 && Math.abs(gz) < 2) continue;
    const far = Math.hypot(gx, gz);
    block(gx * 37 + (r() - 0.5) * 9, gz * 33 + (r() - 0.5) * 9, 22 + r() * 9, 20 + r() * 8, -6 + r() * 14 + far * 4);
  }
  // 自己这栋楼的外墙
  const own = new THREE.Mesh(new THREE.BoxGeometry(HX * 2, 60, HZ * 2), mats[1].roof);
  own.position.y = -30.1;
  scene.add(own);
}
