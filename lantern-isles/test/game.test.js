import assert from "node:assert/strict";
import { test } from "node:test";
import { generate, newCode, seeded, standard } from "../shared/board.js";
import { MODES, RES, none, total } from "../shared/rules.js";
import { answer, decide } from "../server/bot.js";
import { Game } from "../server/game.js";

const IDS = ["a", "b", "c", "d"];
/** 一块中心地加一圈六块，编号固定，方便手工摆棋。中心是第 3 块 */
const FLOWER = {
  id: "flower", ships: [],
  tiles: [
    { q: 0, r: -1, kind: "wood", n: 5 }, { q: 1, r: -1, kind: "shell", n: 6 },
    { q: -1, r: 0, kind: "oil", n: 9 }, { q: 0, r: 0, kind: "fish", n: 8 }, { q: 1, r: 0, kind: "glass", n: 4 },
    { q: -1, r: 1, kind: "reef" }, { q: 0, r: 1, kind: "shoal" },
  ],
};

/** 跳过开局摆放，直接进入第一回合 */
function table({ ids = IDS, map = FLOWER, target = 10, step = "main", dice = [1, 1], random = seeded("t") } = {}) {
  const g = new Game({ map, ids, target, random, dice: () => g.next });
  g.next = dice;
  g.phase = "play"; g.step = step; g.count = 1; g.at = 0; g.opening = [];
  return g;
}
const give = (g, id, bag) => Object.assign(g.player(id).res, bag);
const hut = (g, id, v, big = false) => g.huts.set(v, { p: id, big });
const ok = (g, id, m) => assert.equal(g.act(id, m), undefined);
const no = (g, id, m, reason) => {
  const before = JSON.stringify([g.view("a"), g.view("b")]);
  assert.match(g.act(id, m) ?? "（竟然成功了）", reason);
  assert.equal(JSON.stringify([g.view("a"), g.view("b")]), before, "失败的操作不应改变局面");
};
/** 中心地的六个顶点，按顺时针 */
const ring = (g) => g.topo.tiles[3].verts;
/** 沿着顶点序列搭桥 */
const road = (g, id, ...vs) => vs.slice(1).forEach((v, i) =>
  g.bridges.set(g.topo.verts[vs[i]].edges.find((e) => [g.topo.edges[e].a, g.topo.edges[e].b].includes(v)), id));
const edgeOf = (g, a, b) => g.topo.verts[a].edges.find((e) => [g.topo.edges[e].a, g.topo.edges[e].b].includes(b));

test("开局先正序再倒序摆放，第二座灯屋给起始资源", () => {
  const g = new Game({ map: generate("ABCDE", 3), ids: ["a", "b", "c"], random: seeded("x") });
  const order = [];
  while (g.phase === "setup") {
    const id = g.current.id;
    if (g.step === "hut") order.push(id);
    const at = g.step === "hut" ? g.spots(g.current, "hut").at(-1) : g.spots(g.current, "bridge")[0];
    if (g.step === "bridge") no(g, id, { a: "build", what: "hut", at }, /现在不能/);
    ok(g, id, { a: "build", what: g.step, at });
  }
  assert.deepEqual(order, ["a", "b", "c", "c", "b", "a"]);
  assert.deepEqual([g.phase, g.step, g.current.id], ["play", "roll", "a"]);
  for (const p of g.players) {
    const second = [...g.huts].filter(([, h]) => h.p === p.id)[1][0];
    assert.equal(total(p.res), g.topo.verts[second].tiles.filter((i) => g.map.tiles[i].n).length);
  }
});

test("开局的栈桥必须接着刚立的灯屋", () => {
  const g = new Game({ map: generate("ABCDE", 2), ids: ["a", "b"], random: seeded("x") });
  ok(g, "a", { a: "build", what: "hut", at: g.spots(g.current, "hut")[0] });
  const near = g.spots(g.current, "bridge");
  assert.deepEqual(near.toSorted(), g.topo.verts[g.last].edges.toSorted());
  no(g, "a", { a: "build", what: "bridge", at: [...g.topo.edges.keys()].find((e) => !near.includes(e)) }, /不能建在这里/);
});

