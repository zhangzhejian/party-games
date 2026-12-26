import assert from "node:assert/strict";
import { test } from "node:test";
import { Board, closedCities, rebuild, winners, worth } from "../shared/board.js";
import { START, TYPES, deck, facing, typeOf } from "../shared/tiles.js";
import { Game } from "../server/game.js";

/** 按给定顺序抽板块的一局。起始板块：北边是城市，道路走东西，南边是草地 */
const game = (...ids) => new Game({ ids: ["甲", "乙"], deck: ids.map((id) => typeOf(id).index).reverse() });
/** 这种板块上第 n 个某类区域的编号 */
const region = (id, kind, n = 0) => typeOf(id).regions.map((r, i) => [r, i]).filter(([r]) => r.kind === kind)[n][1];
const ok = (error) => assert.equal(error, undefined);

test("板块和原版基础版一致：24 种 72 块，起始板块占其中一块", () => {
  assert.equal(TYPES.length, 24);
  assert.equal(deck().length, 71);
  assert.equal(deck().filter((i) => TYPES[i].id === START).length, 3);
  const total = (keep) => TYPES.filter(keep).reduce((n, t) => n + t.count, 0);
  assert.equal(total(() => true), 72);
  assert.equal(total((t) => t.shields), 10);
  assert.equal(total((t) => t.monastery), 6);
  // 按四条边归类：c 城市、r 道路、f 草地，转到字母顺序最前的方向
  const count = {};
  for (const t of TYPES) {
    const s = [0, 1, 2, 3].map((side) => t.regions[t.owner[side * 3 + 1]].kind[0]).join("");
    const key = [0, 1, 2, 3].map((k) => s.slice(k) + s.slice(0, k)).sort()[0];
    count[key] = (count[key] ?? 0) + t.count;
  }
  assert.deepEqual(count, {
    cccc: 1, cccf: 4, cccr: 3, ccff: 7, ccrr: 5, cfcf: 6, cfff: 5, cfrr: 3, crfr: 4, crrf: 3, crrr: 3,
    ffff: 4, fffr: 2, ffrr: 9, frfr: 8, frrr: 4, rrrr: 1,
  });
});

test("每种板块：12 段都有归属，城市占满整条边，道路两旁是草地", () => {
  for (const t of TYPES) {
    assert.equal(t.owner.filter((r) => r !== undefined).length, 12, t.id);
    for (let side = 0; side < 4; side++) {
      const [a, b, c] = [0, 1, 2].map((i) => t.regions[t.owner[side * 3 + i]].kind);
      if (b === "city") assert.deepEqual([a, c], ["city", "city"], t.id);
      if (b === "road") assert.deepEqual([a, c], ["field", "field"], t.id);
    }
  }
});

test("草地的分块：岔路分三块，十字路口分四块，城门前的路分两块，修道院门前的路不隔开", () => {
  const fields = (id) => typeOf(id).regions.filter((r) => r.kind === "field").map((r) => r.slots);
  assert.deepEqual(fields("fork"), [[0, 1, 2, 3, 11], [5, 6], [8, 9]]);
  assert.deepEqual(fields("cross"), [[0, 11], [2, 3], [5, 6], [8, 9]]);
  assert.deepEqual(fields("cityThreeRoad"), [[6], [8]]);
  assert.deepEqual(fields("cityFork"), [[3, 11], [5, 6], [8, 9]]);
  assert.equal(fields("monasteryRoad").length, 1);
  assert.equal(fields("cityFull+").length, 0);
});

test("相邻板块的边段两两对应：靠近同一个角的两段挨在一起", () => {
  assert.deepEqual([0, 1, 2].map(facing), [8, 7, 6]); // 北对南
  assert.deepEqual([3, 4, 5].map(facing), [11, 10, 9]); // 东对西
  for (let s = 0; s < 12; s++) assert.equal(facing(facing(s)), s);
});

