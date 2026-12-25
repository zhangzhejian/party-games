// 服务端与浏览器共用：地图碰撞体、移动模拟、射线。两端必须跑同一份代码，本地预测才不会漂移。

export const HX = 32; // 天台半宽
export const HZ = 24; // 天台半深
export const CEIL = 20;
export const RADIUS = 0.42;
export const HEIGHT = 1.15;
export const WALK = 2.2;
export const RUN = 5.6;
export const FLY = 8;
export const STEP = 1 / 60;
export const DRAW_TIME = 0.35;
export const FIRE_COOLDOWN = 0.55;
export const MAG = 6;

export const K = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, UP: 16, RUN: 32, ROLL: 64,
  PECK: 128, PREEN: 256, FLAP: 512, GUN: 1024, BINOC: 2048, SHOOT: 4096,
};
export const ANIM = { IDLE: 0, WALK: 1, RUN: 2, FLY: 3, PECK: 4, PREEN: 5, FLAP: 6, ROLL: 7, DEAD: 8 };

const box = (type, cx, cz, w, d, h, y = 0) => ({
  type, x0: cx - w / 2, x1: cx + w / 2, y0: y, y1: y + h, z0: cz - d / 2, z1: cz + d / 2,
});

export const BOXES = [
  box("parapet", 0, -HZ + 0.6, HX * 2, 1.2, 1.7),
  box("parapet", 0, HZ - 0.6, HX * 2, 1.2, 1.7),
  box("parapet", -HX + 0.6, 0, 1.2, HZ * 2 - 2.4, 1.7),
  box("parapet", HX - 0.6, 0, 1.2, HZ * 2 - 2.4, 1.7),
  box("shed", -11, -7, 9, 7, 7),
  box("shed", 17, 12, 7, 6, 5.5),
  box("ac", 3, -14, 6, 2.6, 3.2),
  box("ac", -20, 10, 2.6, 6, 3.2),
  box("ac", 6, 6, 5, 2.4, 2.8),
  box("vent", -3, 3, 1.6, 1.6, 2.4),
  box("vent", 11, -5, 1.6, 1.6, 2.4),
  box("vent", -24, -15, 1.6, 1.6, 2.4),
  box("vent", 26, 2, 1.6, 1.6, 2.4),
  box("chimney", -6, 16, 2.4, 2.4, 7),
  box("chimney", 27, -18, 2.4, 2.4, 7),
  box("crate", -14, 1, 1.4, 1.4, 1.4),
  box("crate", 9, 15, 1.4, 1.4, 1.4),
  box("crate", 13, -17, 1.4, 1.4, 1.4),
  box("bench", -4.2, -7, 1.8, 5, 1.1),
  // 水塔：四条腿撑起的平台，底下可以钻
  box("tank", 19, -9, 6, 6, 5.5, 3.4),
  box("leg", 16.4, -11.6, 0.4, 0.4, 3.4),
  box("leg", 21.6, -11.6, 0.4, 0.4, 3.4),
  box("leg", 16.4, -6.4, 0.4, 0.4, 3.4),
  box("leg", 21.6, -6.4, 0.4, 0.4, 3.4),
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function newBody(x, y, z, yaw) {
  return { x, y, z, vy: 0, yaw, stamina: 1, ground: true, rollT: 0, rollCd: 0, rollYaw: 0, anim: 0 };
}

const overlaps = (b, x, y, z) =>
  x + RADIUS > b.x0 && x - RADIUS < b.x1 && z + RADIUS > b.z0 && z - RADIUS < b.z1 &&
  y + HEIGHT > b.y0 && y < b.y1;

export const blocked = (x, y, z) => BOXES.some((b) => overlaps(b, x, y, z));

/** 推进一只鸽子。k 是按键位，lookYaw 是镜头朝向；endless 表示不耗体力（平民鸽）。 */
export function stepBody(e, k, lookYaw, dt, endless = false) {
  let f = (k & K.FWD ? 1 : 0) - (k & K.BACK ? 1 : 0);
  let s = (k & K.RIGHT ? 1 : 0) - (k & K.LEFT ? 1 : 0);
  const gun = !!(k & K.GUN);
  e.rollCd = Math.max(0, e.rollCd - dt);

  let act = 0;
  if (e.ground && !gun && e.rollT <= 0) {
    act = k & K.PECK ? ANIM.PECK : k & K.PREEN ? ANIM.PREEN : k & K.FLAP ? ANIM.FLAP : 0;
    if (act) f = s = 0;
  }
  const moving = f !== 0 || s !== 0;
  const moveYaw = moving ? lookYaw + Math.atan2(-s, f) : e.yaw;

  if (k & K.ROLL && e.ground && e.rollT <= 0 && e.rollCd <= 0) {
    e.rollT = 0.5;
    e.rollCd = 1.4;
    e.rollYaw = moveYaw;
  }

  const wantUp = !!(k & K.UP) && !act && e.rollT <= 0;
  if (wantUp && (endless || e.stamina > 0.02)) {
    e.vy = Math.min(6, e.vy + 40 * dt);
    if (!endless) e.stamina = Math.max(0, e.stamina - dt / 4);
    e.ground = false;
  } else {
    e.vy = Math.max(-3.2, e.vy - 16 * dt); // 展翅滑翔，下落有上限
    if (e.ground) e.stamina = Math.min(1, e.stamina + dt / 3.5);
  }

  let vx = 0, vz = 0;
  if (e.rollT > 0) {
    e.rollT -= dt;
    vx = -Math.sin(e.rollYaw) * 9;
    vz = -Math.cos(e.rollYaw) * 9;
  } else if (moving) {
    const speed = !e.ground ? FLY : k & K.RUN ? RUN : WALK;
    vx = -Math.sin(moveYaw) * speed;
    vz = -Math.cos(moveYaw) * speed;
  }

  // 持枪时身体跟准星，否则跟移动方向：转镜头偷看不会让身体露馅
  if (gun || moving) {
    const d = angleDiff(gun ? lookYaw : moveYaw, e.yaw);
    const max = (gun ? 14 : 6) * dt;
    e.yaw = Math.atan2(Math.sin(e.yaw + clamp(d, -max, max)), Math.cos(e.yaw + clamp(d, -max, max)));
  }

  const nx = clamp(e.x + vx * dt, -HX + RADIUS, HX - RADIUS);
  if (!blocked(nx, e.y, e.z)) e.x = nx;
  const nz = clamp(e.z + vz * dt, -HZ + RADIUS, HZ - RADIUS);
  if (!blocked(e.x, e.y, nz)) e.z = nz;

  let ny = e.y + e.vy * dt;
  e.ground = false;
  if (ny > CEIL) { ny = CEIL; e.vy = 0; }
  for (const b of BOXES) {
    if (!overlaps(b, e.x, ny, e.z)) continue;
    if (e.vy <= 0) { ny = b.y1; e.ground = true; } else ny = b.y0 - HEIGHT;
    e.vy = 0;
  }
  if (ny <= 0) { ny = 0; e.vy = 0; e.ground = true; }
  e.y = ny;

  e.anim = e.rollT > 0 ? ANIM.ROLL : !e.ground ? ANIM.FLY : act ? act
    : moving ? (k & K.RUN ? ANIM.RUN : ANIM.WALK) : ANIM.IDLE;
}

export const lookDir = (yaw, pitch) => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});