test("掷骰产出：灯屋 1 份，灯塔 2 份，雾鲸压住的不产", () => {
  const g = table({ step: "roll", dice: [4, 4] });
  hut(g, "a", ring(g)[0]); hut(g, "b", ring(g)[2], true);
  ok(g, "a", { a: "roll" });
  assert.deepEqual([g.player("a").res.fish, g.player("b").res.fish], [1, 2]);
  no(g, "a", { a: "roll" }, /现在不能/);

  const h = table({ step: "roll", dice: [4, 4] });
  hut(h, "a", ring(h)[0]);
  h.whale = 3;
  ok(h, "a", { a: "roll" });
  assert.equal(total(h.player("a").res), 0);
  assert.equal(h.events.at(-1).fogged, true);
});

test("没拿到资源的人得萤火虫，3 只换 1 份任意资源", () => {
  const g = table({ step: "roll", dice: [4, 4] });
  hut(g, "a", ring(g)[0]);
  ok(g, "a", { a: "roll" });
  assert.deepEqual(g.players.map((p) => p.flies), [0, 1, 1, 1]);
  no(g, "a", { a: "fly", res: "glass" }, /3 只/);
  g.player("a").flies = 4;
  no(g, "a", { a: "fly", res: "gold" }, /选一种/);
  ok(g, "a", { a: "fly", res: "glass" });
  assert.deepEqual([g.player("a").flies, g.player("a").res.glass], [1, 1]);
});

test("掷出 7：超过 7 张的人丢一半，再赶雾鲸，不发萤火虫", () => {
  const g = table({ step: "roll", dice: [3, 4] });
  give(g, "b", { wood: 9 }); give(g, "c", { oil: 7 }); give(g, "d", { fish: 4, oil: 4 });
  hut(g, "b", ring(g)[0]);
  ok(g, "a", { a: "roll" });
  assert.deepEqual(g.waiting(), ["b", "d"]);
  no(g, "a", { a: "whale", at: 0 }, /现在不能/);
  no(g, "b", { a: "discard", res: { wood: 3 } }, /正好丢掉 4/);
  no(g, "b", { a: "discard", res: { glass: 4 } }, /没有这么多/);
  no(g, "b", { a: "discard", res: { wood: 5, oil: -1 } }, /没有这么多/);
  no(g, "c", { a: "discard", res: { oil: 3 } }, /现在不能/);
  ok(g, "b", { a: "discard", res: { wood: 4 } });
  ok(g, "d", { a: "discard", res: { fish: 4 } });
  assert.equal(g.step, "whale");
  no(g, "a", { a: "whale", at: 5 }, /换个地方/);
  no(g, "a", { a: "whale", at: 6 }, /只能停在陆地/);
  no(g, "a", { a: "whale", at: "length" }, /只能停在陆地/);
  ok(g, "a", { a: "whale", at: 3 });
  assert.deepEqual([g.player("a").res.wood, g.player("b").res.wood, g.step], [1, 4, "main"]); // 只有一个目标时直接拿
  assert.deepEqual(g.players.map((p) => p.flies), [0, 0, 0, 0]);
});

test("雾鲸旁边有多位玩家时，自己选从谁手里拿", () => {
  const g = table({ step: "whale" });
  g.resume = "main";
  hut(g, "b", ring(g)[0]); hut(g, "c", ring(g)[2]);
  give(g, "b", { wood: 1 }); give(g, "c", { oil: 1 }); give(g, "d", { oil: 1 });
  ok(g, "a", { a: "whale", at: 3 });
  assert.equal(g.step, "steal");
  no(g, "a", { a: "steal", from: "d" }, /现在不能/);
  ok(g, "a", { a: "steal", from: "c" });
  assert.deepEqual([g.player("a").res.oil, g.player("b").res.wood, g.step], [1, 1, "main"]);
});

