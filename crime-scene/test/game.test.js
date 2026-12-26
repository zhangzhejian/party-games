import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { BOARDS, CAUSE, CLUES, MEANS, PLACES } from "../server/content.js";
import { EXTRAS_FROM, Game, HAND, HOST_GRACE, MAX_PLAYERS, MIN_PLAYERS, ROUNDS } from "../server/game.js";

const len = (s) => [...s].length;

/** JSON 里能出现的、一转成文字就报错的对象 */
const POISON = { toString: 1, valueOf: 1 };

/** 可复现的随机数 */
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 一名主持人加 n 名玩家，停在大厅 */
function lobby(n, seed = 1) {
  const clock = { t: 1000 };
  const g = new Game({ rng: seeded(seed), now: () => clock.t });
  const host = g.join("主持", "host");
  const people = Array.from({ length: n }, (_, i) => g.join(`玩家${i + 1}`));
  const ok = (p, t, m = {}) => assert.equal(g.act(p, { t, ...m }), undefined, `${t} 应该成功`);
  const no = (p, t, m = {}) => assert.equal(typeof g.act(p, { t, ...m }), "string", `${t} 应该被拒绝`);
  const who = (role) => people.find((p) => g.seat(p.id)?.role === role);
  /** 每个人都从自己的牌里选第 m 张手段、第 c 张线索 */
  const choose = (m = 0, c = 0) => {
    for (const { id, means, clues } of g.players) ok(g.people.get(id), "choose", { means: means[m], clue: clues[c] });
  };
  return { g, clock, host, people, ok, no, who, choose };
}

/** 选好牌，进入第 1 轮 */
function investigate(n, seed) {
  const x = lobby(n, seed);
  x.ok(x.host, "start");
  x.choose(1, 2);
  assert.equal(x.g.phase, "investigate");
  x.truth = { target: x.g.solution.murderer, means: x.g.solution.means, clue: x.g.solution.clue };
  x.placeAll = () => {
    x.ok(x.host, "mark", { board: 1, place: 2, option: 3 });
    for (const board of [0, 2, 3, 4, 5]) x.ok(x.host, "mark", { board, option: 0 });
  };
  /** 指认一名玩家，但牌不对 */
  x.wrong = (p) => {
    const s = x.g.players.find((o) => o.id !== p.id && o.id !== x.truth.target);
    return { target: s.id, means: s.means[0], clue: s.clues[0] };
  };
  return x;
}

test("牌面够 11 人用、不重名，长度放得下手机屏幕", () => {
  assert.ok(MEANS.length >= MAX_PLAYERS * HAND && CLUES.length >= MAX_PLAYERS * HAND);
  const cards = [...MEANS, ...CLUES];
  assert.equal(new Set(cards).size, cards.length);
  for (const c of cards) assert.ok(len(c) <= 5, c);
  for (const b of [CAUSE, ...PLACES, ...BOARDS]) {
    assert.equal(new Set(b.options).size, 6, b.title);
    assert.ok(len(b.title) <= 6, b.title);
    for (const o of b.options) assert.ok(len(o) <= 6, o);
  }
  assert.equal(new Set(BOARDS.map((b) => b.title)).size, BOARDS.length);
});

test("每张牌都有同名的图，也没有多余的图", () => {
  const files = readdirSync(new URL("../public/cards/", import.meta.url)).filter((f) => f.endsWith(".webp"));
  assert.deepEqual(files.map((f) => f.slice(0, -5)).sort(), [...MEANS, ...CLUES].sort());
});

test("开局人数限制和身份组成", () => {
  for (const n of [MIN_PLAYERS - 1, MAX_PLAYERS + 1]) {
    const x = lobby(n);
    x.no(x.host, "start");
  }
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
    const x = lobby(n, n);
    x.no(x.people[0], "start");
    x.ok(x.host, "start");
    const count = (role) => x.g.players.filter((s) => s.role === role).length;
    const extras = n >= EXTRAS_FROM ? 1 : 0;
    assert.deepEqual([count("murderer"), count("accomplice"), count("witness")], [1, extras, extras]);
    const cards = x.g.players.flatMap((s) => [...s.means, ...s.clues]);
    assert.equal(cards.length, n * HAND * 2);
    assert.equal(new Set(cards).size, cards.length);
    assert.ok(!x.g.seat(x.host.id), "主持人不拿牌");
  }
});

