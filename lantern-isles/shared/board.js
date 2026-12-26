// 六边形地图：坐标、拓扑、随机生成。服务端和浏览器共用。
import { PIPS, RES } from "./rules.js";

// 六边形尖角朝上，边长为 1。为了让相邻地块算出完全相同的顶点，
// 顶点先用整数坐标表示：X 的单位是 √3/2，Y 的单位是 1/2。
const CORNERS = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]];
/** 第 i 条边（顶点 i 到 i+1）对面的邻居 */
const SIDES = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const key = (q, r) => `${q},${r}`;
const place = (q, r) => ({ x: (2 * q + r) * Math.sqrt(3) / 2, y: r * 1.5 });

export const isLand = (t) => t.kind !== "shoal";

/** 由地块列表算出顶点和边。列表相同，编号就相同，所以两端只需要传地块。 */
export function topology(tiles) {
  const verts = [], edges = [], vertAt = new Map(), edgeAt = new Map();
  const index = (map, list, k, make) => {
    if (!map.has(k)) { map.set(k, list.length); list.push(make()); }
    return map.get(k);
  };
  const cells = tiles.map(({ q, r }, i) => {
    const ring = CORNERS.map(([dx, dy]) => {
      const X = 2 * q + r + dx, Y = 3 * r + dy;
      const v = index(vertAt, verts, key(X, Y), () => ({ x: X * Math.sqrt(3) / 2, y: Y / 2, tiles: [], edges: [], next: [] }));
      verts[v].tiles.push(i);
      return v;
    });
    const sides = ring.map((a, k) => {
      const b = ring[(k + 1) % 6];
      const e = index(edgeAt, edges, a < b ? key(a, b) : key(b, a), () => {
        const id = edges.length;
        verts[a].edges.push(id); verts[b].edges.push(id);
        verts[a].next.push(b); verts[b].next.push(a);
        return { a, b, tiles: [] };
      });
      edges[e].tiles.push(i);
      return e;
    });
    return { ...place(q, r), verts: ring, edges: sides };
  });
  return { tiles: cells, verts, edges };
}

/** 边 e 靠外海一侧的那格海面 */
export function seaBeside(tiles, topo, e) {
  const i = topo.edges[e].tiles[0];
  const [dq, dr] = SIDES[topo.tiles[i].edges.indexOf(e)];
  const q = tiles[i].q + dq, r = tiles[i].r + dr;
  return { q, r, ...place(q, r) };
}

// ---------- 随机数 ----------

