// 一张桌子：谁坐在哪、开局前的设置、AI 什么时候走棋。
import { randomInt, randomUUID } from "node:crypto";
import { BOT_NAMES, decide } from "./bot.js";
import { Game, shuffle } from "./game.js";

export const MIN_SEATS = 2;
export const MAX_SEATS = 6; // 原版基础盒是 5 色，第 6 色来自扩展
const LOBBY_GRACE = 60_000; // 开局前掉线这么久就让出座位
const HOST_ONLY = "只有房主可以操作";

export class Table {
  constructor({ random = () => randomInt(2 ** 32) / 2 ** 32, now = Date.now } = {}) {
    this.random = random;
    this.now = now;
    this.seats = [];
    this.ids = 0;
    this.game = null;
    this.round = now(); // 每开一局加一，客户端用来发现换局了。从启动时间算起，服务重启后也不会和旧的重复
  }

  // ---------- 座位 ----------

  /** 房主是最早入座、现在在线的真人，所以房主掉线时自动换人 */
  get host() { return this.seats.find((s) => s.online && !s.bot); }
  seat(id) { return this.seats.find((s) => s.id === id); }
  byToken(token) { return this.seats.find((s) => s.token && s.token === token); }

  cleanName(raw) {
    const base = [...String(raw ?? "").replace(/\s+/g, " ").trim()].slice(0, 10).join("") || "无名";
    let name = base;
    for (let i = 2; this.seats.some((s) => s.name === name); i++) name = `${base}${i}`;
    return name;
  }

  sit(name, bot) {
    const color = [...Array(MAX_SEATS).keys()].find((c) => !this.seats.some((s) => s.color === c));
    const seat = {
      id: `s${++this.ids}`, token: bot ? null : randomUUID(), name: this.cleanName(name), color,
      bot, auto: false, online: !bot, leftAt: 0,
    };
    this.seats.push(seat);
    return seat;
  }

  /** 新来的人入座。坐不下时返回原因 */
  join(name) {
    if (this.game) return "这一局已经开始";
    if (this.seats.length >= MAX_SEATS) return `最多 ${MAX_SEATS} 人，已经坐满了`;
    return this.sit(name, false);
  }

  /** 开局后接手一个 AI 或掉线玩家的座位 */
  claim(id, name) {
    const seat = this.seat(id);
    if (!seat || !this.game || (seat.online && !seat.bot)) return "这个座位有人";
    if (seat.bot) {
      seat.name = this.cleanName(name);
      seat.bot = false;
    }
    seat.token = randomUUID();
    return seat;
  }

  setOnline(seat, online) {
    seat.online = online;
    if (online) seat.auto = false;
    else seat.leftAt = this.now();
  }

  /** 开局前掉线太久的人让出座位。有变化时返回 true */
  sweep() {
    if (this.game) return false;
    const before = this.seats.length;
    this.seats = this.seats.filter((s) => s.bot || s.online || this.now() - s.leftAt < LOBBY_GRACE);
    return this.seats.length !== before;
  }

  // ---------- 操作 ----------

  /** 执行一个操作，不允许时返回原因 */
  act(seat, m) {
    if (m.a === "auto") {
      const target = this.seat(m.id);
      if (!this.game || !target || target.bot || target.online) return "对方在线，不用代打";
      target.auto = true;
      return;
    }
    if (this.game && m.a === "play") return this.game.play(seat.id, m);
    if (this.game && m.a !== "again") return "现在不能这样做";
    const f = Object.hasOwn(LOBBY, m.a) && LOBBY[m.a];
    return f ? f.call(this, seat, m) : "现在不能这样做";
  }

  /** 轮到 AI 或代打的座位时，返回它的下一步；在等真人，或者真人都走了，返回 null */
  botMove() {
    const g = this.game;
    if (!g || g.phase === "over" || !this.host) return null;
    const seat = this.seat(g.player.id);
    return seat.bot || seat.auto ? { id: seat.id, move: decide(g, this.random) } : null;
  }

  view(seat) {
    return {
      t: "state",
      me: seat?.id ?? null,
      host: this.host?.id ?? null,
      seats: this.seats.map(({ id, name, color, bot, auto, online }) => ({ id, name, color, bot, auto, online })),
      round: this.round,
      game: this.game?.view() ?? null,
    };
  }
}

const LOBBY = {
  color(seat, { color }) {
    if (!Number.isInteger(color) || color < 0 || color >= MAX_SEATS) return "没有这个颜色";
    if (this.seats.some((s) => s !== seat && s.color === color)) return "这个颜色有人选了";
    seat.color = color;
  },

  leave(seat) { this.seats = this.seats.filter((s) => s !== seat); },

  addBot(seat) {
    if (seat !== this.host) return HOST_ONLY;
    if (this.seats.length >= MAX_SEATS) return `最多 ${MAX_SEATS} 人`;
    this.sit(BOT_NAMES.find((n) => !this.seats.some((s) => s.name === n)), true);
  },

  kick(seat, { id }) {
    if (seat !== this.host || id === seat.id) return HOST_ONLY;
    this.seats = this.seats.filter((s) => s.id !== id);
  },

  start(seat) {
    if (seat !== this.host) return HOST_ONLY;
    if (this.seats.length < MIN_SEATS) return `至少要 ${MIN_SEATS} 人，可以先加 AI`;
    const ids = shuffle(this.seats.map((s) => s.id), this.random);
    this.game = new Game({ ids, random: this.random });
    this.round++;
  },

  /** 回到大厅，座位不变。没打完时只有房主能提前结束 */
  again(seat) {
    if (this.game?.phase !== "over" && seat !== this.host) return HOST_ONLY;
    this.game = null;
  },
};
