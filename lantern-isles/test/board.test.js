import assert from "node:assert/strict";
import { test } from "node:test";
import { SHAPES, cleanCode, fairness, generate, isCode, isLand, newCode, seaBeside, shapeOf, standard, topology } from "../shared/board.js";
import { PIPS, RES } from "../shared/rules.js";

const maps = [2, 3, 4, 5, 6].flatMap((n) => Object.keys(SHAPES).flatMap((shape) =>
  Array.from({ length: 24 }, () => ({ n, shape, map: generate(newCode(shape), n) }))));
const each = (f) => { for (const { n, shape, map } of maps) f(map, topology(map.tiles), n, shape); };
const near = (topo, i) => topo.tiles[i].edges.flatMap((e) => topo.edges[e].tiles.filter((j) => j !== i));

test("相邻地块共用顶点和边", () => {
  const { tiles, verts, edges } = topology([{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 0, r: 1 }]);
  assert.equal(tiles.length, 3);
  assert.equal(verts.length, 13);
  assert.equal(edges.length, 15);
  assert.equal(verts.filter((v) => v.tiles.length === 3).length, 1);
  assert.equal(edges.filter((e) => e.tiles.length === 2).length, 3);
});

test("地图码决定地图：同码同人数相同，换码就不同", () => {
  const a = generate("ABCDE", 4);
  assert.deepEqual(generate("ABCDE", 4), a);
  assert.notDeepEqual(generate("ABCDF", 4).tiles, a.tiles);
  const seen = new Set(maps.map(({ map }) => JSON.stringify(map.tiles)));
  assert.equal(seen.size, maps.length, "随机出来的地图不应重复");
});

test("地图码的格式和岛形", () => {
  assert.equal(cleanCode(" ab-c d2 "), "ABCD2");
  assert.equal(isCode(cleanCode("abc")), false);
  each((map, _, __, shape) => {
    assert.ok(isCode(map.code));
    assert.equal(map.shape, shape);
    assert.equal(shapeOf(map.code), shape);
  });
});

test("陆地数量随人数变化，五种资源都够用", () => {
  const land = { 2: 13, 3: 17, 4: 20, 5: 25, 6: 29 };
  each((map, _, n) => {
    assert.equal(map.tiles.filter(isLand).length, land[n]);
    assert.equal(map.tiles.filter((t) => t.kind === "reef").length, land[n] >= 24 ? 2 : 1);
    const counts = RES.map((r) => map.tiles.filter((t) => t.kind === r).length);
    assert.ok(Math.min(...counts) >= 1 && Math.max(...counts) - Math.min(...counts) <= 3, String(counts));
  });
});

test("只有产资源的地块有点数，点数不含 7", () => {
  each((map) => {
    for (const t of map.tiles) assert.equal(Boolean(PIPS[t.n]), RES.includes(t.kind));
  });
});

test("6 和 8 互不相邻，相同点数互不相邻，同种地形最多两块相连", () => {
  each((map, topo) => {
    map.tiles.forEach((t, i) => {
      const around = near(topo, i).map((j) => map.tiles[j]);
      if (t.n) for (const o of around) {
        assert.notEqual(o.n, t.n);
        assert.ok(!([6, 8].includes(t.n) && [6, 8].includes(o.n)));
      }
      if (t.kind !== "shoal") assert.ok(around.filter((o) => o.kind === t.kind).length <= (t.kind === "reef" ? 0 : 1));
    });
  });
});

test("整张图能靠栈桥连通", () => {
  each((map, topo) => {
    const seen = new Set([0]), queue = [0];
    for (const v of queue) for (const n of topo.verts[v].next) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    assert.equal(seen.size, topo.verts.length);
  });
});

/** 港口都在外海岸边，不共用路口。返回所有挨着港口的路口 */
function checkShips(map, topo) {
  const solid = new Set(map.tiles.map((t) => `${t.q},${t.r}`)), seas = new Set(), docks = new Set();
  for (const { edge } of map.ships) {
    const { a, b, tiles } = topo.edges[edge], sea = seaBeside(map.tiles, topo, edge);
    assert.equal(tiles.length, 1);
    assert.ok(isLand(map.tiles[tiles[0]]));
    assert.ok(!solid.has(`${sea.q},${sea.r}`));
    seas.add(`${sea.q},${sea.r}`);
    for (const v of [a, b]) { assert.ok(!docks.has(v)); docks.add(v); }
  }
  assert.equal(seas.size, map.ships.length);
  return docks;
}

