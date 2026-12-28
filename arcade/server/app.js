// 网站和网关。首页、介绍页由平台自己出，/游戏名/ 下面的一切都转给那个游戏的进程。
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { hostname, networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { home, info, missing, waiting } from "./pages.js";

const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
// 平台自己的样式和脚本改过之后，换一个地址，浏览器就不会用旧的
const version = createHash("sha1").update(readdirSync(PUBLIC).map((f) => readFileSync(join(PUBLIC, f))).join()).digest("hex").slice(0, 8);

/** 这台电脑的局域网 IP，常见家用网段排在前面 */
export function lanIps() {
  const home = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];
  const rank = (ip) => { const i = home.findIndex((r) => r.test(ip)); return i < 0 ? home.length : i; };
  return Object.values(networkInterfaces()).flat()
    .filter((i) => (i.family === "IPv4" || i.family === 4) && !i.internal && !i.address.startsWith("169.254."))
    .map((i) => i.address).sort((a, b) => rank(a) - rank(b));
}

export function createApp(hub, { port }) {
  const tail = port === 80 ? "" : `:${port}`;

  /** 给别人看的地址。二维码一律用 IP：有些安卓手机打不开 .local */
  function site(req) {
    const asked = (req.headers.host ?? "").replace(/:\d+$/, ""), ips = lanIps();
    const name = hostname().toLowerCase();
    return {
      version,
      address: `${ips.includes(asked) ? asked : ips[0] ?? "localhost"}${tail}`,
      fixed: name.endsWith(".local") ? name + tail : null,
    };
  }

  const page = (res, code, body) => res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" }).end(body);

  async function file(res, dir, name) {
    const path = normalize(join(dir, decodeURIComponent(name)));
    if (!path.startsWith(dir + sep)) throw new Error("outside root");
    const body = await readFile(path);
    // 地址里带着版本号，可以放心长期缓存
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "max-age=31536000, immutable" }).end(body);
  }

  function forward(req, res, g) {
    const path = req.url.slice(g.id.length + 1);
    if (!g.up) return page(res, 503, waiting(site(req), g));
    if (req.method === "GET" && /^\/(\?|$)/.test(path)) hub.visit(g, req.socket.remoteAddress);
    const up = request({ host: "127.0.0.1", port: g.port, method: req.method, path, headers: { ...req.headers, connection: "close" }, agent: false }, (r) => {
      const { connection, ...headers } = r.headers;
      res.writeHead(r.statusCode, headers);
      r.pipe(res);
    });
    up.on("error", () => (res.headersSent ? res.destroy() : page(res, 503, waiting(site(req), g))));
    res.on("close", () => up.destroy());
    req.pipe(up);
  }

  async function route(req, res) {
    req.url = req.url.replace(/^\/+/, "/");
    const url = new URL(req.url, "http://x");
    const [, first, second, ...rest] = url.pathname.split("/");
    const g = hub.games.get(first);
    if (g && second === undefined) return res.writeHead(302, { location: `/${g.id}/${url.search}` }).end();
    if (g) return forward(req, res, g);
    if (!first) return page(res, 200, home(site(req), hub, url.searchParams));
    if (first === "info" && hub.games.has(second)) return page(res, 200, info(site(req), hub, hub.games.get(second)));
    if (first === "assets") return file(res, PUBLIC, [second, ...rest].join("/"));
    if (first === "store" && hub.games.has(second)) return file(res, join(hub.games.get(second).dir, "store"), rest.join("/"));
    if (first === "api" && second === "games") {
      const live = Object.fromEntries(hub.list.map((x) => [x.id, { up: x.up, online: x.online, plays: hub.plays[x.id] ?? 0 }]));
      return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(live));
    }
    page(res, 404, missing(site(req)));
  }

  const http = createServer((req, res) => {
    route(req, res).catch(() => (res.headersSent ? res.destroy() : page(res, 404, missing(site(req)))));
  });

  // 游戏里的实时连接。一条连接就是一台正在玩的设备，在线人数由此得来
  http.on("upgrade", (req, socket, head) => {
    const g = hub.games.get(req.url.split(/[/?]/)[1]);
    socket.on("error", () => {});
    if (!g?.up) return socket.end("HTTP/1.1 503 Service Unavailable\r\nconnection: close\r\n\r\n");
    const up = connect(g.port, "127.0.0.1", () => {
      const lines = [`GET ${req.url.slice(g.id.length + 1) || "/"} HTTP/1.1`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      up.write(`${lines.join("\r\n")}\r\n\r\n`);
      up.write(head);
      g.online++;
      up.on("close", () => { g.online--; });
      up.pipe(socket);
      socket.pipe(up);
    });
    socket.setNoDelay(true);
    up.setNoDelay(true);
    up.on("error", () => {});
    up.on("close", () => socket.destroySoon()); // 等最后几个字节发完再断，里面可能有关闭原因
    socket.on("close", () => up.destroySoon());
  });

  return http;
}