test("接边：城市接城市、道路接道路，不能悬空，也不能压住别的板块", () => {
  const b = new Board();
  b.place(0, 0, typeOf(START), 0);
  assert.ok(b.fits(1, 0, typeOf("road"), 1));
  assert.ok(!b.fits(1, 0, typeOf("road"), 0));
  assert.ok(b.fits(0, -1, typeOf("city"), 2)); // 城市朝南
  assert.ok(!b.fits(0, -1, typeOf("city"), 0));
  assert.ok(b.fits(0, 1, typeOf("monastery"), 0));
  assert.ok(!b.fits(0, 0, typeOf("road"), 1));
  assert.ok(!b.fits(1, 1, typeOf("monastery"), 0));
  assert.deepEqual(b.spots(typeOf("cityFull+")), [{ x: 0, y: -1, rots: [0] }]);
});

test("城市完成：每块 2 分，盾徽再加 2 分，米宝回到手里", () => {
  const g = game("cityTunnel+", "city", "road");
  ok(g.play("甲", { x: 0, y: -1, rot: 1, at: region("cityTunnel+", "city") }));
  assert.equal(g.players[0].meeples, 6);
  assert.equal(g.players[0].score, 0);
  ok(g.play("乙", { x: 0, y: -2, rot: 2 }));
  assert.equal(g.players[0].score, 8); // 3 块加 1 个盾徽
  assert.equal(g.players[0].from.city, 8);
  assert.equal(g.players[0].meeples, 7);
  assert.equal(g.meeples.length, 0);
});

test("刚放下就完成：先放米宝再计分，米宝当场回来。两块的小城也按每块 2 分算", () => {
  const g = game("city", "road");
  ok(g.play("甲", { x: 0, y: -1, rot: 2, at: region("city", "city") }));
  assert.equal(g.players[0].score, 4);
  assert.equal(g.players[0].meeples, 7);
});

test("手里没有米宝就不能放，哪怕这一步会让自己的米宝回来", () => {
  const g = game("city", "road");
  g.players[0].meeples = 0;
  assert.match(g.play("甲", { x: 0, y: -1, rot: 2, at: region("city", "city") }), /用完/);
  ok(g.play("甲", { x: 0, y: -1, rot: 2 }));
});

test("已经有米宝的地形不能再放，也不能替别人走", () => {
  const g = game("road", "road", "road"), road = region("road", "road");
  ok(g.play("甲", { x: 1, y: 0, rot: 1, at: road }));
  assert.match(g.play("甲", { x: 2, y: 0, rot: 1 }), /没轮到/);
  assert.match(g.play("乙", { x: 2, y: 0, rot: 1, at: road }), /已经有米宝/);
  assert.match(g.play("乙", { x: 5, y: 5, rot: 0 }), /接不上/);
  for (const bad of [{ x: "2", y: 0, rot: 1 }, { x: 2, y: 0, rot: 7 }, { x: 2, y: 0, rot: 1, at: 99 }, { x: 2, y: 0, rot: 1, at: "x" }, {}])
    assert.ok(g.play("乙", bad));
  ok(g.play("乙", { x: 2, y: 0, rot: 1, at: region("road", "field") })); // 路边的草地是另一处
});

test("道路完成：两头接到路口、城门或修道院，每块 1 分", () => {
  const g = game("fork", "monasteryRoad", "road");
  ok(g.play("甲", { x: 1, y: 0, rot: 0, at: region("fork", "road", 2) })); // 朝西的那条路
  assert.equal(g.players[0].score, 0);
  ok(g.play("乙", { x: -1, y: 0, rot: 3 })); // 修道院的路朝东
  assert.equal(g.players[0].score, 3);
  assert.equal(g.players[0].from.road, 3);
});