test("关掉帮凶就没有目击者，单独关目击者保留帮凶", () => {
  const roles = (set) => {
    const x = lobby(7);
    x.ok(x.host, "set", set);
    x.ok(x.host, "start");
    return x.g.players.map((s) => s.role).filter((r) => r !== "investigator").sort();
  };
  assert.deepEqual(roles({ accomplice: false }), ["murderer"]);
  assert.deepEqual(roles({ witness: false }), ["accomplice", "murderer"]);
});

test("连玩几局，牌不会马上重复", () => {
  const x = lobby(6);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    x.ok(x.host, "start");
    seen.push(...x.g.players.flatMap((s) => s.means));
    x.ok(x.host, "toLobby");
  }
  assert.equal(new Set(seen).size, 4 * 6 * HAND);
});

test("各人只能看到自己该知道的内容", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const x = lobby(8, seed);
    const tv = x.g.join("电视", "watch");
    x.ok(x.host, "start");
    const [killer, helper, witness] = ["murderer", "accomplice", "witness"].map(x.who);
    const others = x.people.filter((p) => ![killer, helper, witness].includes(p));
    const check = () => {
      const everyone = [x.host, tv, ...x.people];
      const secrets = new Map(everyone.map((p) => [p, x.g.view(p).secret]));
      // 除“我是谁”和秘密外，所有人收到的内容完全一样
      const open = everyone.map((p) => { const { me, secret, ...rest } = x.g.view(p); return rest; });
      for (const o of open) assert.deepEqual(o, open[0]);
      assert.equal(open[0].truth, null);
      assert.equal(open[0].result, null);
      const text = JSON.stringify(open[0].players);
      for (const word of ["role", "murderer", "accomplice", "witness", "ready"]) assert.ok(!text.includes(word));

      const solution = x.g.solution;
      const ready = (p) => x.g.seat(p.id).ready;
      assert.deepEqual(secrets.get(killer), { role: "murderer", ready: ready(killer), accomplice: helper.id, solution });
      assert.deepEqual(secrets.get(helper), { role: "accomplice", ready: ready(helper), murderer: killer.id, solution });
      const seated = x.g.players.map((s) => s.id).filter((id) => id === killer.id || id === helper.id);
      assert.deepEqual(secrets.get(witness), { role: "witness", ready: ready(witness), suspects: seated });
      for (const p of others) assert.deepEqual(secrets.get(p), { role: "investigator", ready: ready(p) });
      assert.equal(secrets.get(tv), null);
      const { places, ...host } = secrets.get(x.host);
      const waiting = x.people.filter((p) => !ready(p)).map((p) => p.id);
      assert.deepEqual(host, { role: "host", murderer: killer.id, accomplice: helper.id, witness: witness.id, solution, waiting });
    };
    check();
    for (const p of x.people) {
      const { means, clues } = x.g.seat(p.id);
      const before = JSON.stringify(x.g.view(tv));
      x.ok(p, "choose", { means: means[0], clue: clues[0] });
      if (x.g.phase === "crime") assert.equal(JSON.stringify(x.g.view(tv)), before, "有人选好了，公共画面看不出来");
      check();
    }
    assert.equal(x.g.phase, "investigate");
  }
});

