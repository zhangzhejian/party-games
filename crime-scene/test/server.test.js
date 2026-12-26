// 起真实服务器，用真实 WebSocket 客户端走完整局
import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import { test } from "node:test";
import { WebSocket } from "ws";
import { createApp } from "../server/app.js";

const app = createApp();
await new Promise((resolve) => app.http.listen(0, "127.0.0.1", resolve));
const { port } = app.http.address();

/** 直接发原始路径，不让客户端先把 .. 规整掉 */
const get = (path) => new Promise((resolve, reject) => {
  request({ port, host: "127.0.0.1", path }, (res) => {
    let body = "";
    res.setEncoding("utf8").on("data", (d) => { body += d; }).on("end", () => resolve({ status: res.statusCode, type: res.headers["content-type"], body }));
  }).on("error", reject).end();
});

class Client {
  constructor() {
    this.got = [];
    this.waiting = [];
    this.ws = new WebSocket(`ws://127.0.0.1:${port}`);
    this.opened = new Promise((resolve) => this.ws.once("open", resolve));
    this.closed = new Promise((resolve) => this.ws.once("close", resolve));
    this.ws.on("message", (raw) => {
      const m = JSON.parse(raw);
      this.got.push(m);
      if (m.t === "state") this.state = m;
      if (m.t === "joined") this.token = m.token;
      if (m.t === "boot") this.boot = m.id;
      this.waiting = this.waiting.filter(({ ok, resolve }) => !ok(m) || resolve(m));
    });
  }
  send(t, m = {}) { this.ws.send(JSON.stringify({ t, ...m })); }
  /** 等一条符合条件的新消息 */
  next(ok) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`等不到消息：${ok}`)), 2000);
      this.waiting.push({ ok, resolve: (m) => { clearTimeout(timer); resolve(m); } });
    });
  }
  async hello(m = {}) {
    await this.opened;
    const reply = this.next((x) => x.t === "door" || x.t === "state");
    this.send("hello", m);
    return reply;
  }
  async join(name, as) {
    await this.hello();
    const reply = this.next((x) => x.t === "state");
    this.send("join", { name, as, boot: this.boot });
    return reply;
  }
  /** 等到自己看到的牌局满足条件。各连接的消息到达顺序没有保证，所以每个客户端各等各的。 */
  async until(ok) {
    return this.state && ok(this.state) ? this.state : this.next((m) => m.t === "state" && ok(m));
  }
  /** 发请求，等到自己看到预期的结果 */
  async act(t, m, ok) {
    this.send(t, m);
    return this.until(ok);
  }
}

test("静态文件和二维码能打开，读不到目录外的文件", async () => {
  for (const [path, type] of [["/", "text/html"], ["/app.js", "text/javascript"], ["/lib/htm.js", "text/javascript"], ["/style.css", "text/css"]]) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.ok(r.type.startsWith(type), path);
  }
  const card = await get(`/cards/${encodeURIComponent("水果刀")}.webp`);
  assert.deepEqual([card.status, card.type.split(";")[0]], [200, "image/webp"]);
  const qr = await get(`/qr.svg?u=${encodeURIComponent("http://192.168.1.2:8790")}`);
  assert.equal(qr.type, "image/svg+xml");
  assert.match(qr.body, /^<svg/);
  for (const path of ["/../server/game.js", "/..%2fserver%2fgame.js", "/..%2f..%2fpigeon-rooftop/package.json", "/%", "/nope.js"]) {
    assert.equal((await get(path)).status, 404, path);
  }
});

