// 一局游戏的规则。所有判定都在这里，浏览器只负责显示和提交意图。
import { isLand, shuffle, topology } from "../shared/board.js";
import { HAND_LIMIT, LONG_MIN, RES, STOCK, TITLE_POINTS, WATCH_MIN, covers, none, rulesOf, total } from "../shared/rules.js";

const NOT_NOW = "现在不能这样做";
const LOG_SIZE = 80;

/** 把浏览器传来的资源清单变成可信的数量；格式不对时返回 null */
function bagOf(input) {
  if (!input || typeof input !== "object") return null;
  const bag = none();
  for (const r of RES) {
    const n = input[r] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > 99) return null;
    bag[r] = n;
  }
  return bag;
}

export class Game {
  /** ids 是行动顺序。dice 和 random 可以替换，方便测试 */
  constructor({ map, ids, target = 10, random = Math.random, dice }) {
    const big = ids.length > 4 ? 1 : 0; // 5 到 6 人局的卡牌和资源更多
    this.map = map;
    this.rules = rulesOf(map);
    this.topo = topology(map.tiles);
    this.target = target;
    this.random = random;
    this.dice = dice ?? (() => [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)]);
    this.players = ids.map((id) => ({ id, res: none(), cards: [], flies: 0, horns: 0 }));
    this.huts = new Map(); // 顶点 -> { p, big }
    this.bridges = new Map(); // 边 -> 玩家
    this.whale = map.tiles.findIndex((t) => t.kind === "reef");
    this.deck = shuffle(Object.entries(this.rules.cards).flatMap(([kind, c]) => Array(c.count[big]).fill(kind)), random);
    this.supply = this.rules.supply[big];
    this.longest = null; // 最长道路（长桥）归谁
    this.watch = null; // 最大军队（守望）归谁
    this.offer = null;
    this.owed = new Map(); // 掷出 7 之后，谁还要丢几张
    this.rolled = null;
    this.events = [];
    this.winner = null;

