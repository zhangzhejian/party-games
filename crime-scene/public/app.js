import { html, render, useEffect, useRef, useState } from "./lib/htm.js";
import { join, net, onChange, savedName, send, takeBack } from "./net.js";
import { Board, Countdown, Hand, Invite, Pair, Peek, ROLE, Record, Secret, Suspects, Tent, byMark, isHost, mine, nameOf, steers, useFit, useWide } from "./parts.js";
import { Answer, Cast, HostBar, Marking, StepButton, Steps } from "./host.js";

// ---------- 门口 ----------

function Door({ d }) {
  const [name, setName] = useState(savedName());
  const [missing, setMissing] = useState(false);
  const input = useRef(null);
  const enter = (as) => {
    if (as !== "watch" && !name.trim()) { setMissing(true); input.current.focus(); return; }
    join(name.trim() || "大屏", as);
  };
  const lobby = d.phase === "lobby";
  const needHost = lobby && !(d.host && d.hostOnline);
  return html`<main class="door">
    <section class="intro">
      <h1>犯罪现场</h1>
      <ol>
        <li><${Tent} no=${1} /><p>主持人知道凶手是谁、用了什么手段、留下了什么线索，但不能说。</p></li>
        <li><${Tent} no=${2} /><p>主持人在提示板上放标记，每块板只能选一个最接近的词。</p></li>
        <li><${Tent} no=${3} /><p>其他人边讨论边指认。凶手就在你们中间，也在一起讨论。</p></li>
      </ol>
    </section>
    <form class="entry" onSubmit=${(e) => { e.preventDefault(); enter("player"); }}>
      ${d.busy && html`<button type="button" class="primary" onClick=${takeBack}>用「${d.busy}」的座位继续</button>`}
      <label for="name">你的名字</label>
      <input id="name" ref=${input} value=${name} maxlength="16" autocomplete="off" enterkeyhint="go" placeholder="大家认得出的名字"
        aria-invalid=${missing} onInput=${(e) => { setName(e.target.value); setMissing(false); }} />
      ${missing && html`<p class="warn">先写个名字</p>`}
      <div class="actions">
        ${needHost && html`<button type="button" class="ghost" onClick=${() => enter("host")}>我来主持</button>`}
        <button class=${d.busy ? "ghost" : "primary"}>加入游戏</button>
      </div>
      <p class="dim">${!lobby ? "这一局已经开始。现在加入先旁观，下一局再上桌。"
        : needHost ? `还没有主持人。需要 1 名主持人和 3 到 11 名玩家。${d.aiReady ? "人不够时，进大厅后可以让 AI 主持。" : ""}`
        : `主持人：${d.host}。已有 ${d.count} 人在场。`}</p>
      <button type="button" class="link" onClick=${() => enter("watch")}>只看公共画面，适合投到电视上</button>
      ${location.pathname.length > 1 && html`<a class="link" href="../">更多游戏</a>`}
    </form>
    <${Invite} lan=${d.lan} />
  </main>`;
}

// ---------- 大厅 ----------

