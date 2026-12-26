import { randomUUID } from "node:crypto";
import { BOARDS, CAUSE, CLUES, MEANS, PLACES } from "./content.js";

// 人数都不含主持人
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 11;
export const EXTRAS_FROM = 5; // 几名玩家起可以有帮凶和目击者
export const HAND = 4; // 每人手段牌、线索牌各几张
export const ROUNDS = 3;
export const HOST_GRACE = 20_000; // 主持人掉线多久后，玩家可以自行结束本局
const SEAT_GRACE = 60_000; // 不在对局里的人掉线多久后移出
const EMPTY_GRACE = 5 * 60_000; // 对局里的人全部掉线多久后，自动结束这一局
const SCENES = 4; // 开局的随机提示板数量
export const AI = "ai"; // AI 主持人在 people 里的 id
export const PLACE = 1; // boards 的顺序：0 死因，1 案发地点，2 起是随机提示板

const NOT_NOW = "现在不能这样操作";
const ACTIONS = new Set([
  "takeHost", "dropHost", "watch", "set", "kick", "leave", "start",
  "choose", "mark", "talk", "nextSpeaker", "endTalk", "nextRound",
  "accuse", "hunt", "skipHunt", "toLobby", "aiHost", "aiRetry",
]);

const isEvil = (role) => role === "murderer" || role === "accomplice";
const inRange = (list, i) => Number.isInteger(i) && i >= 0 && i < list.length;

/** 截到 16 个字母或 8 个汉字的宽度 */
function clip(text) {
  let width = 0;
  return [...text].filter((c) => (width += c <= "\u00ff" ? 1 : 2) <= 16).join("");
}

export class Game {
  constructor({ rng = Math.random, now = Date.now } = {}) {
    this.rng = rng;
    this.now = now;
    this.people = new Map(); // id -> 在场的人，含主持人和旁观者
    this.hostId = null;
    this.settings = { accomplice: true, witness: true, seconds: 30 };
    this.piles = {};
    this.aiReady = false; // 这台电脑上有没有能当主持人的命令行工具
    this.reset();
  }

  reset() {
    this.phase = "lobby"; // lobby 大厅 → crime 选牌 → investigate 调查 → hunt 找目击者 → over 结束
    this.round = 0;
    this.players = []; // 本局玩家，按座位顺序
    this.solution = null; // { murderer, means, clue }
    this.solvedBy = null;
    this.boards = [];
    this.upcoming = []; // 后两轮要加的提示板
    this.marks = 0;
    this.speech = null; // { order, i, endsAt }
    this.spoken = false;
    this.log = []; // 每次指认
    this.huntedId = null; // 凶手指出的“目击者”
    this.result = null; // { winner, reason }
    this.aiStuck = false; // AI 主持人没给出能用的提示，等玩家按重试
    this.whys = []; // AI 主持人放每个标记的理由，公布真相后才给大家看
    this.done = new Set(); // AI 主持的最后一轮里，决定不再指认的人
  }

  // ---------- 进出 ----------

  join(name, as) {
    const p = {
      id: randomUUID().slice(0, 8), token: randomUUID(), name: this.uniqueName(name),
      online: true, offlineAt: 0, watch: as === "watch",
    };
    this.people.set(p.id, p);
    if (as === "host") this.takeHost(p);
    return p;
  }

  uniqueName(raw) {
    const base = clip((typeof raw === "string" ? raw : "").replace(/[\p{C}\s]+/gu, " ").trim()).trim() || "无名氏";
    const taken = new Set([...this.people.values()].map((p) => p.name));
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    return name;
  }

  byToken(token) {
    return [...this.people.values()].find((p) => p.token === token);
  }

  setOnline(p, online) {
    p.online = online;
    if (!online) p.offlineAt = this.now();
  }

  remove(p) {
    this.people.delete(p.id);
    if (p.id === this.hostId) this.hostId = null;
  }

