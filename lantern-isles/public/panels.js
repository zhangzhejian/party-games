// 对局里的各种面板：手牌、建设、交易、灯语卡、丢牌、日志、规则
import { html, useState } from "./lib/htm.js";
import { HAND_LIMIT, LONG_MIN, RES, TITLE_POINTS, WATCH_MIN, covers, lacking, none, total } from "./shared/rules.js";
import { symbol } from "./art.js";
import { act, takeBack } from "./net.js";
import { look, nameOf, seatOf, toast, view } from "./play.js";
import { swatch } from "./stage.js";

// ---------- 小零件 ----------

export const Icon = ({ id }) => html`<svg class="icon" aria-hidden="true"><use href=${symbol(id, view.map.mode)} /></svg>`;
export const Res = ({ r, n, dim }) => html`<span class=${`res${dim ? " dim" : ""}`}>
  <svg role="img" aria-label=${look().res[r]}><use href=${symbol(`r-${r}`, view.map.mode)} /></svg>${n === undefined ? "" : html`<b>${n}</b>`}</span>`;
const Bag = ({ bag }) => RES.filter((r) => bag[r]).map((r) => html`<${Res} key=${r} r=${r} n=${bag[r]} />`);
/** 造价：缺的那几份会变暗 */
const Price = ({ cost, have }) => html`<span class="price">${RES.flatMap((r) =>
  Array.from({ length: cost[r] ?? 0 }, (_, i) => html`<${Res} key=${r + i} r=${r} dim=${have && have[r] <= i} />`))}</span>`;
const Who = ({ id }) => html`<b class="who" style=${swatch(seatOf(id)?.color ?? 0)}>${nameOf(id)}</b>`;

export const Sheet = ({ title, onClose, kind = "", children }) => html`<section class=${`sheet ${kind}`} role="dialog" aria-label=${title}>
  <header><h2>${title}</h2>${onClose && html`<button class="close" aria-label="关闭" onClick=${onClose}>✕</button>`}</header>
  ${children}
</section>`;

/** 五种资源各选几份。max(r) 是这种资源最多选几份，note(r) 是下面的小字 */
function Picker({ bag, set, max, note, label }) {
  return html`<div class="picker" role="group" aria-label=${label}>${RES.map((r) => html`<div key=${r} class=${`pick${bag[r] ? " on" : ""}`}>
    <button class="plus" disabled=${bag[r] >= max(r)} aria-label=${`${label}：${look().res[r]}加 1`} data-pick=${r}
      onClick=${() => set({ ...bag, [r]: bag[r] + 1 })}><${Res} r=${r} /><span>${look().res[r]}</span>${bag[r] > 0 && html`<b>${bag[r]}</b>`}</button>
    <button class="minus" disabled=${!bag[r]} aria-label=${`${label}：${look().res[r]}减 1`} onClick=${() => set({ ...bag, [r]: bag[r] - 1 })}>−</button>
    ${note && html`<small>${note(r)}</small>`}
  </div>`)}</div>`;
}

const PickOne = ({ onPick, note }) => html`<div class="picker one">${RES.map((r) => html`<div key=${r} class="pick">
  <button class="plus" data-pick=${r} onClick=${() => onPick(r)}><${Res} r=${r} /><span>${look().res[r]}</span></button>
  ${note && html`<small>${note(r)}</small>`}</div>`)}</div>`;

// ---------- 玩家列表 ----------