/** 射线到地图的最近距离；没碰到返回 max。 */
export function rayWorld(o, d, max) {
  let best = max;
  if (d.y < 0) best = Math.min(best, Math.max(0, -o.y / d.y));
  for (const b of BOXES) {
    let t0 = 0, t1 = best;
    for (const a of ["x", "y", "z"]) {
      const lo = b[a + "0"], hi = b[a + "1"];
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) { t0 = 1; t1 = 0; } continue; }
      const p = (lo - o[a]) / d[a], q = (hi - o[a]) / d[a];
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 <= t1) best = Math.min(best, t0);
  }
  return best;
}

export function raySphere(o, d, c, r) {
  const x = c.x - o.x, y = c.y - o.y, z = c.z - o.z;
  const t = x * d.x + y * d.y + z * d.z;
  const m = x * x + y * y + z * z - t * t;
  return t < 0 || m > r * r ? Infinity : t - Math.sqrt(r * r - m);
}

export const CAM_DIST = 3.6;
/** 越肩镜头位置，遇墙拉近。射击判定也用它，保证准星指哪打哪。 */
export function cameraPos(e, yaw, pitch) {
  const pivot = { x: e.x, y: e.y + 1.5, z: e.z };
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const side = Math.max(0, Math.min(0.75, rayWorld(pivot, right, 1) - 0.2));
  pivot.x += right.x * side;
  pivot.z += right.z * side;
  const d = lookDir(yaw, pitch);
  const back = { x: -d.x, y: -d.y, z: -d.z };
  const dist = Math.max(0.2, Math.min(CAM_DIST, rayWorld(pivot, back, CAM_DIST + 0.25) - 0.25));
  return { x: pivot.x + back.x * dist, y: pivot.y + back.y * dist, z: pivot.z + back.z * dist, dist };
}