    const seats = [...ids.keys()];
    this.opening = [...seats, ...seats.reverse()]; // 开局先正序、再倒序各放一轮
    this.phase = "setup";
    this.at = this.opening[0];
    this.step = "hut";
    this.count = 0; // 第几个回合
    this.played = false; // 本回合是否打过发展卡（灯语卡）
    this.offers = 0; // 本回合提过几次交易
    this.log("start", { order: ids });
  }

  get current() { return this.players[this.at]; }
  player(id) { return this.players.find((p) => p.id === id); }
  log(k, data) {
    this.events.push({ n: (this.events.at(-1)?.n ?? 0) + 1, k, ...data });
    if (this.events.length > LOG_SIZE) this.events.shift();
  }

  // ---------- 查询 ----------

  owns(p, v) { return this.huts.get(v)?.p === p.id; }
  /** 这个顶点能不能立灯屋：挨着陆地，自己和相邻顶点都空着 */
  open(v) {
    const spot = this.topo.verts[v];
    return Boolean(spot) && !this.huts.has(v) && !spot.next.some((n) => this.huts.has(n))
      && spot.tiles.some((i) => isLand(this.map.tiles[i]));
  }
  /** p 的栈桥网能不能从顶点 v 继续往外搭 */
  reaches(p, v) {
    const hut = this.huts.get(v);
    if (hut) return hut.p === p.id;
    return this.topo.verts[v].edges.some((e) => this.bridges.get(e) === p.id);
  }
  canBridge(p, e) {
    const edge = this.topo.edges[e];
    if (!edge || this.bridges.has(e)) return false;
    if (this.phase === "setup") return edge.a === this.last || edge.b === this.last;
    return this.reaches(p, edge.a) || this.reaches(p, edge.b);
  }
  canHut(p, v) {
    return this.open(v) && (this.phase === "setup"
      || this.topo.verts[v].edges.some((e) => this.bridges.get(e) === p.id));
  }
  canTower(p, v) { return this.owns(p, v) && !this.huts.get(v).big; }
  /** 雾屿版里，三座灯围住的地块雾鲸进不去 */
  lit(i) { return this.rules.lit > 0 && this.topo.tiles[i].verts.filter((v) => this.huts.has(v)).length >= this.rules.lit; }
  canWhale(i) {
    const t = Number.isInteger(i) && this.map.tiles[i];
    return Boolean(t) && isLand(t) && i !== this.whale && !this.lit(i);
  }

  left(p) {
    const mine = [...this.huts.values()].filter((h) => h.p === p.id);
    const big = mine.filter((h) => h.big).length;
    return {
      bridge: STOCK.bridge - [...this.bridges.values()].filter((id) => id === p.id).length,
      hut: STOCK.hut - (mine.length - big),
      tower: STOCK.tower - big,
    };
  }
  /** 剩余棋子和位置都允许时能放哪里；不考虑资源够不够 */
  spots(p, what) {
    if (this.left(p)[what] <= 0) return [];
    if (what === "bridge") return [...this.topo.edges.keys()].filter((e) => this.canBridge(p, e));
    const ok = what === "hut" ? this.canHut : this.canTower;
    return [...this.topo.verts.keys()].filter((v) => ok.call(this, p, v));
  }

  /** 银行里还剩几份 */
  inBank(res) { return this.supply - this.players.reduce((n, p) => n + p.res[res], 0); }
  /** 银行拿不出 bag 时，返回原因 */
  shortOf(bag) {
    const r = RES.find((x) => bag[x] > this.inBank(x));
    return r && `${this.rules.bank}只剩 ${this.inBank(r)} 份${this.rules.res[r]}`;
  }
  /** 和银行换 1 份资源要付几份 */
  rate(p, res) {
    let rate = 4;
    for (const { edge, kind } of this.map.ships) {
      const { a, b } = this.topo.edges[edge];
      if (!this.owns(p, a) && !this.owns(p, b)) continue;
      if (kind === res) return 2;
      if (kind === "any") rate = 3;
    }
    return rate;
  }

  /** 最长的一条连续栈桥有几座。别人的灯会把桥断开 */
  span(p) {
    const mine = [...this.bridges].filter(([, id]) => id === p.id).map(([e]) => e);
    const used = new Set();
    const walk = (v) => {
      const hut = this.huts.get(v);
      if (used.size && hut && hut.p !== p.id) return 0;
      let best = 0;
      for (const e of this.topo.verts[v].edges) {
        if (used.has(e) || this.bridges.get(e) !== p.id) continue;
        used.add(e);
        const { a, b } = this.topo.edges[e];
        best = Math.max(best, 1 + walk(a === v ? b : a));
        used.delete(e);
      }
      return best;
    };
    const ends = new Set(mine.flatMap((e) => [this.topo.edges[e].a, this.topo.edges[e].b]));
    return Math.max(0, ...[...ends].map(walk));
  }

  /** 得分。shown 为 true 时只算大家都看得到的，不含胜利点卡 */
  points(p, shown = false) {
    let n = 0;
    for (const h of this.huts.values()) if (h.p === p.id) n += h.big ? 2 : 1;
    if (this.longest === p.id) n += TITLE_POINTS;
    if (this.watch === p.id) n += TITLE_POINTS;
    return shown ? n : n + p.cards.filter((c) => c.kind === "relic").length;
  }

  /** 现在在等谁 */
  waiting() {
    if (this.phase === "over") return [];
    return this.step === "discard" ? [...this.owed.keys()] : [this.current.id];
  }

  /** 雾鲸停下后，可以从谁手里拿 */
  victims(p) {
    const ids = new Set(this.topo.tiles[this.whale].verts.map((v) => this.huts.get(v)?.p));
    return this.players.filter((q) => q !== p && ids.has(q.id) && total(q.res) > 0).map((q) => q.id);
  }

  // ---------- 操作 ----------

  /** 执行一个操作。不合规则时什么都不改，返回给玩家看的原因 */
  act(id, m) {
    const p = this.player(id), f = Object.hasOwn(ACTIONS, m.a) && ACTIONS[m.a];
    if (!p || !f) return NOT_NOW;
    if (this.phase === "over") return "这一局已经结束";
    if (!["discard", "reply"].includes(m.a) && p !== this.current) return "还没轮到你";
    const error = f.call(this, p, m);
    if (error) return error;
    this.tidyOffer();
    if (this.phase === "play" && this.points(this.current) >= this.target) this.finish();
  }

  on(...steps) { return steps.includes(this.step); }
  pay(p, cost) { for (const r of RES) p.res[r] -= cost[r] ?? 0; }
  gain(p, bag) { for (const r of RES) p.res[r] += bag[r] ?? 0; }

  /** 手里的资源变了，挂着的交易可能已经付不起 */
  tidyOffer() {
    const o = this.offer;
    if (!o) return;
    if (!covers(this.player(o.p).res, o.give)) { this.offer = null; return; }
    for (const [id, r] of Object.entries(o.replies))
      if (r && !covers(this.player(id).res, r.want)) o.replies[id] = null;
  }

  settleLongest() {
    const spans = this.players.map((p) => this.span(p)), best = Math.max(...spans);
    const held = this.players.findIndex((p) => p.id === this.longest);
    if (held >= 0 && spans[held] === best && best >= LONG_MIN) return;
    const top = this.players.filter((_, i) => spans[i] === best);
    const next = best >= LONG_MIN && top.length === 1 ? top[0].id : null;
    if (next === this.longest) return;
    this.log("title", { title: "longest", p: next, from: this.longest });
    this.longest = next;
  }

  settleWatch(p) {
    if (p.id === this.watch || p.horns < WATCH_MIN) return;
    if (this.watch && this.player(this.watch).horns >= p.horns) return;
    this.log("title", { title: "watch", p: p.id, from: this.watch });
    this.watch = p.id;
  }

  produce(sum) {
    let gains = [];
    this.map.tiles.forEach((t, i) => {
      if (t.n !== sum || i === this.whale) return;
      for (const v of this.topo.tiles[i].verts) {
        const h = this.huts.get(v);
        if (h) gains.push({ p: h.p, tile: i, res: t.kind, n: h.big ? 2 : 1 });
      }
    });
    // 银行不够分的资源，谁都拿不到；只有一个人该拿时，剩多少给多少
    const short = RES.filter((r) => gains.reduce((n, g) => n + (g.res === r ? g.n : 0), 0) > this.inBank(r));
    for (const r of short) {
      const due = gains.filter((g) => g.res === r);
      let rest = due.every((g) => g.p === due[0].p) ? this.inBank(r) : 0;
      for (const g of due) { g.n = Math.min(g.n, rest); rest -= g.n; }
    }
    gains = gains.filter((g) => g.n > 0);
    for (const g of gains) this.player(g.p).res[g.res] += g.n;
    const empty = this.rules.flies ? this.players.filter((p) => !gains.some((g) => g.p === p.id)) : [];
    for (const p of empty) p.flies++;
    this.log("gain", { gains, flies: empty.map((p) => p.id), fogged: this.map.tiles[this.whale].n === sum, short });
  }

  rob(p, from) {
    const q = this.player(from);
    let k = Math.floor(this.random() * total(q.res));
    const res = RES.find((r) => (k -= q.res[r]) < 0);
    q.res[res]--;
    p.res[res]++;
    this.log("steal", { p: p.id, from, secret: { res } });
  }

  advanceSetup(p, what, at) {
    if (what === "hut") {
      this.last = at;
      this.step = "bridge";
      if (this.opening.length > this.players.length) return;
      // 第二座灯屋旁边的地块各给 1 份起始资源
      const gains = this.topo.verts[at].tiles.filter((i) => RES.includes(this.map.tiles[i].kind))
        .map((i) => ({ p: p.id, tile: i, res: this.map.tiles[i].kind, n: 1 }));
      for (const g of gains) p.res[g.res]++;
      this.log("gain", { gains, flies: [], fogged: false, short: [] });
      return;
    }
    this.opening.shift();
    if (!this.opening.length) return this.nextTurn();
    this.at = this.opening[0];
    this.step = "hut";
  }

  nextTurn() {
    this.offer = null;
    this.played = false;
    this.offers = 0;
    this.rolled = null;
    this.count++;
    this.at = this.phase === "setup" ? 0 : (this.at + 1) % this.players.length;
    this.phase = "play";
    this.step = "roll";
    this.log("turn", { p: this.current.id });
  }

  finish() {
    this.phase = "over";
    this.offer = null;
    this.winner = this.current.id;
    this.log("over", { p: this.winner });
  }

  // ---------- 视图 ----------

  /** 发给浏览器的内容。id 为空表示旁观者；别人的手牌只给张数 */
  view(id) {
    const me = this.player(id);
    return {
      phase: this.phase, step: this.step, turn: this.current.id, count: this.count, target: this.target,
      rolled: this.rolled, whale: this.whale, deck: this.deck.length, free: this.step === "wind" ? this.free : 0,
      huts: [...this.huts].map(([v, h]) => [v, h.p, h.big]),
      bridges: [...this.bridges],
      lit: [...this.map.tiles.keys()].filter((i) => this.lit(i)),
      // 只告诉浏览器够不够换，不给准确数字，免得能倒推别人的手牌
      bank: this.supply < Infinity ? Object.fromEntries(RES.map((r) => [r, Math.min(9, this.inBank(r))])) : null,
      longest: this.longest, watch: this.watch,
      waiting: this.waiting(), owed: Object.fromEntries(this.owed),
      offer: this.offer, winner: this.winner,
      players: this.players.map((p) => ({
        id: p.id, hand: total(p.res), cards: p.cards.length, flies: p.flies, horns: p.horns,
        span: this.span(p), points: this.points(p, this.phase !== "over"), left: this.left(p),
        relics: this.phase === "over" ? p.cards.filter((c) => c.kind === "relic").length : undefined,
      })),
      log: this.events.map(({ secret, ...e }) => (secret && me && [e.p, e.from].includes(id) ? { ...e, ...secret } : e)),
      me: me && {
        id, res: me.res, points: this.points(me),
        cards: me.cards.map((c) => ({ kind: c.kind, fresh: c.at === this.count })),
        canPlay: me === this.current && !this.played && this.on("roll", "main"),
        rates: Object.fromEntries(RES.map((r) => [r, this.rate(me, r)])),
        spots: this.choices(me),
      },
    };
  }

  /** 当前这一步，me 可以点棋盘上的哪些地方 */
  choices(me) {
    if (me !== this.current || this.phase === "over") return {};
    if (this.step === "hut") return { hut: this.spots(me, "hut") };
    if (this.on("bridge", "wind")) return { bridge: this.spots(me, "bridge") };
    if (this.step === "whale") return { whale: [...this.map.tiles.keys()].filter((i) => this.canWhale(i)) };
    if (this.step === "steal") return { steal: this.victims(me) };
    if (this.step !== "main") return {};
    return Object.fromEntries(["bridge", "hut", "tower"].map((w) => [w, this.spots(me, w)]));
  }
}

