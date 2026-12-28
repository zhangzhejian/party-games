// 界面看到的局面。服务器每次发来完整快照，这里按顺序播放其中的新事件：
// 掷骰子时先放动画，等骰子停下再换成新局面。
import { topology } from "./shared/board.js";
import { RES, TITLE_POINTS } from "./shared/rules.js";
import { symbol } from "./art.js";
import { play } from "./audio.js";
import { connect, onMessage } from "./net.js";
import { LOOK } from "./words.js";

const ROLL_TIME = 1250;

export const view = {
  s: null, // 当前显示的快照
  map: null,
  topo: null,
  rolling: null, // 正在滚动的骰子
  banner: null, // 画面上方的大字提示
  toasts: [], // 小提示：出错原因、资源被拿走
};

let emit = () => {};
export const onChange = (f) => { emit = f; };

/** 当前玩法的规则、名称和文字 */
export const look = () => LOOK[view.map.mode] ?? LOOK.isles;
export const seatOf = (id) => view.s.seats.find((s) => s.id === id);
export const nameOf = (id) => (id === view.s.me ? "你" : seatOf(id)?.name ?? "？");

// ---------- 提示 ----------

let ids = 0, bannerTimer = 0;

export function toast(text, tone = "bad") {
  const t = { id: ++ids, text, tone };
  view.toasts = [...view.toasts.filter((x) => x.text !== text), t].slice(-3);
  setTimeout(() => { view.toasts = view.toasts.filter((x) => x !== t); emit(); }, 3600);
  emit();
}

function banner(b) {
  view.banner = { id: ++ids, ...b };
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { view.banner = null; emit(); }, 2100);
}

// ---------- 图标飞行 ----------

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const center = (sel) => {
  const r = document.querySelector(sel)?.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

function fly(icon, from, to, delay) {
  const a = center(from), b = center(to);
  if (!a || !b || calm.matches) return;
  const el = document.createElement("div");
  el.className = "flight";
  el.innerHTML = `<svg><use href="${symbol(icon, view.map.mode)}"/></svg>`;
  document.body.append(el);
  const mid = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 40 };
  const pose = (p, s, o) => ({ transform: `translate(${p.x}px, ${p.y}px) scale(${s})`, opacity: o });
  el.animate([pose(a, 0.4, 0), { ...pose(a, 1.15, 1), offset: 0.18 }, { ...pose(mid, 1.05, 1), offset: 0.55 }, pose(b, 0.7, 0.9)],
    { duration: 950, delay, easing: "ease-in-out", fill: "both" }).onfinish = () => el.remove();
}

const purse = (id, res) => (id === view.s.me ? `[data-hand="${res}"]` : `[data-seat="${id}"] [data-count]`);

// ---------- 事件 ----------