export function Seats({ s }) {
  const g = s.game, { cards, piece, sum, tags } = look();
  return html`<ul class="seats" data-n=${g.players.length}>${g.players.map((p) => {
    const seat = seatOf(p.id), me = p.id === s.me, now = g.waiting.includes(p.id);
    const stat = (icon, n, name, gold) => html`<span class=${gold ? "gold" : ""} title=${name} aria-label=${`${name} ${n}`}><${Icon} id=${icon} />${n}</span>`;
    return html`<li key=${p.id} class=${`${now ? "now" : ""} ${me ? "me" : ""}`} style=${swatch(seat.color)} data-seat=${p.id}>
      <div class="top"><span class="name">${seat.name}</span>${me && html`<span class="you">你</span>`}
        ${seat.bot || seat.auto ? html`<span class="tag" title=${seat.auto ? "AI 代打中" : "AI 玩家"}><${Icon} id="i-bot" />${seat.auto && html`<em>代打</em>`}</span>`
          : !seat.online && html`<span class="tag off">掉线</span>`}
        <span class="points" title=${sum}><${Icon} id="i-flame" /><b>${me ? g.me.points : p.points}</b></span></div>
      <div class="stats"><span title="手牌" aria-label=${`手牌 ${p.hand}`} data-count><${Icon} id="i-hand" />${p.hand}</span>
        ${stat("i-card", p.cards, piece.card)}${stat("i-long", p.span, `最长的连续${piece.bridge}`, g.longest === p.id)}${stat("i-horn", p.horns, `打出「${cards.horn.name}」的次数`, g.watch === p.id)}</div>
      ${(g.longest === p.id || g.watch === p.id) && html`<div class="titles">${g.longest === p.id && html`<em>${tags.longest} +${TITLE_POINTS}</em>`}${g.watch === p.id && html`<em>${tags.watch} +${TITLE_POINTS}</em>`}</div>`}
    </li>`;
  })}</ul>`;
}

// ---------- 底栏 ----------

function promptOf(s, mode) {
  const g = s.game, R = look(), who = nameOf(g.turn);
  if (g.phase === "over") return `${nameOf(g.winner)}${R.won}`;
  if (g.step === "discard")
    return g.owed[s.me] ? `手牌超过 ${HAND_LIMIT} 张，要丢掉 ${g.owed[s.me]} 份` : `等${Object.keys(g.owed).map(nameOf).join("、")}丢牌`;
  if (g.turn !== s.me) return g.step === "main" ? `${who}正在交易和建设`
    : `等${who}${{ ...R.wait, roll: "掷骰子", steal: "选人拿资源" }[g.step]}`;
  if (mode && g.step === "main") return R.pick[mode];
  return {
    hut: g.huts.length >= g.players.length ? R.second : R.first,
    bridge: R.link,
    roll: g.me.cards.some((c) => c.kind !== "relic" && !c.fresh) ? `掷骰子，也可以先打${R.piece.card}` : "掷骰子，看哪些地块产出",
    whale: R.chase,
    steal: "从谁手里拿 1 份资源？",
    wind: R.free(g.free),
    main: "交易、建设，做完就结束回合",
  }[g.step];
}

function Prompt({ s, mode, setMode }) {
  const g = s.game, mine = g.turn === s.me;
  const gone = g.waiting.map(seatOf).filter((p) => !p.bot && !p.online && !p.auto);
  const main = () => {
    if (!mine || view.rolling || g.phase === "over") return null;
    if (g.step === "roll") return html`<button class="primary big" data-do="roll" onClick=${() => act("roll")}>掷骰子</button>`;
    if (g.step === "wind") return html`<button class="plain" onClick=${() => act("skip")}>${look().skip}</button>`;
    if (g.step !== "main") return null;
    if (mode) return html`<button class="plain" onClick=${() => setMode(null)}>取消</button>`;
    return html`<button class="primary big" data-do="end" onClick=${() => act("end")}>结束回合</button>`;
  };
  return html`<div class="prompt"><p>${promptOf(s, mode)}${gone.length > 0 && html`<em>（掉线了）</em>`}</p>
    ${s.me && gone.map((p) => html`<button class="plain" key=${p.id} onClick=${() => act("auto", { id: p.id })}>让 AI 替${p.name}走</button>`)}${main()}</div>`;
}