function Lobby({ s }) {
  const host = s.people.find((p) => p.id === s.hostId);
  const hosting = isHost(s), steering = steers(s);
  const { min, max, extras } = s.limits;
  const seated = s.people.filter((p) => p.id !== s.hostId && !p.watch);
  const n = seated.filter((p) => p.online).length;
  const count = (role) => s.roster.filter((r) => r === role).length;
  const roster = ["murderer", "accomplice", "witness", "investigator"].filter(count).map((r) => `${ROLE[r]}\u00a0${count(r)}`).join("、");
  const set = (m) => send({ t: "set", ...m });

  return html`<main class="lobby">
    <section class="people">
      <h1>大厅</h1>
      ${s.ai
        ? html`<p class="lead">主持人：<b>AI</b>。它知道真相，只会在提示板上放标记，听不到你们说话。</p>`
        : host
        ? html`<p class="lead">主持人：<b>${host.name}</b>${hosting ? "（你）" : ""}${host.online ? "" : "（掉线）"}</p>`
        : html`<p class="lead">还没有主持人。主持人不参加猜凶手，负责给提示和推进流程。</p>`}
      ${!hosting && !host?.online && html`<div class="actions">
        <button type="button" class="primary" onClick=${() => send({ t: "takeHost" })}>我来主持</button>
        ${s.aiReady && html`<button type="button" class="ghost" onClick=${() => send({ t: "aiHost" })}>让 AI 主持</button>`}
      </div>`}
      ${(hosting || s.ai) && html`<div class="actions">
        ${hosting && html`<button type="button" class="link" onClick=${() => send({ t: "dropHost" })}>换别人主持</button>`}
        ${hosting && s.aiReady && html`<button type="button" class="link" onClick=${() => send({ t: "aiHost" })}>让 AI 主持，我也来玩</button>`}
        ${s.ai && html`<button type="button" class="link" onClick=${() => send({ t: "takeHost" })}>不用 AI，我来主持</button>`}
      </div>`}

      <h2>玩家 ${n} 人</h2>
      ${seated.length === 0 && html`<p class="dim">还没有玩家。让大家扫码加入。</p>`}
      <ul class="names">
        ${s.people.filter((p) => p.id !== s.hostId).map((p) => html`<li key=${p.id} class=${p.online && !p.watch ? "" : "away"}>
          <b>${p.name}</b>
          ${p.id === s.me.id && html`<small>你</small>`}
          ${p.watch && html`<small>旁观</small>`}
          ${!p.online && html`<small>掉线</small>`}
          ${hosting && html`<button type="button" aria-label=${`移出${p.name}`} onClick=${() => send({ t: "kick", id: p.id })}>移出</button>`}
        </li>`)}
      </ul>

      ${n >= min && n <= max && html`<p>这局的身份：${roster}。</p>`}
      ${steering && html`<fieldset>
        <legend>本局设置</legend>
        <label class="toggle"><input type="checkbox" checked=${n >= extras && s.settings.accomplice} disabled=${n < extras}
          onChange=${(e) => set({ accomplice: e.target.checked })} /><span><b>帮凶</b>知道凶手是谁，帮凶手打掩护</span></label>
        <label class="toggle"><input type="checkbox" checked=${n >= extras && s.settings.accomplice && s.settings.witness} disabled=${n < extras || !s.settings.accomplice}
          onChange=${(e) => set({ witness: e.target.checked })} /><span><b>目击者</b>知道凶手和帮凶是哪两个人，但分不清谁是谁</span></label>
        ${n < extras && html`<p class="dim">${extras} 名玩家起才能加帮凶和目击者。</p>`}
        <div class="seconds" role="group" aria-label="每人发言时间">
          <span>每人发言</span>
          ${[30, 60, 90].map((v) => html`<button type="button" key=${v} aria-pressed=${s.settings.seconds === v} onClick=${() => set({ seconds: v })}>${v} 秒</button>`)}
        </div>
      </fieldset>`}

      ${steering
        ? html`<button type="button" class="primary wide" disabled=${n < min || n > max} onClick=${() => send({ t: "start" })}>
            ${n < min ? `还差 ${min - n} 名玩家` : n > max ? `最多 ${max} 名玩家，请多出来的人改旁观` : "开始这一局"}
          </button>`
        : html`<p class="dim">${s.ai ? "人齐后由玩家开始。" : host ? "人齐后由主持人开始。" : "有人主持后才能开始。"}</p>`}
      ${!hosting && html`<div class="actions">
        <button type="button" class="link" onClick=${() => send({ t: "watch", on: !s.me.watch })}>${s.me.watch ? "我也要玩" : "这局只旁观"}</button>
        <button type="button" class="link" onClick=${() => send({ t: "leave" })}>退出</button>
      </div>`}
      ${location.pathname.length > 1 && html`<a class="link" href="../">更多游戏</a>`}
    </section>
    <${Invite} lan=${s.lan} />
  </main>`;
}

// ---------- 对局 ----------

function statusOf(s) {
  if (s.phase === "crime") return "大家正在选牌";
  if (s.ai?.stuck) return "AI 主持人没有响应";
  if (s.placing && s.round > 1) return `${s.ai ? "AI " : ""}主持人正在给新提示板「${s.boards[s.boards.length - 1].title}」放标记`;
  if (s.placing && s.ai && !s.marks) return "AI 主持人正在看现场，大约要 10 秒";
  if (s.placing) return `${s.ai ? "AI " : ""}主持人正在放标记，${s.boards.filter((b) => b.pick !== null).length}/${s.boards.length}`;
  if (s.speech) {
    const id = s.speech.order[s.speech.i];
    return html`${id === s.me.id ? "轮到你发言" : html`<b>${nameOf(s, id)}</b> 正在发言`} <${Countdown} left=${s.speech.left} at=${net.at} />`;
  }
  if (!s.spoken) return "标记放完了，自由讨论";
  return s.round < s.rounds ? "这一轮发言结束" : "最后一轮发言结束，要指认就趁现在";
}

