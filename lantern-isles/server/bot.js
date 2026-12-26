// AI 玩家：补空位，也替掉线的人走棋。只使用台面上公开的信息和自己的手牌。
import { HAND_LIMIT, LONG_MIN, PIPS, RES, WATCH_MIN, covers, lacking, none, total } from "../shared/rules.js";

const pick = (list, score) => {
  let best = null, top = -Infinity;
  for (const item of list) {
    const s = score(item);
    if (s > top) { top = s; best = item; }
  }
  return best;
};

/** 每掷一次骰子，平均拿到多少资源（单位：1/36 份） */
function income(game, p) {
  const sum = none();
  for (const [v, h] of game.huts) {
    if (h.p !== p.id) continue;
    for (const i of game.topo.verts[v].tiles) {
      const t = game.map.tiles[i];
      if (t.n) sum[t.kind] += PIPS[t.n] * (h.big ? 2 : 1);
    }
  }
  return sum;
}

/** 在顶点 v 立灯屋对 p 有多大好处 */
function worth(game, p, v, have = income(game, p)) {
  let score = 0;
  const here = none();
  for (const i of game.topo.verts[v].tiles) {
    const t = game.map.tiles[i];
    if (!t.n) continue;
    score += PIPS[t.n];
    if (!have[t.kind] && !here[t.kind]) score += 2; // 缺的资源更值钱
    here[t.kind] += PIPS[t.n];
  }
  const ship = game.map.ships.find(({ edge }) => [game.topo.edges[edge].a, game.topo.edges[edge].b].includes(v));
  if (ship) score += ship.kind === "any" ? 1 : Math.min(3, (have[ship.kind] + here[ship.kind]) / 3);
  return score;
}

/** 从现有的栈桥网出发，再搭 1 到 3 座桥能到哪些空位 */
function reachable(game, p) {
  const seen = new Map();
  let edge = game.topo.verts.map((_, v) => v).filter((v) => game.reaches(p, v)).map((v) => ({ v, path: [] }));
  for (const { v } of edge) seen.set(v, []);
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const { v, path } of edge) {
      const hut = game.huts.get(v);
      if (hut && hut.p !== p.id) continue;
      for (const e of game.topo.verts[v].edges) {
        if (game.bridges.has(e)) continue;
        const { a, b } = game.topo.edges[e], to = a === v ? b : a;
        if (seen.has(to)) continue;
        seen.set(to, [...path, e]);
        next.push({ v: to, path: [...path, e] });
      }
    }
    edge = next;
  }
  return [...seen].filter(([v, path]) => path.length && game.open(v)).map(([v, path]) => ({ v, path }));
}

/** 再搭一座桥能不能让最长栈桥变长 */
function longer(game, p, e) {
  game.bridges.set(e, p.id);
  const n = game.span(p);
  game.bridges.delete(e);
  return n;
}

const times = (cost, k) => Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, n * k]));
const plus = (a, b) => Object.fromEntries(RES.map((r) => [r, (a[r] ?? 0) + (b[r] ?? 0)]));

/** 大概还要几轮才付得起。多余的资源按汇率折算 */
function wait(game, p, cost, flow) {
  const short = lacking(p.res, cost), { flies } = game.rules;
  let need = total(short), spare = flies && Math.floor(p.flies / flies);
  if (!need) return 0;
  for (const r of RES) spare += Math.floor(Math.max(0, p.res[r] - (cost[r] ?? 0)) / game.rate(p, r));
  need -= spare;
  if (need <= 0) return 0.1;
  const round = game.players.length / 36;
  const slowest = Math.max(...Object.entries(short).map(([r, n]) => n / Math.max(0.6, flow[r]) / round));
  const pace = need / Math.max(1, total(flow) / 2.5) / round;
  return Math.min(slowest, pace * 1.5) + pace * 0.5;
}

