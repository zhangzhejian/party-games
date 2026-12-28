import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import qrcode from "qrcode-generator";
import { WebSocketServer } from "ws";
import { AiHost } from "./ai.js";
import { AI, Game } from "./game.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(root, "public");
const HTM = join(root, "node_modules/htm/preact/standalone.module.js");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp" };
const REPLACED = 4001; // 同一个座位在别处打开时，旧连接的关闭码

/** 本机的局域网地址，常见家用网段排在前面 */
export function lanUrls(port) {
  const home = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];
  const rank = (ip) => {
    const i = home.findIndex((r) => r.test(ip));
    return i < 0 ? home.length : i;
  };
  return Object.values(networkInterfaces()).flat()
    .filter((i) => (i.family === "IPv4" || i.family === 4) && !i.internal && !i.address.startsWith("169.254."))
    .map((i) => i.address)
    .sort((a, b) => rank(a) - rank(b))
    .map((ip) => `http://${ip}${process.env.LAN_SUFFIX ?? `:${port}`}`); // 挂在游戏平台后面时，对外的地址由平台给
}

function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true });
}

async function serve(req, res) {
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/qr.svg") {
      const svg = qrSvg((url.searchParams.get("u") ?? "").slice(0, 200));
      return res.writeHead(200, { "content-type": "image/svg+xml" }).end(svg);
    }
    const path = decodeURIComponent(url.pathname);
    const file = path === "/lib/htm.js" ? HTM : normalize(join(PUBLIC, path === "/" ? "index.html" : path));
    if (file !== HTM && !file.startsWith(PUBLIC + sep)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
      "cache-control": path.startsWith("/cards/") ? "max-age=86400" : "no-cache", // 牌面图多，刷新时不重新下载
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}

export function createApp(game = new Game(), aiOptions = {}) {
  const http = createServer(serve);
  const wss = new WebSocketServer({ server: http, maxPayload: 4096 });
  const clients = new Map(); // ws -> { person, busy }；person 为空表示还在门口
  const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const urls = () => lanUrls(http.address().port);
  const boot = randomUUID(); // 这次启动的编号，页面靠它发现服务器重启过
  const ai = new AiHost(game, () => broadcast(), aiOptions);

  /** 还没加入的人看到的内容。busy 是这台设备上次用过、但正在别处使用的座位。 */
  const door = (busy) => ({
    t: "door", phase: game.phase, lan: urls(),
    host: game.people.get(game.hostId)?.name ?? null,
    hostOnline: game.people.get(game.hostId)?.online ?? false,
    count: game.people.size - (game.people.has(AI) ? 1 : 0),
    aiReady: game.aiReady,
    busy: busy && game.people.has(busy.id) ? busy.name : null,
  });

  function broadcast() {
    ai.poke();
    const shared = game.publicView();
    if (game.phase === "lobby") shared.lan = urls();
    for (const [ws, c] of clients) {
      if (c.person && !game.people.has(c.person.id)) c.person = null; // 已退出或被移出
      send(ws, c.person ? game.view(c.person, shared) : door(c.busy));
    }
  }

  function sit(ws, c, person) {
    for (const [other, o] of clients) {
      if (o.person !== person || other === ws) continue;
      o.person = null;
      other.close(REPLACED);
    }
    c.person = person;
    c.busy = null;
    game.setOnline(person, true);
    send(ws, { t: "joined", token: person.token });
    broadcast();
  }

  function receive(ws, c, m) {
    if (m.t === "ping") return send(ws, { t: "pong" });
    if (c.person) {
      const error = game.act(c.person, m);
      return error ? send(ws, { t: "error", text: error }) : broadcast();
    }
    if (m.t === "join") {
      if (m.boot !== boot) return send(ws, { t: "error", text: "页面有更新，刷新一下再加入" }); // 旧页面的操作和现在的规则对不上
      const person = game.join(m.name, m.as);
      sit(ws, c, person);
      if (m.as === "host" && game.hostId !== person.id) send(ws, { t: "error", text: "主持人已经有人了，你先以玩家身份加入" });
      return;
    }
    if (m.t !== "hello") return;
    const person = typeof m.token === "string" ? game.byToken(m.token) : undefined;
    if (person && (m.force || !person.online)) return sit(ws, c, person);
    c.busy = person ?? null;
    send(ws, door(c.busy));
  }

  wss.on("error", () => {}); // 端口占用等错误由 http 的监听者处理
  wss.on("connection", (ws) => {
    const c = { person: null, busy: null };
    clients.set(ws, c);
    send(ws, { t: "boot", id: boot });
    ws.alive = true;
    ws.on("pong", () => { ws.alive = true; });
    ws.on("error", () => {});
    ws.on("message", (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (m && typeof m === "object") receive(ws, c, m);
    });
    ws.on("close", () => {
      if (!clients.delete(ws) || !c.person) return;
      game.setOnline(c.person, false);
      broadcast();
    });
  });

  // 手机锁屏或断网时连接不会正常关闭，靠心跳发现
  const heartbeat = setInterval(() => {
    for (const ws of clients.keys()) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
    if (game.sweep()) broadcast();
  }, 5000);

  const close = () => new Promise((resolve) => {
    clearInterval(heartbeat);
    ai.stop();
    const open = [...clients.keys()];
    clients.clear(); // 先清空，断开时就不会再广播
    open.forEach((ws) => ws.terminate());
    http.close(resolve);
  });
  return { http, game, ai, close };
}