  /** 定时清理：局内的人都走了就结束这一局，不在局内又掉线太久的人移出。有变化时返回 true。 */
  sweep() {
    const away = (p, ms) => !p.online && this.now() - p.offlineAt >= ms;
    const people = [...this.people.values()].filter((p) => p.id !== AI);
    const deserted = this.phase !== "lobby" && people.filter((p) => this.inGame(p)).every((p) => away(p, EMPTY_GRACE));
    if (deserted) this.reset();
    const gone = people.filter((p) => !this.inGame(p) && away(p, SEAT_GRACE));
    gone.forEach((p) => this.remove(p));
    return deserted || gone.length > 0;
  }

  inGame(p) {
    return this.phase !== "lobby" && (p.id === this.hostId || Boolean(this.seat(p.id)));
  }

  seat(id) {
    return this.players.find((s) => s.id === id);
  }

  // ---------- 请求入口 ----------

  /** 执行一个请求。不合法时返回给这个人看的原因，合法时返回 undefined。 */
  act(p, m) {
    return ACTIONS.has(m.t) ? this[m.t](p, m) : "不认识的操作";
  }

  /** 不是主持人，或阶段不对时，返回原因 */
  hostOnly(p, phase) {
    if (p.id !== this.hostId) return "只有主持人能操作";
    if (this.phase !== phase) return NOT_NOW;
  }

  get aiHosting() {
    return this.hostId === AI;
  }

  /** 推进流程的操作：主持人能做；AI 不按按钮，所以 AI 主持时在场的玩家都能做 */
  steer(p, phase) {
    const shared = this.aiHosting && (this.phase === "lobby" ? !p.watch : Boolean(this.seat(p.id)));
    if (p.id !== this.hostId && !shared) return "只有主持人能操作";
    if (this.phase !== phase) return NOT_NOW;
  }

  // ---------- 大厅 ----------

  takeHost(p) {
    if (this.phase !== "lobby") return NOT_NOW;
    const host = this.people.get(this.hostId);
    if (host?.online && host !== p && !this.aiHosting) return `${host.name}已经是主持人了`;
    this.people.delete(AI);
    this.hostId = p.id;
    p.watch = false;
  }

  /** 让 AI 主持。有真人主持人在线时，要由主持人自己交出来。 */
  aiHost(p) {
    if (this.phase !== "lobby") return NOT_NOW;
    if (!this.aiReady) return "启动游戏的电脑上没有找到 Claude Code 或 Codex";
    const host = this.people.get(this.hostId);
    if (host?.online && host !== p) return `${host.name}已经是主持人了`;
    this.people.set(AI, { id: AI, token: randomUUID(), name: "AI", online: true, offlineAt: 0, watch: false });
    this.hostId = AI;
  }

  /** AI 主持人没响应时，让它再想一次 */
  aiRetry(p) {
    const no = this.steer(p, "investigate");
    if (no) return no;
    if (!this.aiStuck) return NOT_NOW;
    this.aiStuck = false;
  }

  dropHost(p) {
    const no = this.hostOnly(p, "lobby");
    if (no) return no;
    this.hostId = null;
  }

  watch(p, { on }) {
    if (this.phase !== "lobby" || p.id === this.hostId) return NOT_NOW;
    p.watch = Boolean(on);
  }

  set(p, { accomplice, witness, seconds }) {
    const no = this.steer(p, "lobby");
    if (no) return no;
    const s = this.settings;
    if (typeof accomplice === "boolean") s.accomplice = accomplice;
    if (typeof witness === "boolean") s.witness = witness;
    if ([30, 60, 90].includes(seconds)) s.seconds = seconds;
  }

  kick(p, { id }) {
    const no = this.hostOnly(p, "lobby");
    if (no) return no;
    const target = this.people.get(id);
    if (!target || target === p) return "找不到这个人";
    this.remove(target);
  }