test("选牌：大家的牌都亮着，提示板还没抽；每个人都要选，只有凶手选的算数，都选好才开始", () => {
  const x = lobby(5);
  x.ok(x.host, "start");
  const own = (p, i = 0) => ({ means: x.g.seat(p.id).means[i], clue: x.g.seat(p.id).clues[i] });
  const killer = x.who("murderer");
  const others = x.people.filter((p) => p !== killer);
  for (const p of x.people) {
    const v = x.g.view(p);
    assert.deepEqual(v.players.map((s) => [s.means.length, s.clues.length]), Array(5).fill([HAND, HAND]));
    assert.deepEqual(v.boards, []);
  }
  x.no(x.host, "choose", own(killer));
  x.no(killer, "choose", own(others[0]));
  x.ok(others[0], "choose", own(others[0]));
  assert.equal(x.g.solution, null, "调查员选的不算数");
  x.ok(killer, "choose", own(killer, 3));
  x.no(killer, "choose", own(killer, 1)); // 选好就不能改
  const truth = { murderer: killer.id, ...own(killer, 3) };
  for (const p of others.slice(1)) {
    assert.deepEqual([x.g.phase, x.g.solution], ["crime", truth], "凶手选好了也要等其他人");
    x.ok(p, "choose", own(p, 1));
  }
  assert.deepEqual([x.g.phase, x.g.round, x.g.boards.length], ["investigate", 1, 6]);
  assert.deepEqual(x.g.solution, truth);
  x.no(others[0], "choose", own(others[0]));
});

test("放标记：只有主持人能放，放下不能改，按顺序编号", () => {
  const x = investigate(4);
  x.no(x.people[0], "mark", { board: 0, option: 0 });
  x.no(x.host, "talk");
  x.ok(x.host, "mark", { board: 3, option: 5 });
  x.no(x.host, "mark", { board: 3, option: 1 });
  x.no(x.host, "mark", { board: 1, option: 0 }); // 没说选用哪块地点板
  for (const option of [6, -1, 1.5, "length", null]) x.no(x.host, "mark", { board: 0, option });
  assert.equal(x.g.view(x.host).secret.places.length, 4);
  x.ok(x.host, "mark", { board: 1, place: 3, option: 5 });
  assert.equal(x.g.view(x.host).secret.places, null);
  const shown = x.g.publicView().boards;
  assert.deepEqual([shown[3].pick, shown[3].no], [5, 1]);
  assert.deepEqual([shown[1].options[shown[1].pick], shown[1].no], ["天台", 2]);
});

test("三轮流程：发言轮换、连点保护、每轮加一块板，最后没人指中则凶手方赢", () => {
  const x = investigate(4);
  const starters = [];
  let before;
  const copy = (v) => JSON.parse(JSON.stringify(v));
  x.placeAll();
  for (let round = 1; round <= ROUNDS; round++) {
    assert.equal(x.g.round, round);
    assert.equal(x.g.boards.length, 5 + round);
    if (round > 1) {
      assert.deepEqual(x.g.boards.slice(0, -1), before, "前面的板和标记都留着");
      assert.equal(new Set(x.g.boards.map((b) => b.title)).size, 5 + round, "新加的板不和前面重复");
      assert.ok(x.g.placing);
      x.no(x.host, "talk");
      x.no(x.people[0], "mark", { board: 4 + round, option: 4 });
      x.ok(x.host, "mark", { board: 4 + round, option: 4 });
      assert.deepEqual([x.g.boards[4 + round].pick, x.g.boards[4 + round].no], [4, 5 + round]);
    }
    before = copy(x.g.boards);
    x.no(x.host, "nextRound");
    x.ok(x.host, "talk");
    starters.push(x.g.speech.order[0]);
    for (let i = 0; i < 4; i++) {
      x.ok(x.host, "nextSpeaker", { i });
      x.no(x.host, "nextSpeaker", { i });
    }
    assert.ok(x.g.spoken);
    x.ok(x.host, "nextRound");
  }
  assert.equal(new Set(starters).size, 3);
  assert.deepEqual(x.g.result, { winner: "evil", reason: "rounds" });
});

test("发言计时用本局设置的秒数，主持人可以跳过发言", () => {
  const x = lobby(3);
  x.ok(x.host, "set", { seconds: 60 });
  x.no(x.people[0], "set", { seconds: 30 });
  x.ok(x.host, "start");
  x.choose();
  x.ok(x.host, "mark", { board: 1, place: 0, option: 0 });
  for (const board of [0, 2, 3, 4, 5]) x.ok(x.host, "mark", { board, option: 0 });
  x.ok(x.host, "talk");
  x.clock.t += 20_000;
  assert.equal(x.g.publicView().speech.left, 40_000);
  x.ok(x.host, "endTalk");
  x.no(x.host, "endTalk");
  x.ok(x.host, "nextRound");
});

