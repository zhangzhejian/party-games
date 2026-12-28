// HTTP 静态文件 + WebSocket。规则和座位都在 Table 里，这里只管收发。
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import qrcode from "qrcode-generator";
import { WebSocketServer } from "ws";
import { Table } from "./table.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const MOUNTS = [
  ["/shared/", join(root, "shared")],
  ["/", join(root, "public")],
];
const HTM = join(root, "node_modules/htm/preact/standalone.module.js");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const REPLACED = 4001; // 同一个座位在别处打开时，旧连接的关闭码

/** 本机的局域网地址，常见家用网段排在前面 */
export function lanUrls(port) {
  const home = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];
  const rank = (ip) => {
    const i = home.findIndex((r) => r.test(ip));
    return i < 0 ? home.length : i;
  };
  return Object.values(networkInterfaces()).flat()
    .filter((i) => i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254."))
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
    const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p));
    const file = path === "/lib/htm.js" ? HTM : normalize(join(dir, path.slice(prefix.length) || "index.html"));
    if (file !== HTM && !file.startsWith(dir + sep)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
      "cache-control": "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}

/** pace 是 AI 每一步之间的停顿倍数，测试时设为 0 */
export function createApp({ table = new Table(), pace = 1 } = {}) {
  const http = createServer(serve);
  const wss = new WebSocketServer({ server: http, maxPayload: 4096 });
  const clients = new Map(); // ws -> { seat, busy, mapId }；seat 为空表示旁观或还没入座
  const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  let timer = null;

  function push(ws, c) {
    if (c.seat && !table.seat(c.seat.id)) c.seat = null; // 已离开或被移出
    if (c.mapId !== table.map.id) {
      c.mapId = table.map.id;
      send(ws, { t: "map", map: table.map });
    }
    const busy = c.busy && table.seat(c.busy.id);
    send(ws, { ...table.view(c.seat), lan: lanUrls(http.address().port), busy: !c.seat && busy ? busy.name : null });
  }

  function broadcast() {
    for (const [ws, c] of clients) push(ws, c);
    schedule();
  }

  /** 如果接下来该 AI 行动，过一会儿替它走一步。停顿是为了让人看清发生了什么 */
  function schedule() {
    clearTimeout(timer);
    if (!table.game || table.game.phase === "over") return;
    const last = table.game.events.at(-1).k;
    const wait = { roll: 1900, gain: 1900, whale: 1300, steal: 1300, card: 1300, turn: 700 }[last] ?? 900;
    timer = setTimeout(stepBot, wait * pace);
  }

  function stepBot() {
    const next = table.botMove();
    if (!next) { timer = setTimeout(stepBot, 500); return; } // 在等真人；AI 的交易提议过了时限也靠这里收尾
    const error = table.game.act(next.id, next.move);
    if (error) {
      console.error("AI 走了一步不合规则的棋：", next, error);
      table.game.act(next.id, { a: "end" });
    }
    broadcast();
  }

  function sit(ws, c, seat) {
    for (const [other, o] of clients) {
      if (o.seat !== seat || other === ws) continue;
      o.seat = null;
      other.close(REPLACED);
    }
    c.seat = seat;
    c.busy = null;
    table.setOnline(seat, true);
    send(ws, { t: "joined", token: seat.token });
    broadcast();
  }

  function receive(ws, c, m) {
    if (m.t === "ping") return send(ws, { t: "pong" });
    if (m.t === "act" && c.seat) {
      const error = table.act(c.seat, m);
      return error ? send(ws, { t: "error", text: error }) : broadcast();
    }
    if (m.t === "join" || m.t === "claim") {
      if (c.seat) return;
      const seat = m.t === "join" ? table.join(m.name) : table.claim(m.id, m.name);
      return typeof seat === "string" ? send(ws, { t: "error", text: seat }) : sit(ws, c, seat);
    }
    if (m.t !== "hello") return;
    const seat = typeof m.token === "string" ? table.byToken(m.token) : undefined;
    if (seat && (m.force || !seat.online)) return sit(ws, c, seat);
    c.busy = seat ?? null; // 这台设备用过的座位正在别处使用，先问一声
    push(ws, c);
  }

  wss.on("error", () => {}); // 端口占用等错误由 http 的监听者处理
  wss.on("connection", (ws) => {
    const c = { seat: null, busy: null, mapId: null };
    clients.set(ws, c);
    ws.alive = true;
    ws.on("pong", () => { ws.alive = true; });
    ws.on("error", () => {});
    ws.on("message", (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== "object") return;
      try { receive(ws, c, m); } catch (e) { console.error("处理消息出错：", m, e); } // 一条坏消息不能让整局停掉
    });
    ws.on("close", () => {
      if (!clients.delete(ws) || !c.seat) return;
      table.setOnline(c.seat, false);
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
    if (table.sweep()) broadcast();
  }, 5000);

  const close = () => new Promise((resolve) => {
    clearInterval(heartbeat);
    const open = [...clients.keys()];
    clients.clear(); // 先清空，断开时就不会再广播
    open.forEach((ws) => ws.terminate());
    clearTimeout(timer);
    http.close(resolve);
  });
  return { http, table, broadcast, close };
}