test("三座灯围住的地块，雾鲸进不去", () => {
  const g = table({ step: "whale" });
  for (const [k, id] of [[0, "a"], [2, "b"], [4, "a"]]) hut(g, id, ring(g)[k]);
  assert.deepEqual(g.view("a").lit, [3]);
  assert.ok(!g.view("a").me.spots.whale.includes(3));
  no(g, "a", { a: "whale", at: 3 }, /不敢靠近/);
});

test("栈桥要接着自己的灯或桥，不能穿过别人的灯", () => {
  const g = table(), r = ring(g);
  give(g, "a", { wood: 5, shell: 5 });
  no(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[0], r[1]) }, /不能建在这里/);
  hut(g, "a", r[0]);
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[0], r[1]) });
  no(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[0], r[1]) }, /不能建在这里/);
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[1], r[2]) });
  hut(g, "b", r[2]);
  no(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[2], r[3]) }, /不能建在这里/);
  assert.deepEqual([g.player("a").res.wood, g.player("a").res.shell], [3, 3]);
});

test("灯屋要连着自己的桥，和别的灯至少隔一个路口，而且挨着陆地", () => {
  const g = table(), r = ring(g);
  give(g, "a", { wood: 2, shell: 2, oil: 2, fish: 2 });
  hut(g, "a", r[0]); road(g, "a", r[0], r[1], r[2]);
  no(g, "a", { a: "build", what: "hut", at: r[1] }, /不能建在这里/);
  no(g, "a", { a: "build", what: "hut", at: r[4] }, /不能建在这里/);
  ok(g, "a", { a: "build", what: "hut", at: r[2] });
  const wet = g.topo.verts.findIndex((v) => v.tiles.every((i) => g.map.tiles[i].kind === "shoal"));
  assert.ok(wet >= 0 && !g.open(wet));
});

test("灯屋升级成灯塔，资源不够或不是自己的都不行", () => {
  const g = table(), r = ring(g);
  hut(g, "a", r[0]); hut(g, "b", r[2]);
  no(g, "a", { a: "build", what: "tower", at: r[0] }, /资源不够/);
  give(g, "a", { oil: 2, fish: 1, glass: 2 });
  no(g, "a", { a: "build", what: "tower", at: r[2] }, /不能建在这里/);
  ok(g, "a", { a: "build", what: "tower", at: r[0] });
  assert.deepEqual([g.points(g.player("a")), total(g.player("a").res)], [2, 0]);
  assert.deepEqual(g.left(g.player("a")), { bridge: 15, hut: 5, tower: 3 });
  give(g, "a", { oil: 2, fish: 1, glass: 2 });
  no(g, "a", { a: "build", what: "tower", at: r[0] }, /不能建在这里/);
});

test("棋子数量有上限", () => {
  const g = new Game({ map: generate("ABCDE", 6), ids: IDS, random: seeded("x") });
  g.phase = "play"; g.step = "main"; g.count = 1;
  give(g, "a", { wood: 9, shell: 9, oil: 9, fish: 9 });
  [...g.topo.edges.keys()].slice(0, 15).forEach((e) => g.bridges.set(e, "a"));
  assert.deepEqual(g.spots(g.player("a"), "bridge"), []);
  no(g, "a", { a: "build", what: "bridge", at: 20 }, /用完/);
});

/** 找一条不重复经过顶点、有 n 座桥的路，避开 avoid 里的顶点 */
function trail(g, n, avoid = new Set()) {
  const walk = (path) => {
    if (path.length > n) return path;
    for (const v of g.topo.verts[path.at(-1)].next) {
      if (path.includes(v) || avoid.has(v)) continue;
      const found = walk([...path, v]);
      if (found) return found;
    }
    return null;
  };
  for (const v of g.topo.verts.keys()) {
    const found = !avoid.has(v) && walk([v]);
    if (found) return found;
  }
}

