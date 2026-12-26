import assert from "node:assert/strict";
import { once } from "node:events";
import { get as httpGet } from "node:http";
import nodeTest from "node:test";
import WebSocket from "ws";
import { TYPES } from "../shared/tiles.js";
import { rebuild } from "../shared/board.js";
import { createApp } from "../server/app.js";
import { Table } from "../server/table.js";

const apps = [];
/** 每项测试用自己的服务，结束就关掉。Node 16 不会执行最外层的 after，所以不靠它 */
const test = (name, run) => nodeTest(name, async () => {
  try { await run(); } finally { await Promise.all(apps.splice(0).map((a) => a.close())); }
});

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
  const c = { ws, state: null, token: null, errors: [], raw: [], peeks: [], pongs: 0 };
  const waiters = [];
  ws.on("message", (data) => {
    const m = JSON.parse(data);
    c.raw.push(String(data));
    if (m.t === "state") c.state = m;
    if (m.t === "joined") c.token = m.token;
    if (m.t === "error") c.errors.push(m.text);
    if (m.t === "peek") c.peeks.push(m);
    if (m.t === "pong") c.pongs++;
    waiters.splice(0).forEach((f) => f());
  });
  c.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  c.send = (m) => ws.send(JSON.stringify(m));
  c.act = (a, m = {}) => c.send({ t: "act", a, ...m });
  c.until = async (ok, what = "等待的状态没有出现") => {
    const limit = Date.now() + 4000;
    while (!ok(c)) {
      const left = limit - Date.now();
      assert.ok(left > 0, what);
      let timer;
      await Promise.race([new Promise((r) => waiters.push(r)), new Promise((r) => { timer = setTimeout(r, left); })]);
      clearTimeout(timer);
    }
    return c;
  };
  /** 等服务端处理完前面发出的消息：消息按顺序处理，收到 pong 时前面的一定已经生效 */
  c.settle = () => {
    const n = c.pongs;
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
/** 现在轮到谁 */
const turnId = (c) => c.state.game.players[c.state.game.turn].id;
/** 按客户端看到的状态找一个合法的位置 */
function anyMove(c) {
  const g = c.state.game;
  const { x, y, rots } = rebuild(g.tiles).spots(TYPES[g.current])[0];
  return { x, y, rot: rots[0], at: null };
}
const get = (app, path) => new Promise((done, fail) => {
  httpGet({ host: "127.0.0.1", port: app.port, path, agent: false }, (res) => {
    let body = "";
    res.on("data", (d) => { body += d; });
    res.on("end", () => done({ status: res.statusCode, type: res.headers["content-type"], body }));
  }).on("error", fail);
});

test("静态文件能打开，不能读到目录外面", async () => {
  const app = await start();
  for (const [path, type] of [
    ["/", "text/html"], ["/app.js", "text/javascript"], ["/style.css", "text/css"], ["/shared/board.js", "text/javascript"],
    ["/three/three.module.js", "text/javascript"], ["/lib/htm.js", "text/javascript"], ["/art/tiles-1.webp", "image/webp"], ["/art/song.woff2", "font/woff2"],
  ]) {
    const res = await get(app, path);
    assert.equal(res.status, 200, path);
    assert.ok(res.type.startsWith(type), path);
  }
  assert.match((await get(app, "/qr.svg?u=http://192.168.1.2:8810")).body, /^<svg/);
  for (const path of ["/..%2fpackage.json", "/shared/..%2f..%2fserver/game.js", "/server/game.js", "/three/..%2f..%2f..%2fpackage.json", "/%"])
    assert.equal((await get(app, path)).status, 404, path);
});

test("大厅：入座、重名、颜色、房主权限、加 AI、开局", async () => {
  const app = await start();
  const a = await join(app, "小明"), b = await join(app, "小明");
  await a.until(() => a.state.seats.length === 2);
  assert.deepEqual(a.state.seats.map((s) => s.name), ["小明", "小明2"]);
  assert.equal(a.state.host, a.state.me);
  assert.ok(a.state.lan.every((u) => u.startsWith("http://")));
  assert.ok(!a.raw.some((r) => r.includes(b.token)), "座位凭证只发给本人");

  for (const [what, more] of [["start"], ["addBot"], ["kick", { id: a.state.me }]]) b.act(what, more);
  await b.settle();
  assert.equal(b.errors.length, 3);
  assert.ok(b.errors.every((e) => /房主/.test(e)));

  b.act("color", { color: a.state.seats[0].color });
  await b.until(() => /有人选了/.test(b.errors.at(-1)));
  b.act("color", { color: 5 });
  await a.until(() => a.state.seats[1].color === 5);

  a.act("addBot");
  await a.until(() => a.state.seats.length === 3);
  a.act("kick", { id: a.state.seats[2].id });
  await a.until(() => a.state.seats.length === 2);
  a.act("start");
  await b.until(() => b.state.game?.phase === "play");

  const late = await client(app);
  late.send({ t: "join", name: "晚到" });
  await late.until(() => late.errors.length);
  assert.match(late.errors[0], /已经开始/);
  assert.equal(late.state.me, null);
  assert.equal(late.state.game.tiles.length, 1, "没入座也能旁观");
});

test("只有轮到的人能放，而且位置要合法；坏消息不影响对局", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await Promise.all([a, b].map((c) => c.until(() => c.state.game)));
  const mover = turnId(a) === a.state.me ? a : b, other = mover === a ? b : a;

  other.act("play", anyMove(other));
  await other.settle();
  assert.equal(other.errors.length, 1);
  mover.act("play", { x: 0, y: 0, rot: 0, at: null });
  mover.act("play", { x: 40, y: 40, rot: 0, at: null });
  mover.act("play", { x: "1", y: null, rot: 9 });
  mover.act("play");
  mover.act("constructor");
  for (const raw of ["{", "null", "[]", "7", JSON.stringify({ t: "act" }), JSON.stringify({ t: "peek", x: {} })]) mover.ws.send(raw);
  await mover.settle();
  assert.equal(mover.errors.length, 6);
  assert.equal(mover.state.game.tiles.length, 1);

  mover.act("play", anyMove(mover));
  await other.until(() => other.state.game.tiles.length === 2);
  assert.equal(turnId(other), other.state.me, "换到下一位");
});