test("道路首尾相接也算完成，圈里圈外是两块草地", () => {
  const b = new Board(), bend = typeOf("bend");
  b.place(0, 0, bend, 3); // 东、南
  b.place(1, 0, bend, 0); // 南、西
  b.place(1, 1, bend, 1); // 西、北
  const last = b.place(0, 1, bend, 2), [road] = last.features; // 北、东
  assert.deepEqual([road.open, road.tiles.size, worth(road)], [0, 4, 4]);
  assert.deepEqual(b.closedBy(last), [road]);
  assert.equal(new Set(b.list.flatMap((t) => t.features.filter((f) => f.kind === "field"))).size, 2);
});

test("两座有米宝的城市连成一座：一样多就都得满分，人多的独得", () => {
  const g = game("cityCorner", "cityRoad", "cityCorner", "road"), knight = region("cityCorner", "city");
  ok(g.play("甲", { x: 0, y: -1, rot: 2, at: knight })); // 南、西
  ok(g.play("乙", { x: -1, y: 0, rot: 0, at: region("cityRoad", "city") }));
  assert.match(g.play("甲", { x: -1, y: -1, rot: 1, at: knight }), /已经有米宝/);
  ok(g.play("甲", { x: -1, y: -1, rot: 1 })); // 东、南：把两座接上并合拢
  assert.deepEqual(g.players.map((p) => p.score), [8, 8]);
  assert.deepEqual(winners({ meeples: [{ p: 0 }, { p: 1 }, { p: 1 }] }), [1]);
  assert.deepEqual(winners({ meeples: [] }), []);
});

test("同一块上分开的两座城市，在外面早已连着时算同一座，每块只计一次", () => {
  const b = new Board(), corner = typeOf("cityCorner");
  // 一圈城市围成环，最后用两座城市相对的板块堵住缺口
  b.place(0, 0, corner, 1); // 东、南
  b.place(1, 0, typeOf("cityTunnel"), 0); // 东、西
  b.place(2, 0, corner, 2); // 南、西
  b.place(2, 1, corner, 3); // 西、北
  b.place(0, 1, corner, 0); // 北、东
  const facingCities = typeOf("cityFacing"), { features, merged } = b.look(1, 1, facingCities, 1);
  assert.equal(features[0], features[1]);
  assert.equal(worth(features[0], merged), 12);
  const tile = b.place(1, 1, facingCities, 1);
  assert.equal(tile.features[0], tile.features[1]);
  assert.deepEqual([tile.features[0].open, tile.features[0].tiles.size, worth(tile.features[0])], [0, 6, 12]);
  assert.equal(b.closedBy(tile).filter((f) => f.kind === "city").length, 1);
});

test("修道院：周围 8 格铺满得 9 分，没铺满按已有的块数算", () => {
  const b = new Board(), monastery = typeOf("monastery"), [center] = b.place(0, 0, monastery, 0).features;
  [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].forEach(([x, y], i) => {
    assert.equal(worth(center), 1 + i);
    assert.equal(b.closedBy(b.place(x, y, monastery, 0)).includes(center), i === 7);
  });
  assert.equal(worth(center), 9);
});

test("终局：没完成的城市每块 1 分、每个盾徽 1 分，道路每块 1 分，草地每挨一座完成的城市 3 分", () => {
  const g = game("city", "road", "cityTunnel+");
  ok(g.play("甲", { x: 0, y: -1, rot: 2, at: region("city", "field") })); // 城市完成，没人占，不计分
  assert.deepEqual(g.players.map((p) => p.score), [0, 0]);
  ok(g.play("乙", { x: 1, y: 0, rot: 1, at: region("road", "road") }));
  ok(g.play("甲", { x: 0, y: 1, rot: 0, at: region("cityTunnel+", "city") }));
  assert.equal(g.phase, "over");
  assert.deepEqual(g.players[0].from, { road: 0, city: 2, monastery: 0, field: 3 });
  assert.deepEqual(g.players[1].from, { road: 2, city: 0, monastery: 0, field: 0 });
  assert.deepEqual(g.players.map((p) => [p.score, p.meeples]), [[5, 7], [2, 7]]);
  assert.equal(g.events.at(-1).k, "over");
  assert.match(g.play("乙", { x: 3, y: 0, rot: 0 }), /已经结束/);
});