const EFFECTS = {
  start() { banner({ title: "开局", text: look().start }); },
  turn(e, me) {
    if (e.p !== me) return;
    banner({ title: "轮到你了", mine: true });
    play("turn");
    navigator.vibrate?.(120);
  },
  hut() { play("lamp"); },
  bridge() { play("bridge"); },
  tower() { play("tower"); },
  gain(e, me) {
    let i = 0;
    for (const g of e.gains) for (let k = 0; k < g.n; k++) fly(`r-${g.res}`, `[data-token="${g.tile}"]`, purse(g.p, g.res), 60 * i++);
    if (e.flies.includes(me)) fly("i-fly", ".dice", '[data-hand="fly"]', 200);
    if (e.gains.some((g) => g.p === me)) play("gain");
  },
  discard(e, me) { if (e.p !== me) play("loss"); },
  whale() { play("whale"); },
  steal(e, me) {
    fly(e.res ? `r-${e.res}` : "i-hand", purse(e.from, e.res), purse(e.p, e.res), 500);
    const { res } = look();
    if (e.from === me) { toast(`${nameOf(e.p)}拿走了你 1 份${res[e.res]}`); play("loss"); }
    if (e.p === me) toast(`你从${nameOf(e.from)}手里拿到 1 份${res[e.res]}`, "good");
  },
  offer(e, me) { if (e.p !== me && me) play("ask"); },
  deal(e, me) {
    let i = 0;
    const swap = (bag, from, to) => { for (const r of RES) for (let k = 0; k < bag[r]; k++) fly(`r-${r}`, purse(from, r), purse(to, r), 70 * i++); };
    swap(e.give, e.p, e.with);
    swap(e.want, e.with, e.p);
    play("trade");
    if (e.with === me) toast(`和${nameOf(e.p)}成交了`, "good");
  },
  bank(e, me) { if (e.p === me) play("trade"); },
  fly(e, me) { if (e.p === me) play("gain"); },
  buy(e, me) {
    if (e.p !== me) return;
    const { name, text } = look().cards[e.kind];
    play("card");
    banner({ title: `抽到「${name}」`, text });
  },
  card(e, me) {
    const { cards, res, whale, bank } = look(), { name } = cards[e.kind];
    const text = {
      horn: `${whale}要挪地方了`, wind: cards.wind.text,
      tide: `从${bank}拿了 ${RES.filter((r) => e.bag?.[r]).map((r) => `${e.bag[r]} 份${res[r]}`).join("、")}`,
      fair: `一共收走 ${(e.taken ?? []).reduce((n, t) => n + t.n, 0)} 份${res[e.res]}`,
    }[e.kind];
    banner({ title: `${nameOf(e.p)}打出「${name}」`, text });
    play(e.kind === "horn" ? "horn" : "card");
    for (const t of e.taken ?? []) {
      for (let k = 0; k < t.n; k++) fly(`r-${e.res}`, purse(t.p, e.res), purse(e.p, e.res), 90 * k);
      if (t.p === me) toast(`${name}：你交出了 ${t.n} 份${res[e.res]}`);
    }
  },
  title(e) {
    if (!e.p) return;
    const { titles, score } = look();
    banner({ title: `${nameOf(e.p)}拿到「${titles[e.title]}」`, text: `+${TITLE_POINTS} ${score}` });
    play("title");
  },
  over() { play("win"); },
};

// ---------- 快照队列 ----------

let queue = [], held = false, seen = 0, gameKey = null, nextMap = null;

const news = (s) => (s.game?.log ?? []).filter((e) => e.n > seen);

function commit(quiet) {
  const s = queue.shift(), fresh = news(s);
  view.s = s;
  if (view.map !== s.map) {
    view.map = s.map;
    view.topo = topology(s.map.tiles);
  }
  seen = s.game?.log.at(-1)?.n ?? 0;
  const mine = s.game?.waiting.includes(s.me);
  document.title = mine ? "轮到你了 · 雾屿灯火" : "雾屿灯火";
  emit();
  if (!quiet) requestAnimationFrame(() => { for (const e of fresh) EFFECTS[e.k]?.(e, s.me); emit(); });
}

function drain() {
  while (queue.length && !held) {
    const s = queue[0], key = s.game?.log[0]?.n === undefined ? null : `${s.mapId} ${s.game.players.map((p) => p.id)}`;
    if (key !== gameKey) { // 新的一局，或者刚连上：以前的事件不重播
      const first = gameKey === null && view.s && !view.s.game;
      gameKey = key;
      seen = first ? 0 : s.game?.log.at(-1)?.n ?? 0;
    }
    const roll = news(s).find((e) => e.k === "roll");
    if (document.hidden || queue.length > 8) { commit(true); continue; } // 切到后台或积压太多时直接跳到最新
    if (!roll) { commit(false); continue; }
    held = true;
    view.rolling = { dice: roll.dice, p: roll.p, n: roll.n };
    play("dice");
    emit();
    setTimeout(() => { held = false; view.rolling = null; commit(false); drain(); }, calm.matches ? 300 : ROLL_TIME);
  }
}

onMessage((m) => {
  if (m.t === "map") { nextMap = m.map; return; }
  if (m.t === "error") return toast(m.text);
  if (m.t === "state") {
    queue.push({ ...m, map: nextMap });
    return drain();
  }
  emit();
});
connect();
