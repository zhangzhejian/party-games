import assert from "node:assert/strict";
import { test } from "node:test";
import { Game, ROUND_TIME } from "../server/game.js";

const run = (g, s) => { for (let i = 0; i < s * 30; i++) g.tick(1 / 30); };

test("AI 对局会自然推进并在限时内结束", () => {
  let kills = 0;
  for (let n = 0; n < 6; n++) {
    const g = new Game();
    const p = g.addPlayer("挂机");
    g.start();
    p.ent.hp = 1e9; // 让挂机玩家不死，观察 AI 之间能否打完
    run(g, 5 + ROUND_TIME + 1);
    assert.ok(["ended", "lobby"].includes(g.phase));
    kills += g.result.table.reduce((s, r) => s + r.kills, 0);
    for (const e of g.ents.values()) assert.ok(Number.isFinite(e.x + e.y + e.z + e.yaw));
  }
  console.log(`6 局共 ${kills} 次特工击杀`);
  assert.ok(kills >= 12);
});
