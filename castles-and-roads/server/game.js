// 一局游戏的流程：抽板块、放板块、放米宝、计分、终局。只管规则，不管谁在线、怎么显示。
import { Board, MEEPLES, winners, worth } from "../shared/board.js";
import { START, TYPES, deck as fullDeck, typeOf } from "../shared/tiles.js";

export function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const KINDS = ["road", "city", "monastery", "field"]; // 终局时按这个顺序结算，草地最后

export class Game {
  /** ids 是行动顺序；deck 只在测试里指定 */
  constructor({ ids, random = Math.random, deck }) {
    this.players = ids.map((id) => ({
      id, score: 0, meeples: MEEPLES, from: Object.fromEntries(KINDS.map((k) => [k, 0])),
    }));
    this.deck = deck ? [...deck] : shuffle(fullDeck(), random);
    this.board = new Board();
    this.meeples = []; // 板块上的米宝：{ p, tile, region }
    this.events = []; // 只增不减，客户端按编号播放动画
    this.turn = 0;
    this.phase = "play"; // play | over
    this.current = null; // 正要放的板块种类
    this.board.place(0, 0, typeOf(START), 0);
    this.draw();
  }

  get player() { return this.players[this.turn]; }
  log(e) { this.events.push(e); }

  /** 抽下一块。放不下的直接弃掉再抽；抽完就终局 */
  draw() {
    this.current = null;
    while (this.deck.length) {
      const type = TYPES[this.deck.pop()];
      if (this.board.spots(type).length) { this.current = type; return; }
      this.log({ k: "discard", type: type.index });
    }
    this.finish();
  }

  /** 走一步：放板块，可以顺带放一个米宝（at 是块内区域的编号）。不允许时返回原因 */
  play(id, { x, y, rot, at = null }) {
    if (this.phase === "over") return "这一局已经结束";
    if (this.player.id !== id) return "还没轮到你";
    if (![x, y, rot].every(Number.isInteger) || rot < 0 || rot > 3) return "位置不对";
    const type = this.current;
    if (!this.board.fits(x, y, type, rot)) return "这里接不上";
    if (at !== null) {
      if (!Number.isInteger(at) || !type.regions[at]) return "这里不能放米宝";
      if (!this.player.meeples) return "你的米宝都用完了，等有地形完成才会回来";
      if (this.board.look(x, y, type, rot).features[at].meeples.length) return "这里连着的地方已经有米宝了";
    }
    const p = this.turn, tile = this.board.place(x, y, type, rot);
    if (at !== null) {
      const meeple = { p, tile, region: at };
      this.player.meeples--;
      this.meeples.push(meeple);
      tile.features[at].meeples.push(meeple);
    }
    this.log({ k: "place", p, tile: tile.index, at });
    for (const f of this.board.closedBy(tile)) {
      f.closed = true;
      this.score(f, "close");
    }
    this.turn = (this.turn + 1) % this.players.length;
    this.draw();
  }

  /** 结算一处地形：给米宝最多的玩家加分，米宝回到各自手里 */
  score(f, k) {
    const ps = winners(f), n = worth(f);
    for (const p of ps) {
      this.players[p].score += n;
      this.players[p].from[f.kind] += n;
    }
    const back = f.meeples.splice(0);
    for (const m of back) this.players[m.p].meeples++;
    this.meeples = this.meeples.filter((m) => !back.includes(m));
    // 分数从赢家米宝站的地方飘出来；没人占的地形完成时不计分
    const spot = back.find((m) => ps.includes(m.p)), [tile, region] = spot ? [spot.tile, spot.region] : f.parts[0];
    this.log({ k, kind: f.kind, tile: tile.index, region, ps, n, size: f.tiles.size, shields: f.shields });
  }

  finish() {
    this.phase = "over";
    const left = new Set(this.meeples.map((m) => m.tile.features[m.region]));
    for (const kind of KINDS) for (const f of left) if (f.kind === kind) this.score(f, "final");
    this.log({ k: "over" });
  }

  view() {
    return {
      players: this.players.map(({ id, score, meeples, from }) => ({ id, score, meeples, from })),
      tiles: this.board.list.map((t) => [t.x, t.y, t.type.index, t.rot]),
      meeples: this.meeples.map((m) => [m.p, m.tile.index, m.region]),
      turn: this.turn, phase: this.phase, left: this.deck.length,
      current: this.current?.index ?? null,
      events: this.events.slice(-40), count: this.events.length,
    };
  }
}
