import assert from "node:assert/strict";
import { test } from "node:test";
import { ARTS } from "../shared/tiles.js";
import { regionAt, areasOf, turn } from "../shared/areas.js";
import { probe, shapeOf } from "../shared/shape.js";

const N = 80;
/** 把 group 相同的相邻格子连成片，null 表示不算。返回每格的编号和每片的大小 */
function flood(group) {
  const label = new Int16Array(N * N).fill(-1), sizes = [];
  for (let start = 0; start < N * N; start++) {
    if (label[start] >= 0 || group(start) === null) continue;
    const id = sizes.length, queue = [start];
    label[start] = id;
    let size = 0;
    while (queue.length) {
      const c = queue.pop(), x = c % N, y = (c - x) / N;
      size++;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const n = ny * N + nx;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || label[n] >= 0 || group(n) !== group(start)) continue;
        label[n] = id;
        queue.push(n);
      }
    }
    sizes.push(size);
  }
  return { label, sizes };
}
/** 第 slot 段靠边的一格 */
function cellOf(slot) {
  const along = [0.22, 0.5, 0.78][slot % 3], near = 0.5 / N, far = 1 - near;
  const [x, y] = [[along, near], [far, along], [1 - along, far], [near, 1 - along]][Math.floor(slot / 3)];
  return Math.floor(y * N) * N + Math.floor(x * N);
}

ARTS.forEach((type, art) => test(`插画和规则一致：${type.id} 第 ${art - type.art + 1} 幅`, () => {
  const shape = shapeOf(art), of = (kind) => type.regions.filter((r) => r.kind === kind);
  const cells = Array.from({ length: N * N }, (_, c) => probe(shape, ((c % N) + 0.5) / N, (Math.floor(c / N) + 0.5) / N));
  const field = flood((c) => (cells[c].city <= 0 && cells[c].road <= 0 ? 0 : null)), city = flood((c) => (cells[c].city > 0 ? cells[c].cityId : null));
  const used = new Map(); // 插画上的一片 -> 规则里的区域
  for (let slot = 0; slot < 12; slot++) {
    const region = type.regions[type.owner[slot]], c = cellOf(slot);
    const kind = cells[c].road > 0 ? "road" : cells[c].city > 0 ? "city" : "field";
    assert.equal(kind, region.kind, `第 ${slot} 段`);
    if (kind === "road") { assert.equal(cells[c].roadId, of("road").indexOf(region)); continue; }
    if (kind === "city") assert.equal(cells[c].cityId, of("city").indexOf(region));
    const patch = kind + (kind === "field" ? field : city).label[c];
    assert.equal(used.get(patch) ?? region, region, `第 ${slot} 段：插画上相连，规则里却是两块`);
    used.set(patch, region);
  }
  assert.equal(new Set(used.values()).size, used.size, "规则里是一块，插画上却断开了");
  field.sizes.forEach((size, i) => { if (!used.has(`field${i}`)) assert.ok(size < 12, `多出一块草地，${size} 格`); });

  cells.forEach((cell, c) => { // 两座城市只能在板块的角上碰头，中间隔着城墙
    const x = c % N, y = (c - x) / N, corner = Math.max(Math.min(x, N - 1 - x), Math.min(y, N - 1 - y)) / N;
    for (const next of [x < N - 1 && cells[c + 1], cells[c + N]])
      if (next && cell.city > 0 && next.city > 0 && cell.cityId !== next.cityId) assert.ok(corner <= 0.2, `两座城市在 ${x},${y} 连上了`);
  });

  areasOf(art).stands.forEach((at, i) => {
    for (let rot = 0; rot < 4; rot++) assert.equal(regionAt(art, rot, ...turn(at, rot)), i, `${type.regions[i].kind} 的米宝没站在自己的地方`);
  });
}));

test("城墙在板块的角上接得顺：离开角的角度处处相近", () => {
  ARTS.forEach((type, art) => {
    for (const { walls } of shapeOf(art).cities) for (const line of walls) for (const [a, b] of [line, [...line].reverse()]) {
      const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])], angle = (Math.atan2(Math.min(dx, dy), Math.max(dx, dy)) * 180) / Math.PI;
      assert.ok(angle > 28, `${type.id}：${angle.toFixed(1)}°`);
    }
  });
});
