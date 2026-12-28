// 主持人专用的画面：看真相、放标记、推进流程
import { html, useEffect, useRef, useState } from "./lib/htm.js";
import { send } from "./net.js";
import { Board, ROLE, nameOf } from "./parts.js";

const PLACE = 1; // 案发地点在提示板里的位置，开局时有 4 块可选

/** 主持人可以照着念的话 */
function cue(s) {
  if (s.phase === "crime") return "按住屏幕看自己的身份，再看看大家的牌。每个人都选一张手段、一张线索，只有凶手选的算数。都别看旁边的屏幕。";
  if (s.phase === "hunt") return "凶手落网了，但还能翻盘：请指出谁是目击者，可以和帮凶商量。";
  if (s.phase === "over") return "真相公布。下一局想换人主持，回大厅后就能换。";
  if (s.placing && s.round > 1) return `第 ${s.round} 轮，多了一块新提示板「${s.boards[s.boards.length - 1].title}」，前面的都还算数。`;
  if (s.placing) return s.marks === 0 ? "案子发生了。从现在起我只用提示板说话，你们随时可以讨论和指认。" : "你们继续讨论，我还没放完。";
  if (s.speech) return `${nameOf(s, s.speech.order[s.speech.i])}请发言。其他人先别插话，要指认的除外。`;
  if (!s.spoken) return `标记放完了。先看一会儿，然后按顺序发言，每人 ${s.settings.seconds} 秒。`;
  if (s.round < s.rounds) return `第 ${s.round} 轮结束，马上加一块新提示板。`;
  return "最后一次机会，想指认的现在指认。机会留着也没用。";
}

/** 当前这一步的主按钮，以及可选的次要按钮 */
function flow(s) {
  if (s.phase === "crime") return { label: `等大家选牌，还差 ${s.secret.waiting.length} 人` };
  if (s.phase === "hunt") return { label: "等凶手指出目击者", alt: ["凶手放弃", { t: "skipHunt" }] };
  if (s.phase === "over") return { label: "回大厅，准备下一局", m: { t: "toLobby" } };
  if (s.placing) return { label: `还有 ${s.boards.filter((b) => b.pick === null).length} 块没放标记` };
  if (s.speech) {
    const { order, i } = s.speech;
    const m = { t: "nextSpeaker", i };
    if (i === order.length - 1) return { label: "发言结束", m };
    return { label: `下一位：${nameOf(s, order[i + 1])}`, m, alt: ["不再轮流", { t: "endTalk" }] };
  }
  if (!s.spoken) return { label: "开始轮流发言", m: { t: "talk" }, alt: ["跳过发言", { t: "endTalk" }] };
  if (s.round < s.rounds) return { label: `进入第 ${s.round + 1} 轮`, m: { t: "nextRound" } };
  if (s.ai) {
    const left = s.players.filter((p) => p.online && p.badge && !s.ai.done.includes(p.id));
    if (left.length && !left.some((p) => p.id === s.me.id)) return { label: `等${left.map((p) => p.name).join("、")}决定要不要指认`, wait: true };
    return { label: "不再指认，公布真相", m: { t: "nextRound" } };
  }
  return { label: "结束调查，公布真相", m: { t: "nextRound" }, ask: "确定公布？之后不能再指认" };
}

/**
 * 推进流程的按钮。主按钮的位置不变、步骤在变，所以刚换步骤和刚点过时先不响应，免得连点误触下一步。
 * 给了 ask 就要再点一次才算数；不用 confirm()，因为有些应用内置的浏览器不弹它。
 */
export function StepButton({ kind, label, m, ask }) {
  const lockedUntil = useRef(Date.now() + 700);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking]);
  const click = () => {
    if (Date.now() < lockedUntil.current) return;
    lockedUntil.current = Date.now() + 700;
    setAsking(Boolean(ask) && !asking);
    if (!ask || asking) send(m);
  };
  return html`<button type="button" class=${kind} disabled=${!m} onClick=${click}>${asking ? ask : label}</button>`;
}

export function HostBar({ s }) {
  const { label, m, ask, alt } = flow(s);
  return html`<footer class="bar host-bar">
    <p class="cue"><small>可以这样说</small>${cue(s)}</p>
    <div class="actions">
      ${alt && html`<${StepButton} key=${alt[0]} kind="ghost" label=${alt[0]} m=${alt[1]} />`}
      <${StepButton} key=${label} kind="primary" label=${label} m=${m} ask=${ask} />
    </div>
  </footer>`;
}