export function Dock({ s, mode, setMode, sheet, setSheet }) {
  const g = s.game, me = g.me, my = g.players.find((p) => p.id === s.me), main = g.turn === s.me && g.step === "main";
  const { res, piece, cost, flies, bank, why } = look();
  const late = () => toast(g.turn === s.me ? "先掷骰子" : "还没轮到你");

  const build = (what) => {
    const short = lacking(me.res, cost[what]), spots = me.spots[what]?.length;
    const ready = main && !total(short) && spots;
    const tap = () => {
      if (!main) return late();
      if (total(short)) return toast(`还差${RES.filter((r) => short[r]).map((r) => ` ${short[r]} 份${res[r]}`).join("、")}`);
      if (!spots) return toast(my.left[what] ? why[what] : `${piece[what]}已经用完了`);
      setSheet(null);
      setMode(mode === what ? null : what);
    };
    return html`<button class=${`build${ready ? " ready" : ""}${mode === what ? " on" : ""}`} data-do=${what} onClick=${tap}>
      <span class="what"><${Icon} id=${`i-${what}`} />${piece[what]}<small>剩 ${my.left[what]}</small></span><${Price} cost=${cost[what]} have=${me.res} /></button>`;
  };
  const toggle = (name) => { setMode(null); setSheet(sheet === name ? null : name); };
  const canBuy = main && g.deck > 0 && covers(me.res, cost.card), playable = me.canPlay && me.cards.some((c) => c.kind !== "relic" && !c.fresh);

  return html`<footer class="dock" style=${swatch(seatOf(s.me).color)}>
    <${Prompt} s=${s} mode=${mode} setMode=${setMode} />
    <div class="hand" data-n=${flies ? 6 : 5}>${RES.map((r) => html`<div key=${r} class=${`stack${me.res[r] ? "" : " empty"}`} data-hand=${r}>
        <${Res} r=${r} /><b>${me.res[r]}</b><span>${res[r]}</span></div>`)}
      ${flies > 0 && html`<button class=${`stack flies${my.flies >= flies && main ? " ready" : ""}`} data-hand="fly" title="萤火虫"
        onClick=${() => (my.flies < flies ? toast(`${flies} 只萤火虫可以换 1 份资源，你有 ${my.flies} 只`, "good") : main ? toggle("fly") : late())}>
        <${Icon} id="i-fly" /><b>${my.flies}</b><span>萤火虫</span></button>`}</div>
    <div class="builds">${["bridge", "hut", "tower"].map(build)}
      <button class=${`build${canBuy || playable ? " ready" : ""}${sheet === "cards" ? " on" : ""}`} data-do="cards" onClick=${() => toggle("cards")}>
        <span class="what"><${Icon} id="i-card" />${piece.card}${me.cards.length > 0 && html`<small class="badge">${me.cards.length}</small>`}</span><${Price} cost=${cost.card} have=${me.res} /></button>
      <button class=${`build${main && total(me.res) ? " ready" : ""}${sheet === "trade" ? " on" : ""}`} data-do="trade" onClick=${() => (main ? toggle("trade") : late())}>
        <span class="what"><${Icon} id="i-trade" />交易</span><span class="sub">玩家 / ${bank}</span></button></div>
  </footer>`;
}

/** 旁观者的底栏：开局后可以接手 AI 或掉线玩家的座位 */
export function Bystander({ s, name, onClaim }) {
  const free = s.seats.filter((p) => p.bot || !p.online);
  const [typed, setTyped] = useState(name);
  return html`<footer class="dock watch"><div class="prompt"><p>你在旁观。${promptOf(s)}</p>
      ${s.busy && html`<button class="primary" onClick=${takeBack}>用「${s.busy}」的座位继续</button>`}</div>
    ${free.length > 0 && s.game.phase !== "over" && html`<div class="claim">
      <span>想上桌？</span>${free.some((p) => p.bot) && html`<input value=${typed} maxlength="10" aria-label="你的名字" placeholder="你的名字" onInput=${(e) => setTyped(e.target.value)} />`}
      ${free.map((p) => html`<button class="plain" key=${p.id} onClick=${() => onClaim(p.id, typed)}>${p.bot ? `接手 ${p.name}（AI）` : `我是${p.name}，回到座位`}</button>`)}</div>`}
  </footer>`;
}

// ---------- 交易 ----------

