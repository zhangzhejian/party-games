import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { WebSocket } from "ws";
import { createApp } from "../server/app.js";
import { Hub } from "../server/hub.js";

// 一个最小的游戏：说出自己的进程号和收到的路径，连接原样回话，收到 die 就崩溃
const GAME = `
import { createServer } from "node:http";
import { WebSocketServer } from "WS";
const http = createServer((q, s) => s.setHeader("x-game", process.pid).end(JSON.stringify({ url: q.url, suffix: process.env.LAN_SUFFIX, extra: process.env.EXTRA, text: "TEXT" })));
new WebSocketServer({ server: http }).on("connection", (ws, q) => {
  ws.send(q.url);
  ws.on("message", (m) => { if (String(m) === "die") process.exit(3); if (String(m) === "bye") return ws.close(4001); ws.send("回：" + m); });
});
http.listen(Number(process.env.PORT), process.env.HOST);
`.replace("WS", new URL("../node_modules/ws/wrapper.mjs", import.meta.url).href);

const until = async (ok, what) => {
  for (let i = 0; i < 100; i++) { if (await ok()) return; await new Promise((r) => { setTimeout(r, 50); }); }
  assert.fail(`等不到：${what}`);
};
const add = async (id, meta, code = GAME) => {
  await mkdir(join(root, id, "server"), { recursive: true });
  await mkdir(join(root, id, "store"), { recursive: true });
  await writeFile(join(root, id, "game.json"), typeof meta === "string" ? meta : JSON.stringify(meta));
  await writeFile(join(root, id, "server/index.js"), code);
};
/** 不用 fetch：它会自己整理路径，测不出 ../ 这类请求 */
const get = (path, headers = {}) => new Promise((resolve, reject) => {
  request(`${base}/`, { path, headers }, (r) => {
    let body = "";
    r.setEncoding("utf8").on("data", (d) => { body += d; }).on("end", () => resolve({ status: r.statusCode, headers: r.headers, body }));
  }).on("error", reject).end();
});
const open = (path) => new Promise((resolve, reject) => {
  const ws = new WebSocket(base.replace("http", "ws") + path), got = [];
  ws.on("message", (m) => got.push(String(m)));
  ws.on("error", reject);
  ws.on("open", () => resolve({ ws, got }));
});
const live = async () => JSON.parse((await get("/api/games")).body);

// 准备工作直接写在顶层：Node 16 的测试框架不认顶层的 before
const root = await mkdtemp(join(tmpdir(), "arcade-"));
await writeFile(join(root, "package.json"), '{"type":"module"}');
await add("alpha", { name: "甲游戏", players: [2, 4], tags: ["桌游"], devices: ["手机"], added: "2026-01-02" });
await add("beta", { name: "乙<b>游戏", players: [5, 9], tags: ["射击"], devices: ["电脑"], added: "2026-01-01" });
await add("broken", "{ 写错了");
await add("NotAnId", { name: "名字不合规", players: [1, 1] });
await mkdir(join(root, "plain"));
await mkdir(join(root, "data"));
await writeFile(join(root, "data/env.json"), JSON.stringify({ alpha: { EXTRA: "有", PORT: "1" } }));
const hub = new Hub({ root, data: join(root, "data"), suffix: (id) => `:1/${id}` });
const http = createApp(hub, { port: 1 });
await new Promise((r) => { http.listen(0, "127.0.0.1", r); });
const base = `http://127.0.0.1:${http.address().port}`;
await hub.reload();
await until(() => hub.list.length === 2 && hub.list.every((g) => g.up), "两个游戏都启动");

test("带 game.json 的文件夹才上架，写错的不影响别的", () => {
  assert.deepEqual(hub.list.map((g) => g.id), ["alpha", "beta"]);
});

test("首页列出游戏，名字里的符号会转义", async () => {
  const { body } = await get("/");
  assert.match(body, /甲游戏/);
  assert.match(body, /乙&lt;b&gt;游戏/);
  assert.doesNotMatch(body, /乙<b>/);
});