test("指认：每人一次，错了只公布不对，没机会的人不能再指认", () => {
  const x = investigate(6);
  const [good] = x.people.filter((p) => x.g.seat(p.id).role === "investigator");
  const wrong = x.wrong(good);
  x.no(good, "accuse", { ...wrong, target: good.id });
  x.no(good, "accuse", { ...wrong, clue: x.truth.clue }); // 牌不在这名玩家面前
  x.no(x.host, "accuse", x.truth);
  assert.ok(x.g.seat(good.id).badge, "被拒绝的请求不消耗机会");
  x.ok(good, "accuse", wrong);
  assert.equal(x.g.phase, "investigate");
  assert.deepEqual(x.g.publicView().log.at(-1), { k: "accuse", by: good.id, ...wrong, ok: false });
  x.no(good, "accuse", x.truth);
});

test("人和手段都对、线索不对，也算指认失败", () => {
  const x = investigate(4);
  const p = x.people.find((o) => o.id !== x.truth.target);
  const clue = x.g.seat(x.truth.target).clues.find((c) => c !== x.truth.clue);
  x.ok(p, "accuse", { ...x.truth, clue });
  assert.equal(x.g.publicView().log.at(-1).ok, false);
});

test("没有目击者时，指中就赢", () => {
  const x = investigate(4);
  const p = x.people.find((o) => o.id !== x.truth.target);
  x.ok(p, "accuse", x.truth);
  assert.deepEqual(x.g.result, { winner: "good", reason: "solved" });
  assert.equal(x.g.publicView().truth.by, p.id);
});

test("调查方的机会全部用完，凶手方立刻获胜", () => {
  const x = investigate(6);
  const good = x.people.filter((p) => ["investigator", "witness"].includes(x.g.seat(p.id).role));
  good.forEach((p, i) => {
    assert.equal(x.g.phase, "investigate", `第 ${i + 1} 人指认前还没结束`);
    x.ok(p, "accuse", x.wrong(p));
  });
  assert.deepEqual(x.g.result, { winner: "evil", reason: "spent" });
});

test("凶手落网后指出目击者：指对翻盘，指错调查方赢，主持人可以跳过", () => {
  const caught = (seed) => {
    const x = investigate(7, seed);
    const p = x.who("investigator");
    x.ok(p, "accuse", x.truth);
    assert.equal(x.g.phase, "hunt");
    return x;
  };
  let x = caught(2);
  x.no(x.who("witness"), "hunt", { target: x.who("investigator").id });
  x.no(x.who("murderer"), "hunt", { target: x.who("accomplice").id });
  x.no(x.who("murderer"), "hunt", { target: x.who("murderer").id });
  x.no(x.who("murderer"), "skipHunt");
  x.ok(x.who("murderer"), "hunt", { target: x.who("witness").id });
  assert.deepEqual(x.g.result, { winner: "evil", reason: "hunted" });

  x = caught(3);
  const picked = x.who("investigator").id;
  x.ok(x.who("murderer"), "hunt", { target: picked });
  assert.deepEqual(x.g.result, { winner: "good", reason: "missed" });
  assert.equal(x.g.publicView().result.hunted, picked);

  x = caught(4);
  x.ok(x.host, "skipHunt");
  assert.deepEqual(x.g.result, { winner: "good", reason: "skipped" });
});

test("换主持人：只能在大厅换，在线的主持人不会被抢走", () => {
  const x = lobby(4);
  const [a, b] = x.people;
  x.no(a, "takeHost");
  x.ok(x.host, "dropHost");
  x.ok(a, "takeHost");
  assert.equal(x.g.hostId, a.id);
  x.g.setOnline(a, false);
  x.ok(b, "takeHost"); // 主持人掉线，大厅里可以直接接手
  x.ok(b, "start");
  x.no(b, "dropHost");
  x.no(x.host, "takeHost");
  assert.equal(x.g.players.length, 3, "掉线的人不发牌");
});

