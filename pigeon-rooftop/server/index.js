import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { Game } from "./game.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT ?? 8777);
const TICK = 1 / 30;

const MOUNTS = [
  ["/three/", join(root, "node_modules/three/build")],
  ["/shared/", join(root, "shared")],
  ["/", join(root, "public")],
];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

const http = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p));
    const file = normalize(join(dir, path.slice(prefix.length) || "index.html"));
    if (!file.startsWith(dir + sep)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
      "cache-control": "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});

const game = new Game();
const sockets = new Map(); // ws -> player
const wss = new WebSocketServer({ server: http, maxPayload: 4096 });
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const pushLobby = () => { for (const [ws, p] of sockets) send(ws, game.lobbyView(p)); };

wss.on("connection", (ws) => {
  ws.on("error", () => {});
  ws.on("message", (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const p = sockets.get(ws);
    if (!p) {
      if (m.t !== "join") return;
      const joined = game.addPlayer(m.name);
      if (!joined) return send(ws, { t: "full" });
      sockets.set(ws, joined);
      return pushLobby();
    }
    if (m.t === "i") game.input(p, m);
    else if (m.t === "ping") send(ws, { t: "pong", c: m.c });
    else if (m.t === "set") { game.configure(p, m); pushLobby(); }
    else if (m.t === "start" && p.pid === game.host && game.phase === "lobby") { game.start(); pushLobby(); }
  });
  ws.on("close", () => {
    const p = sockets.get(ws);
    if (!p) return;
    sockets.delete(ws);
    game.removePlayer(p);
    pushLobby();
  });
});

let last = performance.now(), acc = 0, phase = game.phase;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + (now - last) / 1000, 0.25);
  last = now;
  let ticked = false;
  while (acc >= TICK) { game.tick(TICK); acc -= TICK; ticked = true; }
  if (!ticked) return;
  if (game.phase !== phase) { phase = game.phase; pushLobby(); }
  const events = game.events.splice(0);
  if (game.phase === "lobby") return;
  // 公共部分只序列化一次，再拼上各人的私有状态
  const world = JSON.stringify(game.worldView()).slice(0, -1);
  for (const [ws, p] of sockets) {
    if (ws.readyState !== 1 || ws.bufferedAmount > 1e6) continue;
    const ev = events.filter((e) => !e.to || e.to === p.pid);
    ws.send(`${world},"me":${JSON.stringify(game.selfView(p))},"ev":${JSON.stringify(ev)}}`);
  }
}, 8);

http.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `端口 ${port} 已被占用，可用 PORT=8778 npm start 换端口` : e);
  process.exit(1);
});
http.listen(port, process.env.HOST ?? "0.0.0.0", () => {
  console.log(`\n🐦 天台伪鸽已启动\n  本机：http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces()))
    for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) console.log(`  局域网：http://${i.address}${process.env.LAN_SUFFIX ?? `:${port}`}`);
  console.log("");
});
