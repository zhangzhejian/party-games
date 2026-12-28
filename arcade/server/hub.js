// 托管游戏：带 game.json 的文件夹就是一个游戏，各跑一个进程，停了自动拉起。
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { join } from "node:path";

const RESERVED = ["api", "assets", "info", "store"]; // 平台自己用的路径
const AGAIN = 30 * 60_000; // 同一台设备这么久之内再打开，不重复算次数
const DEFAULTS = { slogan: "", intro: "", tags: [], devices: ["手机", "电脑"], added: "", howto: [], start: "server/index.js" };

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 向系统要一个空闲端口 */
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer().on("error", reject);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const reachable = (port) => new Promise((resolve) => {
  const s = connect(port, "127.0.0.1", () => { s.destroy(); resolve(true); });
  s.on("error", () => resolve(false));
});

/** 所有文件的大小和修改时间算成一个短码。短码变了，就是换了新版 */
async function printOf(dir) {
  const hash = createHash("sha1");
  const walk = async (d) => {
    for (const e of (await readdir(d, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const path = join(d, e.name);
      if (e.isDirectory()) { await walk(path); continue; }
      const { size, mtimeMs } = await stat(path);
      hash.update(`${path} ${size} ${Math.floor(mtimeMs / 1000)}\n`);
    }
  };
  await walk(dir);
  return hash.digest("hex").slice(0, 8);
}

/** 读一个游戏的介绍。没有 game.json 的文件夹不是游戏，返回 null；写错了就报出来，不影响别的游戏 */
async function read(root, id) {
  const dir = join(root, id);
  let text;
  try { text = await readFile(join(dir, "game.json"), "utf8"); } catch { return null; }
  try {
    const meta = { ...DEFAULTS, ...JSON.parse(text) };
    if (!/^[a-z0-9-]+$/.test(id) || RESERVED.includes(id)) throw new Error("文件夹名只能用小写字母、数字和短横线，也不能和平台的路径重名");
    if (!meta.name) throw new Error("缺 name");
    if (!Array.isArray(meta.players) || !meta.players.every(Number.isInteger) || meta.players.length !== 2) throw new Error("players 要写成 [最少人数, 最多人数]");
    const art = await readdir(join(dir, "store")).catch(() => []);
    return { id, dir, meta, print: await printOf(dir), shots: art.filter((f) => f.startsWith("shot-")).sort() };
  } catch (e) {
    console.error(`${id} 没能上架：${e.message}`);
    return null;
  }
}

export class Hub {
  /** suffix(id) 是这个游戏的局域网地址里 IP 后面的部分，游戏要用它生成邀请二维码 */
  constructor({ root, data, suffix = (id) => `/${id}` }) {
    const load = (name) => {
      try { return JSON.parse(readFileSync(join(data, name), "utf8")); } catch (e) {
        if (e.code !== "ENOENT") console.error(`${name} 读不了，先不用它：${e.message}`);
        return {};
      }
    };
    // plays 是打开次数；env 是只给这台电脑用的环境变量，按游戏分
    Object.assign(this, { root, data, suffix, games: new Map(), seen: new Map(), plays: load("plays.json"), env: load("env.json"), turn: Promise.resolve() });
  }

  /** 新上架的排前面 */
  get list() {
    return [...this.games.values()].sort((a, b) => b.meta.added.localeCompare(a.meta.added) || a.id.localeCompare(b.id));
  }

  /** 重新扫描文件夹：新游戏上架，删掉的下架，文件变了的重启，没变的不动 */
  reload() {
    return (this.turn = this.turn.then(() => this.scan()).catch((e) => console.error("扫描游戏时出错：", e)));
  }

  async scan() {
    const names = (await readdir(this.root, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
    const found = (await Promise.all(names.map((id) => read(this.root, id)))).filter(Boolean);
    for (const g of this.games.values()) {
      if (found.some((f) => f.id === g.id)) continue;
      this.games.delete(g.id);
      this.stop(g);
      console.log(`${g.id} 已下架`);
    }
    for (const f of found) {
      const g = this.games.get(f.id) ?? { online: 0, up: false, child: null, timer: 0, wait: 500 };
      if (g.print === f.print) continue;
      const fresh = !g.print;
      Object.assign(g, f, { wait: 500 });
      this.games.set(g.id, g);
      this.stop(g);
      this.launch(g);
      console.log(`${g.id} ${fresh ? "已上架" : "已换成新版"}`);
    }
  }

  async launch(g) {
    const print = g.print, port = await freePort();
    if (this.games.get(g.id) !== g || g.child || g.print !== print) return; // 等端口的时候已经下架，或者又换了一版
    const at = Date.now();
    const child = spawn(process.execPath, [g.meta.start], {
      cwd: g.dir, stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, ...this.env[g.id], PORT: String(port), HOST: "127.0.0.1", LAN_SUFFIX: this.suffix(g.id) },
    });
    Object.assign(g, { child, port });
    const ended = (why) => {
      if (g.child !== child) return; // 是我们自己停掉的
      Object.assign(g, { child: null, up: false, wait: Date.now() - at > 60_000 ? 1000 : Math.min(g.wait * 2, 30_000) });
      console.error(`${g.id} 停了（${why}），${g.wait / 1000} 秒后重新启动`);
      g.timer = setTimeout(() => this.launch(g), g.wait);
    };
    child.on("error", (e) => ended(e.message));
    child.on("exit", (code, signal) => ended(signal ?? `代码 ${code}`));
    while (g.child === child && !(await reachable(port))) await sleep(100);
    if (g.child === child) g.up = true;
  }

  stop(g) {
    clearTimeout(g.timer);
    const { child } = g;
    Object.assign(g, { child: null, up: false });
    child?.kill();
  }

  /** 有人打开了游戏。同一台设备半小时内只算一次 */
  visit(g, device) {
    const key = `${g.id} ${device}`, now = Date.now(), last = this.seen.get(key) ?? 0;
    this.seen.set(key, now);
    if (now - last < AGAIN) return;
    this.plays[g.id] = (this.plays[g.id] ?? 0) + 1;
    mkdirSync(this.data, { recursive: true });
    writeFileSync(join(this.data, "plays.json"), JSON.stringify(this.plays));
  }

  close() {
    for (const g of this.games.values()) this.stop(g);
    this.games.clear();
  }
}
