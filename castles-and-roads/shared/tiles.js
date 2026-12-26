// 72 块板块：四边接什么、块内哪些连在一起。种类和数量照原版基础版。服务端和浏览器共用。
//
// 四条边：北 0、东 1、南 2、西 3。每条边再分 3 段，全块 12 段，顺时针编号：
//   北 0 1 2，东 3 4 5，南 6 7 8，西 9 10 11
// 城市占满一条边的 3 段；道路只占中间 1 段，两旁是草地。

export const KIND_NAME = { city: "城市", road: "道路", monastery: "修道院", field: "草地" };
export const ROLE_NAME = { city: "骑士", road: "强盗", monastery: "修士", field: "农夫" };

/**
 * cities、roads：每一组边在块内连成一座城市或一条道路。
 * hub：在块内碰头的边。它们分属不同的城市或道路，但一起把草地隔开（路口、城门）。
 * count：[没有盾徽的块数, 带盾徽的块数]。盾徽总在第一座城市上。
 * looks：这两种各有几幅不同的插画。块数多的多画几幅，铺开时不重样。
 */
const SHAPES = {
  // 只有城市和草地
  cityFull: { cities: [[0, 1, 2, 3]], count: [0, 1], looks: [0, 1] },
  cityThree: { cities: [[3, 0, 1]], count: [3, 1], looks: [2, 1] },
  cityCorner: { cities: [[0, 1]], count: [3, 2], looks: [2, 1] },
  cityTunnel: { cities: [[1, 3]], count: [1, 2], looks: [1, 1] },
  cityFacing: { cities: [[0], [2]], count: [3, 0], looks: [2, 0] },
  cityBeside: { cities: [[0], [1]], count: [2, 0], looks: [1, 0] },
  city: { cities: [[0]], count: [5, 0], looks: [3, 0] },
  // 城市和道路
  cityThreeRoad: { cities: [[3, 0, 1]], roads: [[2]], hub: [0, 2], count: [1, 2], looks: [1, 1] },
  cityCornerRoad: { cities: [[0, 1]], roads: [[2, 3]], count: [3, 2], looks: [2, 1] },
  cityRoad: { cities: [[0]], roads: [[1, 3]], count: [4, 0], looks: [2, 0] },
  cityRoadRight: { cities: [[0]], roads: [[1, 2]], count: [3, 0], looks: [2, 0] },
  cityRoadLeft: { cities: [[0]], roads: [[2, 3]], count: [3, 0], looks: [2, 0] },
  cityFork: { cities: [[0]], roads: [[1], [2], [3]], hub: [1, 2, 3], count: [3, 0], looks: [2, 0] },
  // 只有道路
  road: { roads: [[0, 2]], count: [8, 0], looks: [4, 0] },
  bend: { roads: [[2, 3]], count: [9, 0], looks: [4, 0] },
  fork: { roads: [[1], [2], [3]], hub: [1, 2, 3], count: [4, 0], looks: [2, 0] },
  cross: { roads: [[0], [1], [2], [3]], hub: [0, 1, 2, 3], count: [1, 0], looks: [1, 0] },
  // 有修道院
  monastery: { monastery: true, count: [4, 0], looks: [2, 0] },
  monasteryRoad: { monastery: true, roads: [[2]], count: [2, 0], looks: [1, 0] },
};

/** 起始板块：开局就摆在正中，占 4 块 cityRoad 里的 1 块 */
export const START = "cityRoad";

const mod = (n, m) => ((n % m) + m) % m;
/** 相邻两块贴在一起时，这一段对着邻块的哪一段：对边，左右相反 */
export const facing = (slot) => mod(6 * Math.floor(slot / 3) + 8 - slot, 12);
export const turnSlot = (slot, rot) => mod(slot + 3 * rot, 12);
export const turnSide = (side, rot) => mod(side + rot, 4);

/**
 * 草地被城市和道路分成几块。绕边界走一圈：碰到城市或道路就贴着它拐进块内，
 * 从同一道阻隔的上一个出口出来，走过的都是同一块草地。
 */