/** counter 有值时是在对别人的提议还价 */
export function Trade({ s, counter, onClose }) {
  const me = s.game.me, R = look();
  const [give, setGive] = useState(counter ? counter.want : none());
  const [want, setWant] = useState(counter ? counter.give : none());
  const out = total(give), back = total(want), clash = RES.find((r) => give[r] && want[r]);
  const ready = out > 0 && back > 0 && !clash && covers(me.res, give);
  const whole = RES.every((r) => give[r] % me.rates[r] === 0), worth = RES.reduce((n, r) => n + give[r] / me.rates[r], 0);
  const dry = RES.find((r) => want[r] > (s.game.bank?.[r] ?? 9)); // 银行拿不出这么多
  const bank = ready && whole && worth === back && !dry;
  const send = (a, m) => { act(a, m); onClose(); };
  const hint = clash ? `${R.res[clash]}不能同时给出又换回`
    : counter ? "改好数量后还价，对方可以直接接受"
    : bank ? `这样换，${R.bank}现在就收`
    : dry && worth === back ? `${R.bank}只剩 ${s.game.bank[dry]} 份${R.res[dry]}，可以问问其他玩家`
    : out > 0 && whole ? `这些能从${R.bank}换回 ${worth} 份` : `和${R.bank}换要按图标下面的汇率给，占住${R.port}旁的路口会更便宜`;
  return html`<${Sheet} title=${counter ? `向${nameOf(counter.p)}还价` : "交易"} onClose=${onClose} kind="trade">
    <h3>我给出</h3>
    <${Picker} label="给出" bag=${give} set=${setGive} max=${(r) => me.res[r]} note=${(r) => (counter ? `有 ${me.res[r]}` : `${me.rates[r]} 换 1`)} />
    <h3>我想要</h3>
    <${Picker} label="想要" bag=${want} set=${setWant} max=${() => 9} />
    <p class="hint">${hint}</p>
    <div class="actions">${counter
      ? html`<button class="primary" disabled=${!ready} onClick=${() => send("reply", { id: counter.id, ok: true, give: want, want: give })}>还价</button>`
      : html`<button class="plain" disabled=${!bank} data-do="bank" onClick=${() => send("bank", { give, want })}>和${R.bank}换</button>
        <button class="primary" disabled=${!ready} data-do="offer" onClick=${() => send("offer", { give, want })}>向大家提议</button>`}</div>
  <//>`;
}

export function Offer({ s, onCounter }) {
  const g = s.game, o = g.offer, mine = o.p === s.me;
  if (mine) {
    return html`<${Sheet} title="你的提议" kind="offer">
      <p class="swap"><${Bag} bag=${o.give} /><i>换</i><${Bag} bag=${o.want} /></p>
      <ul class="replies">${g.players.filter((p) => p.id !== s.me).map((p) => {
        const r = o.replies[p.id];
        return html`<li key=${p.id}><${Who} id=${p.id} />
          ${r === undefined ? html`<span class="dim">在想…</span>` : !r ? html`<span class="dim">不换</span>`
            : html`<span>${r.counter ? html`还价：你给 <${Bag} bag=${r.give} /> 得 <${Bag} bag=${r.want} />` : "愿意"}</span>
              <button class="primary" data-do="deal" disabled=${!covers(g.me.res, r.give)} onClick=${() => act("deal", { with: p.id })}>成交</button>`}</li>`;
      })}</ul>
      <div class="actions"><button class="plain" onClick=${() => act("withdraw")}>收回提议</button></div>
    <//>`;
  }
  const reply = o.replies[s.me], able = s.me && covers(g.me.res, o.want);
  return html`<${Sheet} title=${`${nameOf(o.p)}想和大家换`} kind="offer">
    <p class="swap">${s.me ? "你给" : "收"} <${Bag} bag=${o.want} /><i>得</i><${Bag} bag=${o.give} /></p>
    ${s.me && html`<div class="actions">
      ${reply ? html`<span class="dim">${reply.counter ? "已还价" : "已答应"}，等${nameOf(o.p)}决定</span>` : reply === null && html`<span class="dim">已拒绝</span>`}
      <button class="plain" disabled=${reply === null} onClick=${() => act("reply", { id: o.id, ok: false })}>不换</button>
      <button class="plain" disabled=${!total(g.me.res)} onClick=${onCounter}>还价</button>
      ${(!reply || reply.counter) && html`<button class="primary" disabled=${!able} data-do="accept" onClick=${() => act("reply", { id: o.id, ok: true })}>${able ? "答应" : "资源不够"}</button>`}
    </div>`}
  <//>`;
}

