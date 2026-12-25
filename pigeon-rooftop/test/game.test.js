import assert from "node:assert/strict";
import { test } from "node:test";
import { Game } from "../server/game.js";
import { ANIM, HX, HZ, K, STEP, WALK, blocked, cameraPos, newBody, stepBody } from "../shared/sim.js";

const DT = 1 / 30;
const run = (g, s) => { for (let i = 0; i < s * 30; i++) g.tick(DT); };

/** 两名真人、无 AI、少量平民，直接进入交火阶段。 */
function duel() {
  const g = new Game();
  const a = g.addPlayer("甲"), b = g.addPlayer("乙");
  g.configure(a, { fill: 2, civilians: 10 });
  g.start();
  run(g, 5.1);
  assert.equal(g.phase, "playing");
  return { g, a, b };
}
/** 摆位并让 a 瞄准 target 身体。 */
function aimAt(e, t) {
  for (let i = 0; i < 20; i++) {
    const c = cameraPos(e, e.look, e.pitch);
    e.look = Math.atan2(-(t.x - c.x), -(t.z - c.z));
    e.pitch = Math.atan2(t.y + 0.6 - c.y, Math.hypot(t.x - c.x, t.z - c.z));
  }
}
function ready(e) { e.gun = true; e.drawT = 1; e.fireCd = 0; }
function place(g, e, x, z) { Object.assign(e, { x, y: 0, z }); g.history = []; }
function clearCivilians(g) { for (const e of g.ents.values()) if (!e.agent) Object.assign(e, { x: 28, y: 0, z: 20 }); }

test("走路速度正确，穿不过墙，也出不了天台", () => {
  const e = newBody(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) stepBody(e, K.FWD, 0, STEP);
  assert.ok(Math.abs(e.z + WALK) < 0.05);
  for (let n = 0; n < 40; n++) {
    const yaw = n * 0.7;
    for (let i = 0; i < 200; i++) {
      stepBody(e, K.FWD | K.RUN | (i % 90 < 40 ? K.UP : 0), yaw, STEP);
      assert.ok(!blocked(e.x, e.y + 1e-6, e.z), `卡进碰撞体 ${JSON.stringify(e)}`);
      assert.ok(Math.abs(e.x) <= HX && Math.abs(e.z) <= HZ);
    }
  }
});

test("飞行耗体力，落地恢复", () => {
  const e = newBody(0, 0, 0, 0);
  for (let i = 0; i < 120; i++) stepBody(e, K.UP, 0, STEP);
  assert.ok(e.y > 5 && e.stamina < 0.6);
  for (let i = 0; i < 900; i++) stepBody(e, 0, 0, STEP);
  assert.ok(e.ground && e.stamina === 1);
});

test("两枪打死特工、判胜负、枪声惊飞平民", () => {
  const { g, a, b } = duel();
  clearCivilians(g);
  place(g, a.ent, 0, 0); place(g, b.ent, 0, -4);
  for (let i = 0; i < 2; i++) { aimAt(a.ent, b.ent); ready(a.ent); g.shoot(a.ent, g.time); }
  assert.equal(b.ent.dead, true);
  assert.equal(a.ent.ammo, 4);
  assert.equal(a.kills, 1);
  run(g, 2);
  assert.equal(g.phase, "ended");
  assert.equal(g.result.winner, "甲");
  const civ = [...g.ents.values()].filter((e) => !e.agent && !e.dead);
  assert.ok(civ.every((e) => e.anim === ANIM.FLY), "平民鸽应全部飞起");
  run(g, 10);
  assert.equal(g.phase, "lobby");
});

test("掩体挡子弹；没拔枪、没子弹、冷却中都打不出", () => {
  const { g, a, b } = duel();
  clearCivilians(g);
  place(g, a.ent, 6, 9); place(g, b.ent, 6, 3); // 中间隔着一台空调
  aimAt(a.ent, b.ent); ready(a.ent);
  g.shoot(a.ent, g.time);
  assert.equal(b.ent.hp, 100);
  assert.equal(a.ent.ammo, 5);
  g.shoot(a.ent, g.time);
  assert.equal(a.ent.ammo, 5, "冷却中不该开火");
  ready(a.ent); a.ent.gun = false;
  g.shoot(a.ent, g.time);
  assert.equal(a.ent.ammo, 5, "没拔枪不该开火");
  ready(a.ent); a.ent.ammo = 0;
  g.shoot(a.ent, g.time);
  assert.equal(a.ent.ammo, 0);
});

test("延迟补偿：打中玩家当时看到的位置", () => {
  const { g, a, b } = duel();
  clearCivilians(g);
  place(g, a.ent, 0, 0); place(g, b.ent, 0, -4);
  g.tick(DT);
  const seen = g.time;
  aimAt(a.ent, b.ent);
  b.ent.x = 5; g.tick(DT); g.tick(DT);
  ready(a.ent);
  g.shoot(a.ent, seen);
  assert.ok(b.ent.hp < 100);
});

test("存活玩家拿不到特工名单，公共快照里人与平民字段一致", () => {
  const { g, a } = duel();
  assert.ok(!("spec" in g.selfView(a)));
  const text = JSON.stringify(g.worldView());
  assert.ok(!text.includes("甲") && !text.includes("乙"));
  assert.equal(new Set(g.worldView().e.map((e) => e.length)).size, 1);
});

test("狂发输入不能加速", () => {
  const { g, a } = duel();
  place(g, a.ent, 0, 10);
  const x = a.ent.x, z = a.ent.z;
  let q = 0;
  for (let i = 0; i < 30; i++) {
    for (let n = 0; n < 20; n++) g.input(a, { q: ++q, k: K.FWD | K.RUN, y: Math.PI / 2, p: 0, r: 0 });
    g.tick(DT);
  }
  assert.ok(Math.hypot(a.ent.x - x, a.ent.z - z) < 5.6 * 1.45);
});

test("捡左轮补满子弹，非法输入被忽略，中途离开判负", () => {
  const { g, a, b } = duel();
  a.ent.ammo = 1;
  g.drops.push({ x: a.ent.x, y: a.ent.y, z: a.ent.z });
  g.tick(DT);
  assert.equal(a.ent.ammo, 6);
  g.input(a, { q: "x", k: null, y: NaN });
  assert.equal(a.queue.length, 0);
  g.removePlayer(b);
  assert.equal(g.result.winner, "甲");
});

test("第 13 人进不来，重名自动改名，非房主不能改设置", () => {
  const g = new Game();
  const p = Array.from({ length: 13 }, () => g.addPlayer("鸽"));
  assert.equal(p[12], null);
  assert.equal(new Set(p.slice(0, 12).map((x) => x.name)).size, 12);
  g.configure(p[1], { fill: 3, civilians: 10 });
  assert.equal(g.settings.fill, 8);
});