/** 列出值得攒资源去做的事，最值得的排最前 */
function goals(game, p) {
  const flow = income(game, p), left = game.left(p), { cost } = game.rules, list = [];
  const add = (goal) => {
    const eta = wait(game, p, goal.cost, flow);
    list.push({ ...goal, eta, score: goal.value / (1.3 + eta) });
  };

  const upgrade = pick(game.spots(p, "tower"), (v) => worth(game, p, v, flow));
  if (upgrade !== null) add({ cost: cost.tower, value: 6 + worth(game, p, upgrade, flow) * 0.5, act: { a: "build", what: "tower", at: upgrade } });

  const spot = pick(game.spots(p, "hut"), (v) => worth(game, p, v, flow));
  if (spot !== null) add({ cost: cost.hut, value: 7 + worth(game, p, spot, flow) * 0.5, act: { a: "build", what: "hut", at: spot } });

  if (left.hut > 0) {
    const far = pick(reachable(game, p).filter((s) => s.path.length <= left.bridge),
      (s) => worth(game, p, s.v, flow) - s.path.length * 2.5);
    if (far) {
      add({
        cost: plus(times(cost.bridge, far.path.length), spot === null ? cost.hut : {}),
        value: (spot === null ? 6 : 2) + worth(game, p, far.v, flow) * 0.4 - far.path.length,
        first: cost.bridge,
        act: { a: "build", what: "bridge", at: far.path[0] },
      });
    }
  }

  if (left.bridge > 0 && game.longest !== p.id) {
    const mine = game.span(p), top = Math.max(LONG_MIN - 1, ...game.players.filter((q) => q !== p).map((q) => game.span(q)));
    const gap = top + 1 - mine;
    if (gap <= 2 && gap <= left.bridge) {
      const e = pick(game.spots(p, "bridge"), (x) => longer(game, p, x));
      if (e !== null && longer(game, p, e) > mine)
        add({ cost: times(cost.bridge, gap), value: 8, first: cost.bridge, act: { a: "build", what: "bridge", at: e } });
    }
  }

  if (game.deck.length) add({ cost: cost.card, value: 4.2 + (game.watch !== p.id && p.horns >= WATCH_MIN - 2 ? 1.5 : 0), act: { a: "buy" } });
  return list.sort((a, b) => b.score - a.score);
}

/** 手里最多余的一种资源：扣掉 cost 之后剩得最多的 */
const spareOf = (game, p, cost, min) =>
  pick(RES.filter((r) => p.res[r] - (cost[r] ?? 0) >= (min ?? game.rate(p, r))), (r) => (p.res[r] - (cost[r] ?? 0)) / game.rate(p, r));

const isHorn = (c) => c.kind === "horn";
const ready = (game, p, kind) => p.cards.some((c) => c.kind === kind && c.at < game.count);
const pains = (game, p) => game.topo.tiles[game.whale].verts.some((v) => game.owns(p, v)) && game.map.tiles[game.whale].n;

function placeWhale(game, p) {
  const tiles = game.map.tiles.map((_, i) => i).filter((i) => game.canWhale(i));
  return pick(tiles, (i) => {
    const t = game.map.tiles[i];
    let score = 0;
    for (const v of game.topo.tiles[i].verts) {
      const h = game.huts.get(v);
      if (!h) continue;
      const q = game.player(h.p), hit = (PIPS[t.n] ?? 0) * (h.big ? 2 : 1);
      if (q === p) score -= hit * 2;
      else score += hit * (0.4 + game.points(q, true) / game.target) + (total(q.res) ? 1.5 : 0);
    }
    return score;
  });
}

function dropCards(game, p) {
  const bag = none(), keep = goals(game, p)[0]?.cost ?? {};
  for (let n = game.owed.get(p.id); n > 0; n--) {
    const r = pick(RES.filter((x) => p.res[x] > bag[x]), (x) => {
      const rest = p.res[x] - bag[x];
      return rest > (keep[x] ?? 0) ? 10 + rest : rest - (keep[x] ?? 0);
    });
    bag[r]++;
  }
  return bag;
}

/** 这样换一手之后，离目标更近还是更远 */
function gainOf(game, p, give, get) {
  const goal = goals(game, p)[0];
  if (!goal) return -1;
  const value = (res) => RES.reduce((n, r) => {
    const need = goal.cost[r] ?? 0, have = res[r];
    return n + Math.min(have, need) + Math.max(0, have - need) * 0.3;
  }, 0);
  const after = Object.fromEntries(RES.map((r) => [r, p.res[r] - give[r] + get[r]]));
  return value(after) - value(p.res);
}

/** 别人提出交易时怎么回应 */
export function answer(game, id) {
  const p = game.player(id), o = game.offer, lead = game.player(o.p);
  const close = game.points(lead, true) >= game.target - 2;
  const ok = !close && covers(p.res, o.want) && gainOf(game, p, o.want, o.give) > 0.25;
  return { a: "reply", id: o.id, ok };
}

