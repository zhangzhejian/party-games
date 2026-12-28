// 轮到我时，手里那块怎么摆：点格子放下，再点一下旋转，点米宝图标放米宝，最后确定。
import { closedCities, worth } from "./shared/board.js";
import { KIND_NAME, TYPES } from "./shared/tiles.js";
import { play } from "./audio.js";
import { act, net, send } from "./net.js";

/** 一句话说清这处地形的现状和能得多少分。merged 只在预览时有 */
export function describe(f, merged) {
  const n = f.tiles.size, shields = f.shields ? `、${f.shields} 个盾徽` : "";
  if (f.kind === "field") return `这块草地挨着 ${closedCities(f, merged)} 座完成的城市，终局每座 3 分`;
  if (!f.open) return `${KIND_NAME[f.kind]}已完成，值 ${worth(f, merged)} 分`;
  if (f.kind === "city") return `城市 ${n} 块${shields}，完成得 ${2 * (n + f.shields)} 分`;
  if (f.kind === "road") return `道路 ${n} 块，完成得 ${n} 分`;
  return `修道院周围已有 ${n - 1} 块，围满 8 块得 9 分`;
}

export class Hand {
  /** put：板块摆在哪 { spot, turn, pinned }，pinned 为假是鼠标路过；at：米宝放在块内第几个区域 */
  constructor(stage, director, changed) {
    Object.assign(this, { stage, director, changed, key: null, spots: [], put: null, at: null, sent: false });
  }

  get mine() {
    const s = net.state, g = s?.game;
    return Boolean(g && g.phase === "play" && s.me && g.players[g.turn].id === s.me && this.director.shown.tiles === g.tiles.length);
  }
  get type() { return TYPES[net.state.game.current]; }
  get color() { return net.state.seats.find((s) => s.id === net.state.me).color; }
  get spare() { const g = net.state.game; return g.players[g.turn].meeples; }
  get rot() { return this.put.spot.rots[this.put.turn]; }

  /** 状态变化后调用：新的一手就亮出能放的格子，不是我就收起来 */
  sync() {
    const g = net.state?.game;
    if (!this.mine) {
      if (this.key) { Object.assign(this, { key: null, put: null, sent: false }); this.stage.spots.show([]); if (g) this.stage.back(); }
      return;
    }
    const key = `${net.state.round}:${g.tiles.length}:${g.current}`;
    if (key === this.key) return;
    Object.assign(this, { key, put: null, at: null, sent: false, spots: this.director.board.spots(this.type) });
    this.stage.spots.show(this.spots);
    this.stage.ensure(this.spots);
    play("mine");
    navigator.vibrate?.(40);
  }

  find(x, y) { return this.spots.find((s) => s.x === x && s.y === y); }

  /** 鼠标移到能放的格子上，先看看样子 */
  hover(hit) {
    if (this.put?.pinned || this.sent) return;
    const spot = hit && this.find(hit.x, hit.y);
    if (!spot) { if (this.put) { this.put = null; this.stage.ghost.hide(); } return; }
    if (this.put?.spot === spot) return;
    this.put = { spot, turn: 0, pinned: false };
    this.show();
  }
  /** 点一下：放在这格；已经在这格就转一下。返回是否处理了这次点击 */
  tap(hit) {
    if (this.sent) return false;
    const spot = this.find(hit.x, hit.y);
    if (!spot) return false;
    if (this.put?.pinned && this.put.spot === spot) { this.rotate(); return true; }
    this.put = { spot, turn: this.put?.spot === spot ? this.put.turn : 0, pinned: true };
    this.at = null;
    this.show();
    this.stage.reveal(spot.x, spot.y, { closer: true });
    play("hold");
    return true;
  }
  rotate() {
    if (!this.put || this.sent || this.put.spot.rots.length < 2) return;
    this.put.turn = (this.put.turn + 1) % this.put.spot.rots.length;
    this.put.pinned = true;
    this.at = null;
    this.show();
    play("turn");
  }
  choose(at) {
    this.at = this.at === at ? null : at;
    this.show();
    play("meeple");
  }
  cancel() {
    if (!this.put || this.sent) return;
    this.put = this.at = null;
    this.stage.ghost.hide();
    this.stage.back();
    send({ t: "peek" });
    this.changed();
  }

  show() {
    const { x, y } = this.put.spot;
    this.stage.ghost.show({ x, y, type: this.type, rot: this.rot, at: this.at, color: this.color });
    if (this.put.pinned) send({ t: "peek", x, y, rot: this.rot, at: this.at });
    this.changed();
  }

  /** 这一块上可以放米宝的地方：[{ region, kind, text, spot }]。连着的地方已经有米宝的不能放 */
  options() {
    if (!this.mine || !this.put?.pinned || this.sent || !this.spare) return [];
    const { x, y } = this.put.spot, { features, merged } = this.director.board.look(x, y, this.type, this.rot);
    const ghost = { x, y, rot: this.rot, art: this.stage.artOf(this.type) };
    return features.flatMap((f, region) => (f.meeples.length || features.indexOf(f) !== region ? []
      : [{ region, kind: f.kind, text: describe(f, merged), spot: this.stage.spot(ghost, region) }]));
  }

  confirm() {
    if (!this.mine || !this.put?.pinned || this.sent) return;
    const { x, y } = this.put.spot;
    this.sent = true;
    this.stage.spots.show([]);
    act("play", { x, y, rot: this.rot, at: this.at });
    this.changed();
  }
  /** 服务器没接受，恢复到可以重新摆的样子 */
  refused() {
    if (!this.sent) return;
    this.sent = false;
    this.stage.spots.show(this.spots);
  }
}
