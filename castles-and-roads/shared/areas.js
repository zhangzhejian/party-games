// 把每幅插画的图形算成小网格：每一格属于哪个区域、离城墙和路边多远，还有米宝站在哪里。
import { ARTS } from "./tiles.js";
import { probe, shapeOf } from "./shape.js";

export const RES = 80; // 每块的采样格数。距离场放大后依然平滑，不需要很高
export const NONE = 255;
const CELLS = RES * RES;
const CENTER = Array.from({ length: CELLS }, (_, c) => [((c % RES) + 0.5) / RES, (Math.floor(c / RES) + 0.5) / RES]);
const MONASTERY = 0.2; // 修道院连同院子的半径

/** 靠边第 slot 段中间的一格 */
function borderCell(slot) {
  const along = [0.22, 0.5, 0.78][slot % 3], near = 0.5 / RES;
  const [x, y] = [[along, near], [1 - near, along], [1 - along, 1 - near], [near, 1 - along]][Math.floor(slot / 3)];
  return Math.floor(y * RES) * RES + Math.floor(x * RES);
}

/** 从 queue 出发向四周铺开，只走 open 为真的格子 */
function spread(owner, queue, open) {
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head], x = c % RES;
    for (const n of [x ? c - 1 : -1, x < RES - 1 ? c + 1 : -1, c - RES, c + RES]) {
      if (n < 0 || n >= CELLS || owner[n] !== NONE || !open(n)) continue;
      owner[n] = owner[c];
      queue.push(n);
    }
  }
}

function survey(art) {
  const shape = shapeOf(art), { regions } = ARTS[art], first = (kind) => regions.findIndex((r) => r.kind === kind);
  const city = new Float32Array(CELLS), road = new Float32Array(CELLS), field = new Uint8Array(CELLS).fill(NONE);
  const ids = new Uint8Array(CELLS * 4); // 每格 4 个编号：最近的城市、最近的道路、草地、修道院
  for (let c = 0; c < CELLS; c++) {
    const p = probe(shape, ...CENTER[c]);
    city[c] = p.city;
    road[c] = p.road;
    ids[c * 4] = shape.cities.length ? first("city") + p.cityId : NONE;
    ids[c * 4 + 1] = shape.roads.length ? first("road") + p.roadId : NONE;
  }
  regions.forEach((r, i) => { if (r.kind === "field") for (const slot of r.slots) field[borderCell(slot)] = i; });
  const start = [...field.keys()].filter((c) => field[c] !== NONE);
  spread(field, start, (c) => city[c] <= 0 && road[c] <= 0);
  const own = field.slice(); // 真正属于草地的格子
  spread(field, start, () => true); // 再铺满全块，边界上取到的编号才不会错
  const away = ([ax, ay], c) => Math.hypot(CENTER[c][0] - ax, CENTER[c][1] - ay);
  for (let c = 0; c < CELLS; c++) {
    ids[c * 4 + 2] = field[c];
    ids[c * 4 + 3] = shape.monastery && away(shape.monastery, c) < MONASTERY ? first("monastery") : NONE;
  }

  /** 离边界最远的一点，米宝站在那里最清楚 */
  const roomiest = (room) => {
    let best = -9, at = 0;
    for (let c = 0; c < CELLS; c++) {
      const [x, y] = CENTER[c], r = Math.min(room(c), Math.min(x, y, 1 - x, 1 - y) * 0.7 + 0.05);
      if (r > best) { best = r; at = c; }
    }
    return CENTER[at];
  };
  const clear = (c) => (shape.monastery ? away(shape.monastery, c) - MONASTERY : 9);
  const stands = regions.map((r, i) => {
    if (r.kind === "monastery") return shape.monastery;
    if (r.kind === "road") { // 两头通的站中间；一头是路口、城门或修道院的，站在它和块边之间
      const { line } = shape.roads[i - first("road")];
      return line[Math.round((line.length - 1) * (r.sides.length === 2 ? 0.5 : 0.36))];
    }
    if (r.kind === "city") return roomiest((c) => (ids[c * 4] === i ? Math.min(city[c], -road[c]) : -9));
    return roomiest((c) => (own[c] === i ? Math.min(-city[c], -road[c], clear(c)) : -9));
  });
  return { shape, city, road, ids, stands };
}

const cache = [];
/** 第 art 幅插画的网格。stands[i] 是第 i 个区域里米宝站的位置，坐标没有旋转 */
export const areasOf = (art) => cache[art] ??= survey(art);

/** 块内坐标随板块顺时针转 rot 次 */
export function turn([x, y], rot) {
  for (let i = 0; i < rot; i++) [x, y] = [1 - y, x];
  return [x, y];
}

/** 转了 rot 次的板块上，(u, v) 处属于第几个区域 */
export function regionAt(art, rot, u, v) {
  const [x, y] = turn([u, v], (4 - rot) % 4), { shape, ids } = areasOf(art);
  const cell = (n) => Math.max(0, Math.min(RES - 1, Math.floor(n * RES))), c = (cell(y) * RES + cell(x)) * 4, p = probe(shape, x, y);
  if (ids[c + 3] !== NONE) return ids[c + 3];
  return p.road > 0 ? ids[c + 1] : p.city > 0 ? ids[c] : ids[c + 2];
}
