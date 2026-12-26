// 板块上的图形：城墙怎么弯、道路怎么走、修道院立在哪。坐标在 0 到 1 之间，x 向东，y 向南，没有旋转。
// 板块插画照着它画，高亮和点选也用它；和 tiles.js 的规则数据必须一致，由测试逐块核对。
import { ARTS } from "./tiles.js";

export const ROAD = 0.05; // 道路的半宽
export const VILLAGE = 0.13; // 路口村庄的半径

/**
 * 个别图形的微调：wall 是城墙往城里收多少，bow 是道路往旁边绕开多远，sway 是直路左右摆多少，reach 是弯道有多缓，
 * monastery、hub 是修道院和路口的位置。同一图形的几幅插画按次序取，走向就不一样。
 */
const TWEAK = {
  city: { wall: [0, 0.035, -0.03] },
  cityRoad: { bow: [[0, 0.055], [0, 0.09]] },
  cityFork: { hub: [[0.5, 0.58], [0.48, 0.61]] },
  cityCornerRoad: { wall: [0.09, 0.07, 0.09] },
  road: { sway: [0.035, -0.045, 0.02, 0.06] },
  bend: { reach: [0.30, 0.36, 0.25, 0.32] },
  monastery: { monastery: [[0.5, 0.52], [0.48, 0.52]] },
  monasteryRoad: { monastery: [[0.5, 0.42]] },
};
const CORNER = [[0, 0], [1, 0], [1, 1], [0, 1]]; // 第 i 个角是第 i 条边的起点
const MIDDLE = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
const INWARD = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const ANGLE = { 1: 0.72, 2: 0.72, 3: 0.92 }; // 城墙离开板块角时的角度，按它绕过几条边来定

const add = ([x, y], [dx, dy], k = 1) => [x + dx * k, y + dy * k];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const along = (from, to) => [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];

function bezier(a, b, c, d, n, bend = () => [0, 0]) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    const p = [0, 1].map((k) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]);
    return add(p, bend(t));
  });
}

/** 固定的小起伏，让城墙和道路不那么死板。两头不动 */
function wobble(seed, size) {
  const f = (k) => Math.sin(seed * 12.9898 + k * 78.233) * Math.PI;
  return (t) => size * Math.sin(Math.PI * t) ** 1.5 * (Math.sin(t * 9 + f(1)) + 0.6 * Math.sin(t * 17 + f(2)));
}

/** 从角 a 顺时针经过 run 条不是城市的边，到角 b：这一段城墙 */
function wallOf(a, run, seed, pull) {
  const b = (a + run) % 4;
  // 离开角的方向：贴着旁边那条城市边，往块内偏一个角度
  const leave = (corner, side, toward) => {
    const u = along(CORNER[corner], CORNER[toward]);
    return add(u.map((v) => v * Math.cos(ANGLE[run])), INWARD[side], Math.sin(ANGLE[run]));
  };
  const from = leave(a, (a + 3) % 4, (a + 3) % 4), to = leave(b, b, (b + 1) % 4);
  const reach = { 1: 0.50, 2: 0.52, 3: 0.49 }[run];
  const start = CORNER[a], end = CORNER[b], shake = wobble(seed, 0.013);
  // 城墙整体再往草地一侧推一点（pull 为正是收回来）
  const chord = [end[0] - start[0], end[1] - start[1]], len = Math.hypot(...chord) || 1;
  const side = [-chord[1] / len, chord[0] / len];
  const push = { 1: 0.10, 2: 0.15, 3: 0 }[run] - pull;
  return bezier(start, add(start, from, reach), add(end, to, reach), end, 26, (t) => {
    const k = shake(t) - push * Math.sin(Math.PI * t) ** 2;
    return [side[0] * k, side[1] * k];
  });
}

/** walls：这座城市在块内的各段城墙；ring：围住它的一圈，占满整块时没有 */
function cityOf(sides, seed, pull) {
  const walls = [], border = [];
  if (sides.length === 4) return { edge: segments([]), ring: null, walls };
  let side = sides.find((s) => !sides.includes((s + 3) % 4));
  for (let left = 4; left > 0;) {
    if (sides.includes(side)) { border.push(CORNER[side]); side = (side + 1) % 4; left--; continue; }
    let run = 0;
    while (!sides.includes((side + run) % 4)) run++;
    const line = wallOf(side, run, seed + side, pull);
    walls.push(line);
    border.push(...line.slice(0, -1));
    side = (side + run) % 4;
    left -= run;
  }
  return { edge: segments(walls), ring: segments([[...border, border[0]]]), walls };
}