function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/** 同一个种子总是给出同一串数 */
export function seeded(text) {
  let s = hash(text);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------- 地图码 ----------

export const SHAPES = { round: "圆岛", long: "长岛", crescent: "月牙湾", atoll: "环礁", isles: "群岛" };
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 去掉了容易看混的 I L O 0 1
const CODE = 5;

export const shapeOf = (code) => Object.keys(SHAPES)[hash(`shape ${code}`) % 5];
export const cleanCode = (text) =>
  [...String(text ?? "").toUpperCase()].filter((c) => LETTERS.includes(c)).slice(0, CODE).join("");
export const isCode = (code) => code.length === CODE;

/** 随机地图码。指定岛形时一直抽到符合为止 */
export function newCode(shape, random = Math.random) {
  for (;;) {
    const code = Array.from({ length: CODE }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join("");
    if (!SHAPES[shape] || shapeOf(code) === shape) return code;
  }
}

// ---------- 生成 ----------

const LAND = { 2: 13, 3: 17, 4: 20, 5: 25, 6: 29 };
const RADIUS = 7;
/** 点数牌按这个顺序取用，取到哪里都大致对称 */
const NUMBERS = [6, 8, 5, 9, 4, 10, 3, 11, 5, 9, 6, 8, 4, 10, 3, 11, 2, 12];
const hot = (n) => n === 6 || n === 8;

const GRID = [];
for (let q = -RADIUS; q <= RADIUS; q++)
  for (let r = -RADIUS; r <= RADIUS; r++)
    if (Math.abs(q + r) <= RADIUS) GRID.push({ q, r, ...place(q, r) });

/**
 * 每种岛形给格子打分，分越低越先成为陆地；返回 Infinity 表示这一格一定是水。
 * size 是同样面积的圆的半径。
 */
const FORMS = {
  round: () => (x, y) => Math.hypot(x, y),
  long: (rng, size) => {
    const a = rng() * Math.PI, cos = Math.cos(a), sin = Math.sin(a);
    return (x, y) => size * Math.hypot((x * cos + y * sin) / 1.4, (y * cos - x * sin) / 0.72);
  },
  crescent: (rng, size) => {
    const a = rng() * 2 * Math.PI, bx = Math.cos(a) * size * 0.95, by = Math.sin(a) * size * 0.95;
    return (x, y) => (Math.hypot(x - bx, y - by) < size * 0.62 ? Infinity : Math.hypot(x, y));
  },
  atoll: (rng, size) => {
    const a = rng() * 2 * Math.PI, bx = Math.cos(a) * 0.8, by = Math.sin(a) * 0.8;
    return (x, y) => (Math.hypot(x - bx, y - by) < size * 0.36 ? Infinity : Math.hypot(x, y));
  },
  isles: (rng, size) => {
    const a = rng() * 2 * Math.PI, rays = size > 4.4 ? 3 : 2, off = (rng() - 0.5) * 1.2;
    return (x, y) => {
      for (let k = 0; k < rays; k++) {
        const b = a + (k * 2 * Math.PI) / rays, along = x * Math.cos(b) + y * Math.sin(b);
        if (along > -0.5 && Math.abs(y * Math.cos(b) - x * Math.sin(b) - off) < 0.8) return Infinity;
      }
      return Math.hypot(x, y);
    };
  },
};

const around = (c) => SIDES.map(([dq, dr]) => key(c.q + dq, c.r + dr));

/** 从 from 出发，沿 open 允许的格子能走到哪里；返回每格的来路 */
function flood(from, cells, open) {
  const back = new Map(from.map((k) => [k, null])), queue = [...from];
  for (const k of queue)
    for (const n of around(cells.get(k)))
      if (cells.has(n) && !back.has(n) && open(n)) { back.set(n, k); queue.push(n); }
  return back;
}

/** 画出陆地和浅滩。浅滩不产出，但可以沿着它的边搭栈桥，把分开的岛连起来。 */
function outline(rng, shape, count) {
  const size = Math.sqrt((count * 1.5 * Math.sqrt(3)) / Math.PI);
  const score = FORMS[shape](rng, size);
  const cells = new Map(GRID.map((c) => [key(c.q, c.r), c]));
  const ranked = GRID.map((c) => [score(c.x, c.y) + rng() * 1.1, key(c.q, c.r)]).sort((a, b) => a[0] - b[0]);
  if (!(ranked[count - 1][0] < Infinity)) return null;
  const land = new Set(ranked.slice(0, count).map(([, k]) => k));
  const shoal = new Set();
  const solid = (k) => land.has(k) || shoal.has(k);

  // 被陆地围住的水面都算浅滩
  const sea = flood([key(RADIUS, 0)], cells, (k) => !land.has(k));
  for (const k of cells.keys()) if (!land.has(k) && !sea.has(k)) shoal.add(k);
  // 还没连上的岛，沿最短的水路铺浅滩
  for (;;) {
    const home = flood([[...land][0]], cells, solid);
    const lost = [...land].find((k) => !home.has(k));
    if (!lost) break;
    const path = flood([...home.keys()], cells, () => true);
    let k = [...path.keys()].find((n) => land.has(n) && !home.has(n));
    for (k = path.get(k); k && !home.has(k); k = path.get(k)) shoal.add(k);
  }
  // 两侧都挨着陆地的水道也铺成浅滩，海峡才不会只剩一格能过
  for (const k of cells.keys()) {
    if (solid(k)) continue;
    const near = around(cells.get(k)).map((n) => land.has(n));
    const shores = near.filter((v, i) => v && !near[(i + 5) % 6]).length;
    if (shores >= 2) shoal.add(k);
  }
  return { land, shoal, cells };
}

/** 反复随机交换两项来降低 cost，降到 0 为止 */
function settle(list, cost, rng, steps) {
  let now = cost(list);
  for (let i = 0; now > 0 && i < steps; i++) {
    const a = Math.floor(rng() * list.length), b = Math.floor(rng() * list.length);
    [list[a], list[b]] = [list[b], list[a]];
    const then = cost(list);
    if (then <= now) now = then;
    else [list[a], list[b]] = [list[b], list[a]];
  }
  return now === 0;
}

function assignTerrain(tiles, near, rng) {
  const spots = tiles.map((t, i) => i).filter((i) => isLand(tiles[i]));
  const reefs = spots.length >= 24 ? 2 : 1;
  const bag = Array(reefs).fill("reef");
  const order = shuffle([...RES], rng);
  for (let i = 0; bag.length < spots.length; i++) bag.push(order[i % 5]);
  // 有时让一种资源多一块、另一种少一块，每张图的稀缺品就不一样
  if (rng() < 0.4) bag[bag.lastIndexOf(order[4])] = order[Math.floor(rng() * 4)];
  shuffle(bag, rng);
  const at = new Map(spots.map((tile, k) => [tile, k]));
  // 同种地形最多两块相连；雾礁互不相邻
  const cost = (list) => spots.reduce((n, tile, k) => {
    const same = near[tile].filter((j) => at.has(j) && list[at.get(j)] === list[k]).length;
    return n + (list[k] === "reef" ? same : Math.max(0, same - 1));
  }, 0);
  if (!settle(bag, cost, rng, 600)) return false;
  spots.forEach((tile, k) => { tiles[tile].kind = bag[k]; });
  return true;
}

function assignNumbers(tiles, near, rng) {
  const spots = tiles.map((t, i) => i).filter((i) => RES.includes(tiles[i].kind));
  const bag = shuffle(spots.map((_, k) => NUMBERS[k % NUMBERS.length]), rng);
  const at = new Map(spots.map((tile, k) => [tile, k]));
  const mean = bag.reduce((n, v) => n + PIPS[v], 0) / bag.length;
  const cost = (list) => {
    let n = 0;
    const sum = {}, count = {};
    spots.forEach((tile, k) => {
      const kind = tiles[tile].kind;
      sum[kind] = (sum[kind] ?? 0) + PIPS[list[k]];
      count[kind] = (count[kind] ?? 0) + 1;
      for (const j of near[tile]) {
        if (j < tile || !at.has(j)) continue;
        const other = list[at.get(j)];
        if (other === list[k] || (hot(other) && hot(list[k]))) n++; // 6 和 8 不相邻，相同点数不相邻
      }
    });
    // 每种资源的平均产量不能离谱
    for (const kind in sum) if (Math.abs(sum[kind] / count[kind] - mean) > 0.8) n++;
    return n;
  };
  if (!settle(bag, cost, rng, 1500)) return false;
  spots.forEach((tile, k) => { tiles[tile].n = bag[k]; });
  return true;
}

const worth = (tiles, topo, v) => topo.verts[v].tiles.reduce((n, i) => n + (PIPS[tiles[i].n] ?? 0), 0);

/** 让所有人轮流抢最好的开局点（先正序再倒序），返回产出最差的人是最好的人的几成 */
export function fairness(tiles, topo, players) {
  const taken = new Set(), sums = Array(players).fill(0);
  const seats = [...sums.keys()];
  for (const p of [...seats, ...seats.reverse()]) {
    let best = -1, pick = null;
    topo.verts.forEach((v, i) => {
      if (taken.has(i) || v.next.some((n) => taken.has(n))) return;
      const w = worth(tiles, topo, i);
      if (w > best) { best = w; pick = i; }
    });
    taken.add(pick);
    sums[p] += best;
  }
  return Math.min(...sums) / Math.max(...sums);
}

/** 商船停在外海一侧的岸边，彼此隔开，也不挤在同一格海面上 */
function anchorShips(tiles, topo, rng) {
  const land = tiles.filter(isLand).length;
  const kinds = shuffle([...RES, ...Array(Math.round(land / 5) - 1).fill("any")], rng);
  const solid = new Set(tiles.map((t) => key(t.q, t.r)));
  const coast = topo.edges.flatMap((edge, e) => {
    if (edge.tiles.length !== 1 || !isLand(tiles[edge.tiles[0]])) return [];
    const sea = seaBeside(tiles, topo, e);
    const { a, b } = edge;
    return solid.has(key(sea.q, sea.r)) ? [] : [{
      e, sea: key(sea.q, sea.r), a, b,
      x: (topo.verts[a].x + topo.verts[b].x) / 2, y: (topo.verts[a].y + topo.verts[b].y) / 2,
    }];
  });
  const clear = (c, s) => c.sea !== s.sea && ![s.a, s.b].some((v) => [c.a, c.b].includes(v)
    || topo.verts[v].next.some((n) => [c.a, c.b].includes(n)));
  const ships = [];
  while (ships.length < kinds.length) {
    const free = coast.filter((c) => ships.every((s) => clear(c, s)));
    if (!free.length) return null;
    // 每次挑离已有商船最远的岸边，第一艘随机
    const gap = (c) => ships.reduce((m, s) => Math.min(m, Math.hypot(c.x - s.x, c.y - s.y)), Infinity);
    ships.push(ships.length
      ? free.map((c) => [gap(c) + rng() * 0.6, c]).sort((m, n) => n[0] - m[0])[0][1]
      : free[Math.floor(rng() * free.length)]);
  }
  return ships.map((s, i) => ({ edge: s.e, kind: kinds[i] }));
}

function draft(rng, shape, players) {
  const plan = outline(rng, shape, LAND[players]);
  if (!plan || plan.shoal.size > 3 + LAND[players] / 4) return null;
  const tiles = [...plan.cells.entries()]
    .filter(([k]) => plan.land.has(k) || plan.shoal.has(k))
    .map(([k, c]) => ({ q: c.q, r: c.r, kind: plan.land.has(k) ? "land" : "shoal" }))
    .sort((a, b) => a.r - b.r || a.q - b.q); // 从远到近，方便画图
  const topo = topology(tiles);
  const near = topo.tiles.map((c, i) => c.edges.flatMap((e) => topo.edges[e].tiles.filter((j) => j !== i)));

  // 太零碎的岛不要：平均每块陆地至少挨着 3 块陆地
  const lands = tiles.map((t, i) => i).filter((i) => isLand(tiles[i]));
  const links = lands.reduce((n, i) => n + near[i].filter((j) => isLand(tiles[j])).length, 0);
  if (links / lands.length < 3) return null;
  if (lands.some((i) => near[i].filter((j) => isLand(tiles[j])).length < 2)) return null;

  if (!assignTerrain(tiles, near, rng) || !assignNumbers(tiles, near, rng)) return null;
  const ships = anchorShips(tiles, topo, rng);
  if (!ships || fairness(tiles, topo, players) < 0.8) return null;
  return { tiles, ships };
}

/** 雾屿版的地图。同样的地图码和人数，总是得到同一张 */
export function generate(code, players) {
  const rng = seeded(`${code} ${players}`), shape = shapeOf(code);
  for (let tries = 1; tries <= 5000; tries++) {
    const map = draft(rng, shape, players);
    if (map) return { id: `${code}-${players}`, mode: "isles", code, shape, tries, ...map };
  }
  throw new Error(`地图码 ${code}（${players} 人）生成失败`);
}

// ---------- 标准岛 ----------

const [NE, E, SE, SW, W, NW] = SIDES.keys();

/**
 * 标准版的岛，按官方规则书摆：
 * q 和 r 是坐标范围；numbers 按点数牌背面的字母顺序；ports 是固定的港口位置 [q, r, 靠海的边]；trade 是港口种类。
 */
const STANDARD = {
  19: { // 2 到 4 人：3-4-5-4-3
    q: [-2, 2], r: 2,
    kinds: { wood: 4, fish: 4, oil: 4, shell: 3, glass: 3, reef: 1 },
    numbers: [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11],
    ports: [[0, -2, NW], [1, -2, NE], [2, -1, NE], [2, 0, E], [1, 1, SE], [-1, 2, SE], [-2, 2, SW], [-2, 1, W], [-1, -1, W]],
    trade: [...RES, "any", "any", "any", "any"],
  },
  30: { // 5 到 6 人：3-4-5-6-5-4-3
    q: [-2, 3], r: 3,
    kinds: { wood: 6, fish: 6, oil: 6, shell: 5, glass: 5, reef: 2 },
    numbers: [2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9, 5, 9, 12, 3, 2, 6],
    ports: [[1, -3, NW], [2, -3, NE], [3, -2, NE], [3, 0, E], [2, 1, SE], [0, 3, E], [-1, 3, SE], [-2, 3, SW], [-2, 2, W], [-2, 1, W], [-1, -1, W]],
    trade: [...RES, "fish", "any", "any", "any", "any", "any"],
  },
};

/** 从随机一个角出发，沿外圈逆时针一圈圈绕到中心 */
function spiral(tiles, rng) {
  const at = new Map(tiles.map((t, i) => [key(t.q, t.r), i]));
  const near = tiles.map((t) => around(t).map((k) => at.get(k)));
  const corners = [...near.keys()].filter((i) => near[i].filter((j) => j !== undefined).length === 3);
  let i = corners[Math.floor(rng() * corners.length)];
  let d = [...SIDES.keys()].find((k) => near[i][k] !== undefined && near[i][(k + 1) % 6] === undefined);
  const path = [i];
  while (path.length < tiles.length) {
    const next = near[i][d];
    if (next === undefined || path.includes(next)) d = (d + 5) % 6;
    else path.push(i = next);
  }
  return path;
}

/** 标准版的地图：地形、港口种类、点数牌的起点随机，其余照规则书。4 人以内是同一张图 */
export function standard(code, players) {
  const size = players > 4 ? 30 : 19, { q: [low, high], r: reach, kinds, numbers, ports, trade } = STANDARD[size];
  const rng = seeded(`standard ${code} ${size}`), tiles = [];
  for (let r = -reach; r <= reach; r++)
    for (let q = Math.max(low, low - r); q <= Math.min(high, high - r); q++) tiles.push({ q, r });
  const bag = shuffle(Object.entries(kinds).flatMap(([kind, n]) => Array(n).fill(kind)), rng);
  tiles.forEach((t, i) => { t.kind = bag[i]; });
  spiral(tiles, rng).filter((i) => tiles[i].kind !== "reef").forEach((i, k) => { tiles[i].n = numbers[k]; }); // 沙漠没有点数，跳过
  const topo = topology(tiles), goods = shuffle([...trade], rng);
  const ships = ports.map(([q, r, side], k) =>
    ({ edge: topo.tiles[tiles.findIndex((t) => t.q === q && t.r === r)].edges[side], kind: goods[k] }));
  return { id: `standard-${code}-${size}`, mode: "classic", code, tiles, ships };
}