// ---------- 必须处理的步骤 ----------

export function Discard({ s }) {
  const need = s.game.owed[s.me], [bag, setBag] = useState(none()), n = total(bag);
  return html`<${Sheet} title=${`掷出 7，丢掉 ${need} 份`} kind="must">
    <${Picker} label="丢掉" bag=${bag} set=${setBag} max=${(r) => (n >= need ? bag[r] : s.game.me.res[r])} note=${(r) => `有 ${s.game.me.res[r]}`} />
    <div class="actions"><span class="dim">已选 ${n} / ${need}</span>
      <button class="primary" data-do="discard" disabled=${n !== need} onClick=${() => act("discard", { res: bag })}>丢掉</button></div>
  <//>`;
}

export const Steal = ({ s }) => html`<${Sheet} title="从谁手里拿 1 份资源？" kind="must">
  <div class="victims">${s.game.me.spots.steal.map((id) => html`<button key=${id} class="victim" data-do="steal" style=${swatch(seatOf(id).color)}
    onClick=${() => act("steal", { from: id })}><b>${nameOf(id)}</b><span>${s.game.players.find((p) => p.id === id).hand} 张手牌</span></button>`)}</div>
<//>`;

export const Fireflies = ({ onClose }) => html`<${Sheet} title=${`${look().flies} 只萤火虫换 1 份资源`} onClose=${onClose}>
  <${PickOne} onPick=${(res) => { act("fly", { res }); onClose(); }} /><//>`;

// ---------- 发展卡 / 灯语卡 ----------

const CARD_ICON = { horn: "i-horn", wind: "i-bridge", tide: "i-hand", fair: "i-trade", relic: "i-flame" };

export function Cards({ s, onClose }) {
  const g = s.game, me = g.me, main = g.turn === s.me && g.step === "main";
  const { cards, piece, cost, bank, fair, sum } = look();
  const [picking, setPicking] = useState(null), [take, setTake] = useState(none());
  const play = (kind, m) => { act("card", { kind, ...m }); onClose(); };
  if (picking === "tide") {
    return html`<${Sheet} title=${`${cards.tide.name}：从${bank}任选 2 份`} onClose=${() => setPicking(null)}>
      <${Picker} label="拿取" bag=${take} set=${setTake} max=${(r) => (total(take) >= 2 ? take[r] : Math.min(2, g.bank?.[r] ?? 2))} />
      <div class="actions"><span class="dim">已选 ${total(take)} / 2</span>
        <button class="primary" disabled=${total(take) !== 2} onClick=${() => play("tide", { take })}>打出</button></div><//>`;
  }
  if (picking === "fair") {
    return html`<${Sheet} title=${`${cards.fair.name}：收哪种资源？${fair < Infinity ? `每人最多交 ${fair} 份` : "别人要全部交出"}`} onClose=${() => setPicking(null)}>
      <${PickOne} onPick=${(res) => play("fair", { res })} /><//>`;
  }
  const kinds = Object.keys(cards).filter((k) => me.cards.some((c) => c.kind === k));
  const buy = main && g.deck > 0 && covers(me.res, cost.card);
  return html`<${Sheet} title=${piece.card} onClose=${onClose} kind="cards">
    <div class="buy"><span>花 <${Price} cost=${cost.card} have=${me.res} /> 抽一张，牌堆剩 ${g.deck} 张</span>
      <button class="primary" data-do="buy" disabled=${!buy} onClick=${() => { act("buy"); onClose(); }}>抽一张</button></div>
    ${!kinds.length && html`<p class="hint">你还没有${piece.card}。会抽到${Object.values(cards).map((c) => `「${c.name}」`).join("")}中的一种。</p>`}
    <ul class="cards">${kinds.map((k) => {
      const own = me.cards.filter((c) => c.kind === k), old = own.some((c) => !c.fresh);
      const why = k === "relic" ? `已计入你的${sum}` : !old ? "下回合才能打" : g.turn !== s.me ? "轮到你时可打" : me.canPlay ? "" : "这回合打过一张了";
      return html`<li key=${k} class=${`card ${k}`}><${Icon} id=${CARD_ICON[k]} /><div><h3>${cards[k].name}${own.length > 1 && ` × ${own.length}`}</h3><p>${cards[k].text}</p></div>
        ${why ? html`<span class="dim">${why}</span>` : html`<button class="primary" data-play=${k} onClick=${() => (k === "tide" || k === "fair" ? setPicking(k) : play(k))}>打出</button>`}</li>`;
    })}</ul>
  <//>`;
}

