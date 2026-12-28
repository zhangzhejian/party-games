// 各个画面共用的部件
import { html, useEffect, useLayoutEffect, useState } from "./lib/htm.js";

export const ROLE = { host: "主持人", murderer: "凶手", accomplice: "帮凶", witness: "目击者", investigator: "调查员" };

export const isHost = (s) => s.me.id === s.hostId;
/** 能不能推进流程：主持人能；AI 主持时，在场的玩家都能 */
export const steers = (s) => isHost(s) || Boolean(s.ai && (s.phase === "lobby" ? !s.me.watch : mine(s)));
export const mine = (s) => s.players.find((p) => p.id === s.me.id);
export const nameOf = (s, id) => [...s.players, ...s.people].find((p) => p.id === id)?.name ?? "";

export function useWide() {
  const query = "(min-width: 900px)";
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setWide(list.matches);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return wide;
}

/** 大屏前没有人滚动页面：从大到小试字号，用第一个能把内容全放进一屏的 */
export function useFit(on, s) {
  useLayoutEffect(() => {
    if (!on) return undefined;
    const root = document.documentElement;
    const fits = () => [root, ...document.querySelectorAll(".evidence, .suspects")]
      .every((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth);
    const fit = () => {
      let px = Math.round(window.innerHeight / 20);
      do root.style.fontSize = `${px}px`; while (!fits() && --px > 9);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => { window.removeEventListener("resize", fit); root.style.fontSize = ""; };
  }, [on, s]);
}

/** 黄色三角立牌，就是主持人放的标记。编号是放下的先后顺序。 */
export function Tent({ no }) {
  return html`<svg class=${no ? "tent" : "tent empty"} viewBox="0 0 34 29" role="img" aria-label=${no ? `${no} 号标记` : "还没放标记"}>
    <path d="M7 1.5h20l5.5 26h-31z" />
    ${no && html`<text x="17" y="23" text-anchor="middle">${no}</text>`}
  </svg>`;
}

export function Countdown({ left, at }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((left - (Date.now() - at)) / 1000));
  return html`<span class=${seconds ? "clock" : "clock up"}>${seconds ? `${seconds} 秒` : "时间到"}</span>`;
}

// ---------- 提示板 ----------

/** 按标记的编号排，还没放标记的留在后面 */
export const byMark = (boards) => [...boards].sort((a, b) => (a.no ?? 99) - (b.no ?? 99));

/** full 显示全部 6 个词，否则只显示标记所在的那个词 */
export function Board({ b, full }) {
  if (!full) {
    return html`<li class="hint">
      <${Tent} no=${b.no} />
      <span>${b.title}</span>
      <strong>${b.pick === null ? "还没放" : b.options[b.pick]}</strong>
    </li>`;
  }
  return html`<li class="board">
    <h3>${b.title}${b.no && html`<${Tent} no=${b.no} />`}</h3>
    ${b.options.length
      ? html`<ul class="options">${b.options.map((o, i) => html`<li key=${o} class=${i === b.pick ? "picked" : ""}>${o}</li>`)}</ul>`
      : html`<p class="dim">主持人还没选用哪一块地点板</p>`}
  </li>`;
}

// ---------- 牌 ----------

/** 牌面图，文件名就是牌名。没有图的牌只显示字。 */
const Picture = ({ name }) => html`<img key=${name} src=${`cards/${encodeURIComponent(name)}.webp`} alt="" draggable=${false}
  onError=${(e) => { e.target.hidden = true; }} />`;

/** 一名玩家的 8 张牌。给了 onPick 就能选，每种各选一张。answer 用来给主持人圈出真相。 */
export function Hand({ p, pick, onPick, answer }) {
  const row = (kind, label, cards) => html`<div class=${`hand ${kind}`}>
    <span class="hand-label">${label}</span>
    ${cards.map((c) => {
      const face = html`<${Picture} name=${c} /><span>${c}</span>`;
      return onPick
        ? html`<button type="button" key=${c} class="card" aria-pressed=${pick[kind] === c} onClick=${() => onPick({ ...pick, [kind]: c })}>${face}</button>`
        : html`<span key=${c} class=${answer?.[kind] === c ? "card true" : "card"}>${face}</span>`;
    })}
  </div>`;
  return html`<div class="hands">${row("means", "手段", p.means)}${row("clue", "线索", p.clues)}</div>`;
}

/** 一张手段牌加一张线索牌 */
export const Pair = ({ means, clue }) => html`<span class="pair">
  <span class="card means"><${Picture} name=${means} /><span><small>手段</small>${means}</span></span>
  <span class="card clue"><${Picture} name=${clue} /><span><small>线索</small>${clue}</span></span>
</span>`;

/** 选牌阶段自己的牌排在最前面。给了 onPick 就能从自己的牌里选。 */
export function Suspects({ s, answer, pick, onPick, children }) {
  const me = (p) => p.id === s.me.id;
  const players = s.phase === "crime" ? [...s.players].sort((a, b) => me(b) - me(a)) : s.players;
  return html`<section class="suspects" aria-label="所有玩家的牌">
    ${players.map((p) => html`<article key=${p.id} class="paper suspect">
      <h3>
        ${p.name}
        ${me(p) && html`<small>你</small>`}
        ${!p.badge && html`<small>已指认过</small>`}
        ${!p.online && html`<small>掉线</small>`}
      </h3>
      <${Hand} p=${p} pick=${pick} onPick=${me(p) ? onPick : null} answer=${answer?.murderer === p.id ? answer : null} />
    </article>`)}
    ${children}
  </section>`;
}

/** 已经公开、但不在提示板上的信息：每次指认的组合和对错 */
export function Record({ s }) {
  if (!s.log.length) return null;
  return html`<section class="record" aria-label="已公开的记录">
    <ul>
      ${s.log.map((l) => html`<li><b>${nameOf(s, l.by)}</b>指认<b>${nameOf(s, l.target)}</b>：${l.means} + ${l.clue}，${l.ok ? "指中" : "不对"}</li>`)}
    </ul>
  </section>`;
}

// ---------- 身份 ----------

/** 按住才显示，松手就遮住，防旁边的人看到。没按住时内容不在页面里。 */
export function Peek({ label, sealed, onSeen, children }) {
  const [on, setOn] = useState(false);
  const show = (e) => { e.preventDefault(); setOn(true); };
  const hide = () => { setOn(false); if (on) onSeen?.(); };
  return html`<div class="peek">
    <div class=${on ? "secret on" : "secret"}>${on ? children : sealed}</div>
    <button type="button" class="ghost hold" aria-pressed=${on}
      onPointerDown=${show} onPointerUp=${hide} onPointerCancel=${hide} onPointerLeave=${hide}
      onContextMenu=${(e) => e.preventDefault()}
      onKeyDown=${(e) => (e.key === " " || e.key === "Enter") && show(e)} onKeyUp=${hide} onBlur=${hide}>
      ${label}
    </button>
  </div>`;
}

export function Secret({ s }) {
  const x = s.secret;
  const choosing = s.phase === "crime";
  const who = (id) => html`<b>${nameOf(s, id)}</b>`;
  const cards = x.solution && html`<b class="means">${x.solution.means}</b>和<b class="clue">${x.solution.clue}</b>`;
  const cover = choosing && !x.ready && html`<p>你也要选两张牌，但不算数，只是让人看不出谁是凶手，所以别选得太快。</p>`;
  const text = {
    murderer: () => html`
      <p>${cards ? html`你选的是${cards}。` : "先看看大家的牌，再从自己的牌里选一张手段、一张线索，它们就是真相。"}撑到调查结束没人指中，你就赢。</p>
      ${x.accomplice && html`<p>帮凶是${who(x.accomplice)}。</p>`}
      ${s.roster.includes("witness") && html`<p>就算被指中，认出目击者还能翻盘。</p>`}`,
    accomplice: () => html`
      <p>凶手是${who(x.murderer)}，${cards ? html`选的是${cards}` : "还没选好牌"}。</p>
      <p>帮凶手把大家带偏，凶手赢你就赢。</p>${cover}`,
    witness: () => html`
      <p>凶手和帮凶是${who(x.suspects[0])}和${who(x.suspects[1])}，但你不知道谁是凶手。</p>
      <p>悄悄引导大家。被凶手认出来，调查方就输了。</p>${cover}`,
    investigator: () => html`
      <p>根据提示找出凶手，还有凶手选的手段和线索。</p>
      <p>你只有 1 次指认机会。</p>${cover}`,
  }[x.role];
  return html`<h2>你是${ROLE[x.role]}</h2>${text()}`;
}

// ---------- 邀请 ----------

export function Invite({ lan }) {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const here = location.origin + location.pathname.replace(/\/$/, "");
  const urls = local ? lan : [here, ...lan.filter((u) => u !== here)];
  const [i, setI] = useState(0);
  const url = urls[i % urls.length];
  if (!url) return html`<section class="invite paper"><p>没有找到局域网地址。请先让这台电脑连上 Wi‑Fi，再刷新页面。</p></section>`;
  return html`<section class="invite paper">
    <img src=${`qr.svg?u=${encodeURIComponent(url)}`} width="220" height="220" alt="加入游戏的二维码" />
    <p>连同一个 Wi‑Fi，扫码加入<br />或者在浏览器里输入</p>
    <strong>${url.replace("http://", "")}</strong>
    ${urls.length > 1 && html`<button type="button" class="link" onClick=${() => setI(i + 1)}>打不开？换一个地址</button>`}
  </section>`;
}
