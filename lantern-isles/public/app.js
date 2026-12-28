import { html, render, useEffect, useLayoutEffect, useRef, useState } from "./lib/htm.js";
import { SHAPES, isLand } from "./shared/board.js";
import { MAX_SEATS, MIN_SEATS, RES, TARGETS } from "./shared/rules.js";
import { COLORS, SPRITE } from "./art.js";
import { isMuted, toggleMute } from "./audio.js";
import { act, claim, join, net, savedName, takeBack } from "./net.js";
import { look, nameOf, onChange, seatOf, view } from "./play.js";
import { Bystander, Cards, Discard, Dock, Fireflies, Icon, Log, Offer, Res, Rules, Seats, Sheet, Steal, Trade } from "./panels.js";
import { Board, swatch } from "./stage.js";
import { LOOK } from "./words.js";

// ---------- 门口 ----------

function Door({ s }) {
  const [name, setName] = useState(savedName()), [missing, setMissing] = useState(false), input = useRef(null);
  const submit = (e) => {
    e.preventDefault();
    if (name.trim()) return join(name.trim());
    setMissing(true);
    input.current.focus();
  };
  const full = s.seats.length >= MAX_SEATS;
  return html`<main class="door">
    <div class="backdrop" aria-hidden="true"><${Board} map=${view.map} topo=${view.topo} /></div>
    <form class="plate" onSubmit=${submit}>
      <h1>雾屿灯火</h1>
      <p><b class="mode">${look().name}</b>${look().intro(s.setup.target)}</p>
      ${s.busy && html`<button type="button" class="primary" onClick=${takeBack}>用「${s.busy}」的座位继续</button>`}
      <label for="name">你的名字</label>
      <input id="name" ref=${input} value=${name} maxlength="10" autocomplete="off" enterkeyhint="go" placeholder="大家认得出的名字"
        aria-invalid=${missing} onInput=${(e) => { setName(e.target.value); setMissing(false); }} />
      ${missing && html`<p class="warn">先写个名字</p>`}
      <button class=${s.busy ? "plain" : "primary"} disabled=${full}>${full ? "已经坐满了" : "上桌"}</button>
      <p class="dim">${s.seats.length ? `已经坐下：${s.seats.map((p) => p.name).join("、")}` : "你是第一个到的，会成为房主。"}</p>
      ${location.pathname.length > 1 && html`<a class="link" href="../">更多游戏</a>`}
    </form>
  </main>`;
}

// ---------- 大厅 ----------

function Invite({ lan }) {
  const [i, setI] = useState(0), url = lan[i % lan.length];
  if (!url) return html`<p class="warn">这台电脑没有连上局域网，其他设备进不来。</p>`;
  return html`<div class="invite"><img src=${`qr.svg?u=${encodeURIComponent(url)}`} alt="加入游戏的二维码" width="132" height="132" />
    <div><p>连同一个 Wi-Fi，扫码或打开：</p><a href=${url}>${url.replace("http://", "")}</a>
      ${lan.length > 1 && html`<button class="link" onClick=${() => setI(i + 1)}>打不开？换一个地址（${(i % lan.length) + 1}/${lan.length}）</button>`}</div></div>`;
}

/** 不能反悔的操作：点两次才生效 */
function Twice({ label, ask, onSure }) {
  const [sure, setSure] = useState(false);
  return html`<button class=${`link${sure ? " warn" : ""}`} onClick=${() => (sure ? onSure() : setSure(true))}>${sure ? ask : label}</button>`;
}

