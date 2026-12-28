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
  ["/three/", join(root, "node_modules/three/build")],
  ["/shared/", join(root, "shared")],
  ["/", join(root, "public")],
];
const HTM = join(root, "node_modules/htm/preact/standalone.module.js");
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain",
};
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
    const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p));
    const file = path === "/lib/htm.js" ? HTM : normalize(join(dir, path.slice(prefix.length) || "index.html"));
    if (file !== HTM && !file.startsWith(dir + sep)) throw new Error("outside root");
    const body = await readFile(file);
    const heavy = path.startsWith("/art/") || path.startsWith("/three/"); // 字体、插画和三维库，刷新时不重新下载
    res.writeHead(200, {
      "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
      "cache-control": heavy ? "max-age=86400" : "no-cache",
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
  const clients = new Map(); // ws -> { seat, busy }；seat 为空表示旁观或还没入座
  const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  let timer = null, planned = -1;

  function push(ws, c) {
    if (c.seat && !table.seat(c.seat.id)) c.seat = null; // 已离开或被移出
    const busy = c.busy && table.seat(c.busy.id);
    send(ws, { ...table.view(c.seat), lan: lanUrls(http.address().port), busy: !c.seat && busy ? busy.name : null });
  }

  function broadcast() {
    for (const [ws, c] of clients) push(ws, c);
    schedule();
  }

  /** 接下来该 AI 走时，过一会儿替它走。停顿是为了让人看清上一步发生了什么 */
  function schedule() {
    const g = table.game;
    if (!g || g.phase === "over") { clearTimeout(timer); planned = -1; return; }
    if (planned === g.events.length) return; // 已经排上了，有人进出不重新计时
    clearTimeout(timer);
    planned = g.events.length;
    const last = g.events.slice(-4), closed = last.slice(last.map((e) => e.k).lastIndexOf("place") + 1).filter((e) => e.k === "close").length;
    timer = setTimeout(stepBot, (1900 + closed * 1500) * pace);
  }

  function stepBot() {
    const next = table.botMove();
    if (!next) { timer = setTimeout(stepBot, 500); return; }
    const error = table.act(table.seat(next.id), { a: "play", ...next.move });
    if (error) console.error("AI 走了一步不合规则的棋：", next, error);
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

  /** 轮到的人把板块比划到哪里，别人也看得到。只转发，不影响规则 */
  function peek(ws, c, m) {
    const g = table.game;
    if (!g || g.phase === "over" || g.player.id !== c.seat.id) return;
    const { x, y, rot, at } = m, shown = [x, y, rot].every(Number.isInteger);
    const out = { t: "peek", count: g.events.length, spot: shown ? { x, y, rot, at: Number.isInteger(at) ? at : null } : null };
    for (const other of clients.keys()) if (other !== ws) send(other, out);
  }

  function receive(ws, c, m) {
    if (m.t === "ping") return send(ws, { t: "pong" });
    if (m.t === "peek" && c.seat) return peek(ws, c, m);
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
    const c = { seat: null, busy: null };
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
  return { http, table, close };
}