// ---------- 日志 ----------

const list = (bag) => html`<${Bag} bag=${bag} />`;

function describe(e) {
  const who = html`<${Who} id=${e.p} />`, R = look();
  switch (e.k) {
    case "turn": return html`<span class="rule">${who}的回合</span>`;
    case "roll": return html`${who} 掷出 <b class="sum">${e.dice[0] + e.dice[1]}</b>`;
    case "hut": case "bridge": case "tower": return html`${who} ${R.did[e.k]}`;
    case "discard": return html`${who} 丢掉 ${list(e.bag)}`;
    case "whale": return html`${R.whale}来到${view.map.tiles[e.at].n ? ` ${view.map.tiles[e.at].n} 点的` : ""}${R.tile[view.map.tiles[e.at].kind]}`;
    case "steal": return html`${who} 从 <${Who} id=${e.from} /> 手里拿走 ${e.res ? html`<${Res} r=${e.res} />` : "1 份资源"}`;
    case "bank": return html`${who} 用 ${list(e.give)} 从${R.bank}换了 ${list(e.want)}`;
    case "offer": return html`${who} 想用 ${list(e.give)} 换 ${list(e.want)}`;
    case "deal": return html`${who} 用 ${list(e.give)} 和 <${Who} id=${e.with} /> 换了 ${list(e.want)}`;
    case "buy": return html`${who} 抽了一张${R.piece.card}${e.kind ? `「${R.cards[e.kind].name}」` : ""}`;
    case "fly": return html`${who} 用萤火虫换了 <${Res} r=${e.res} />`;
    case "card": return html`${who} 打出「${R.cards[e.kind].name}」${e.bag ? list(e.bag) : e.res ? html`<${Res} r=${e.res} n=${e.taken.reduce((n, t) => n + t.n, 0)} />` : ""}`;
    case "title": return e.p ? html`${who} 拿到「${R.titles[e.title]}」` : html`<${Who} id=${e.from} /> 失去「${R.titles[e.title]}」`;
    case "over": return html`${who} ${R.won}`;
    case "gain": {
      const sums = {};
      for (const g of e.gains) (sums[g.p] ??= none())[g.res] += g.n;
      const rows = Object.entries(sums).map(([id, bag]) => html`<span key=${id}><${Who} id=${id} /> 得 ${list(bag)}</span>`);
      if (e.fogged) rows.push(html`<span class="dim">${R.whale}压住的地块没有产出</span>`);
      if (e.short?.length) rows.push(html`<span class="dim">${R.bank}的${e.short.map((r) => R.res[r]).join("、")}不够分</span>`);
      return rows.length ? rows : html`<span class="dim">没有人拿到资源</span>`;
    }
  }
  return null;
}

export function Log({ s, last }) {
  const rows = s.game.log.map((e) => ({ n: e.n, k: e.k, body: describe(e) })).filter((r) => r.body);
  return html`<ol class="log">${(last ? rows.slice(-last) : rows).reverse().map((r) => html`<li key=${r.n} class=${`e-${r.k}`}>${r.body}</li>`)}</ol>`;
}

// ---------- 规则 ----------