test("一名主持人加六名玩家走完整局，中途有人断线重连", async () => {
  const host = new Client();
  await host.join("主持", "host");
  const players = [];
  for (let i = 1; i <= 6; i++) {
    const c = new Client();
    await c.join(`玩家${i}`);
    players.push(c);
  }
  // 主持人在线时，别人抢不走，只会以玩家身份进来
  const rival = new Client();
  await rival.hello();
  const refused = rival.next((m) => m.t === "error");
  rival.send("join", { name: "抢主持", as: "host", boot: rival.boot });
  assert.match((await refused).text, /玩家身份/);
  const left = rival.next((m) => m.t === "door");
  rival.send("leave");
  await left;
  rival.ws.close();

  await host.until((s) => s.people.length === 7);
  await host.act("start", {}, (s) => s.phase === "crime");
  for (const c of players) {
    await c.until((s) => s.phase === "crime");
    const me = c.state.players.find((p) => p.id === c.state.me.id);
    c.send("choose", { means: me.means[2], clue: me.clues[1] });
  }
  for (const c of [host, ...players]) await c.until((s) => s.phase === "investigate");
  const { murderer, solution } = host.state.secret;
  const bySeat = (id) => players.find((c) => c.state.me.id === id);
  assert.equal(bySeat(murderer).state.secret.role, "murderer");

  host.send("mark", { board: 1, place: 0, option: 2 });
  for (const board of [0, 2, 3, 4, 5]) host.send("mark", { board, option: 1 });
  for (const c of [host, ...players]) await c.until((s) => s.marks === 6 && !s.placing);

  // 一名玩家断线，再拿着凭证回来，座位和身份不变
  const quitter = players.find((c) => c.state.secret.role === "investigator");
  const { id } = quitter.state.me;
  const seen = host.next((m) => m.t === "state" && m.players.some((p) => p.id === id && !p.online));
  quitter.ws.close();
  await seen;
  const back = new Client();
  const restored = await back.hello({ token: quitter.token });
  assert.deepEqual([restored.me.id, restored.secret.role], [id, "investigator"]);

  // 另一个页面用同一凭证：先提示座位正在用，强制拿回后旧页面被断开
  const second = new Client();
  const door = await second.hello({ token: quitter.token });
  assert.deepEqual([door.t, door.busy], ["door", restored.me.name]);
  assert.equal((await second.hello({ token: quitter.token, force: true })).t, "state");
  assert.equal(await back.closed, 4001);

  // 指中后凶手找目击者
  await second.act("accuse", { target: murderer, means: solution.means, clue: solution.clue }, (s) => s.phase === "hunt");
  const killer = bySeat(murderer);
  await killer.until((s) => s.phase === "hunt");
  await killer.act("hunt", { target: id }, (s) => s.phase === "over");
  assert.deepEqual([killer.state.result.winner, killer.state.result.reason], ["good", "missed"]);
  await host.until((s) => s.phase === "over");
  await host.act("toLobby", {}, (s) => s.phase === "lobby");
  assert.equal(host.state.people.length, 7);
});

test("启动编号：同一次启动不变，重启后不同，页面靠它决定要不要重新加载", async () => {
  const boot = async (p) => {
    const ws = new WebSocket(`ws://127.0.0.1:${p}`);
    const [raw] = await once(ws, "message");
    ws.close();
    return JSON.parse(raw);
  };
  const first = await boot(port);
  assert.equal(first.t, "boot");
  assert.deepEqual(await boot(port), first);
  const other = createApp();
  await new Promise((resolve) => other.http.listen(0, "127.0.0.1", resolve));
  assert.notEqual((await boot(other.http.address().port)).id, first.id);
  await other.close();
});

test("没刷新的旧页面不能加入，会提示刷新", async () => {
  const c = new Client();
  await c.hello();
  for (const boot of [undefined, "上一次启动的编号"]) {
    const refused = c.next((m) => m.t === "error" || m.t === "joined");
    c.send("join", { name: "旧页面", boot });
    assert.match((await refused).text, /刷新/);
  }
  c.ws.close();
});

test("服务器不认识的凭证回到门口；非法消息不影响服务器", async () => {
  const c = new Client();
  const door = await c.hello({ token: "过期的" });
  assert.deepEqual([door.t, door.busy], ["door", null]);
  for (const raw of ["", "{", "null", "[]", "1", '"x"', '{"t":"constructor"}', '{"t":"start"}',
    JSON.stringify({ t: "join", boot: c.boot, name: { toString: 1, valueOf: 1 } })]) c.ws.send(raw);
  const pong = c.next((m) => m.t === "pong");
  c.send("ping");
  await pong;
});

// 放在最后：同时负责收尾，不关掉服务器测试进程不会退出
test("还有人连着时也能正常关掉服务器", () => app.close());