function MapCard({ s, host }) {
  const [code, setCode] = useState(null), { map } = view, { tile } = look();
  const count = (k) => map.tiles.filter((t) => t.kind === k).length;
  const use = (e) => { e.preventDefault(); act("map", { code }); setCode(null); };
  return html`<section class="chart">
    <${Board} map=${map} topo=${view.topo} />
    <div class="legend">
      <p><b>${SHAPES[map.shape] ?? "标准岛"}</b>，${map.tiles.filter(isLand).length} 块陆地 ${RES.map((r) => html`<span key=${r} title=${tile[r]}><${Res} r=${r} n=${count(r)} /></span>`)}</p>
      ${host ? html`<div class="row"><button class="primary" data-do="reroll" onClick=${() => act("map")}>换一张地图</button>
          ${map.shape && html`<label>岛形 <select value=${s.setup.shape} onChange=${(e) => act("map", { shape: e.target.value })}>
            <option value="any">随机</option>${Object.entries(SHAPES).map(([k, v]) => html`<option key=${k} value=${k}>${v}</option>`)}</select></label>`}</div>
        <form class="row" onSubmit=${use}><label>地图码 <input class="code" value=${code ?? map.code} maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false"
          onInput=${(e) => setCode(e.target.value.toUpperCase())} /></label>${code !== null && code !== map.code && html`<button class="plain">用这张</button>`}</form>`
      : html`<p class="dim">地图码 ${map.code}</p>`}
    </div>
  </section>`;
}

function Lobby({ s }) {
  const host = s.host === s.me, n = s.seats.length, away = s.seats.filter((p) => !p.bot && !p.online);
  return html`<main class="lobby">
    <${MapCard} s=${s} host=${host} />
    <section class="table">
      <h1>雾屿灯火</h1>
      <div class="modes" role="group" aria-label="玩法">${Object.entries(LOOK).map(([k, m]) => html`<button key=${k} data-mode=${k} aria-pressed=${s.setup.mode === k} disabled=${!host} onClick=${() => act("mode", { mode: k })}><b>${m.name}</b><span>${m.about}</span></button>`)}</div>
      <ul class="chairs">${s.seats.map((p) => html`<li key=${p.id} style=${swatch(p.color)} class=${p.bot || p.online ? "" : "away"}>
        <${Icon} id="i-hut" /><span class="name">${p.name}</span>
        <span class="dim">${[p.id === s.me && "你", p.id === s.host && "房主", p.bot && "AI", !p.bot && !p.online && "掉线"].filter(Boolean).join(" · ")}</span>
        ${host && p.id !== s.me && html`<button class="close" aria-label=${`移出${p.name}`} onClick=${() => act("kick", { id: p.id })}>✕</button>`}</li>`)}
        ${n < MAX_SEATS && html`<li class="vacant"><span class="dim">还能坐 ${MAX_SEATS - n} 人</span>${host && html`<button class="plain" data-do="bot" onClick=${() => act("addBot")}>加一个 AI</button>`}</li>`}</ul>
      <div class="colors" role="group" aria-label="选颜色"><span>我的颜色</span>${COLORS.map((c, i) => {
        const owner = s.seats.find((p) => p.color === i);
        return html`<button key=${i} style=${swatch(i)} aria-label=${c.name} title=${c.name} aria-pressed=${owner?.id === s.me} disabled=${owner && owner.id !== s.me} onClick=${() => act("color", { color: i })} />`;
      })}</div>
      <div class="goal" role="group" aria-label="获胜需要的分数"><span>先到</span>${TARGETS.map((t) => html`<button key=${t} aria-pressed=${s.setup.target === t} disabled=${!host} onClick=${() => act("target", { target: t })}>${t} ${look().score[0]}</button>`)}<span>获胜</span></div>
      ${host ? html`<button class="primary start" data-do="start" disabled=${n < MIN_SEATS} onClick=${() => act("start")}>${n < MIN_SEATS ? "再来 1 人或加 AI 就能开" : `${n} 人开局`}</button>`
        : html`<p class="waiting">等${seatOf(s.host)?.name ?? "房主"}开局</p>`}
      ${host && away.length > 0 && html`<p class="warn">${away.map((p) => p.name).join("、")}掉线了，现在开局可以让 AI 代打。</p>`}
      <${Invite} lan=${s.lan} />
      <button class="link" onClick=${() => act("leave")}>离开座位</button>
      ${location.pathname.length > 1 && html`<a class="link" href="../">更多游戏</a>`}
    </section>
  </main>`;
}

// ---------- 对局 ----------

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const Die = ({ n }) => html`<svg class="die" viewBox="0 0 48 48"><rect x="2" y="2" width="44" height="44" rx="10" />
  ${PIPS[n].map((i) => html`<circle key=${i} class=${n === 1 || n === 4 ? "red" : ""} cx=${12 + (i % 3) * 12} cy=${12 + Math.floor(i / 3) * 12} r=${n === 1 ? 7 : 4.4} />`)}</svg>`;