function fields(cities, roads, hub) {
  const wall = Array(12).fill(-1); // 每一段属于哪道阻隔
  const slotsOf = (side) => (cities.some((g) => g.includes(side)) ? [0, 1, 2] : [1]).map((i) => side * 3 + i);
  const groups = [...cities, ...roads].map((sides, i) => ({ sides, wall: i }));
  const joined = groups.filter((g) => g.sides.some((s) => hub.includes(s)));
  joined.forEach((g) => { g.wall = joined[0].wall; });
  for (const g of groups) for (const s of g.sides) for (const slot of slotsOf(s)) wall[slot] = g.wall;

  const face = [...Array(12).keys()]; // face[i]：第 i 段和第 i+1 段之间的位置，属于哪一块
  const find = (i) => (face[i] === i ? i : (face[i] = find(face[i])));
  for (let slot = 0; slot < 12; slot++) {
    let out = slot;
    if (wall[slot] >= 0) do out = mod(out - 1, 12); while (wall[out] !== wall[slot]);
    face[find(mod(slot - 1, 12))] = find(out);
  }
  const found = new Map();
  for (let slot = 0; slot < 12; slot++) {
    if (wall[slot] >= 0) continue;
    const f = find(slot);
    if (!found.has(f)) found.set(f, []);
    found.get(f).push(slot);
  }
  return [...found].map(([f, slots]) => {
    const walls = new Set();
    for (let slot = 0; slot < 12; slot++) if (wall[slot] >= 0 && find(mod(slot - 1, 12)) === f) walls.add(wall[slot]);
    return { kind: "field", slots, cities: cities.map((_, i) => i).filter((i) => walls.has(groups[i].wall)) };
  });
}

function make(shape, { cities = [], roads = [], hub = [], monastery = false }, shields, count, looks) {
  const regions = [
    ...cities.map((sides, i) => ({ kind: "city", sides, slots: sides.flatMap((s) => [s * 3, s * 3 + 1, s * 3 + 2]), shields: i ? 0 : shields })),
    ...roads.map((sides) => ({ kind: "road", sides, slots: sides.map((s) => s * 3 + 1) })),
    ...(monastery ? [{ kind: "monastery", sides: [], slots: [] }] : []),
    ...fields(cities, roads, hub),
  ];
  const owner = Array(12); // 每一段属于第几个区域
  regions.forEach((r, i) => r.slots.forEach((s) => { owner[s] = i; }));
  const type = { id: shape + (shields ? "+" : ""), shape, regions, owner, hub, monastery, shields, count, looks };
  // 转多少次之后和原来一模一样。直路转两次就重复，不必让玩家多转
  const look = (rot) => {
    const seen = new Map();
    return Array.from({ length: 12 }, (_, s) => {
      const r = owner[turnSlot(s, -rot)];
      if (!seen.has(r)) seen.set(r, seen.size);
      return regions[r].kind + seen.get(r);
    }).join();
  };
  type.turns = [1, 2, 4].find((n) => look(n) === look(0));
  return type;
}

/** 24 种板块 */
export const TYPES = Object.entries(SHAPES).flatMap(([id, s]) => s.count.flatMap((n, shields) => (n ? [make(id, s, shields, n, s.looks[shields])] : [])));
/** 每幅插画画的是哪种板块。同一种的几幅排在一起，从 type.art 开始 */
export const ARTS = TYPES.flatMap((t) => Array(t.looks).fill(t));
TYPES.forEach((t, i) => { t.index = i; t.art = ARTS.indexOf(t); });
/** 这一种的第 nth 块（从 0 数）用哪幅插画 */
export const artOf = (type, nth) => type.art + (nth % type.looks);
export const typeOf = (id) => TYPES.find((t) => t.id === id);

/** 还没洗的 71 块，内容是板块种类的编号。起始板块不在里面 */
export const deck = () => TYPES.flatMap((t) => Array(t.count - (t.id === START ? 1 : 0)).fill(t.index));