test("商船停在外海岸边，彼此隔开，每种资源各有一艘", () => {
  each((map, topo) => {
    const docks = checkShips(map, topo);
    for (const { edge } of map.ships) {
      const { a, b } = topo.edges[edge];
      for (const n of [a, b].flatMap((v) => topo.verts[v].next)) assert.ok(n === a || n === b || !docks.has(n));
    }
    for (const r of RES) assert.equal(map.ships.filter((s) => s.kind === r).length, 1);
    assert.ok(map.ships.some((s) => s.kind === "any"));
  });
});

test("开局位置够用而且公平", () => {
  each((map, topo, n) => assert.ok(fairness(map.tiles, topo, n) >= 0.8));
});

// ---------- 标准版 ----------

const count = (list) => list.reduce((n, x) => ({ ...n, [x]: (n[x] ?? 0) + 1 }), {});
const plain = [3, 6].flatMap((n) => Array.from({ length: 200 }, () => ({ n, map: standard(newCode(), n) })));

test("标准版：地形、点数牌、港口的数量和规则书一致，每局都不一样", () => {
  const twice = (list) => count([...list, ...list]);
  for (const { n, map } of plain) {
    const big = n > 4, numbers = map.tiles.flatMap((t) => t.n ?? []);
    assert.deepEqual(count(map.tiles.map((t) => t.kind)), big
      ? { wood: 6, fish: 6, oil: 6, shell: 5, glass: 5, reef: 2 } : { wood: 4, fish: 4, oil: 4, shell: 3, glass: 3, reef: 1 });
    assert.deepEqual(count(numbers), big
      ? { ...count([3, 4, 5, 6, 8, 9, 10, 11].flatMap((x) => [x, x, x])), 2: 2, 12: 2 } : { ...twice([3, 4, 5, 6, 8, 9, 10, 11]), 2: 1, 12: 1 });
    assert.deepEqual(count(map.ships.map((s) => s.kind)), { ...count(RES), any: big ? 5 : 4, ...(big && { fish: 2 }) });
    for (const t of map.tiles) assert.equal(Boolean(t.n), t.kind !== "reef");
    checkShips(map, topology(map.tiles));
  }
  assert.equal(new Set(plain.map(({ map }) => JSON.stringify([map.tiles, map.ships]))).size, plain.length);
});

test("标准版：2 到 4 人同一张图，5 到 6 人换大图；同码同图", () => {
  assert.deepEqual(standard("ABCDE", 2), standard("ABCDE", 4));
  assert.deepEqual(standard("ABCDE", 5), standard("ABCDE", 6));
  assert.deepEqual([4, 5].map((n) => standard("ABCDE", n).tiles.length), [19, 30]);
});

test("标准版：点数牌的绕圈顺序和规则书插图逐格相同，6 和 8 从不相邻", () => {
  const rows = (map) => Object.values(map.tiles.reduce((o, t) => ({ ...o, [`r${t.r}`]: [...(o[`r${t.r}`] ?? []), t.n ?? 0] }), {}));
  const find = (n, picture) => {
    for (let k = 0; k < 60_000; k++) {
      const got = rows(standard(newCode(), n));
      if (got.every((row, i) => row.every((x, j) => x === picture[i][j]))) return true;
    }
    return false;
  };
  // 基础版规则书插图 Q；0 是沙漠
  assert.ok(find(4, [[5, 10, 8], [2, 9, 3, 4], [6, 0, 11, 6, 11], [3, 4, 5, 12], [8, 10, 9]]));
  for (const { map } of plain) {
    const topo = topology(map.tiles), red = (i) => [6, 8].includes(map.tiles[i].n);
    map.tiles.forEach((_, i) => { if (red(i)) assert.ok(!near(topo, i).some(red)); });
  }
});
