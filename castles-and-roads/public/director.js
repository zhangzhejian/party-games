// 导演：服务器只说结果，这里按先后把每件事演出来。落后太多就直接跳到最新的样子。
import { Board } from "./shared/board.js";
import { KIND_NAME, TYPES } from "./shared/tiles.js";
import { play } from "./audio.js";

const DONE = { city: "完成一座城市", road: "完成一条道路", monastery: "完成一座修道院" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Director {
  /** changed：显示的分数或进度变了；popup：在桌上某处飘出加分；home(p)：第 p 位玩家的牌子在屏幕上的位置 */
  constructor(stage, { changed, popup, note, home }) {
    Object.assign(this, { stage, changed, popup, note, home });
    this.job = 0;
    this.leave();
  }

  /** 离开对局，回到大厅 */
  leave() {
    this.job++; // 正在演的一律作废
    this.round = null;
    this.queue = [];
    this.board = new Board();
    this.shown = { tiles: 0, scores: [], meeples: [], over: false };
    this.count = 0;
    this.running = false;
    this.stage.clear();
  }

  receive({ game, round, seats }) {
    this.seats = game.players.map((p) => seats.find((s) => s.id === p.id));
    const fresh = game.count - this.count;
    if (round !== this.round || fresh > game.events.length || this.queue.length > 5 || document.hidden) return this.jump(game, round);
    if (!fresh) return;
    this.count = game.count;
    this.queue.push({ events: game.events.slice(-fresh), game });
    if (!this.running) this.run(this.job);
  }

  /** 直接摆成最新的样子，不演 */
  jump(game, round) {
    const again = round !== this.round, { stage } = this;
    this.leave();
    this.round = round;
    this.count = game.count;
    for (const [x, y, type, rot] of game.tiles) {
      this.board.place(x, y, TYPES[type], rot);
      stage.addTile(x, y, TYPES[type], rot);
    }
    for (const [p, tile, region] of game.meeples) this.put(p, tile, region);
    this.settle(game);
    if (again) stage.overview({ snap: true });
  }

  put(p, tile, region, how) {
    this.board.list[tile].features[region].meeples.push({ p, tile, region });
    this.stage.addMeeple(tile, region, this.seats[p].color, how);
  }

  /** 演完之后，以服务器的数字为准 */
  settle(game) {
    this.shown = {
      tiles: game.tiles.length, scores: game.players.map((p) => p.score), meeples: game.players.map((p) => p.meeples),
      over: game.phase === "over",
    };
    this.changed();
  }

  async run(job) {
    this.running = true;
    while (this.queue.length) {
      const { events, game } = this.queue.shift(), hurry = this.queue.length > 1;
      const finals = events.filter((e) => e.k === "final" && e.n).length;
      const pause = Math.min(1500, 15000 / Math.max(1, finals)); // 终局结算逐条演，总共不超过十几秒
      for (const e of events) {
        await this.perform(e, game, hurry, pause);
        if (job !== this.job) return; // 中途换局或跳转了
      }
      this.settle(game);
    }
    this.running = false;
  }

  async perform(e, game, hurry, pause) {
    if (e.k === "place") return this.place(e, game, hurry);
    if (e.k === "close" || e.k === "final") return this.score(e, hurry, pause);
    if (e.k === "discard") return this.note("抽到的板块哪里都接不上，弃掉重抽一块");
    this.stage.overview();
    play("over");
  }

  async place(e, game, hurry) {
    const { stage } = this, [x, y, type, rot] = game.tiles[e.tile], g = stage.ghost.what;
    const held = Boolean(g && g.x === x && g.y === y && g.rot === rot); // 已经浮在那里了，直接按下去
    stage.ghost.hide();
    stage.spots.show([]);
    this.board.place(x, y, TYPES[type], rot);
    stage.reveal(x, y);
    setTimeout(() => play("place"), held ? 110 : 270);
    const landed = stage.addTile(x, y, TYPES[type], rot, { drop: true, held });
    if (e.at !== null) {
      if (!held) await landed;
      this.put(e.p, e.tile, e.at, { drop: true, held });
      this.shown.meeples[e.p]--;
      setTimeout(() => play("meeple"), held ? 160 : 300);
    }
    await landed;
    this.shown.tiles = e.tile + 1; // 从这一刻起，下一位就可以动手了
    this.changed();
    if (!hurry) await wait(520);
  }

  async score(e, hurry, pause) {
    const { stage, board } = this, tile = board.list[e.tile], f = tile.features[e.region], back = f.meeples.splice(0);
    const go = () => { for (const { p, tile: i, region } of back) stage.removeMeeple(i, region, this.home(p)); };
    if (e.k === "close") f.closed = true;
    else if (!e.n) return go();
    else stage.reveal(tile.x, tile.y);
    const winners = e.ps.map((p) => this.seats[p]), color = winners[0]?.color ?? null, last = e.k === "close" ? board.list.at(-1) : tile;
    stage.flash(f.parts.map(([t, region]) => [t.index, region]), color, last, e.k === "close" ? 16 : 6);
    if (e.kind === "monastery" && e.k === "close") play("bell");
    if (winners.length) {
      this.popup(stage.spot(stage.tiles[e.tile], e.region), e.n, color);
      play("score", e.n);
      this.note(`${winners.map((s) => s.name).join("、")} ${e.k === "close" ? DONE[e.kind] : `的${KIND_NAME[e.kind]}`}，得 ${e.n} 分`, color);
      for (const p of e.ps) this.shown.scores[p] += e.n;
      this.changed();
    }
    go();
    if (!hurry) await wait(e.k === "final" ? pause : 1250);
    for (const { p } of back) this.shown.meeples[p]++;
  }
}