/** 滚动时不断换面，停下前最后定在真实点数上 */
function Dice() {
  const { rolling, s } = view, [face, setFace] = useState([1, 1]);
  useEffect(() => {
    if (!rolling) return;
    const spin = setInterval(() => setFace([0, 0].map(() => 1 + Math.floor(Math.random() * 6))), 75);
    const stop = setTimeout(() => { clearInterval(spin); setFace(rolling.dice); }, 760);
    return () => { clearInterval(spin); clearTimeout(stop); };
  }, [rolling?.n]);
  if (rolling) return html`<div class="dice live" key=${rolling.n}><${Die} n=${face[0]} /><${Die} n=${face[1]} /></div>`;
  const last = s.game.log.filter((e) => e.k === "roll").at(-1);
  return last ? html`<div class="dice" aria-label="上次掷出"><${Die} n=${last.dice[0]} /><${Die} n=${last.dice[1]} /><b>${last.dice[0] + last.dice[1]}</b></div>` : html`<div class="dice" />`;
}

function Result({ s, onClose }) {
  const g = s.game, rows = [...g.players].sort((a, b) => (b.id === g.winner) - (a.id === g.winner) || b.points - a.points);
  const { piece, tags, cards, sum, won } = look();
  const huts = (id, big) => g.huts.filter(([, p, b]) => p === id && b === big).length;
  return html`<${Sheet} title=${`${nameOf(g.winner)}${won}`} onClose=${onClose} kind="result">
    <table><thead><tr><th></th>${[piece.hut, piece.tower, tags.longest, tags.watch, cards.relic.name, sum].map((x) => html`<th key=${x}>${x}</th>`)}</tr></thead>
      <tbody>${rows.map((p) => html`<tr key=${p.id} class=${p.id === g.winner ? "won" : ""} style=${swatch(seatOf(p.id).color)}>
        <th><${Icon} id="i-hut" />${seatOf(p.id).name}</th>
        ${[huts(p.id, false), huts(p.id, true) * 2, g.longest === p.id ? 2 : 0, g.watch === p.id ? 2 : 0, p.relics].map((n, i) => html`<td key=${i} class=${n ? "" : "dim"}>${n || "·"}</td>`)}
        <td class="sum">${p.points}</td></tr>`)}</tbody></table>
    <p class="dim">${look().name}地图码 ${view.map.code}，${g.players.length} 人局输入它能再玩同一张图。</p>
    ${s.me && html`<div class="actions"><button class="primary" data-do="again" onClick=${() => act("again")}>再来一局，换新地图</button></div>`}
  <//>`;
}