  leave(p) {
    if (this.inGame(p)) return NOT_NOW;
    this.remove(p);
  }

  candidates() {
    return [...this.people.values()].filter((p) => p.online && !p.watch && p.id !== this.hostId);
  }

  /** n 名玩家时的身份组成 */
  roles(n) {
    const roles = ["murderer"];
    if (n >= EXTRAS_FROM && this.settings.accomplice) {
      roles.push("accomplice");
      if (this.settings.witness) roles.push("witness");
    }
    while (roles.length < n) roles.push("investigator");
    return roles;
  }

  start(p) {
    const no = this.steer(p, "lobby");
    if (no) return no;
    const people = this.candidates();
    if (people.length < MIN_PLAYERS) return `除主持人外至少要 ${MIN_PLAYERS} 人`;
    if (people.length > MAX_PLAYERS) return `除主持人外最多 ${MAX_PLAYERS} 人，请让多出来的人改成旁观`;

    this.reset();
    const n = people.length;
    const roles = this.shuffle(this.roles(n));
    const means = this.draw("means", MEANS, n * HAND);
    const clues = this.draw("clues", CLUES, n * HAND);
    this.players = people.map((x, i) => ({
      id: x.id, role: roles[i],
      means: means.slice(i * HAND, (i + 1) * HAND),
      clues: clues.slice(i * HAND, (i + 1) * HAND),
      ready: false, // 选好牌了没有
      badge: true, // 还有没有指认机会
    }));
    this.phase = "crime";
  }

  shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** 从牌堆抽 n 张。用过的不放回，不够时整副重洗，所以连玩几局不会重复。 */
  draw(key, source, n) {
    let pile = this.piles[key] ?? [];
    if (pile.length < n) pile = this.shuffle(source);
    this.piles[key] = pile.slice(n);
    return pile.slice(0, n);
  }

  // ---------- 选牌 ----------

  /**
   * 每个人都要选，旁边的人就看不出谁是凶手；只有凶手选的算数。都选好了才开始第 1 轮。
   * 这时所有人的牌都亮着，提示板还没抽。
   */
  choose(p, { means, clue }) {
    const seat = this.seat(p.id);
    if (this.phase !== "crime" || !seat || seat.ready) return NOT_NOW;
    if (!seat.means.includes(means) || !seat.clues.includes(clue)) return "只能从自己的牌里选";
    seat.ready = true;
    if (seat.role === "murderer") this.solution = { murderer: p.id, means, clue };
    if (this.players.every((s) => s.ready)) this.openCase();
  }

  openCase() {
    const scenes = this.draw("boards", BOARDS, SCENES + ROUNDS - 1);
    this.upcoming = scenes.slice(SCENES);
    this.boards = [CAUSE, { title: "案发地点", options: [] }, ...scenes.slice(0, SCENES)]
      .map((b) => ({ ...b, pick: null, no: null }));
    this.phase = "investigate";
    this.round = 1;
  }

  // ---------- 调查 ----------

  /** 主持人还有标记没放完 */
  get placing() {
    return this.boards.some((b) => b.pick === null);
  }

  /** 在一块提示板上放标记。放下后不能改。案发地点要同时说明选用哪一块。 */
  mark(p, { board, option, place }) {
    const no = this.hostOnly(p, "investigate");
    if (no) return no;
    if (!inRange(this.boards, board)) return NOT_NOW;
    const b = this.boards[board];
    if (b.pick !== null) return "这块提示板已经放过标记了";
    if (board === PLACE && !inRange(PLACES, place)) return NOT_NOW;
    const { options } = board === PLACE ? PLACES[place] : b;
    if (!inRange(options, option)) return NOT_NOW;
    Object.assign(b, { options, pick: option, no: ++this.marks });
  }