test("比划的位置只转发给别人，而且只有轮到的人能比划", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await Promise.all([a, b].map((c) => c.until(() => c.state.game)));
  const mover = turnId(a) === a.state.me ? a : b, other = mover === a ? b : a, watcher = await client(app);

  mover.send({ t: "peek", x: 1, y: 0, rot: 2, at: 1 });
  await Promise.all([other, watcher].map((c) => c.until(() => c.peeks.length)));
  assert.deepEqual(other.peeks[0], { t: "peek", count: other.state.game.count, spot: { x: 1, y: 0, rot: 2, at: 1 } });
  mover.send({ t: "peek" });
  await other.until(() => other.peeks.length === 2);
  assert.equal(other.peeks[1].spot, null);
  other.send({ t: "peek", x: 1, y: 0, rot: 2 });
  await other.settle();
  await mover.settle();
  assert.equal(mover.peeks.length, 0);
});

test("断线后凭证能回到原座位；座位在别处用着时先问一声", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await b.until(() => b.state.game);
  b.ws.close();
  await a.until(() => a.state.seats[1].online === false);
  const back = await client(app, { token: b.token });
  await back.until(() => back.state.me === b.state.me);
  await a.until(() => a.state.seats[1].online);

  const again = await client(app, { token: b.token });
  assert.equal(again.state.me, null);
  assert.equal(again.state.busy, "乙");
  again.send({ t: "hello", token: b.token, force: true });
  await again.until(() => again.state.me === b.state.me);
  assert.equal(await back.closed, 4001);
  await again.settle();
  assert.equal(a.state.seats[1].online, true, "旧连接断开不能把座位标成掉线");
});

test("掉线的人可以请 AI 代打，回来以后自己接着下", async () => {
  const app = await start();
  const a = await join(app, "甲"), b = await join(app, "乙");
  a.act("start");
  await Promise.all([a, b].map((c) => c.until(() => c.state.game)));
  a.act("auto", { id: b.state.me });
  await a.until(() => a.errors.length === 1);
  if (turnId(a) === a.state.me) { a.act("play", anyMove(a)); await a.until(() => turnId(a) !== a.state.me); }
  b.ws.close();
  await a.until(() => !a.state.seats[1].online);
  const before = a.state.game.tiles.length;
  await a.settle();
  assert.equal(a.state.game.tiles.length, before, "没有人点代打就一直等");
  a.act("auto", { id: b.state.me });
  await a.until(() => a.state.game.tiles.length === before + 1 && turnId(a) === a.state.me);
  const back = await client(app, { token: b.token });
  await back.until(() => back.state.me);
  assert.equal(back.state.seats[1].auto, false);
});

test("开局后可以接手 AI 的座位，不能抢真人的", async () => {
  const app = await start();
  const a = await join(app, "甲");
  a.act("addBot");
  a.act("start");
  await a.until(() => a.state.game);
  const bot = a.state.seats[1], late = await client(app);
  late.send({ t: "claim", id: a.state.me, name: "抢座" });
  await late.until(() => late.errors.length === 1);
  late.send({ t: "claim", id: bot.id, name: "后来的人" });
  await late.until(() => late.state.me === bot.id);
  assert.equal(late.state.seats[1].name, "后来的人");
  assert.equal(late.state.seats[1].bot, false);
});

test("真人和 AI 下完整局：每一步客户端都能推演，终局后回到大厅", async () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const app = await start({ table: new Table({ random }) });
  const a = await join(app, "甲");
  a.act("addBot");
  a.act("addBot");
  a.act("start");
  await a.until(() => a.state.game);
  while (a.state.game.phase === "play") {
    const n = a.state.game.count;
    if (turnId(a) === a.state.me) a.act("play", anyMove(a));
    await a.until(() => a.state.game.count > n && (a.state.game.phase === "over" || turnId(a) === a.state.me));
  }
  const g = a.state.game;
  assert.equal(a.errors.length, 0);
  assert.equal(g.left, 0);
  for (const p of g.players) assert.equal(p.score, p.from.city + p.from.road + p.from.monastery + p.from.field);
  assert.ok(g.players.some((p) => p.score > 0));
  a.act("again");
  await a.until(() => !a.state.game);
  assert.equal(a.state.seats.length, 3);
  const { round } = a.state;
  a.act("start");
  await a.until(() => a.state.round === round + 1);
});

test("服务重启后，局数编号不会和重启前的重复", () => {
  const first = (now) => {
    const table = new Table({ now: () => now }), a = table.join("甲");
    table.setOnline(a, true);
    table.join("乙");
    table.act(a, { a: "start" });
    return table.round;
  };
  assert.notEqual(first(1_000_000), first(2_000_000));
});

test("大厅里掉线满一分钟让出座位，房主换成在线的人", async () => {
  let now = 0;
  const table = new Table({ now: () => now }), a = table.join("甲"), b = table.join("乙");
  table.setOnline(a, true);
  table.setOnline(b, true);
  assert.equal(table.host, a);
  table.setOnline(a, false);
  assert.equal(table.host, b);
  now = 59_000;
  assert.equal(table.sweep(), false);
  now = 61_000;
  assert.equal(table.sweep(), true);
  assert.deepEqual(table.seats, [b]);
});
