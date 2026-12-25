import assert from "node:assert/strict";
import { test } from "node:test";
import { AiHost, addTask, markTask } from "../server/ai.js";
import { AI, Game, HOST_GRACE, ROUNDS } from "../server/game.js";

const until = async (ok) => {
  for (let i = 0; i < 400; i++) {
    if (ok()) return;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
  throw new Error(`等不到：${ok}`);
};

/** 按题目给出一个合格的答案 */
const answer = (g) => (g.round > 1
  ? { word: g.boards[g.boards.length - 1].options[1], why: "加板理由" }
  : { marks: g.boards.map((b, i) => ({ board: b.title, word: i === 1 ? "厨房" : b.options[2], why: `理由${i}` })).reverse() });

/** n 名玩家，AI 主持。tools 是假的命令行工具，默认都给出合格的答案。 */
function table(n, tools) {
  const clock = { t: 1000 };
  const g = new Game({ now: () => clock.t });
  const people = Array.from({ length: n }, (_, i) => g.join(`玩家大名${i + 1}`));
  const asked = [];
  const good = async (prompt, schema, { signal }) => { asked.push({ prompt, signal }); return answer(g); };
  const ai = new AiHost(g, () => ai.poke(), { tools: tools?.(g, good, asked) ?? { good }, pace: 0 });
  const act = (p, t, m = {}) => { const no = g.act(p, { t, ...m }); ai.poke(); return no; };
  const ok = (p, t, m) => assert.equal(act(p, t, m), undefined, `${t} 应该成功`);
  const no = (p, t, m) => assert.equal(typeof act(p, t, m), "string", `${t} 应该被拒绝`);
  const deal = () => {
    ok(people[0], "start");
    const { id, means, clues } = g.players.find((s) => s.role === "murderer");
    ok(g.people.get(id), "choose", { means: means[0], clue: clues[0] });
  };
  ai.use(Object.keys(ai.tools));
  return { g, ai, clock, people, asked, ok, no, deal, who: (role) => people.find((p) => g.seat(p.id).role === role) };
}

test("没有命令行工具时不能让 AI 主持；AI 和真人可以互相换", () => {
  const { g, ai, people: [a, b], ok, no } = table(3);
  ai.use([]);
  no(a, "aiHost");
  ai.use(["good"]);
  ok(a, "takeHost");
  no(b, "aiHost"); // 真人主持人在线，要由主持人自己交出来
  ok(a, "aiHost");
  assert.equal(g.hostId, AI);
  assert.equal(g.candidates().length, 3, "原来的主持人也变成玩家");
  ok(b, "takeHost");
  assert.equal(g.hostId, b.id);
  assert.ok(!g.people.has(AI));
});

test("AI 主持时玩家都能推进流程，但不能放标记，也看不到真相", async () => {
  const { g, people: [a, b, c], ok, no, deal, who } = table(3);
  ok(a, "aiHost");
  ok(b, "set", { seconds: 60 });
  no(b, "kick", { id: a.id });
  deal();
  no(a, "mark", { board: 0, option: 0 });
  await until(() => !g.placing);
  for (const p of [a, b, c]) {
    const v = JSON.stringify(g.view(p));
    assert.ok(!v.includes("理由"), "公布前看不到 AI 的理由");
    if (p !== who("murderer")) assert.ok(!v.includes('"solution"'));
  }
  const late = g.join("后来的人");
  no(late, "talk");
  ok(b, "talk");
  ok(c, "nextSpeaker", { i: 0 });
  ok(a, "endTalk");
  ok(c, "nextRound");
  no(a, "mark", { board: 6, option: 0 });
});

test("AI 放满 6 块板，每轮加一块；最后一轮要还能指认的人都同意才公布", async () => {
  const { g, people: [a, b, c], ok, no, deal, asked } = table(3);
  ok(a, "aiHost");
  deal();
  await until(() => !g.placing);
  assert.deepEqual(g.boards.map((b) => b.no), [6, 5, 4, 3, 2, 1], "按答案里的先后放");
  assert.equal(g.boards[1].options[g.boards[1].pick], "厨房");
  for (let round = 2; round <= ROUNDS; round++) {
    ok(a, "endTalk");
    ok(b, "nextRound");
    no(c, "nextRound"); // 两个人同时按，只算一次
    await until(() => !g.placing);
    assert.equal(g.round, round);
    assert.equal(g.marks, 5 + round);
    assert.deepEqual([g.boards.length, g.boards[4 + round].pick], [5 + round, 1]);
  }
  assert.equal(asked.length, ROUNDS);
  ok(a, "endTalk");
  ok(a, "nextRound");
  assert.equal(g.phase, "investigate", "一个人说了不算");
  g.setOnline(b, false); // 掉线的人不用等
  ok(c, "nextRound");
  assert.equal(g.phase, "over");
  assert.equal(g.result.reason, "rounds");
  const { whys } = g.view(a).result;
  assert.deepEqual(whys.map((w) => w.no), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(whys[7].why, "加板理由");
  ok(a, "toLobby");
  assert.equal(g.hostId, AI, "下一局还是 AI 主持");
});

test("题目里没有玩家名字；答案不合格会被拒绝", async () => {
  const { g, people: [a], ok, deal, asked } = table(3, () => ({ never: () => new Promise(() => {}) }));
  ok(a, "aiHost");
  deal();
  const mark = markTask(g);
  assert.ok(!mark.prompt.includes("玩家大名"));
  assert.ok(mark.prompt.includes(g.solution.means) && mark.prompt.includes("废弃工厂"));
  const { marks } = answer(g);
  assert.equal(mark.read({ marks }).length, 6);
  for (const bad of [marks.slice(1), [...marks.slice(1), marks[1]], [{ ...marks[0], word: "没有的词" }, ...marks.slice(1)], [{ ...marks[0], board: "没有的板" }, ...marks.slice(1)]]) {
    assert.throws(() => mark.read({ marks: bad }));
  }
  const placed = g.boards.map((b, i) => ({ ...b, options: b.options.length ? b.options : ["厨房"], pick: 0, no: i + 1 }));
  Object.assign(g, { round: 2, boards: [...placed, { ...g.upcoming[0], pick: null, no: null }] });
  const add = addTask(g);
  assert.ok(add.prompt.includes(`2 号 案发地点：厨房`) && add.prompt.includes(g.boards[6].options.join("、")));
  assert.deepEqual(add.read(answer(g)), [{ board: 6, option: 1, why: "加板理由" }]);
  assert.throws(() => add.read({ ...answer(g), word: "没有的词" }));
  assert.equal(asked.length, 0);
});

test("第一个工具出错就换下一个；都不行时停下来，按重试继续", async () => {
  let broken = true;
  const { g, people: [a, b], ok, no, deal } = table(3, (_, good) => ({
    first: async () => { throw new Error("坏了"); },
    second: async (...x) => (broken ? { marks: [] } : good(...x)),
  }));
  ok(a, "aiHost");
  deal();
  await until(() => g.aiStuck);
  assert.equal(g.marks, 0);
  assert.equal(g.view(a).ai.stuck, true);
  no(b, "endTalk");
  broken = false;
  ok(b, "aiRetry");
  await until(() => !g.placing);
  assert.equal(g.marks, 6);
  no(b, "aiRetry");
});

test("想到一半结束本局，旧答案不会放进下一局", async () => {
  const replies = [];
  const { g, people: [a, b], ok, deal } = table(3, (game, _, asked) => ({
    slow: (prompt, schema, { signal }) => new Promise((resolve) => { asked.push(signal); replies.push(() => resolve(answer(game))); }),
  }));
  ok(a, "aiHost");
  deal();
  await until(() => replies.length === 1);
  ok(b, "toLobby");
  deal();
  await until(() => replies.length === 2);
  replies[0]();
  await new Promise((resolve) => { setTimeout(resolve, 30); });
  assert.equal(g.marks, 0);
  replies[1]();
  await until(() => !g.placing);
  assert.equal(g.marks, 6);
});

test("AI 主持时，凶手在线就由凶手自己决定要不要放弃找目击者", async () => {
  const { g, people, ok, no, deal, who } = table(5);
  ok(people[0], "aiHost");
  deal();
  const killer = who("murderer"), other = who("investigator");
  ok(other, "accuse", { target: killer.id, means: g.solution.means, clue: g.solution.clue });
  assert.equal(g.phase, "hunt");
  no(other, "skipHunt");
  g.setOnline(killer, false);
  ok(other, "skipHunt");
  assert.equal(g.result.reason, "skipped");
});

test("真人都走了，AI 主持的牌局也会结束", () => {
  const { g, clock, people, ok, deal } = table(3);
  ok(people[0], "aiHost");
  deal();
  people.forEach((p) => g.setOnline(p, false));
  clock.t += HOST_GRACE;
  g.sweep();
  assert.equal(g.phase, "investigate");
  clock.t += 5 * 60_000;
  assert.ok(g.sweep());
  assert.equal(g.phase, "lobby");
});