function settleOffer(game, p) {
  const yes = Object.entries(game.offer.replies)
    .filter(([, r]) => r && covers(p.res, r.give) && gainOf(game, p, r.give, r.want) > 0.2);
  const best = pick(yes, ([q, r]) => gainOf(game, p, r.give, r.want) - game.points(game.player(q), true) * 0.05);
  return best ? { a: "deal", with: best[0] } : { a: "withdraw" };
}

function playCard(game, p, goal) {
  if (game.played) return null;
  if (ready(game, p, "horn")) {
    const race = p.horns + p.cards.filter(isHorn).length >= WATCH_MIN && game.watch !== p.id;
    if (pains(game, p) || race || game.step === "main") return { a: "card", kind: "horn" };
  }
  if (game.step !== "main" || !goal) return null;
  const short = lacking(p.res, goal.cost), need = total(short);
  if (ready(game, p, "wind") && game.left(p).bridge > 1 && goal.act.what === "bridge") return { a: "card", kind: "wind" };
  if (ready(game, p, "tide") && need > 0 && need <= 2) {
    const take = { ...none(), ...short };
    if (need === 1) take[Object.keys(short)[0]]++;
    if (!game.shortOf(take)) return { a: "card", kind: "tide", take };
  }
  if (ready(game, p, "fair") && need > 0) {
    const others = game.players.filter((q) => q !== p);
    if (others.reduce((n, q) => n + total(q.res), 0) >= others.length * 3) {
      const res = pick(Object.keys(short), (r) => others.reduce((n, q) => n + income(game, q)[r], 0));
      return { a: "card", kind: "fair", res };
    }
  }
  return null;
}

function mainMove(game, p) {
  const list = goals(game, p), goal = list[0];
  const card = playCard(game, p, goal);
  if (card) return card;

  for (const g of list) if (covers(p.res, g.cost)) return g.act;
  if (!goal) return { a: "end" };
  const short = Object.keys(lacking(p.res, goal.cost)), want = pick(short, (r) => goal.cost[r] - p.res[r]);
  if (game.rules.flies && p.flies >= game.rules.flies) return { a: "fly", res: want };
  // 桥分几次搭也行，先搭上一座
  if (goal.first && covers(p.res, goal.first)) return goal.act;

  const extra = spareOf(game, p, goal.cost);
  if (extra && game.inBank(want) > 0 && (goal.eta < 0.2 || total(p.res) > HAND_LIMIT)) return { a: "bank", give: { [extra]: game.rate(p, extra) }, want: { [want]: 1 } };

  const swap = spareOf(game, p, goal.cost, 1);
  if (swap && !game.offers && total(lacking(p.res, goal.cost)) <= 2) {
    const n = p.res[swap] - (goal.cost[swap] ?? 0) >= 3 ? 2 : 1;
    return { a: "offer", give: { [swap]: n }, want: { [want]: 1 } };
  }
  return { a: "end" };
}

/** 轮到 id 行动时，下一步做什么 */
export function decide(game, id) {
  const p = game.player(id);
  switch (game.step) {
    case "hut":
      return { a: "build", what: "hut", at: pick(game.spots(p, "hut"), (v) => worth(game, p, v)) };
    case "bridge":
    case "wind": {
      const paths = reachable(game, p), spots = game.spots(p, "bridge");
      const far = pick(paths.filter((s) => spots.includes(s.path[0])), (s) => worth(game, p, s.v) - s.path.length * 2.5);
      return { a: "build", what: "bridge", at: far ? far.path[0] : spots[0] };
    }
    case "roll":
      return (pains(game, p) && playCard(game, p)) || { a: "roll" };
    case "discard":
      return { a: "discard", res: dropCards(game, p) };
    case "whale":
      return { a: "whale", at: placeWhale(game, p) };
    case "steal":
      return { a: "steal", from: pick(game.victims(p), (q) => game.points(game.player(q), true) * 3 + total(game.player(q).res)) };
    default:
      return game.offer ? settleOffer(game, p) : mainMove(game, p);
  }
}

export const BOT_NAMES = ["阿帆", "潮生", "小橹", "苇白", "海棠", "青螺", "云舟", "晚汐"];