function Game({ s }) {
  const g = s.game, mine = Boolean(s.me) && g.turn === s.me, main = mine && g.step === "main";
  const [mode, setMode] = useState(null), [sheet, setSheet] = useState(null), [side, setSide] = useState(null);
  const [, redraw] = useState(0);
  useLayoutEffect(() => { setMode(null); setSheet(null); }, [g.turn, g.step, g.phase]);
  useLayoutEffect(() => { if (sheet === "counter") setSheet(null); }, [g.offer?.id]);

  const forced = mine && { hut: "hut", bridge: "bridge", wind: "bridge", whale: "whale" }[g.step];
  const active = forced || (main ? mode : null);
  const spots = active && !view.rolling ? { [active]: g.me.spots[active] ?? [] } : null;
  const pick = (kind, at) => {
    if (kind === "whale") act("whale", { at });
    else act("build", { what: kind, at });
    setMode(null);
  };
  const close = () => setSheet(null);

  const panel = () => {
    if (view.rolling) return null;
    if (g.phase === "over") return sheet !== "hidden" && html`<${Result} s=${s} onClose=${() => setSheet("hidden")} />`;
    if (s.me && g.owed[s.me]) return html`<${Discard} key=${g.count} s=${s} />`;
    if (mine && g.step === "steal") return html`<${Steal} s=${s} />`;
    if (sheet === "cards") return html`<${Cards} s=${s} onClose=${close} />`;
    if (sheet === "trade" && main) return html`<${Trade} s=${s} onClose=${close} />`;
    if (sheet === "fly" && main) return html`<${Fireflies} onClose=${close} />`;
    if (sheet === "counter" && g.offer) return html`<${Trade} key=${g.offer.id} s=${s} counter=${g.offer} onClose=${close} />`;
    if (g.offer) return html`<${Offer} s=${s} onCounter=${() => setSheet("counter")} />`;
    return null;
  };
  const tool = (name, label, text) => html`<button class="tool" aria-pressed=${side === name} title=${label} aria-label=${label} onClick=${() => setSide(side === name ? null : name)}>${text}</button>`;
  const { banner } = view;

  return html`<div class=${`game${s.me ? "" : " bystander"}`}>
    <${Seats} s=${s} />
    <div class="field">
      <${Board} map=${view.map} topo=${view.topo} game=${g} spots=${spots} color=${s.me ? seatOf(s.me).color : 0} onPick=${pick} />
      <${Dice} />
      ${banner && html`<div class=${`banner${banner.mine ? " mine" : ""}`} key=${banner.id} role="status"><b>${banner.title}</b>${banner.text && html`<span>${banner.text}</span>`}</div>`}
      <button class="ticker" onClick=${() => setSide("log")} aria-label="打开记录"><${Log} s=${s} last=${1} /></button>
      <nav class="tools">${tool("rules", "怎么玩", "规则")}${tool("room", "房间", "房间")}${tool("log", "记录", "记录")}
        <button class="tool" aria-pressed=${!isMuted()} aria-label=${isMuted() ? "打开声音" : "关闭声音"} onClick=${() => { toggleMute(); redraw((n) => n + 1); }}><${Icon} id=${isMuted() ? "i-mute" : "i-sound"} /></button></nav>
      ${g.phase === "over" && sheet === "hidden" && html`<button class="primary recall" onClick=${close}>查看结果</button>`}
    </div>
    <aside class="side"><h2>记录</h2><${Log} s=${s} /></aside>
    ${s.me ? html`<${Dock} s=${s} mode=${main ? mode : null} setMode=${setMode} sheet=${sheet} setSheet=${setSheet} />`
      : html`<${Bystander} s=${s} name=${savedName()} onClaim=${claim} />`}
    <div class="sheets">${panel()}</div>
    ${side && html`<div class="overlay" onClick=${(e) => e.target === e.currentTarget && setSide(null)}>
      ${side === "rules" ? html`<${Rules} target=${g.target} players=${g.players.length} onClose=${() => setSide(null)} />`
        : side === "room" ? html`<${Sheet} title="邀请朋友" onClose=${() => setSide(null)}><${Invite} lan=${s.lan} /><p class="hint">开局后进来的人先旁观，可以接手 AI 或掉线玩家的座位。</p>
          ${s.host === s.me && g.phase !== "over" && html`<${Twice} label="不玩了，结束这一局" ask="再点一次：所有人回到大厅，这一局作废" onSure=${() => act("again")} />`}<//>`
        : html`<${Sheet} title="记录" onClose=${() => setSide(null)} kind="logs"><${Log} s=${s} /><//>`}</div>`}
  </div>`;
}

// ---------- 总入口 ----------

function App() {
  const { s } = view;
  if (!s) return html`<p class="splash">${net.status === "offline" ? "连不上服务器，正在重试…" : "正在靠岸…"}</p>`;
  const screen = s.game ? html`<${Game} key="game" s=${s} />` : s.me ? html`<${Lobby} s=${s} />` : html`<${Door} s=${s} />`;
  return html`${screen}
    <div class="toasts" role="alert">${view.toasts.map((t) => html`<p key=${t.id} class=${t.tone}>${t.text}</p>`)}</div>
    ${net.status === "offline" && html`<p class="lost">连接断开，正在重连…</p>`}
    ${net.status === "replaced" && html`<div class="overlay"><section class="sheet"><header><h2>座位在别处打开了</h2></header>
      <p>这个座位正在另一个页面或设备上使用。</p><div class="actions"><button class="primary" onClick=${takeBack}>切回这里</button></div></section></div>`}`;
}

document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${SPRITE}</svg>`);
const root = document.getElementById("app");
const draw = () => render(html`<${App} />`, root);
onChange(draw);
draw();