test("长桥：满 5 座才有，平手归原主，超过才易主，被别人的灯切断会失去", () => {
  const g = table({ map: generate("ABCDE", 6) });
  const a = trail(g, 5), near = new Set(a.flatMap((v) => [v, ...g.topo.verts[v].next]));
  const b = trail(g, 6, near);
  const settle = () => { g.settleLongest(); return g.longest; };
  road(g, "a", ...a.slice(0, 5));
  assert.equal(settle(), null, "只有 4 座");
  hut(g, "a", a[0]); give(g, "a", { wood: 1, shell: 1 });
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, a[4], a[5]) });
  assert.deepEqual([g.span(g.player("a")), g.longest, g.points(g.player("a"))], [5, "a", 3]);

  road(g, "b", ...b.slice(0, 6));
  assert.equal(settle(), "a", "平手归原主");
  road(g, "b", ...b);
  assert.equal(settle(), "b", "6 座超过 5 座");
  hut(g, "c", b[3]);
  assert.equal(g.span(g.player("b")), 3, "别人的灯把桥断成两截");
  assert.equal(settle(), "a", "剩下最长的人接手");
  hut(g, "c", a[2]);
  assert.equal(settle(), null, "都不满 5 座就没人有");
});

test("桥绕成一圈、带分叉时，长度按一笔画计算", () => {
  const g = table(), r = ring(g);
  road(g, "a", ...r, r[0]);
  assert.equal(g.span(g.player("a")), 6);
  const out = g.topo.verts[r[0]].next.find((v) => !r.includes(v));
  road(g, "a", r[0], out);
  assert.equal(g.span(g.player("a")), 7);
});

test("守望：吹满 3 次雾号得到，要超过才能抢走", () => {
  const g = table();
  const blow = (id, at) => {
    g.at = IDS.indexOf(id); g.step = "main"; g.played = false;
    g.player(id).cards.push({ kind: "horn", at: 0 });
    ok(g, id, { a: "card", kind: "horn" });
    ok(g, id, { a: "whale", at });
  };
  blow("a", 0); blow("a", 1);
  assert.equal(g.watch, null);
  blow("a", 0);
  assert.equal(g.watch, "a");
  blow("b", 1); blow("b", 0); blow("b", 1);
  assert.equal(g.watch, "a");
  blow("b", 0);
  assert.deepEqual([g.watch, g.points(g.player("a")), g.points(g.player("b"))], ["b", 0, 2]);
});

test("灯语卡：买来当回合不能打，每回合只能打一张，掷骰前也能打", () => {
  const g = table();
  g.deck = ["tide", "tide"];
  no(g, "a", { a: "buy" }, /资源不够/);
  give(g, "a", { oil: 2, fish: 2, glass: 2 });
  ok(g, "a", { a: "buy" }); ok(g, "a", { a: "buy" });
  give(g, "a", { oil: 1, fish: 1, glass: 1 });
  no(g, "a", { a: "buy" }, /抽完/);
  no(g, "a", { a: "card", kind: "tide", take: { wood: 2 } }, /下回合/);
  g.count += 4; g.step = "roll";
  no(g, "a", { a: "card", kind: "tide", take: { wood: 1 } }, /选 2 份/);
  ok(g, "a", { a: "card", kind: "tide", take: { wood: 1, shell: 1 } });
  assert.deepEqual([g.player("a").res.wood, g.player("a").res.shell, g.step], [1, 1, "roll"]);
  no(g, "a", { a: "card", kind: "tide", take: { wood: 2 } }, /只能打 1 张/);
  no(g, "a", { a: "card", kind: "wind" }, /只能打 1 张/);
});

test("雾号打完回到原来的步骤", () => {
  const g = table({ step: "roll" });
  g.player("a").cards.push({ kind: "horn", at: 0 });
  ok(g, "a", { a: "card", kind: "horn" });
  no(g, "a", { a: "roll" }, /现在不能/);
  ok(g, "a", { a: "whale", at: 0 });
  assert.equal(g.step, "roll");
});