  talk(p) {
    const no = this.steer(p, "investigate");
    if (no) return no;
    if (this.placing || this.speech || this.spoken) return NOT_NOW;
    const ids = this.players.map((s) => s.id);
    const first = (this.round - 1) % ids.length; // 每轮换一个人先说
    this.speech = { order: [...ids.slice(first), ...ids.slice(0, first)], i: 0, endsAt: 0 };
    this.startClock();
  }

  startClock() {
    this.speech.endsAt = this.now() + this.settings.seconds * 1000;
  }

  /** i 是主持人点按钮时正在发言的序号，用来挡掉连点 */
  nextSpeaker(p, { i }) {
    const no = this.steer(p, "investigate");
    if (no) return no;
    if (!this.speech || i !== this.speech.i) return NOT_NOW;
    if (++this.speech.i < this.speech.order.length) return this.startClock();
    this.speech = null;
    this.spoken = true;
  }

  /** 跳过或提前结束轮流发言 */
  endTalk(p) {
    const no = this.steer(p, "investigate");
    if (no) return no;
    if (this.placing || this.spoken) return NOT_NOW;
    this.speech = null;
    this.spoken = true;
  }

  nextRound(p) {
    const no = this.steer(p, "investigate");
    if (no) return no;
    if (!this.spoken) return NOT_NOW;
    if (this.round === ROUNDS) {
      if (this.aiHosting && !this.agreed(p)) return;
      return this.finish("evil", "rounds");
    }
    this.round++;
    this.spoken = false;
    this.boards.push({ ...this.upcoming.shift(), pick: null, no: null }); // 旧的都留着，只多一块新的
  }

  /** AI 主持时没有中立的人来收尾：还能指认、又在线的人都同意了才公布，免得凶手抢先结束 */
  agreed(p) {
    this.done.add(p.id);
    return !this.players.some((s) => s.badge && !this.done.has(s.id) && this.people.get(s.id)?.online);
  }

  /** 调查期间任何人随时可以指认，每局一次；凶手和帮凶也可以，用来迷惑别人 */
  accuse(p, { target, means, clue }) {
    const seat = this.seat(p.id);
    if (this.phase !== "investigate" || !seat) return NOT_NOW;
    if (!seat.badge) return "你的指认机会已经用掉了";
    const suspect = this.seat(target);
    if (!suspect || suspect === seat) return "请选择另一名玩家";
    if (!suspect.means.includes(means) || !suspect.clues.includes(clue)) return "请从这名玩家的牌里各选一张";

    const s = this.solution;
    const ok = target === s.murderer && means === s.means && clue === s.clue;
    seat.badge = false;
    this.log.push({ k: "accuse", by: p.id, target, means, clue, ok }); // 没刷新的旧页面靠 k 认出这是指认
    if (ok) {
      this.solvedBy = p.id;
      this.speech = null;
      if (this.players.some((x) => x.role === "witness")) this.phase = "hunt";
      else this.finish("good", "solved");
    } else if (this.players.every((x) => !x.badge || isEvil(x.role))) {
      this.finish("evil", "spent");
    }
  }

  // ---------- 凶手落网后找目击者 ----------

  hunt(p, { target }) {
    if (this.phase !== "hunt" || p.id !== this.solution.murderer) return NOT_NOW;
    const suspect = this.seat(target);
    if (!suspect || isEvil(suspect.role)) return "请选择另一名玩家";
    this.huntedId = target;
    if (suspect.role === "witness") this.finish("evil", "hunted");
    else this.finish("good", "missed");
  }

  /** 凶手放弃，或掉线回不来时，由主持人结束。AI 主持时凶手自己放弃；凶手掉线了，其他玩家才能结束。 */
  skipHunt(p) {
    const no = this.steer(p, "hunt");
    if (no) return no;
    const killer = this.solution.murderer;
    if (this.aiHosting && p.id !== killer && this.people.get(killer)?.online) return "等凶手自己决定";
    this.finish("good", "skipped");
  }