test("按人数、分类、文字筛选", async () => {
  const tiles = async (q) => [...(await get(`/?${q}`)).body.matchAll(/class="tile" data-game="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(await tiles("n=3"), ["alpha"]);
  assert.deepEqual(await tiles("n=7"), ["beta"]);
  assert.deepEqual(await tiles(`c=${encodeURIComponent("射击")}`), ["beta"]);
  assert.deepEqual(await tiles(`q=${encodeURIComponent("甲")}`), ["alpha"]);
  assert.deepEqual(await tiles("n=abc"), ["alpha", "beta"]);
  assert.match((await get(`/?q=${encodeURIComponent("<script>")}`)).body, /搜「&lt;script&gt;」/);
});

test("转给游戏时去掉前缀，保留参数；这台电脑的环境变量只给指定的游戏", async () => {
  assert.equal((await get("/alpha")).headers.location, "/alpha/");
  assert.equal((await get("/alpha?x=1")).headers.location, "/alpha/?x=1");
  const { status, body } = await get("/alpha/a/b.js?c=%20d");
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(body), { url: "/a/b.js?c=%20d", suffix: ":1/alpha", extra: "有", text: "TEXT" });
  assert.equal(JSON.parse((await get("/beta/x")).body).extra, undefined);
});

test("读不到平台和游戏的其他文件", async () => {
  for (const path of ["/assets/../server/hub.js", "/assets/%2e%2e/server/hub.js", "/store/alpha/../game.json", "/store/alpha/%2e%2e%2fgame.json", "/store/nope/x", "/info/nope", "/%", "/nope"]) {
    const { status, body } = await get(path);
    assert.equal(status, 404, path);
    assert.doesNotMatch(body, /players|createHash/, path);
  }
});

test("实时连接能通，在线人数跟着变，关闭原因能传到", async () => {
  const a = await open("/alpha/"), b = await open("/alpha/room?x=1");
  a.ws.send("你好");
  await until(() => a.got.length === 2 && b.got.length === 1, "收到回话");
  assert.deepEqual([a.got, b.got], [["/", "回：你好"], ["/room?x=1"]]);
  assert.equal((await live()).alpha.online, 2);
  assert.equal((await live()).beta.online, 0);
  const code = new Promise((r) => { a.ws.on("close", r); });
  a.ws.send("bye");
  assert.equal(await code, 4001);
  b.ws.terminate();
  await until(async () => (await live()).alpha.online === 0, "人数归零");
});

test("同一台设备短时间内只算一次，次数存在磁盘上", async () => {
  await get("/beta/");
  await get("/beta/?again");
  await get("/beta/app.js");
  assert.equal((await live()).beta.plays, 1);
  assert.equal(JSON.parse(await readFile(join(root, "data/plays.json"), "utf8")).beta, 1);
  assert.equal(new Hub({ root, data: join(root, "data") }).plays.beta, 1);
});

test("游戏崩溃后自动拉起，期间给出说明页，别的游戏不受影响", async () => {
  const before = (await get("/beta/")).headers["x-game"], pid = (await get("/alpha/")).headers["x-game"];
  const { ws } = await open("/alpha/");
  ws.send("die");
  await until(async () => !(await live()).alpha.up, "发现停了");
  const page = await get("/alpha/");
  assert.equal(page.status, 503);
  assert.match(page.body, /甲游戏正在启动/);
  assert.match(page.body, /http-equiv="refresh"/);
  await assert.rejects(open("/alpha/"));
  await until(async () => (await live()).alpha.up, "重新启动");
  assert.notEqual((await get("/alpha/")).headers["x-game"], pid);
  assert.equal((await get("/beta/")).headers["x-game"], before);
});

test("重新扫描：变了的重启，没变的不动，新的上架，删了的下架", async () => {
  const pids = async () => ({ alpha: (await get("/alpha/")).headers["x-game"], beta: (await get("/beta/")).headers["x-game"] });
  const was = await pids();
  await hub.reload();
  assert.deepEqual(await pids(), was);

  await writeFile(join(root, "alpha/server/index.js"), GAME.replace("TEXT", "新版"));
  await utimes(join(root, "alpha/server/index.js"), new Date(), new Date(Date.now() + 5000));
  await add("gamma", { name: "丙游戏", players: [1, 1] });
  await hub.reload();
  await until(() => hub.list.length === 3 && hub.list.every((g) => g.up), "新版和新游戏启动");
  assert.equal(JSON.parse((await get("/alpha/")).body).text, "新版");
  assert.equal((await pids()).beta, was.beta);
  assert.notEqual((await pids()).alpha, was.alpha);

  await rm(join(root, "gamma"), { recursive: true });
  await hub.reload();
  assert.equal((await get("/gamma/")).status, 404);
});

test("平台关掉时，游戏进程也跟着停", async () => {
  const pids = await Promise.all(["alpha", "beta"].map(async (id) => Number((await get(`/${id}/`)).headers["x-game"])));
  hub.close();
  http.close();
  http.closeAllConnections?.();
  const alive = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  await until(() => !pids.some(alive), "两个进程退出");
  await rm(root, { recursive: true, force: true });
});