function roadOf(sides, seed, { bow = [0, 0], sway = 0, reach, stop }) {
  const [a, b] = sides, start = MIDDLE[a], shake = wobble(seed, 0.012);
  if (b === undefined) { // 走到修道院、路口或城门为止
    const d = [stop[0] - start[0], stop[1] - start[1]];
    return bezier(start, add(start, INWARD[a], 0.18), lerp(start, stop, 0.72), stop, 14, (t) => [d[1] * shake(t) * 1.4, d[0] * shake(t) * 1.4]);
  }
  const straight = (a + 2) % 4 === b, r = reach ?? (straight ? 0.36 : 0.30);
  const across = INWARD[(a + 1) % 4], k = straight ? 1.2 : 0.8;
  return bezier(start, add(start, INWARD[a], r), add(MIDDLE[b], INWARD[b], r), MIDDLE[b], 28, (t) => {
    const s = Math.sin(Math.PI * t) ** 2, w = shake(t) * k + sway * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t);
    return [bow[0] * s + across[0] * w, bow[1] * s + across[1] * w];
  });
}

function draw(art) {
  const type = ARTS[art], look = art - ARTS.findIndex((t) => t.shape === type.shape), seed = art * 7 + 3;
  const tweak = Object.fromEntries(Object.entries(TWEAK[type.shape] ?? {}).map(([k, list]) => [k, list[look % list.length]]));
  const of = (kind) => type.regions.filter((r) => r.kind === kind);
  const cities = of("city").map((r, i) => cityOf(r.sides, seed + i * 5, tweak.wall ?? 0));
  const monastery = type.monastery ? tweak.monastery ?? [0.5, 0.5] : null;
  const hub = of("road").filter((r) => r.sides.length === 1).length > 1 ? tweak.hub ?? [0.5, 0.5] : null;
  let gate = null;
  const roads = of("road").map((r, i) => {
    let stop = hub ?? monastery;
    if (!stop && r.sides.length === 1) { // 走到城墙下，那里是城门
      const from = MIDDLE[r.sides[0]], [ix, iy] = INWARD[r.sides[0]];
      stop = gate = cities[0].walls.flat().reduce((best, p) => {
        const off = Math.abs((p[0] - from[0]) * iy - (p[1] - from[1]) * ix);
        return off < best.off ? { off, p } : best;
      }, { off: Infinity }).p;
    }
    const line = roadOf(r.sides, seed + 31 + i * 3, { ...tweak, stop });
    return { line, edge: segments([line]) };
  });
  return { cities, roads, monastery, hub, gate };
}

const cache = [];
/** 第 art 幅插画上的图形 */
export const shapeOf = (art) => cache[art] ??= draw(art);

/** 折线拆成线段：每段存起点、方向和长度平方的倒数，算距离时不用重复计算 */
function segments(lines) {
  const out = [];
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay;
    out.push(ax, ay, dx, dy, 1 / (dx * dx + dy * dy || 1));
  }
  return new Float64Array(out);
}
function distance(x, y, seg) {
  let best = 4;
  for (let i = 0; i < seg.length; i += 5) {
    const px = x - seg[i], py = y - seg[i + 1], dx = seg[i + 2], dy = seg[i + 3];
    let t = (px * dx + py * dy) * seg[i + 4];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ey = py - dy * t, d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
/** ring 是首尾相接的一圈线段 */
function inside(x, y, ring) {
  let hit = false;
  for (let i = 0; i < ring.length; i += 5) {
    const ay = ring[i + 1], by = ay + ring[i + 3];
    if (ay > y !== by > y && x < ring[i] + (ring[i + 2] * (y - ay)) / ring[i + 3]) hit = !hit;
  }
  return hit;
}

export const FAR = 0.5;
/**
 * 一点离城墙和路边有多远，城里、路上为正。cityId、roadId 是离得最近的那座城市和那条道路（同类里的第几个）。
 * 没有城市或没有道路的板块，返回 -FAR。
 */
export function probe(shape, x, y) {
  let city = -FAR, cityId = 0, road = -FAR, roadId = 0;
  shape.cities.forEach(({ edge, ring }, i) => {
    let d = Math.min(FAR, distance(x, y, edge));
    if (ring && !inside(x, y, ring)) d = -d;
    if (d > city) { city = d; cityId = i; }
  });
  shape.roads.forEach(({ edge }, i) => {
    const d = ROAD - distance(x, y, edge);
    if (d > road) { road = d; roadId = i; }
  });
  if (shape.hub) road = Math.max(road, VILLAGE - Math.hypot(x - shape.hub[0], y - shape.hub[1]));
  return { city, cityId, road, roadId };
}