test("主持人掉线：玩家要等一会儿才能结束本局，座位一直保留", () => {
  const x = investigate(4);
  const [p] = x.people;
  x.no(p, "toLobby");
  assert.equal(x.g.publicView().hostAway, null);
  x.g.setOnline(x.host, false);
  assert.equal(x.g.publicView().hostAway, 0, "刚掉线时也要能和在线区分开");
  x.clock.t += HOST_GRACE - 1;
  x.no(p, "toLobby");
  x.clock.t += 10 * 60_000;
  assert.equal(x.g.sweep(), false);
  assert.ok(x.g.byToken(x.host.token), "对局中不会移出主持人");
  x.ok(p, "toLobby");
  assert.deepEqual([x.g.phase, x.g.hostId], ["lobby", null]);
  assert.equal(x.g.sweep(), true);
  assert.ok(!x.g.byToken(x.host.token));
});

test("局内的人全部离开五分钟后自动回到大厅，还有人在就不会", () => {
  const x = investigate(4);
  for (const p of [x.host, ...x.people.slice(1)]) x.g.setOnline(p, false);
  x.clock.t += 60 * 60_000;
  assert.equal(x.g.sweep(), false);
  x.g.setOnline(x.people[0], false);
  x.clock.t += 5 * 60_000 - 1;
  assert.equal(x.g.sweep(), false);
  x.clock.t += 1;
  assert.equal(x.g.sweep(), true);
  assert.deepEqual([x.g.phase, x.g.hostId, x.g.people.size], ["lobby", null, 0]);
});

test("大厅里掉线一分钟后移出；中途加入的人先旁观", () => {
  const x = lobby(4);
  x.g.setOnline(x.people[3], false);
  x.clock.t += 59_000;
  assert.equal(x.g.sweep(), false);
  x.clock.t += 1_000;
  assert.equal(x.g.sweep(), true);
  x.ok(x.host, "start");
  const late = x.g.join("迟到的", "host");
  assert.equal(x.g.hostId, x.host.id);
  assert.equal(x.g.view(late).secret, null);
  assert.equal(x.g.players.length, 3);
  x.ok(x.host, "toLobby");
  x.ok(x.host, "start");
  assert.equal(x.g.players.length, 4);
});

test("名字去空白、截断、重名加数字", () => {
  const g = new Game();
  assert.equal(g.join("  小明\n").name, "小明");
  assert.equal(g.join("小明").name, "小明2");
  assert.equal(g.join("").name, "无名氏");
  assert.equal(g.join("一二三四五六七八九十").name, "一二三四五六七八");
  assert.equal(g.join("Alexander the Great").name, "Alexander the Gr");
  assert.equal(g.join("🕵️🕵️").name.length > 0, true);
  assert.equal(g.join(null).name, "无名氏2");
  assert.equal(g.join(POISON).name, "无名氏3");
});

test("乱发请求不会让服务器出错，也不会让非主持人推进流程", () => {
  const junk = [undefined, null, -1, 0, 1, 2, 5, 99, 1.5, "0", "length", "__proto__", "constructor", {}, [], true, NaN, POISON];
  const actions = ["takeHost", "dropHost", "watch", "set", "kick", "leave", "start", "choose", "mark", "talk", "nextSpeaker",
    "endTalk", "nextRound", "accuse", "hunt", "skipHunt", "toLobby", "constructor", "finish", "reset", "__proto__", undefined];
  const rnd = seeded(7);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  for (let seed = 0; seed < 40; seed++) {
    const x = investigate(5, seed);
    for (let i = 0; i < 400; i++) {
      const ids = [...x.g.people.keys()];
      const s = x.g.players.length ? pick(x.g.players) : null;
      const value = () => pick([...junk, ...ids, ...(s ? [...s.means, ...s.clues] : [])]);
      const p = pick([...x.g.people.values()]);
      if (!p) break;
      const before = [x.g.round, x.g.marks];
      const byHost = p.id === x.g.hostId;
      x.g.act(p, {
        t: pick(actions), board: value(), option: value(), place: value(), i: value(), target: value(), means: value(),
        clue: value(), id: value(), on: value(), accomplice: value(), witness: value(), seconds: value(),
      });
      if (!byHost && x.g.phase === "investigate") assert.deepEqual([x.g.round, x.g.marks], before);
      JSON.stringify(x.g.view(p));
    }
  }
});