function Top({ s }) {
  return html`<header class="top">
    <strong>${s.phase === "crime" ? "案发当晚" : html`第 ${s.round} 轮<small>共 ${s.rounds} 轮</small>`}</strong>
    <p aria-live="polite">${statusOf(s)}</p>
    ${(isHost(s) || (s.phase === "crime" && steers(s))) && html`<${Quit} />`}
  </header>`;
}

const Quit = () => html`<${StepButton} kind="link" label="结束本局" ask="确定结束？" m=${{ t: "toLobby" }} />`;

function Crime({ s }) {
  const me = mine(s);
  const [seen, setSeen] = useState(false);
  const [pick, setPick] = useState({ means: null, clue: null });
  if (isHost(s)) return html`<main class="crime"><${Top} s=${s} /><${Cast} s=${s} /><${HostBar} s=${s} /></main>`;
  const done = s.secret?.ready; // 自己选好了，在等别人
  const ready = pick.means && pick.clue;
  return html`<main class="table">
    <section class="evidence">
      <${Top} s=${s} />
      ${me && !seen && !done
        ? html`<${Peek} label="按住这里，看你的身份" onSeen=${() => setSeen(true)}
            sealed=${html`<p>你的身份在这里<br />别让旁边的人看到</p>`}><${Secret} s=${s} /><//>`
        : html`<p class="lead">${done ? "你选好了。等所有人选好，就开始第 1 轮。" : "每个人都要选牌，只有凶手选的算数。先看看大家的牌，别看旁边的屏幕。"}</p>`}
    </section>
    <${Suspects} s=${s} pick=${pick} onPick=${seen && !done ? setPick : null} />
    ${me && (seen || done) && html`<${PlayerBar} s=${s}>
      <button type="button" class="primary" disabled=${done || !ready} onClick=${() => send({ t: "choose", ...pick })}>
        ${done ? "等其他人选好" : ready ? `确认选${pick.means}和${pick.clue}` : "各选一张"}
      </button>
    <//>`}
  </main>`;
}

function PlayerBar({ s, onAccuse, children }) {
  const me = mine(s);
  return html`<footer class=${s.ai ? "bar shared" : "bar"}>
    ${s.ai && s.phase === "investigate" && html`<${Steps} s=${s} />`}
    <${Peek} label="按住看身份"><${Secret} s=${s} /><//>
    ${onAccuse && html`<button type="button" class="primary" disabled=${!me.badge} onClick=${onAccuse}>${me.badge ? "指认凶手" : "已经指认过了"}</button>`}
    ${children}
  </footer>`;
}

function Accuse({ s, onClose }) {
  const [target, setTarget] = useState(null);
  const [pick, setPick] = useState({ means: null, clue: null });
  const suspect = s.players.find((p) => p.id === target);
  const ready = suspect && pick.means && pick.clue;
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return html`<div class="sheet" role="dialog" aria-modal="true" aria-label="指认凶手">
    <div class="sheet-body">
      <h2>指认凶手</h2>
      <p>你只有 1 次机会。人、手段、线索全对才算指中，指错了不会告诉你错在哪。</p>
      <div class="choices">
        ${s.players.filter((p) => p.id !== s.me.id).map((p) => html`<button type="button" key=${p.id} aria-pressed=${p.id === target}
          onClick=${() => { setTarget(p.id); setPick({ means: null, clue: null }); }}>${p.name}</button>`)}
      </div>
      ${suspect && html`<div class="paper"><${Hand} p=${suspect} pick=${pick} onPick=${setPick} /></div>`}
      <div class="actions">
        <button type="button" class="ghost" onClick=${onClose}>先不指认</button>
        <button type="button" class="primary" disabled=${!ready} onClick=${() => { send({ t: "accuse", target, ...pick }); onClose(); }}>
          ${ready ? html`指认${suspect.name}：<span class="keep">${pick.means} + ${pick.clue}</span>` : suspect ? "各选一张牌" : "先选一个人"}
        </button>
      </div>
    </div>
  </div>`;
}

function Investigate({ s }) {
  const wide = useWide();
  const [open, setOpen] = useState(false); // 手机上展开全部选项
  const [accusing, setAccusing] = useState(false);
  const [covered, setCovered] = useState(false); // 主持人遮住真相
  const hosting = isHost(s);
  const full = wide || open;
  return html`<main class=${hosting ? "table hosting" : "table"}>
    <section class="evidence">
      ${hosting ? html`
        <${Top} s=${s} />
        <${Answer} s=${s} hidden=${covered} onToggle=${() => setCovered(!covered)} />
        <${Marking} s=${s} />` : html`
        <div class=${full ? "clues full" : "clues"}>
          <${Top} s=${s} />
          <ul class=${full ? "boards" : "hints"}>${byMark(s.boards).map((b) => html`<${Board} key=${b.title} b=${b} full=${full} />`)}</ul>
          ${!wide && html`<button type="button" class="link" aria-expanded=${open} onClick=${() => setOpen(!open)}>${open ? "只看标记的词" : "看每块板的全部选项"}</button>`}
        </div>`}
      <${Record} s=${s} />
    </section>
    <${Suspects} s=${s} answer=${hosting && !covered ? { murderer: s.secret.murderer, ...s.secret.solution } : null}>
      ${s.ai && mine(s) && html`<${Quit} />`}
    <//>
    ${hosting && html`<${HostBar} s=${s} />`}
    ${mine(s) && html`<${PlayerBar} s=${s} onAccuse=${() => setAccusing(true)} />`}
    ${accusing && mine(s)?.badge && html`<${Accuse} s=${s} onClose=${() => setAccusing(false)} />`}
  </main>`;
}

function Truth({ s }) {
  const x = s.truth;
  return html`<p class="truth"><b><small>凶手</small>${nameOf(s, x.murderer)}</b><${Pair} ...${x} /></p>`;
}

function Hunt({ s }) {
  const [target, setTarget] = useState(null);
  const x = s.secret;
  const killer = nameOf(s, s.truth.murderer);
  return html`<main class="ending">
    <h1>凶手落网</h1>
    <p class="lead"><b>${nameOf(s, s.truth.by)}</b>指中了真相。</p>
    <${Truth} s=${s} />
    ${x?.role === "murderer"
      ? html`<section>
          <p>你还能翻盘：指出谁是目击者，只有 1 次机会。可以和帮凶${nameOf(s, x.accomplice)}商量。</p>
          <div class="choices">
            ${s.players.filter((p) => p.id !== s.me.id && p.id !== x.accomplice).map((p) => html`<button type="button" key=${p.id}
              aria-pressed=${p.id === target} onClick=${() => setTarget(p.id)}>${p.name}</button>`)}
          </div>
          <button type="button" class="primary wide" disabled=${!target} onClick=${() => send({ t: "hunt", target })}>
            ${target ? `${nameOf(s, target)}是目击者` : "选一个人"}
          </button>
          ${s.ai && html`<${StepButton} kind="link" label="不指了，认输" ask="确定认输？" m=${{ t: "skipHunt" }} />`}
        </section>`
      : html`<p>等${killer}指出谁是目击者。指对了，凶手方翻盘；指错了，调查方获胜。</p>
        ${s.ai && mine(s) && !s.players.find((p) => p.id === s.truth.murderer).online
          && html`<${StepButton} kind="ghost" label=${`${killer}掉线了，不等了`} ask="确定不等了？" m=${{ t: "skipHunt" }} />`}`}
    ${isHost(s) && html`<${HostBar} s=${s} />`}
    ${mine(s) && x?.role !== "murderer" && html`<${PlayerBar} s=${s} />`}
  </main>`;
}

function Over({ s }) {
  const { winner, reason, hunted, roles } = s.result;
  const by = nameOf(s, s.truth.by), wrong = nameOf(s, hunted);
  const why = {
    solved: `${by}指中了真相。`,
    missed: `${by}指中了真相，凶手把${wrong}当成目击者，没能翻盘。`,
    skipped: `${by}指中了真相，凶手没有指出目击者。`,
    hunted: `${by}指中了真相，但凶手认出了目击者${wrong}，翻盘成功。`,
    rounds: `${s.rounds} 轮结束，没有人指中。`,
    spent: "调查方的指认机会全部用完，没有人指中。",
  }[reason];
  return html`<main class="ending">
    <h1>${winner === "good" ? "调查方获胜" : "凶手方获胜"}</h1>
    <p class="lead">${why}</p>
    <${Truth} s=${s} />
    <div class="reveal">
      <ul class="paper roles">
        ${s.players.map((p) => html`<li key=${p.id}><b>${p.name}</b><span class=${roles[p.id] === "murderer" ? "clue" : ""}>${ROLE[roles[p.id]]}</span></li>`)}
      </ul>
      <${Record} s=${s} />
    </div>
    ${s.result.whys.length > 0 && html`<section class="whys">
      <h2>AI 主持人是这么想的</h2>
      <ul>${s.result.whys.map((w) => html`<li key=${w.no}><${Tent} no=${w.no} /><p><b>${w.title}：${w.word}</b><small>${w.why}</small></p></li>`)}</ul>
    </section>`}
    ${isHost(s) ? html`<${HostBar} s=${s} />`
      : !s.ai ? html`<p class="dim">等主持人带大家回大厅，再开下一局。</p>`
      : steers(s) ? html`<footer class="bar"><${StepButton} kind="primary" label="回大厅，再来一局" m=${{ t: "toLobby" }} /></footer>`
      : html`<p class="dim">等玩家回大厅，再开下一局。</p>`}
  </main>`;
}

// ---------- 盖在所有画面上的提示 ----------

/** 有人指认时，所有人同时看到结果 */
function Verdict({ s }) {
  const hits = s.log;
  const seen = useRef(hits.length); // 重连回来不重播
  const [show, setShow] = useState(null);
  useEffect(() => {
    setShow(hits.length > seen.current ? hits[hits.length - 1] : null);
    seen.current = hits.length;
  }, [hits.length]);
  useEffect(() => {
    if (!show) return undefined;
    const timer = setTimeout(() => setShow(null), 5000);
    return () => clearTimeout(timer);
  }, [show]);
  if (!show) return null;
  return html`<button type="button" class="verdict" onClick=${() => setShow(null)}>
    <span><b>${nameOf(s, show.by)}</b> <span class="keep">指认<b>${nameOf(s, show.target)}</b></span></span>
    <span class="truth"><${Pair} ...${show} /></span>
    <strong class=${show.ok ? "hit" : ""}>${show.ok ? "指中了" : "不对"}</strong>
  </button>`;
}

function HostAway({ s }) {
  const [canQuit, setCanQuit] = useState(false);
  useEffect(() => {
    setCanQuit(false);
    if (s.hostAway === null) return undefined;
    const timer = setTimeout(() => setCanQuit(true), Math.max(0, s.hostGrace - s.hostAway) + 200);
    return () => clearTimeout(timer);
  }, [s]);
  if (s.hostAway === null || s.phase === "lobby") return null;
  return html`<div class="banner">主持人掉线了，等主持人回来。
    ${canQuit && mine(s) && html`<button type="button" class="link" onClick=${() => send({ t: "toLobby" })}>不等了，结束本局</button>`}
  </div>`;
}

const SCREENS = { lobby: Lobby, crime: Crime, investigate: Investigate, hunt: Hunt, over: Over };

function App() {
  const { status, state: s, door, error } = net;
  useFit(useWide() && Boolean(s?.me.watch), s);
  useEffect(() => window.scrollTo(0, 0), [s?.phase]); // 换画面时从顶部看起，不留在上一个画面滚到的位置
  if (status === "replaced") {
    return html`<main class="ending"><h1>在别处打开了</h1><p class="lead">你的座位正在另一个页面使用。</p>
      <button type="button" class="primary" onClick=${takeBack}>回到这里继续</button></main>`;
  }
  return html`
    ${status === "offline" && html`<div class="banner">连接断开，正在重连</div>`}
    ${s && html`<${HostAway} s=${s} /><${SCREENS[s.phase]} s=${s} /><${Verdict} s=${s} />`}
    ${door && html`<${Door} d=${door} />`}
    ${!s && !door && status !== "offline" && html`<p class="boot">正在连接</p>`}
    ${error && html`<div class="toast" role="alert">${error}</div>`}`;
}

const draw = () => render(html`<${App} />`, document.getElementById("app"));
onChange(draw);
draw();
