// AI 玩家：补空位，也替掉线的人走棋。只看台面上公开的信息，估算每种放法对自己有多大好处。
import { closedCities, winners, worth } from "../shared/board.js";

export const BOT_NAMES = ["雷蒙", "阿黛尔", "纪尧姆", "伊莎贝", "贝特朗", "玛尔戈"];

/** 差 open 个口子的地形，最后能完成的把握。余下的板块越少越没把握 */
function hope(open, left) {
  if (!open) return 1;
  return [0, 0.78, 0.56, 0.36, 0.22, 0.13][Math.min(open, 5)] * Math.min(1, left / (6 * open + 4));
}

/** 这处地形到最后大概值多少分 */
function promise(f, left, merged) {
  const p = hope(f.open, left);
  if (f.kind === "city") return (f.tiles.size + f.shields) * (1 + p);
  if (f.kind === "road") return f.tiles.size * (0.75 + 0.25 * p) + (f.open ? 0.3 : 0);
  if (f.kind === "monastery") return f.tiles.size + f.open * 0.72 * Math.min(1, left / 28);
  const near = new Set(f.towns.map(([tile, i]) => merged?.get(tile.features[i]) ?? tile.features[i]));
  return closedCities(f, merged) * 3 + [...near].filter((c) => c.open).reduce((n, c) => n + 3 * hope(c.open, left) * 0.6, 0);
}

/** 占着这处地形，对 me 来说值多少：自己得分为正，别人得分为负 */
function stake(f, me, value, rivals) {
  const ps = winners(f);
  if (!ps.length) return 0;
  const others = ps.filter((p) => p !== me).length;
  return (ps.includes(me) ? value : 0) - (others ? (value * 0.75) / rivals : 0);
}

/** 放下一个米宝要付出的代价：手里越少越舍不得，越到后面越无所谓；农夫到终局才回来 */
function price(kind, meeples, left, players) {
  const rest = Math.min(1, left / (players * 9)), scarce = [0, 5.5, 3.6, 2.5, 1.8, 1.3, 1.0, 0.8][meeples];
  return kind === "field" ? (scarce + 3.2) * rest : scarce * rest;
}

export function decide(game, random = Math.random) {
  const { board, current: type, turn: me, players } = game, left = game.deck.length, rivals = players.length - 1;
  const mine = players[me].meeples;
  let best = null, top = -Infinity;
  const consider = (score, move) => {
    const s = score + random() * 0.35;
    if (s > top) { top = s; best = move; }
  };
  for (const { x, y, rots } of board.spots(type)) for (const rot of rots) {
    const { features, merged } = board.look(x, y, type, rot);
    let base = 0;
    for (const old of merged.keys()) base -= stake(old, me, promise(old, left), rivals);
    for (const f of new Set(features)) {
      const value = promise(f, left, merged);
      base += stake(f, me, value, rivals);
      if (f.open === 0 && f.kind !== "field") base += f.meeples.filter((m) => m.p === me).length * (mine < 3 ? 2 : 0.7); // 米宝回来了
    }
    // 旁边的修道院又围上一格
    for (const near of board.around(x, y)) for (const f of near.features) if (f.kind === "monastery" && f.meeples.length) base += f.meeples[0].p === me ? 0.9 : -0.6 / rivals;
    consider(base, { x, y, rot, at: null });
    if (!mine) continue;
    features.forEach((f, at) => {
      if (f.meeples.length || features.indexOf(f) !== at) return;
      const back = f.open === 0 && f.kind !== "field"; // 马上完成，米宝当场回来
      const gain = back ? worth(f, merged) : promise(f, left, merged);
      consider(base + gain - (back ? 0 : price(f.kind, mine, left, players.length)), { x, y, rot, at });
    });
  }
  return best;
}
