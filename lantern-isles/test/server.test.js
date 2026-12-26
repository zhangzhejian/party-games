import assert from "node:assert/strict";
import { once } from "node:events";
import { after, test } from "node:test";
import WebSocket from "ws";
import { createApp } from "../server/app.js";
import { Table } from "../server/table.js";

const apps = [];
after(() => Promise.all(apps.map((a) => a.close())));

async function start(options) {
  const app = createApp({ pace: 0, ...options });
  apps.push(app);
  app.http.listen(0, "127.0.0.1");
  await once(app.http, "listening");
  app.port = app.http.address().port;
  return app;
}

/** 一个会记住最新状态的客户端 */
async function client(app, hello = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}`);
  const c = { ws, state: null, map: null, token: null, errors: [], raw: [], pongs: 0 };
  const waiters = [];
  ws.on("message", (data) => {
    const m = JSON.parse(data);
    c.raw.push(String(data));
    if (m.t === "state") c.state = m;
    if (m.t === "map") c.map = m.map;
    if (m.t === "joined") c.token = m.token;
    if (m.t === "error") c.errors.push(m.text);
    if (m.t === "pong") c.pongs++;
    waiters.splice(0).forEach((f) => f());
  });
  c.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  c.send = (m) => ws.send(JSON.stringify(m));
  c.act = (a, m = {}) => c.send({ t: "act", a, ...m });
  c.until = async (ok, what = "等待的状态没有出现") => {
    const limit = Date.now() + 3000;
    while (!ok(c)) {
      const left = limit - Date.now();
      assert.ok(left > 0, what);
      await Promise.race([new Promise((r) => waiters.push(r)), new Promise((r) => setTimeout(r, left))]);
    }
    return c;
  };
  /** 发出操作并等服务端处理完：消息按顺序处理，所以收到 pong 时前面的操作一定已经生效 */
  c.move = (a, m) => {
    const n = c.pongs;
    c.act(a, m);
    c.send({ t: "ping" });
    return c.until(() => c.pongs > n);
  };
  await once(ws, "open");
  c.send({ t: "hello", ...hello });
  return c.until(() => c.state);
}
const join = async (app, name) => {
  const c = await client(app);
  c.send({ t: "join", name });
  return c.until(() => c.state.me);
};

test("静态文件能打开，不能读到目录外面", async () => {
  const app = await start();
  const get = (p) => fetch(`http://127.0.0.1:${app.port}${p}`);
  for (const [path, type] of [["/", "text/html"], ["/app.js", "text/javascript"], ["/shared/rules.js", "text/javascript"], ["/lib/htm.js", "text/javascript"]]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.ok(res.headers.get("content-type").startsWith(type), path);
  }
  assert.match(await (await get("/qr.svg?u=http://192.168.1.2:8800")).text(), /^<svg/);
  for (const path of ["/..%2fpackage.json", "/shared/..%2f..%2fserver/game.js", "/server/game.js", "/%"])
    assert.equal((await get(path)).status, 404, path);
});

test("大厅：入座、房主权限、换地图、加 AI、开局", async () => {
  const app = await start();
  const a = await join(app, "小明"), b = await join(app, "小明");
  await a.until(() => a.state.seats.length === 2);
  assert.deepEqual(a.state.seats.map((s) => s.name), ["小明", "小明2"]);
  assert.equal(a.state.host, a.state.me);
  assert.ok(a.state.lan.every((u) => u.startsWith("http://")));

  b.act("start");
  await b.until(() => b.errors.length === 1);
  assert.match(b.errors[0], /房主/);

  // 默认是标准版；只有房主能换玩法，换了以后别人的地图也跟着变
  assert.deepEqual([a.state.setup.mode, a.map.mode, a.map.tiles.length], ["classic", "classic", 19]);
  b.act("mode", { mode: "isles" });
  await b.until(() => b.errors.length === 2);
  assert.match(b.errors[1], /房主/);
  await a.move("mode", { mode: "constructor" });
  assert.match(a.errors.pop(), /没有这个玩法/);
  a.act("mode", { mode: "isles" });
  await b.until(() => b.state.setup.mode === "isles" && b.map.mode === "isles" && b.map.id === b.state.mapId);

  const first = a.state.mapId;
  a.act("map");
  await b.until(() => b.state.mapId !== first && b.map.id === b.state.mapId, "换地图后别人也要看到");
  a.act("map", { code: "abcde" });
  await a.until(() => a.map.id === "ABCDE-2");
  a.act("map", { code: "abc" });
  await a.until(() => a.errors.length === 1);
  a.act("map", { shape: "atoll" });
  await a.until(() => a.map.shape === "atoll");

  b.act("color", { color: a.state.seats[0].color });
  await b.until(() => /有人选了/.test(b.errors.at(-1)));
  b.act("color", { color: 5 });
  await a.until(() => a.state.seats[1].color === 5);

  a.act("addBot");
  await a.until(() => a.state.seats.length === 3);
  assert.equal(a.map.id.slice(-2), "-3", "人数变了，地图大小跟着变");
  a.act("kick", { id: a.state.seats[2].id });
  await a.until(() => a.state.seats.length === 2);
  a.act("target", { target: 8 });
  a.act("start");
  await b.until(() => b.state.game?.phase === "setup");
  assert.equal(b.state.game.target, 8);
  assert.equal(b.map.id, a.map.id);
  a.act("mode", { mode: "classic" });
  await a.until(() => /现在不能/.test(a.errors.at(-1)), "开局后不能换玩法");

  const late = await client(app);
  assert.equal(late.state.me, null);
  assert.equal(late.state.game.me, undefined);
  late.send({ t: "join", name: "晚到" });
  await late.until(() => late.errors.length);
  assert.match(late.errors[0], /已经开始/);
});