  finish(winner, reason) {
    this.phase = "over";
    this.speech = null;
    this.result = { winner, reason };
  }

  /** 结束本局回到大厅。主持人随时可以，AI 主持时玩家也可以；主持人掉线太久时，玩家也可以，主持人的位置随之空出。 */
  toLobby(p) {
    if (this.phase === "lobby") return NOT_NOW;
    if (p.id !== this.hostId && !(this.aiHosting && this.seat(p.id))) {
      const away = this.hostAway();
      if (!this.seat(p.id) || away === null || away < HOST_GRACE) return "只有主持人能操作";
      this.hostId = null;
    }
    this.reset();
  }

  /** 主持人已掉线多少毫秒，在线或没有主持人时为 null */
  hostAway() {
    const host = this.people.get(this.hostId);
    return host && !host.online ? this.now() - host.offlineAt : null;
  }

  // ---------- 各人能看到的内容 ----------

  /** 所有人都能看到的部分。身份和答案只在公开后才出现在这里。 */
  publicView() {
    const info = (id) => this.people.get(id) ?? { name: "", online: false };
    const lobby = this.phase === "lobby";
    const caught = this.phase === "hunt" || this.phase === "over";
    return {
      t: "state",
      phase: this.phase, round: this.round, rounds: ROUNDS,
      hostId: this.hostId, hostAway: this.hostAway(), hostGrace: HOST_GRACE,
      people: [...this.people.values()].map(({ id, name, online, watch }) => ({ id, name, online, watch })),
      ai: this.aiHosting ? { stuck: this.aiStuck, done: [...this.done] } : null, aiReady: this.aiReady,
      settings: this.settings,
      limits: { min: MIN_PLAYERS, max: MAX_PLAYERS, extras: EXTRAS_FROM },
      roster: this.roles(lobby ? this.candidates().length : this.players.length),
      players: this.players.map(({ id, means, clues, badge }) =>
        ({ id, name: info(id).name, online: info(id).online, means, clues, badge })),
      boards: this.boards, placing: this.placing, marks: this.marks,
      speech: this.speech && { order: this.speech.order, i: this.speech.i, left: this.speech.endsAt - this.now() },
      spoken: this.spoken,
      log: this.log,
      truth: caught ? { ...this.solution, by: this.solvedBy } : null,
      result: this.result && {
        ...this.result,
        hunted: this.huntedId,
        whys: this.whys,
        roles: Object.fromEntries(this.players.map((s) => [s.id, s.role])),
      },
    };
  }

  /** 只有本人能看到的部分。谁选好了牌也放在这里，只有本人和主持人知道：凶手往往选得慢，公开了会露馅。 */
  secretView(p) {
    if (this.phase === "lobby") return null;
    const holder = (role) => this.players.find((s) => s.role === role)?.id ?? null;
    const [murderer, accomplice, witness] = ["murderer", "accomplice", "witness"].map(holder);
    if (p.id === this.hostId) {
      const choosePlace = this.phase === "investigate" && this.boards[PLACE].pick === null;
      const waiting = this.players.filter((s) => !s.ready).map((s) => s.id);
      return { role: "host", murderer, accomplice, witness, solution: this.solution, waiting, places: choosePlace ? PLACES : null };
    }
    const seat = this.seat(p.id);
    if (!seat) return null;
    const { role, ready } = seat;
    if (role === "murderer") return { role, ready, accomplice, solution: this.solution };
    if (role === "accomplice") return { role, ready, murderer, solution: this.solution };
    // 按座位顺序给出两个人，不透露谁是凶手
    if (role === "witness") return { role, ready, suspects: this.players.filter((s) => isEvil(s.role)).map((s) => s.id) };
    return { role, ready };
  }

  view(p, shared = this.publicView()) {
    return { ...shared, me: { id: p.id, name: p.name, watch: p.watch }, secret: this.secretView(p) };
  }
}