test("顺风免费搭两座桥，第二座可以放弃", () => {
  const g = table(), r = ring(g);
  const card = () => { g.played = false; g.player("a").cards.push({ kind: "wind", at: 0 }); };
  card();
  no(g, "a", { a: "card", kind: "wind" }, /没有地方/);
  hut(g, "a", r[0]);
  ok(g, "a", { a: "card", kind: "wind" });
  no(g, "a", { a: "end" }, /现在不能/);
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[0], r[1]) });
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[1], r[2]) });
  assert.equal(g.step, "main");
  card();
  ok(g, "a", { a: "card", kind: "wind" });
  ok(g, "a", { a: "skip" });
  assert.deepEqual([g.step, g.bridges.size], ["main", 2]);
});

test("集市从每人手里最多拿 2 份", () => {
  const g = table();
  give(g, "b", { oil: 5 }); give(g, "c", { oil: 1 }); give(g, "d", { fish: 3 });
  g.player("a").cards.push({ kind: "fair", at: 0 });
  no(g, "a", { a: "card", kind: "fair", res: "gold" }, /选一种/);
  ok(g, "a", { a: "card", kind: "fair", res: "oil" });
  assert.deepEqual(IDS.map((id) => g.player(id).res.oil), [3, 3, 0, 0]);
});

test("和仓库换：默认 4:1，任意商船 3:1，专营商船 2:1", () => {
  const map = generate("ABCDE", 4), g = table({ map });
  const a = g.player("a");
  give(g, "a", { wood: 8, oil: 8 });
  assert.equal(g.rate(a, "wood"), 4);
  no(g, "a", { a: "bank", give: { wood: 3 }, want: { fish: 1 } }, /不符合汇率/);
  no(g, "a", { a: "bank", give: { wood: 4 }, want: { fish: 2 } }, /不符合汇率/);
  no(g, "a", { a: "bank", give: { wood: 4 }, want: { wood: 1 } }, /选好/);
  no(g, "a", { a: "bank", give: { glass: 4 }, want: { fish: 1 } }, /没有这么多/);
  ok(g, "a", { a: "bank", give: { wood: 4, oil: 4 }, want: { fish: 1, glass: 1 } });
  const dock = (kind) => g.topo.edges[map.ships.find((s) => s.kind === kind).edge].a;
  hut(g, "a", dock("any"));
  assert.deepEqual([g.rate(a, "wood"), g.rate(a, "oil")], [3, 3]);
  hut(g, "a", dock("oil"));
  assert.deepEqual([g.rate(a, "wood"), g.rate(a, "oil")], [3, 2]);
  ok(g, "a", { a: "bank", give: { oil: 4 }, want: { shell: 2 } });
  assert.deepEqual(a.res, { wood: 4, shell: 2, oil: 0, fish: 1, glass: 1 });
});

test("玩家交易：答应、拒绝、还价、成交", () => {
  const g = table();
  give(g, "a", { wood: 2, fish: 1 }); give(g, "b", { oil: 1 }); give(g, "c", { oil: 2 });
  no(g, "b", { a: "offer", give: { oil: 1 }, want: { wood: 1 } }, /还没轮到/);
  no(g, "a", { a: "offer", give: { glass: 1 }, want: { wood: 1 } }, /没有这么多/);
  no(g, "a", { a: "offer", give: { wood: 1 }, want: {} }, /选好/);
  ok(g, "a", { a: "offer", give: { wood: 1 }, want: { oil: 1 } });
  const { id } = g.offer;
  no(g, "d", { a: "reply", id, ok: true }, /没有这么多/);
  no(g, "b", { a: "reply", id: "old", ok: true }, /已经结束/);
  no(g, "a", { a: "deal", with: "b" }, /还没有答应/);
  no(g, "a", { a: "deal", with: "constructor" }, /还没有答应/);
  ok(g, "b", { a: "reply", id, ok: true });
  ok(g, "d", { a: "reply", id, ok: false });
  ok(g, "c", { a: "reply", id, ok: true, give: { wood: 1, fish: 1 }, want: { oil: 2 } });
  no(g, "a", { a: "deal", with: "d" }, /还没有答应/);
  ok(g, "a", { a: "deal", with: "c" });
  assert.deepEqual([g.player("a").res, g.player("c").res], [{ ...none(), wood: 1, oil: 2 }, { ...none(), wood: 1, fish: 1 }]);
  assert.equal(g.offer, null);
});