test("没打完时只有房主能提前结束，座位都保留", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await b.until(() => b.state.game);
  const old = b.state.mapId;
  b.act("again");
  await b.until(() => b.errors.length);
  assert.match(b.errors[0], /房主/);
  assert.ok(app.table.game);
  a.act("again");
  await b.until(() => !b.state.game);
  assert.equal(b.state.seats.length, 2);
  assert.notEqual(b.state.mapId, old);
});

test("断线重连找回座位；同一座位在别处打开时旧页面让位", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await b.until(() => b.state.game);
  const id = b.state.me;
  b.ws.terminate();
  await a.until(() => !a.state.seats.find((s) => s.id === id).online);

  const back = await client(app, { token: b.token });
  assert.equal(back.state.me, id);
  await a.until(() => a.state.seats.find((s) => s.id === id).online);

  const other = await client(app, { token: b.token });
  assert.deepEqual([other.state.me, other.state.busy], [null, "乙"]);
  other.send({ t: "hello", token: b.token, force: true });
  await other.until(() => other.state.me === id);
  assert.equal(await back.closed, 4001);
  assert.equal(app.table.seat(id).online, true, "旧连接关闭不能把座位标成离线");
});

test("掉线的人可以由 AI 代打，回来就还给本人；座位也能换设备接手", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await b.until(() => b.state.game);
  const id = b.state.me;
  a.act("auto", { id });
  await a.until(() => /在线/.test(a.errors.at(-1)));
  b.ws.terminate();
  await a.until(() => !a.state.seats.find((s) => s.id === id).online);
  a.act("auto", { id });
  await a.until(() => a.state.seats.find((s) => s.id === id).auto);

  // 甲正常走，乙由 AI 走，开局摆放能顺利结束
  while (a.state.game.phase === "setup") {
    if (a.state.game.turn === a.state.me) {
      const [what, spots] = Object.entries(a.state.game.me.spots)[0];
      const huts = a.state.game.huts.length + a.state.game.bridges.length;
      a.act("build", { what, at: spots[0] });
      await a.until(() => a.state.game.huts.length + a.state.game.bridges.length > huts);
    } else await a.until(() => a.state.game.turn === a.state.me || a.state.game.phase !== "setup");
  }
  const phone = await client(app);
  phone.send({ t: "claim", id: a.state.me });
  await phone.until(() => /有人/.test(phone.errors.at(-1)));
  phone.send({ t: "claim", id });
  await phone.until(() => phone.state.me === id);
  assert.equal(phone.state.seats.find((s) => s.id === id).auto, false);
  assert.equal(phone.state.seats.find((s) => s.id === id).name, "乙");
});

test("没有真人在线时，AI 停下来等", () => {
  const table = new Table();
  const a = table.join("甲");
  table.setOnline(a, true);
  table.act(a, { a: "addBot" });
  table.act(a, { a: "start" });
  table.game.at = table.game.players.findIndex((p) => p.id !== a.id);
  assert.ok(table.botMove());
  table.setOnline(a, false);
  assert.equal(table.botMove(), null);
});

test("AI 的交易提议会等真人回应，超时才收回", () => {
  let now = 0;
  const table = new Table({ now: () => now });
  const a = table.join("甲");
  table.act(a, { a: "addBot" });
  table.act(a, { a: "start" });
  const g = table.game, bot = g.players.find((p) => p.id !== a.id);
  Object.assign(g, { phase: "play", step: "main", count: 1, at: g.players.indexOf(bot) });
  bot.res.wood = 1;
  assert.equal(g.act(bot.id, { a: "offer", give: { wood: 1 }, want: { oil: 1 } }), undefined);
  assert.equal(table.botMove(), null);
  now = 13_000;
  assert.deepEqual(table.botMove(), { id: bot.id, move: { a: "withdraw" } });
});

test("一名真人加三个 AI，能从头打到再来一局，全程不泄露 AI 的手牌", async () => {
  const app = await start();
  const a = await join(app, "甲");
  for (let i = 0; i < 3; i++) a.act("addBot");
  a.act("target", { target: 8 });
  await a.until(() => a.state.seats.length === 4 && a.state.setup.target === 8);
  a.act("start");
  await a.until(() => a.state.game);
  // 真人这边也用最简单的走法：能走就走第一个选项
  const { decide, answer } = await import("../server/bot.js");
  const limit = Date.now() + 20_000;
  while (a.state.game.phase !== "over") {
    assert.ok(Date.now() < limit, "太久没打完");
    const g = app.table.game, me = a.state.me, seen = a.state;
    if (g.offer && g.offer.p !== me && !(me in g.offer.replies)) await a.move("reply", answer(g, me));
    else if (g.waiting().includes(me)) { const m = decide(g, me); await a.move(m.a, m); }
    else await a.until(() => a.state !== seen);
  }
  assert.deepEqual(a.errors, []);
  assert.ok(a.raw.every((r) => !r.includes('"secret"')));
  assert.ok(a.state.game.players.find((p) => p.id === a.state.game.winner).points >= 8);
  const old = a.state.mapId;
  a.act("again");
  await a.until(() => !a.state.game);
  assert.equal(a.state.seats.length, 4);
  assert.notEqual(a.state.mapId, old, "再来一局要换新地图");
});