/** 规则说明里各玩法自己的部分，按显示顺序：[标题, ...段落] */
const GUIDE = {
  classic: (R) => [
    ["开局", "每人轮流放两座村庄，各接一条路。第二轮倒着来，第二座村庄旁边每块地送 1 份资源。"],
    ["强盗", `掷出 7 时，手牌超过 ${HAND_LIMIT} 张的人丢掉一半。然后掷骰子的人把强盗移到另一块地，从旁边一位玩家手里随机拿 1 份资源。强盗停着的地块不产出。`],
    ["银行和港口", "和银行换，默认 4 份同种资源换 1 份。村庄或城市建在港口旁的路口，汇率变成船帆上写的 3:1 或 2:1。",
      `每种资源一共 ${R.supply[0]} 份（5 到 6 人 ${R.supply[1]} 份）。银行不够分给所有人时，这种资源这次谁都拿不到。`],
  ],
  isles: (R) => [
    ["雾鲸", `掷出 7 时，手牌超过 ${HAND_LIMIT} 张的人丢掉一半。然后掷骰子的人把雾鲸赶到另一块地，从旁边一位玩家手里拿 1 份资源。雾鲸停着的地块不产出。`,
      `雾鲸怕光：一块地被 ${R.lit} 座灯围住，它就进不去。`],
    ["萤火虫", `掷骰子后你什么都没拿到，就得 1 只萤火虫（掷出 7 除外）。${R.flies} 只换 1 份任意资源。`],
    ["商船和浅滩", "和仓库换，默认 4 份同种资源换 1 份。灯立在商船旁的路口，汇率变成船帆上写的 3:1 或 2:1。",
      "浅滩不产出，但能沿着它的边搭栈桥，去对面的岛。"],
  ],
};

export function Rules({ target, players, onClose }) {
  const R = look(), { piece, titles, score } = R, big = players > 4 ? 1 : 0;
  const cost = (k, note) => html`<tr key=${k}><th><${Icon} id=${`i-${k}`} />${piece[k]}</th><td><${Price} cost=${R.cost[k]} /></td><td>${note}</td></tr>`;
  return html`<${Sheet} title=${`怎么玩（${R.name}）`} onClose=${onClose} kind="rules"><div class="scroll">
    <p>轮到自己时达到 <b>${target}</b> ${score}就获胜。</p>
    <h3>一个回合</h3>
    <ol><li><b>掷骰子。</b>点数相同的地块产出资源：旁边每座${piece.hut}得 1 份，每座${piece.tower}得 2 份。所有人都能拿。</li>
      <li><b>交易和建设。</b>可以和其他玩家换，也可以和${R.bank}换，次数不限。</li><li><b>结束回合。</b></li></ol>
    <h3>造什么</h3>
    <table><tbody>${cost("bridge", `从自己的${piece.bridge}、${piece.hut}或${piece.tower}往外接`)}${cost("hut", `1 ${score}，和别的${piece.hut}、${piece.tower}至少隔一个路口`)}${cost("tower", `2 ${score}，由${piece.hut}升级，产出翻倍`)}${cost("card", "随机抽一张，下回合起可以打")}</tbody></table>
    ${(GUIDE[view.map.mode] ?? GUIDE.isles)(R).map(([title, ...lines]) => html`<h3 key=${title}>${title}</h3>${lines.map((x) => html`<p>${x}</p>`)}`)}
    <h3>两个称号，各 +${TITLE_POINTS} ${score}</h3>
    <p><b>${titles.longest}</b>：连续${piece.bridge}最长，至少 ${LONG_MIN} 段。<b>${titles.watch}</b>：打出「${R.cards.horn.name}」最多，至少 ${WATCH_MIN} 张。被别人超过就易主。</p>
    <h3>${piece.card}</h3>
    <p>每回合最多打 1 张，掷骰子之前也能打。这一局一共 ${Object.values(R.cards).reduce((n, c) => n + c.count[big], 0)} 张。</p>
    <ul>${Object.entries(R.cards).map(([k, c]) => html`<li key=${k}><b>${c.name}</b>（${c.count[big]} 张）：${c.text}</li>`)}</ul>
  </div><//>`;
}