test("资源花掉之后，付不起的交易自动失效", () => {
  const g = table(), r = ring(g);
  hut(g, "a", r[0]);
  give(g, "a", { wood: 1, shell: 1 }); give(g, "b", { oil: 1 });
  ok(g, "a", { a: "offer", give: { wood: 1 }, want: { oil: 1 } });
  ok(g, "a", { a: "build", what: "bridge", at: edgeOf(g, r[0], r[1]) });
  assert.equal(g.offer, null);
});

test("只在自己的回合获胜，古灯算分但别人看不到", () => {
  const g = table({ target: 3 }), r = ring(g);
  hut(g, "a", r[0], true); hut(g, "b", r[2], true);
  g.player("b").cards.push({ kind: "relic", at: 0 });
  no(g, "b", { a: "card", kind: "relic" }, /还没轮到/);
  assert.equal(g.view("a").players[1].points, 2);
  assert.equal(g.view("b").me.points, 3);
  assert.equal(g.phase, "play");
  ok(g, "a", { a: "end" });
  assert.deepEqual([g.phase, g.winner], ["over", "b"]);
  assert.equal(g.view("a").players[1].points, 3);
  no(g, "b", { a: "roll" }, /已经结束/);
});

test("视图不泄露别人的手牌、卡牌和被拿走的资源", () => {
  const g = table({ step: "whale" }), r = ring(g);
  g.resume = "main"; g.deck = ["relic"];
  hut(g, "b", r[0]); give(g, "b", { glass: 1 }); give(g, "a", { oil: 1, fish: 1, glass: 1 });
  ok(g, "a", { a: "whale", at: 3 });
  ok(g, "a", { a: "buy" });
  const seen = (id, k) => g.view(id).log.find((e) => e.k === k);
  assert.deepEqual([seen("a", "steal").res, seen("b", "steal").res, seen("c", "steal").res], ["glass", "glass", undefined]);
  assert.deepEqual([seen("a", "buy").kind, seen("b", "buy").kind], ["relic", undefined]);
  for (const id of ["c", undefined, null]) {
    const text = JSON.stringify({ ...g.view(id), me: null }); // 自己的手牌当然能看到
    assert.ok(!text.includes("relic") && !text.includes("secret"), `${id} 看到了不该看的`);
    assert.ok(!text.includes('"res":'), `${id} 看到了资源种类`);
  }
  assert.equal(g.view(undefined).me, undefined);
});

test("乱七八糟的输入不会改变局面，也不会抛异常", () => {
  const junk = [undefined, null, -1, 1e9, 1.5, NaN, "0", "length", "__proto__", {}, [], [1], true];
  for (const step of ["roll", "main", "whale", "steal", "discard", "wind"]) {
    const g = table({ step });
    give(g, "a", { wood: 9, shell: 9, oil: 9, fish: 9, glass: 9 });
    hut(g, "a", ring(g)[0]);
    g.resume = "main"; g.free = 2; g.owed = step === "discard" ? new Map([["a", 4]]) : new Map();
    for (const a of ["build", "whale", "steal", "discard", "card", "bank", "offer", "reply", "deal", "fly", "toString", "constructor", undefined])
      for (const x of junk) {
        const before = JSON.stringify(g.view("a"));
        const error = g.act("a", { a, what: x, at: x, from: x, res: x, kind: x, take: x, give: x, want: x, id: x, with: x, ok: x });
        assert.equal(typeof error, "string", `${step} ${a} ${JSON.stringify(x)}`);
        assert.equal(JSON.stringify(g.view("a")), before);
      }
  }
});