const ACTIONS = {
  roll(p) {
    if (!this.on("roll")) return NOT_NOW;
    const [a, b] = this.dice();
    this.rolled = [a, b];
    this.log("roll", { p: p.id, dice: [a, b] });
    if (a + b !== 7) {
      this.produce(a + b);
      this.step = "main";
      return;
    }
    this.resume = "main";
    this.owed = new Map(this.players.filter((q) => total(q.res) > HAND_LIMIT).map((q) => [q.id, Math.floor(total(q.res) / 2)]));
    this.step = this.owed.size ? "discard" : "whale";
  },

  discard(p, { res }) {
    const bag = bagOf(res);
    if (!this.on("discard") || !this.owed.has(p.id)) return NOT_NOW;
    if (!bag || !covers(p.res, bag)) return "你没有这么多资源";
    if (total(bag) !== this.owed.get(p.id)) return `要正好丢掉 ${this.owed.get(p.id)} 份`;
    this.pay(p, bag);
    this.owed.delete(p.id);
    this.log("discard", { p: p.id, bag });
    if (!this.owed.size) this.step = "whale";
  },

  whale(p, { at }) {
    if (!this.on("whale")) return NOT_NOW;
    if (!this.canWhale(at)) {
      if (at === this.whale) return `${this.rules.whale}得换个地方`;
      return Number.isInteger(at) && this.topo.tiles[at] && this.lit(at) ? "这块地被三座灯照亮，雾鲸不敢靠近" : `${this.rules.whale}只能停在陆地上`;
    }
    this.whale = at;
    this.log("whale", { p: p.id, at });
    const victims = this.victims(p);
    this.step = victims.length > 1 ? "steal" : this.resume;
    if (victims.length === 1) this.rob(p, victims[0]);
  },

  steal(p, { from }) {
    if (!this.on("steal") || !this.victims(p).includes(from)) return NOT_NOW;
    this.step = this.resume;
    this.rob(p, from);
  },

  build(p, { what, at }) {
    if (!["bridge", "hut", "tower"].includes(what) || !Number.isInteger(at)) return NOT_NOW;
    const free = this.on("hut", "bridge", "wind");
    if (free ? what !== (this.step === "wind" ? "bridge" : this.step) : !this.on("main")) return NOT_NOW;
    if (this.left(p)[what] <= 0) return "这种棋子已经用完了";
    if (!{ bridge: this.canBridge, hut: this.canHut, tower: this.canTower }[what].call(this, p, at)) return "不能建在这里";
    if (!free && !covers(p.res, this.rules.cost[what])) return "资源不够";
    if (!free) this.pay(p, this.rules.cost[what]);

    if (what === "bridge") this.bridges.set(at, p.id);
    else this.huts.set(at, { p: p.id, big: what === "tower" });
    this.log(what, { p: p.id, at });
    if (what !== "tower") this.settleLongest();

    if (this.phase === "setup") this.advanceSetup(p, what, at);
    else if (this.step === "wind" && (--this.free === 0 || !this.spots(p, "bridge").length)) this.step = this.resume;
  },

  buy(p) {
    if (!this.on("main")) return NOT_NOW;
    if (!this.deck.length) return `${this.rules.piece.card}已经抽完了`;
    if (!covers(p.res, this.rules.cost.card)) return "资源不够";
    this.pay(p, this.rules.cost.card);
    const kind = this.deck.pop();
    p.cards.push({ kind, at: this.count });
    this.log("buy", { p: p.id, secret: { kind } });
  },

  card(p, { kind, take, res }) {
    if (!this.on("roll", "main")) return NOT_NOW;
    if (this.played) return `每回合只能打 1 张${this.rules.piece.card}`;
    const i = p.cards.findIndex((c) => c.kind === kind && c.at < this.count);
    if (kind === "relic") return `${this.rules.cards.relic.name}不用打出，已经算进去了`;
    if (i < 0) return p.cards.some((c) => c.kind === kind) ? "刚买的卡要到下回合才能打" : "你没有这张卡";

    if (kind === "wind") {
      const free = Math.min(2, this.left(p).bridge);
      if (!free || !this.spots(p, "bridge").length) return `没有地方可以放${this.rules.piece.bridge}`;
      this.log("card", { p: p.id, kind });
      this.resume = this.step;
      this.step = "wind";
      this.free = free;
    } else if (kind === "horn") {
      this.log("card", { p: p.id, kind });
      p.horns++;
      this.settleWatch(p);
      this.resume = this.step;
      this.step = "whale";
    } else if (kind === "tide") {
      const bag = bagOf(take);
      if (!bag || total(bag) !== 2) return "请选 2 份资源";
      if (this.shortOf(bag)) return this.shortOf(bag);
      this.gain(p, bag);
      this.log("card", { p: p.id, kind, bag });
    } else {
      if (!RES.includes(res)) return "请选一种资源";
      const taken = this.players.filter((q) => q !== p && q.res[res] > 0)
        .map((q) => ({ p: q.id, n: Math.min(this.rules.fair, q.res[res]) }));
      for (const t of taken) { this.player(t.p).res[res] -= t.n; p.res[res] += t.n; }
      this.log("card", { p: p.id, kind, res, taken });
    }
    p.cards.splice(i, 1);
    this.played = true;
  },

  /** 免费的第二段路可以不修 */
  skip() {
    if (!this.on("wind")) return NOT_NOW;
    this.step = this.resume;
  },

  fly(p, { res }) {
    const { flies } = this.rules;
    if (!this.on("main") || !flies) return NOT_NOW;
    if (p.flies < flies) return `要有 ${flies} 只萤火虫才能换`;
    if (!RES.includes(res)) return "请选一种资源";
    p.flies -= flies;
    p.res[res]++;
    this.log("fly", { p: p.id, res });
  },

  /** 和银行换。每种给出的资源都要是汇率的整数倍 */
  bank(p, { give, want }) {
    const out = bagOf(give), back = bagOf(want);
    if (!this.on("main")) return NOT_NOW;
    if (!out || !back || !total(out) || RES.some((r) => out[r] && back[r])) return "请选好给出和换回的资源";
    if (!covers(p.res, out)) return "你没有这么多资源";
    if (RES.some((r) => out[r] % this.rate(p, r))) return "给出的数量不符合汇率";
    if (RES.reduce((n, r) => n + out[r] / this.rate(p, r), 0) !== total(back)) return "换回的数量不符合汇率";
    if (this.shortOf(back)) return this.shortOf(back);
    this.pay(p, out);
    this.gain(p, back);
    this.log("bank", { p: p.id, give: out, want: back });
  },

  /** 向所有人提出交易。give 是我给出的，want 是我想要的 */
  offer(p, { give, want }) {
    const out = bagOf(give), back = bagOf(want);
    if (!this.on("main")) return NOT_NOW;
    if (!out || !back || !total(out) || !total(back) || RES.some((r) => out[r] && back[r])) return "请选好给出和想要的资源";
    if (!covers(p.res, out)) return "你没有这么多资源";
    this.offers++;
    this.offer = { id: `${this.count}-${this.offers}`, p: p.id, give: out, want: back, replies: {} };
    this.log("offer", { p: p.id, give: out, want: back });
  },

  /** 回应交易：ok 为 false 是拒绝；带上 give 和 want 是还价（都站在提出者的角度） */
  reply(p, { id, ok, give, want }) {
    const o = this.offer;
    if (!o || o.id !== id || p.id === o.p) return "这笔交易已经结束";
    if (!ok) { o.replies[p.id] = null; return; }
    const counter = Boolean(give && want);
    const out = counter ? bagOf(give) : o.give, back = counter ? bagOf(want) : o.want;
    if (!out || !back || !total(out) || !total(back) || RES.some((r) => out[r] && back[r])) return "请选好给出和想要的资源";
    if (!covers(p.res, back)) return "你没有这么多资源";
    o.replies[p.id] = { give: out, want: back, counter };
  },

  deal(p, { with: id }) {
    const r = this.offer && Object.hasOwn(this.offer.replies, id) && this.offer.replies[id];
    if (!this.on("main") || !r) return "对方还没有答应";
    const q = this.player(id);
    if (!covers(p.res, r.give)) return "你没有这么多资源";
    if (!covers(q.res, r.want)) return "对方的资源不够了";
    this.pay(p, r.give); this.gain(q, r.give);
    this.pay(q, r.want); this.gain(p, r.want);
    this.offer = null;
    this.log("deal", { p: p.id, with: id, give: r.give, want: r.want });
  },

  withdraw() {
    if (!this.offer) return NOT_NOW;
    this.offer = null;
  },

  end() {
    if (!this.on("main")) return NOT_NOW;
    this.nextTurn();
  },
};
