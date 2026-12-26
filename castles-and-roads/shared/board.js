// 桌面上拼好的板块：哪里能放、放下后哪些城市和道路连成一片、各值多少分。服务端和浏览器共用。
import { TYPES, facing, turnSide, turnSlot } from "./tiles.js";

/** 北、东、南、西。x 向东，y 向南 */
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy])).filter(([dx, dy]) => dx || dy);
const key = (x, y) => `${x},${y}`;

export const MEEPLES = 7; // 每人手里几个米宝。原版另有第 8 个，放在计分板上记分
export const POINTS = { city: 2, shield: 2, road: 1, monastery: 1, field: 3 };

/**
 * 一片连起来的城市、道路、修道院或草地，统称「地形」。
 *   tiles：占了哪几块板块    shields：盾徽数    open：还差几个口子才完成
 *   meeples：上面的米宝 [{ p, tile, region }]    parts：由哪些块内区域组成 [[tile, region]]
 *   towns：草地挨着的城市，记成 [tile, region]，城市后来连到一起也找得到
 */
const feature = (kind) => ({ kind, tiles: new Set(), shields: 0, open: 0, meeples: [], parts: [], towns: [], closed: false });

function absorb(f, other) {
  for (const t of other.tiles) f.tiles.add(t);
  f.shields += other.shields;
  f.open += other.open;
  f.meeples.push(...other.meeples);
  f.parts.push(...other.parts);
  f.towns.push(...other.towns);
}

export class Board {
  constructor() {
    this.cells = new Map();
    this.list = []; // 按放下的先后排列
  }

  at(x, y) { return this.cells.get(key(x, y)); }
  beside(x, y, side) { return this.at(x + DIRS[side][0], y + DIRS[side][1]); }
  around(x, y) { return AROUND.map(([dx, dy]) => this.at(x + dx, y + dy)).filter(Boolean); }
  /** 已放下的板块上，朝外第 slot 段属于哪处地形 */
  featureAt(tile, slot) { return tile.features[tile.type.owner[turnSlot(slot, -tile.rot)]]; }

  fits(x, y, type, rot) {
    if (this.at(x, y)) return false;
    let touching = 0;
    for (let side = 0; side < 4; side++) {
      const near = this.beside(x, y, side);
      if (!near) continue;
      touching++;
      const middle = side * 3 + 1; // 三段里看中间那段，就能区分城市、道路、草地
      const mine = type.regions[type.owner[turnSlot(middle, -rot)]].kind;
      if (mine !== this.featureAt(near, facing(middle)).kind) return false;
    }
    return touching > 0 || this.list.length === 0;
  }

  /** 所有能放的位置：[{ x, y, rots }] */
  spots(type) {
    const seen = new Set(), found = [];
    for (const { x, y } of this.list) for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (seen.has(k) || this.cells.has(k)) continue;
      seen.add(k);
      const rots = [...Array(type.turns).keys()].filter((rot) => this.fits(nx, ny, type, rot));
      if (rots.length) found.push({ x: nx, y: ny, rots });
    }
    return found;
  }

  /**
   * 假设把 type 放到 (x, y)，块内每个区域各属于怎样的一处地形。不改动桌面。
   * 返回 { features, merged }：features[i] 对应第 i 个区域，merged 是旧地形到新地形的对照。
   */
  look(x, y, type, rot, tile = { x, y, type, rot }) {
    const merged = new Map();
    const features = tile.features = [];
    type.regions.forEach((region, i) => {
      const f = features[i] = feature(region.kind);
      f.tiles.add(tile);
      f.parts.push([tile, i]);
      f.shields = region.shields ?? 0;
      if (region.kind === "monastery") {
        for (const t of this.around(x, y)) f.tiles.add(t);
        f.open = 9 - f.tiles.size;
        return;
      }
      f.towns = (region.cities ?? []).map((city) => [tile, city]);
      for (const side of region.sides ?? []) f.open += this.beside(x, y, turnSide(side, rot)) ? -1 : 1;
      for (const slot of region.slots) {
        const out = turnSlot(slot, rot), near = this.beside(x, y, Math.floor(out / 3));
        if (!near) continue;
        const old = this.featureAt(near, facing(out)), taken = merged.get(old);
        if (taken === f) continue;
        absorb(f, taken ?? old);
        merged.set(old, f);
        if (!taken) continue;
        // 块内分开的两处，在外面早就连着：并成同一处
        for (const [from, to] of merged) if (to === taken) merged.set(from, f);
        features.forEach((other, k) => { if (other === taken) features[k] = f; });
      }
    });
    return { features, merged };
  }

  place(x, y, type, rot) {
    const tile = { x, y, type, rot, index: this.list.length };
    const { features } = this.look(x, y, type, rot, tile);
    for (const f of new Set(features)) for (const [t, i] of f.parts) t.features[i] = f;
    for (const near of this.around(x, y)) {
      const monastery = near.features.find((f) => f.kind === "monastery");
      if (monastery) { monastery.tiles.add(tile); monastery.open--; }
    }
    this.cells.set(key(x, y), tile);
    this.list.push(tile);
    return tile;
  }

  /** 刚放的这块让哪些地形完成了 */
  closedBy(tile) {
    const here = tile.features.filter((f) => f.kind === "city" || f.kind === "road");
    const monasteries = [tile, ...this.around(tile.x, tile.y)].flatMap((t) => t.features.filter((f) => f.kind === "monastery"));
    return [...new Set([...here, ...monasteries])].filter((f) => f.open === 0 && !f.closed);
  }
}

/** 一块草地挨着几座完成的城市。对 look() 的结果，要把 merged 一起传进来 */
export function closedCities(field, merged) {
  const cities = new Set(field.towns.map(([tile, i]) => merged?.get(tile.features[i]) ?? tile.features[i]));
  return [...cities].filter((f) => f.open === 0).length;
}

/** 这处地形现在结算值多少分。没完成的城市只值一半 */
export function worth(f, merged) {
  if (f.kind === "city") return f.open === 0 ? POINTS.city * f.tiles.size + POINTS.shield * f.shields : f.tiles.size + f.shields;
  if (f.kind === "field") return POINTS.field * closedCities(f, merged);
  return f.tiles.size;
}

/** 米宝最多的玩家得分，一样多就都得分 */
export function winners(f) {
  const count = new Map();
  for (const { p } of f.meeples) count.set(p, (count.get(p) ?? 0) + 1);
  const most = Math.max(0, ...count.values());
  return [...count].filter(([, n]) => n === most).map(([p]) => p);
}

/** 从 [[x, y, 种类编号, rot], ...] 还原 */
export function rebuild(tiles) {
  const board = new Board();
  for (const [x, y, type, rot] of tiles) board.place(x, y, TYPES[type], rot);
  return board;
}