// ---------- 标准版和雾屿版不同的规则 ----------

/** 同样的七块地，浅滩换成沙漠，按标准版规则玩 */
const PLAIN = { ...FLOWER, mode: "classic", tiles: FLOWER.tiles.map((t) => (t.kind === "shoal" ? { ...t, kind: "reef" } : t)) };
const plain = (options) => table({ map: PLAIN, ...options });

test("标准版：造价和卡组照规则书", () => {
  const { cost, cards, supply } = MODES.classic;
  assert.deepEqual(cost, {
    bridge: { wood: 1, shell: 1 }, hut: { wood: 1, shell: 1, oil: 1, fish: 1 }, tower: { oil: 2, glass: 3 }, card: { oil: 1, fish: 1, glass: 1 },
  });
  assert.deepEqual(supply, [19, 24]);
  const deck = (n) => new Game({ map: standard("ABCDE", n), ids: IDS.concat("e", "f").slice(0, n) }).deck;
  assert.deepEqual([deck(4).length, deck(5).length], [25, 34]);
  assert.deepEqual(Object.keys(cards).map((k) => deck(4).filter((c) => c === k).length), [14, 2, 2, 2, 5]);
  assert.deepEqual(Object.keys(cards).map((k) => deck(6).filter((c) => c === k).length), [20, 3, 3, 3, 5]);

  const g = plain(), r = ring(g);
  hut(g, "a", r[0]);
  give(g, "a", { oil: 2, fish: 1, glass: 2 });
  no(g, "a", { a: "build", what: "tower", at: r[0] }, /资源不够/);
  give(g, "a", { glass: 3 });
  ok(g, "a", { a: "build", what: "tower", at: r[0] });
  assert.deepEqual(g.player("a").res, { ...none(), fish: 1 });
});

test("标准版：没有萤火虫，也没有强盗进不去的地；强盗开局在沙漠，也能回沙漠", () => {
  const g = plain({ step: "roll", dice: [4, 4] });
  ok(g, "a", { a: "roll" });
  assert.deepEqual(g.players.map((p) => p.flies), [0, 0, 0, 0]);
  g.player("a").flies = 9;
  no(g, "a", { a: "fly", res: "wood" }, /现在不能/);

  const h = plain({ step: "whale" });
  h.resume = "main";
  assert.equal(h.map.tiles[h.whale].kind, "reef");
  for (const [k, id] of [[0, "a"], [2, "b"], [4, "a"]]) hut(h, id, ring(h)[k]);
  assert.deepEqual(h.view("a").lit, []);
  no(h, "a", { a: "whale", at: 5 }, /强盗得换个地方/);
  ok(h, "a", { a: "whale", at: 3 });
  h.step = "whale";
  ok(h, "a", { a: "whale", at: 6 });
});

test("标准版：银行不够分时谁都拿不到；只有一个人该拿时给剩下的；别的资源照发", () => {
  const shared = plain({ step: "roll", dice: [4, 4] }), r = ring(shared);
  hut(shared, "a", r[0]); hut(shared, "b", r[2], true); give(shared, "c", { fish: 17 });
  ok(shared, "a", { a: "roll" });
  assert.deepEqual([shared.player("a").res.fish, shared.player("b").res.fish], [0, 0]);
  assert.deepEqual([shared.events.at(-1).short, shared.events.at(-1).gains], [["fish"], []]);

  const solo = plain({ step: "roll", dice: [4, 4] });
  hut(solo, "a", r[0], true); hut(solo, "a", r[2]); give(solo, "c", { fish: 17 });
  ok(solo, "a", { a: "roll" });
  assert.deepEqual([solo.player("a").res.fish, solo.inBank("fish")], [2, 0]);

  const other = plain({ step: "roll", dice: [4, 4], map: { ...PLAIN, tiles: PLAIN.tiles.map((t) => (t.kind === "wood" ? { ...t, n: 8 } : t)) } });
  for (const [k, id] of [[0, "a"], [3, "b"]]) hut(other, id, ring(other)[k]);
  give(other, "c", { fish: 18 });
  ok(other, "a", { a: "roll" });
  assert.deepEqual([other.player("a").res, other.player("b").res.fish], [{ ...none(), wood: 1 }, 0]);
});

