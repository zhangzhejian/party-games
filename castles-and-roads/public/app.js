// 界面：大厅、计分板、手里的板块、规则和终局表。画面在 stage.js，动画在 director.js。
import * as THREE from "three";
import { html, render, useEffect, useState } from "./lib/htm.js";
import { areasOf } from "./shared/areas.js";
import { MEEPLES } from "./shared/board.js";
import { KIND_NAME, ROLE_NAME, TYPES, typeOf } from "./shared/tiles.js";
import { nextMode, sound } from "./audio.js";
import { Director } from "./director.js";
import { Hand, describe } from "./hand.js";
import { COLORS, MEEPLE_PATH } from "./meeples.js";
import { act, claim, connect, join, listen, net, savedName, takeBack } from "./net.js";
import { Stage, loadArt } from "./stage.js";
import { tileStyle } from "./tiles.js";

const root = document.getElementById("app");
const ui = { tip: null, notes: [], pops: [], panel: null, admire: false };
const small = matchMedia("(max-width: 820px), (max-height: 560px)"), upright = matchMedia("(max-width: 820px) and (orientation: portrait)");
let stage, director, hand, serial = 0;

const cx = (...names) => names.filter(Boolean).join(" ");
const paint = () => stage && render(html`<${App} />`, root);
const seatOf = (id) => net.state.seats.find((s) => s.id === id);
const ink = (color) => `--ink:${COLORS[color].hex}`;

const Meeple = ({ color, name, style = "" }) => html`<svg class=${cx("meeple", name)} viewBox="0 0 100 100" style=${`${ink(color)};${style}`}><path d=${MEEPLE_PATH} /></svg>`;

// ---------- 跟着画面走的小东西：放米宝的图标、飘起的分数 ----------

const pinned = new Map();
/** 让元素跟着桌面上的一点走。给了半径 r 的会互相推开，保证每个都点得到 */
const follow = (at, lift, r = 0) => (el) => { if (el) pinned.set(el, { at: new THREE.Vector3(at.x, lift, at.z), r }); };
function chaseAll() {
  const list = [];
  for (const [el, { at, r }] of pinned) el.isConnected ? list.push({ el, r, ...stage.project(at) }) : pinned.delete(el);
  const round = list.filter((p) => p.r);
  for (let i = 0; i < 8; i++) for (const a of round) for (const b of round) {
    const dx = b.x - a.x || 0.1, dy = b.y - a.y, d = Math.hypot(dx, dy), push = (a.r + b.r + 3 - d) / 2 / d;
    if (a === b || push <= 0) continue;
    a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
  }
  for (const { el, x, y } of list) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
}