/** AI 主持时，推进流程的按钮放在玩家的底栏里，谁按都行 */
export function Steps({ s }) {
  if (s.ai.stuck) return html`<div class="steps"><${StepButton} kind="primary" label="AI 没有响应，再试一次" m=${{ t: "aiRetry" }} /></div>`;
  const { label, m, alt, wait } = flow(s);
  if (wait) return html`<p class="steps">${label}</p>`;
  return m && html`<div class="steps">
    ${alt && html`<${StepButton} key=${alt[0]} kind="ghost" label=${alt[0]} m=${alt[1]} />`}
    <${StepButton} key=${label} kind="ghost" label=${label} m=${m} />
  </div>`;
}

/** 真相一栏。旁边有人时可以遮住。 */
export function Answer({ s, hidden, onToggle }) {
  const x = s.secret;
  const row = (role, id) => id && html`<span>${ROLE[role]} <b>${nameOf(s, id)}</b></span>`;
  return html`<section class="answer paper">
    ${hidden ? html`<p>真相已遮住</p>` : html`<p>
      ${row("murderer", x.murderer)}
      ${x.solution
        ? html`<span>手段 <b class="means">${x.solution.means}</b></span><span>线索 <b class="clue">${x.solution.clue}</b></span>`
        : html`<span>还没选好牌</span>`}
      ${row("accomplice", x.accomplice)}
      ${row("witness", x.witness)}
    </p>`}
    <button type="button" class="link" onClick=${onToggle}>${hidden ? "显示" : "遮住"}</button>
  </section>`;
}

const Words = ({ words, chosen, onChoose }) => html`<div class="options">
  ${words.map((w, i) => html`<button type="button" key=${w} aria-pressed=${chosen === i} onClick=${() => onChoose(i)}>${w}</button>`)}
</div>`;

/** 逐块放标记；放过的只显示结果，按编号排。第 1 轮放的时候位置不动，免得边找边挪；后两轮新加的那块排在最前面 */
export function Marking({ s }) {
  const [draft, setDraft] = useState(null); // { board, place, option }
  const list = useRef(null);
  useEffect(() => setDraft(null), [s.marks]);
  useEffect(() => { if (s.round > 1) list.current.querySelector(".open")?.scrollIntoView({ block: "center" }); }, [s.round]);
  const boards = s.boards.map((b, board) => ({ ...b, board }));
  if (s.round > 1 || !s.placing) boards.sort((a, b) => a.no - b.no); // 新加的那块还没有编号，会排到最前面
  return html`
    ${s.placing && html`<p class="hint-text">每块板点一个最接近的词，再点「放下」。放下后不能改，大家看得到先后顺序。</p>`}
    <ul class="boards" ref=${list}>
      ${boards.map((b) => {
        const { board } = b;
        if (b.pick !== null) return html`<${Board} key=${b.title} b=${b} full />`;
        const groups = board === PLACE ? s.secret.places : [b];
        const mineDraft = draft?.board === board ? draft : null;
        return html`<li key=${b.title} class=${board === PLACE ? "board open place" : "board open"}>
          <h3>${b.title}
            ${mineDraft && html`<button type="button" class="primary small" onClick=${() => send({ t: "mark", ...mineDraft })}>放下 ${s.marks + 1} 号标记</button>`}
          </h3>
          <div class="groups">
            ${groups.map((g, place) => html`<div key=${g.title}>
              ${board === PLACE && html`<h4>${g.title}</h4>`}
              <${Words} words=${g.options} chosen=${mineDraft?.place === place ? mineDraft.option : null}
                onChoose=${(option) => setDraft({ board, place, option })} />
            </div>`)}
          </div>
        </li>`;
      })}
    </ul>`;
}

/** 选牌阶段：谁是什么身份、谁还没选好 */
export function Cast({ s }) {
  const x = s.secret;
  const role = (id) => ["murderer", "accomplice", "witness"].find((r) => x[r] === id) ?? "investigator";
  return html`<section class="paper cast">
    <h2>这局的身份，只有你看得到</h2>
    <ul>
      ${s.players.map((p) => html`<li key=${p.id}>
        <b>${p.name}</b>
        <span class=${role(p.id) === "murderer" ? "clue" : ""}>${ROLE[role(p.id)]}</span>
        <span class="dim">${!x.waiting.includes(p.id) ? "选好了" : p.online ? "还没选" : "掉线，还没选"}</span>
      </li>`)}
    </ul>
    <p>${x.solution
      ? html`凶手选了<b class="means">${x.solution.means}</b>和<b class="clue">${x.solution.clue}</b>。`
      : "凶手还没选好牌。"}所有人选好后自动开始第 1 轮。</p>
  </section>`;
}