test("标准版：银行没有的资源换不到，「丰收」也拿不到；页面只知道够不够", () => {
  const g = plain();
  give(g, "a", { wood: 4 }); give(g, "b", { glass: 19 }); give(g, "c", { fish: 18 });
  g.player("a").cards.push({ kind: "tide", at: 0 });
  assert.deepEqual(g.view("a").bank, { wood: 9, shell: 9, oil: 9, fish: 1, glass: 0 });
  no(g, "a", { a: "bank", give: { wood: 4 }, want: { glass: 1 } }, /银行只剩 0 份石头/);
  no(g, "a", { a: "card", kind: "tide", take: { fish: 2 } }, /银行只剩 1 份羊毛/);
  ok(g, "a", { a: "card", kind: "tide", take: { fish: 1, wood: 1 } });
  ok(g, "a", { a: "bank", give: { wood: 4 }, want: { oil: 1 } });
  assert.equal(table().view("a").bank, null, "雾屿版的仓库没有上限");
});

test("标准版：「垄断」把别人手里的这种资源全部收走", () => {
  const g = plain();
  give(g, "a", { oil: 1 }); give(g, "b", { oil: 5, wood: 2 }); give(g, "c", { oil: 1 }); give(g, "d", { fish: 3 });
  g.player("a").cards.push({ kind: "fair", at: 0 });
  ok(g, "a", { a: "card", kind: "fair", res: "oil" });
  assert.deepEqual(IDS.map((id) => g.player(id).res.oil), [7, 0, 0, 0]);
  assert.equal(g.player("b").res.wood, 2);
});

test("标准版：胜利点卡当回合买到就能算分获胜", () => {
  const g = plain({ target: 3 });
  g.deck = ["relic"];
  hut(g, "a", ring(g)[0], true); give(g, "a", { oil: 1, fish: 1, glass: 1 });
  ok(g, "a", { a: "buy" });
  assert.deepEqual([g.phase, g.winner], ["over", "a"]);
});

// ---------- 整局 ----------

for (const mode of ["classic", "isles"]) for (const n of [2, 3, 4, 5, 6]) {
  test(`${MODES[mode].name}：${n} 个 AI 能打完整局，资源始终对得上账`, () => {
    for (let round = 0; round < 6; round++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`), rng = seeded(`${n} ${round}`);
      const g = new Game({ map: (mode === "classic" ? standard : generate)(newCode("any", rng), n), ids, random: rng });
      const cards = g.deck.length;
      for (let i = 0; g.phase !== "over"; i++) {
        assert.ok(i < 5000, "一直没打完");
        const id = g.waiting()[0];
        if (g.offer) for (const q of ids) if (q !== g.offer.p && !(q in g.offer.replies)) assert.equal(g.act(q, answer(g, q)), undefined);
        const m = decide(g, id);
        assert.equal(g.act(id, m), undefined, JSON.stringify(m));
        for (const p of g.players) {
          assert.ok(RES.every((r) => Number.isInteger(p.res[r]) && p.res[r] >= 0));
          assert.ok(Object.values(g.left(p)).every((x) => x >= 0) && p.flies >= 0);
        }
        assert.ok(RES.every((r) => g.inBank(r) >= 0));
        assert.ok(g.deck.length + g.players.reduce((s, p) => s + p.cards.length, 0) <= cards);
      }
      assert.ok(g.points(g.player(g.winner)) >= g.target);
      assert.equal(cards, Object.values(MODES[mode].cards).reduce((s, c) => s + c.count[n > 4 ? 1 : 0], 0));
    }
  });
}