test("一座城市挨着两块草地时，两块草地的农夫都得 3 分", () => {
  const g = game("city", "road");
  ok(g.play("甲", { x: 0, y: -1, rot: 2, at: region("city", "field") }));
  const north = g.board.look(1, 0, typeOf("road"), 1).features.findIndex((f) => f.kind === "field" && closedCities(f) === 1);
  ok(g.play("乙", { x: 1, y: 0, rot: 1, at: north })); // 路北的草地沿着起始板块挨到城墙
  assert.deepEqual(g.players.map((p) => p.from.field), [3, 3]);
});

test("哪里都接不上的板块弃掉，自动抽下一块", () => {
  const g = game("city", "cityFull+", "road");
  ok(g.play("甲", { x: 0, y: -1, rot: 2 })); // 唯一的城市口子合上了
  assert.equal(g.current.id, "road");
  assert.deepEqual(g.events.at(-1), { k: "discard", type: typeOf("cityFull+").index });
  assert.equal(g.player.id, "乙", "不影响轮到谁");
});

/** 随便走完一局，每一步都和「从头数一遍」的结果对照 */
test("随机对局：增量合并和从头重算一致，分数和米宝守恒", () => {
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let round = 0; round < 25; round++) {
    const g = new Game({ ids: ["甲", "乙", "丙", "丁", "戊", "己"].slice(0, 2 + (round % 5)), random });
    while (g.phase === "play") {
      const spot = pick(g.board.spots(g.current)), rot = pick(spot.rots);
      const free = g.board.look(spot.x, spot.y, g.current, rot).features.flatMap((f, i) => (f.meeples.length ? [] : [i]));
      const at = g.player.meeples && random() < 0.6 && free.length ? pick(free) : null;
      ok(g.play(g.player.id, { x: spot.x, y: spot.y, rot, at }));
      for (const [i, p] of g.players.entries()) {
        assert.equal(p.meeples + g.meeples.filter((m) => m.p === i).length, 7);
        assert.equal(Object.values(p.from).reduce((a, b) => a + b), p.score);
      }
    }
    assert.equal(g.board.list.length + g.events.filter((e) => e.k === "discard").length, 72);
    recount(g.board);
    rebuild(g.view().tiles).list.forEach((t, i) => t.features.forEach((f, k) => {
      const was = g.board.list[i].features[k];
      assert.deepEqual([f.tiles.size, f.open, f.shields], [was.tiles.size, was.open, was.shields]);
      if (f.kind === "field") assert.equal(closedCities(f), closedCities(was));
    }));
  }
});

/** 不用增量结果，从每个区域出发沿边走一遍 */
function recount(board) {
  for (const tile of board.list) tile.type.regions.forEach((r, i) => {
    if (r.kind === "monastery") return;
    const seen = new Set(), tiles = new Set(), queue = [[tile, i]];
    let open = 0;
    while (queue.length) {
      const [t, k] = queue.pop(), id = `${t.index}:${k}`;
      if (seen.has(id)) continue;
      seen.add(id);
      tiles.add(t);
      for (const slot of t.type.regions[k].slots) {
        const out = (slot + 3 * t.rot) % 12, near = board.beside(t.x, t.y, Math.floor(out / 3));
        if (!near) { if (out % 3 === 1) open++; continue; }
        queue.push([near, near.type.owner[(facing(out) - 3 * near.rot + 12) % 12]]);
      }
    }
    const f = tile.features[i];
    assert.equal(f.tiles.size, tiles.size, `${tile.type.id} ${r.kind}`);
    assert.equal(f.parts.length, seen.size);
    if (r.kind !== "field") assert.equal(f.open, open);
  });
}