const later = (list, item, ms) => {
  list.push(item);
  setTimeout(() => { if (list.includes(item)) list.splice(list.indexOf(item), 1); paint(); }, ms);
  paint();
};
const note = (text, color = null) => { if (ui.notes.length > 2) ui.notes.shift(); later(ui.notes, { id: ++serial, text, color }, 3600); };
const popup = (at, n, color) => later(ui.pops, { id: ++serial, at, n, color }, 1900);
/** 第 p 位玩家的牌子在屏幕上的位置，米宝收工时飞回这里 */
function home(p) {
  const box = document.querySelectorAll(".players > li")[p].getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

const ICON = {
  help: "M9.1 9a3 3 0 1 1 4.6 2.6c-1 .6-1.7 1.2-1.7 2.4M12 17.6v.1M12 2.6a9.4 9.4 0 1 0 0 18.8 9.4 9.4 0 0 0 0-18.8",
  full: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 8.6a4.8 4.8 0 0 1 0 6.8M18.2 6a8.6 8.6 0 0 1 0 12",
  effects: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 8.6a4.8 4.8 0 0 1 0 6.8",
  off: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5",
  view: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9.5 9.5h5v5h-5z",
  menu: "M5 7h14M5 12h14M5 17h14",
  turn: "M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.8 3.4v4.4h-4.4",
};
const Icon = ({ name }) => html`<svg class="icon" viewBox="0 0 24 24"><path d=${ICON[name]} /></svg>`;

// ---------- 大厅 ----------

function Invite({ lan }) {
  const here = Math.max(0, lan.indexOf(location.origin + location.pathname.replace(/\/$/, ""))), [pick, setPick] = useState(here), url = lan[pick % lan.length];
  if (!url) return html`<p class="faint">没有找到局域网地址，请检查这台电脑的网络。</p>`;
  return html`<figure class="invite">
    <img src=${`qr.svg?u=${encodeURIComponent(url)}`} alt="加入游戏的二维码" />
    <figcaption><b>扫码加入</b><span>${url.replace("http://", "")}</span>
      ${lan.length > 1 && html`<button class="link" onClick=${() => setPick(pick + 1)}>打不开？换一个地址</button>`}</figcaption>
  </figure>`;
}

function NameForm({ label, onJoin }) {
  const [name, setName] = useState(savedName());
  const submit = (e) => { e.preventDefault(); if (name.trim()) onJoin(name.trim()); };
  return html`<form class="join" onSubmit=${submit}>
    <input value=${name} onInput=${(e) => setName(e.target.value)} maxlength="10" placeholder="你的名字" aria-label="你的名字" />
    <button class="primary" disabled=${!name.trim()}>${label}</button>
  </form>`;
}

function Lobby({ s }) {
  const me = s.me && seatOf(s.me), host = s.me && s.me === s.host, taken = s.seats.map((x) => x.color);
  return html`<main class="cover lobby">
    <header><h1>城堡与道路</h1><p>Castles & Roads</p></header>
    <section class="paper">
      ${!me && s.busy && html`<p class="busy">「${s.busy}」正在这台设备的别处使用。<button class="link" onClick=${takeBack}>拿回座位</button></p>`}
      ${!me && (s.seats.length < 6 ? html`<${NameForm} label="加入" onJoin=${join} />` : html`<p class="faint">六个座位都坐满了，可以留在这里观看。</p>`)}
      <ul class="seats">
        ${s.seats.map((x) => html`<li key=${x.id} class=${cx(!x.online && !x.bot && "away")}>
          <${Meeple} color=${x.color} />
          <b>${x.name}</b>
          <small>${[x.id === s.me ? "你" : x.bot ? "AI" : !x.online && "掉线", x.id === s.host && "房主"].filter(Boolean).join(" · ")}</small>
          ${host && x.id !== s.me && html`<button class="link" onClick=${() => act("kick", { id: x.id })}>移出</button>`}
        </li>`)}
        ${!s.seats.length && html`<li class="faint">还没有人加入</li>`}
      </ul>
      ${me && html`<div class="colors" role="group" aria-label="选你的颜色">
        ${COLORS.map(({ name }, i) => html`<button key=${i} title=${name} aria-label=${name} aria-pressed=${me.color === i} disabled=${me.color !== i && taken.includes(i)}
          class=${cx(me.color === i && "on")} onClick=${() => act("color", { color: i })}><${Meeple} color=${i} /></button>`)}
      </div>`}
      ${host && html`<div class="row">
        <button class="plain" disabled=${s.seats.length >= 6} onClick=${() => act("addBot")}>加一个 AI</button>
        <button class="primary" disabled=${s.seats.length < 2} onClick=${() => act("start")}>${s.seats.length < 2 ? "还差一人" : "开始游戏"}</button>
      </div>`}
      ${me && !host && html`<p class="faint">等房主开始</p>`}
      <${Invite} lan=${s.lan} />
      <div class="links"><button class="link" onClick=${() => open("rules")}>怎么玩</button>
        ${me && html`<button class="link" onClick=${() => act("leave")}>离开</button>`}
        ${location.pathname.length > 1 && html`<a class="link" href="../">更多游戏</a>`}</div>
    </section>
  </main>`;
}

// ---------- 对局 ----------

const open = (name) => { ui.panel = name; paint(); };
const close = () => open(null);

/** 分数变化时一格一格走上去 */
function useCount(value) {
  const [now, setNow] = useState(value);
  useEffect(() => {
    if (now === value) return;
    const t = setTimeout(() => setNow(Math.abs(value - now) > 40 ? value : now + Math.sign(value - now)), 80);
    return () => clearTimeout(t);
  }, [now, value]);
  return now;
}

function Players({ s, g }) {
  const { shown } = director;
  return html`<ol class="players" onClick=${() => small.matches && open("score")}>
    ${g.players.map((p, i) => {
      const seat = seatOf(p.id), left = shown.meeples[i] ?? p.meeples;
      return html`<li key=${p.id} class=${cx(g.phase === "play" && g.turn === i && "turn", !seat.online && !seat.bot && "away")} style=${ink(seat.color)}>
        <b>${seat.name}</b><small>${seat.id === s.me ? "你" : seat.bot ? "AI" : !seat.online && (seat.auto ? "代打" : "掉线")}</small>
        <span class="supply" title=${`手里还有 ${left} 个米宝`}>${Array.from({ length: MEEPLES }, (_, k) => html`<${Meeple} key=${k} color=${seat.color} name=${cx(k >= left && "out")} />`)}</span>
        <${Score} value=${shown.scores[i] ?? p.score} />
      </li>`;
    })}
  </ol>`;
}
function Score({ value }) {
  const now = useCount(value);
  return html`<strong class=${cx(now !== value && "rise")}>${now}</strong>`;
}

const TRACK = 50;
/** 计分板 0 到 49 共 50 格，从左上角起顺时针围成一圈。返回第 n 分在第几列第几行 */
function spaceOf(n, cols) {
  const right = cols - 1, down = TRACK / 2 - right;
  n %= TRACK;
  if (n < right) return [n, 0];
  if (n < right + down) return [right, n - right];
  if (n < 2 * right + down) return [2 * right + down - n, down];
  return [0, TRACK - n];
}
function ScoreBoard({ g, cols, children }) {
  return html`<section class="track" style=${`--cols:${cols};--rows:${TRACK / 2 + 2 - cols}`}>
    ${Array.from({ length: TRACK }, (_, n) => { const [x, y] = spaceOf(n, cols); return html`<i key=${n} class=${cx(n % 5 === 0 && "five")} style=${`--x:${x};--y:${y}`}>${n}</i>`; })}
    <div class="inner">${children}</div>
    ${g.players.map((p, i) => html`<${Marker} key=${p.id} color=${seatOf(p.id).color} score=${director.shown.scores[i] ?? p.score} cols=${cols} nth=${i} />`)}
  </section>`;
}
/** 计分用的米宝。走满一圈就躺下，表示要再加 50 分 */
function Marker({ color, score, cols, nth }) {
  const now = useCount(score), [x, y] = spaceOf(now, cols);
  return html`<${Meeple} color=${color} name=${cx("marker", Math.floor(now / TRACK) % 2 && "lying")} style=${`--x:${x};--y:${y};--dx:${(nth % 3) - 1};--dy:${Math.floor(nth / 3)}`} />`;
}

/** 转动总是顺着时针走，不会从 270° 倒着转回去 */
let angle = 0;
const swing = (rot) => (angle += (((rot * 90 - angle) % 360) + 360) % 360);

function Tray({ s, g }) {
  if (g.phase === "over") return !director.shown.over && html`<footer class="tray"><div class="say"><b>板块用完了</b><span>正在结算没完成的地形和草地…</span></div></footer>`;
  const seat = seatOf(g.players[g.turn].id), { mine, put, at, sent } = hand, type = TYPES[g.current];
  const picture = html`<div class="tile" key=${g.tiles.length}><i class="face" style=${tileStyle(stage.artOf(type), swing(mine && put ? hand.rot : 0))}></i><i class="back"></i></div>`;
  if (!mine) {
    const away = !seat.bot && !seat.online && !seat.auto, free = g.players.some((p) => { const x = seatOf(p.id); return x.bot || !x.online; });
    return html`<footer class="tray" style=${ink(seat.color)}>${picture}
      <div class="say"><b><${Meeple} color=${seat.color} />${seat.id === s.me ? "稍等" : away ? `${seat.name} 掉线了` : `轮到 ${seat.name}`}</b>
        <span>${away ? (s.me ? "可以等，也可以让 AI 代打" : "大家在等") : seat.id === s.me ? "正在计分" : "正在放板块"}</span></div>
      ${away && s.me && html`<button class="plain" onClick=${() => act("auto", { id: seat.id })}>AI 代打</button>`}
      ${!s.me && (s.busy ? html`<button class="plain" onClick=${takeBack}>拿回「${s.busy}」的座位</button>` : free && html`<button class="plain" onClick=${() => open("claim")}>接手座位</button>`)}
    </footer>`;
  }
  const options = hand.options(), chosen = options.find((o) => o.region === at);
  const [head, line] = sent ? ["放好了", ""]
    : !put?.pinned ? ["轮到你了", small.matches ? "点一个亮着的格子" : "把这块板块放到亮着的格子里"]
    : chosen ? [`放一个${ROLE_NAME[chosen.kind]}`, chosen.text]
    : options.length ? ["放米宝吗？", "点图标放一个，也可以不放"]
    : ["放在这里？", hand.spare ? "这里没有能放米宝的地方" : "你的米宝都在外面，完成后才回来"];
  return html`<footer class="tray mine" style=${ink(hand.color)}>${picture}
    <div class="say"><b>${head}</b><span>${line}</span></div>
    ${put?.pinned && put.spot.rots.length > 1 && !sent && html`<button class="round" title="旋转（R）" aria-label="旋转" onClick=${() => hand.rotate()}><${Icon} name="turn" /></button>`}
    <button class="primary" disabled=${!put?.pinned || sent} title="确定（回车）" onClick=${() => hand.confirm()}>确定</button>
  </footer>`;
}

/** 能放米宝的地方各有一个半透明的米宝，草地上的躺着。选中后图标隐去，露出桌上真的那个，再点一下收回 */
const Marks = () => hand.options().map((o) => html`<button key=${`${hand.put.spot.x},${hand.put.spot.y},${hand.rot},${o.region}`} ref=${follow(o.spot, o.kind === "field" ? 0.16 : 0.28, 22)}
  class=${cx("mark", hand.at === o.region && "on")} title=${`${ROLE_NAME[o.kind]}：${o.text}`} aria-label=${`${ROLE_NAME[o.kind]}，${o.text}`} aria-pressed=${hand.at === o.region}
  onPointerEnter=${() => stage.ghost.glow(o.region)} onPointerLeave=${() => stage.ghost.glow(null)}
  onClick=${() => hand.choose(o.region)}><span><${Meeple} color=${hand.color} name=${cx(o.kind === "field" && "lying")} /></span></button>`);

function Tools({ g }) {
  const names = { full: "音乐和音效", effects: "只有音效", off: "静音" }, label = names[sound.mode];
  return html`<nav class="tools">
    ${g.left > 0 && html`<div class="pile" title=${`还剩 ${g.left} 块板块`}>${Array.from({ length: Math.ceil(g.left / 12) }, (_, i) => html`<i key=${i} class="back" style=${`--i:${i}`}></i>`)}<b>${g.left}</b></div>`}
    <button title="看全部" aria-label="看全部" onClick=${() => { stage.follow = true; stage.overview(); }}><${Icon} name="view" /></button>
    <button title=${label} aria-label=${`声音：${label}`} onClick=${() => { nextMode(); note(`声音：${names[sound.mode]}`); }}><${Icon} name=${sound.mode} /></button>
    <button title="怎么玩" aria-label="怎么玩" onClick=${() => open("rules")}><${Icon} name="help" /></button>
    ${net.state.me === net.state.host && g.phase === "play" && html`<button title="结束这一局" aria-label="结束这一局" onClick=${() => open("stop")}><${Icon} name="menu" /></button>`}
  </nav>`;
}

function Results({ s, g }) {
  const order = g.players.map((p) => ({ ...p, seat: seatOf(p.id) })).sort((a, b) => b.score - a.score), best = order[0].score, kinds = ["road", "city", "monastery", "field"];
  const winners = order.filter((p) => p.score === best).map((p) => p.seat);
  return html`<div class="veil"><section class="paper sheet results" role="dialog" aria-label="终局">
    <div class="podium">${winners.map((w) => html`<${Meeple} key=${w.id} color=${w.color} />`)}</div>
    <h2>${winners.map((w) => w.name).join("、")} 获胜</h2>
    <table><thead><tr><th></th>${kinds.map((k) => html`<th key=${k}>${KIND_NAME[k]}</th>`)}<th>总分</th></tr></thead>
      <tbody>${order.map((p) => html`<tr key=${p.id} class=${cx(p.score === best && "best")}>
        <th scope="row"><${Meeple} color=${p.seat.color} />${p.seat.name}</th>${kinds.map((k) => html`<td key=${k}>${p.from[k]}</td>`)}<td class="sum">${p.score}</td></tr>`)}</tbody></table>
    <div class="row"><button class="plain" onClick=${() => { ui.admire = true; stage.overview({ margin: 1.6 }); paint(); }}>看看桌面</button>
      ${s.me && html`<button class="primary" onClick=${() => act("again")}>再来一局</button>`}</div>
  </section></div>`;
}

const Dialog = ({ title, children, wide }) => html`<div class="veil" onClick=${(e) => e.target === e.currentTarget && close()}>
  <section class=${cx("paper sheet", wide && "wide")} role="dialog" aria-label=${title}><h2>${title}</h2>${children}</section></div>`;

function Rules() {
  const row = (id, kind, color, how, points) => {
    const type = typeOf(id), region = type.regions.findIndex((r) => r.kind === kind), [x, y] = areasOf(type.art).stands[region];
    return html`<li><div class="tile"><i class="face" style=${tileStyle(type.art)}></i><${Meeple} color=${color} name=${cx(kind === "field" && "lying")} style=${`left:${x * 100}%;top:${y * 100}%`} /></div>
      <div><b>${KIND_NAME[kind]} · ${ROLE_NAME[kind]}</b><p>${how}</p><p class="points">${points}</p></div></li>`;
  };
  return html`<${Dialog} title="怎么玩" wide>
    <ol class="steps">
      <li><b>放板块</b>抽一块，接到桌上：城市接城市，道路接道路，草地接草地。</li>
      <li><b>放米宝</b>可以在刚放的这块上放一个米宝。连着的地方已经有米宝的，不能再放。</li>
      <li><b>计分</b>有地形完成就马上算分，上面的米宝回到手里。</li>
    </ol>
    <ul class="kinds">
      ${row("cityCorner+", "city", 3, "城墙围严、中间没有空缺就完成。", "每块 2 分，每个盾徽再加 2 分。")}
      ${row("fork", "road", 0, "两头都接到路口、城市或修道院，或者首尾相接，就完成。", "每块 1 分。")}
      ${row("monastery", "monastery", 1, "周围 8 格都放满就完成。", "9 分。")}
      ${row("city", "field", 4, "农夫躺在草地上，一直到终局才计分，中途不收回。", "草地每挨着一座完成的城市，3 分。")}
    </ul>
    <p>两处有米宝的地形连到一起后，米宝多的玩家得分，一样多就都得满分。</p>
    <p>板块用完就终局，没完成的也算分：城市每块 1 分、每个盾徽 1 分，道路每块 1 分，修道院自己和周围每块 1 分。</p>
    <p class="faint">${matchMedia("(hover: hover)").matches
      ? "鼠标指着桌上任何一处，会告诉你它有多大、归谁。拖动平移，滚轮缩放。摆放时按 R 或右键旋转，回车确定，Esc 收回。"
      : "点一下桌上任何一处，会告诉你它有多大、归谁。单指拖动，双指缩放。再点一次刚放下的板块可以旋转。"}</p>
    <button class="primary" onClick=${close}>知道了</button>
  <//>`;
}

function Claim({ g }) {
  const [id, setId] = useState(null), seats = g.players.map((p) => seatOf(p.id)).filter((x) => x.bot || !x.online);
  return html`<${Dialog} title="接手一个座位">
    <p>这一局已经开始。可以接着 AI 或掉线玩家的分数继续玩。</p>
    <ul class="seats">${seats.map((x) => html`<li key=${x.id}><button class=${cx("pick", id === x.id && "on")} onClick=${() => setId(x.id)}>
      <${Meeple} color=${x.color} /><b>${x.name}</b><small>${x.bot ? "AI" : "掉线"}</small></button></li>`)}</ul>
    ${id && html`<${NameForm} label="接手" onJoin=${(name) => { claim(id, name); close(); }} />`}
  <//>`;
}

const Stop = () => html`<${Dialog} title="结束这一局？">
  <p>所有人回到大厅，这一局不算分。</p>
  <div class="row"><button class="plain" onClick=${close}>继续玩</button><button class="primary" onClick=${() => { close(); act("again"); }}>结束</button></div>
<//>`;

/** 小屏幕上放不下整块计分板，点分数时打开 */
const BigBoard = ({ g }) => html`<div class="veil" onClick=${close}><${ScoreBoard} g=${g} cols=${upright.matches ? 10 : 17}>
  <ul class="legend">${g.players.map((p, i) => { const seat = seatOf(p.id); return html`<li key=${p.id}><${Meeple} color=${seat.color} /><b>${seat.name}</b><strong>${director.shown.scores[i] ?? p.score}</strong></li>`; })}</ul>
<//></div>`;

function Game({ s, g }) {
  const players = html`<${Players} s=${s} g=${g} />`;
  return html`<main class="game">
    ${small.matches ? players : html`<${ScoreBoard} g=${g} cols=${10}>${players}<//>`}
    <${Tools} g=${g} />
    <div class="float">
      <${Marks} />
      ${ui.pops.map((p) => html`<div key=${p.id} ref=${follow(p.at, 0.3)} class="pop"><b style=${ink(p.color)}>+${p.n}</b></div>`)}
    </div>
    <${Tray} s=${s} g=${g} />
    ${g.phase === "over" && director.shown.over && (ui.admire
      ? html`<footer class="tray"><div class="say"><b>这一局结束了</b><span>拖动看看每一处</span></div><button class="plain" onClick=${() => { ui.admire = false; paint(); }}>看分数</button></footer>`
      : html`<${Results} s=${s} g=${g} />`)}
  </main>`;
}

function App() {
  const s = net.state, g = s?.game;
  return html`
    ${s && (g ? director.round !== null && html`<${Game} s=${s} g=${g} />` : html`<${Lobby} s=${s} />`)}
    <div class="notes" aria-live="polite">${ui.notes.map((n) => html`<p key=${n.id}>${n.color !== null && html`<${Meeple} color=${n.color} />`}${n.text}</p>`)}
      ${net.error && html`<p class="error">${net.error}</p>`}</div>
    ${ui.panel === "rules" && html`<${Rules} />`}
    ${ui.panel === "score" && g && html`<${BigBoard} g=${g} />`}
    ${ui.panel === "stop" && g && html`<${Stop} />`}
    ${ui.panel === "claim" && g && !s.me && html`<${Claim} g=${g} />`}
    ${ui.tip && html`<div class="tip" style=${`left:${ui.tip.x}px;top:${ui.tip.y}px`}>${ui.tip.owners.map((o) => html`<${Meeple} key=${o.id} color=${o.color} />`)}${ui.tip.text}</div>`}
    ${net.status === "offline" && html`<div class="lost">连接断开，正在重连…</div>`}
    ${net.status === "replaced" && html`<div class="veil"><section class="paper sheet"><h2>座位已在别处打开</h2><p>同一个座位只能在一个地方使用。</p><button class="primary" onClick=${takeBack}>在这里继续</button></section></div>`}`;
}

// ---------- 鼠标和手指 ----------

/** 说明指着的这处地形：多大、归谁、值多少分 */
function explain(hit) {
  const f = hit?.tile && hit.region !== null && director.board.list[hit.tile.index]?.features[hit.region];
  if (!f) { ui.tip = null; stage.highlight([]); return; }
  const owners = [...new Set(f.meeples.map((m) => m.p))].map((p) => director.seats[p]);
  stage.highlight(f.parts.map(([t, r]) => [t.index, r]), owners[0]?.color);
  ui.tip = { x: Math.min(hit.clientX, innerWidth - 380), y: Math.min(hit.clientY, innerHeight - 60), text: describe(f), owners };
}
let fading = 0;
function pointAt(hit, touch) {
  clearTimeout(fading);
  explain(hit);
  if (touch) fading = setTimeout(() => { explain(null); paint(); }, 3200);
}

function onHover(hit) {
  if (!net.state?.game) return;
  if (hand.mine) hand.hover(hit);
  stage.canvas.style.cursor = hand.mine && hit && hand.find(hit.x, hit.y) ? "pointer" : "";
  pointAt(hit, false);
  paint();
}
function onTap(hit, e) {
  if (!net.state?.game) return;
  if (hand.mine && hand.tap(hit)) explain(null);
  else pointAt(hit, e.pointerType !== "mouse");
  paint();
}
addEventListener("keydown", (e) => {
  if (e.key === "Escape") { ui.panel ? close() : hand?.cancel(); return; }
  if (!hand?.mine || ui.panel || e.target.closest?.("input")) return;
  if (e.key === "r" || e.key === "R") hand.rotate();
  if (e.key === "Enter" && !e.target.closest?.("button")) hand.confirm();
});

// ---------- 接上服务器 ----------

/** 界面挡住了哪些边，镜头要让开 */
const pads = () => (small.matches ? { top: 58, right: upright.matches ? 56 : 0, bottom: upright.matches ? 118 : 96, left: 0 } : { top: 20, right: 90, bottom: 140, left: 290 });

function onState() {
  const s = net.state;
  if (!stage) return;
  stage.pads = pads();
  stage.aim();
  if (s?.game) {
    if (s.round !== director.round) { ui.admire = false; ui.panel = null; ui.tip = null; }
    director.receive(s);
  } else if (director.round !== null) {
    director.leave();
    ui.panel = ui.tip = null;
  }
  if (net.error) hand.refused();
  refresh();
}
/** 状态变了，或者动画演到了新的一步 */
function refresh() {
  hand.sync();
  document.title = hand.mine ? "轮到你 · 城堡与道路" : "城堡与道路";
  paint();
}
function onPeek({ count, spot }) {
  const g = net.state?.game;
  if (!stage || !g || hand.mine || count !== g.count || director.shown.tiles !== g.tiles.length) return;
  if (!spot) return stage.ghost.hide();
  stage.ghost.show({ ...spot, type: TYPES[g.current], color: seatOf(g.players[g.turn].id).color });
  stage.reveal(spot.x, spot.y);
}

listen(onState, onPeek);
connect();
stage = new Stage(document.getElementById("stage"), await loadArt());
root.textContent = "";
director = new Director(stage, { changed: refresh, popup, note, home });
hand = new Hand(stage, director, paint);
Object.assign(stage, { onHover, onTap, onFrame: chaseAll });
stage.canvas.addEventListener("contextmenu", () => { if (hand.mine) hand.rotate(); });
small.addEventListener("change", onState);
addEventListener("resize", onState);
onState();
