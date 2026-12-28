// AI 主持人：把牌局写成一道题，交给本机的 Codex 或 Claude Code，再把答案变成提示板上的标记
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLACES } from "./content.js";
import { AI, PLACE } from "./game.js";

const TIMEOUT = 45_000; // 一次提问最多等多久
const PACE = 3_500; // 两个标记之间隔多久，让大家跟得上
const ROLE = "你是桌游《犯罪现场》的主持人。你只负责选提示词，按要求的 JSON 格式回答，不使用任何工具。";

// ---------- 出题和读答案 ----------

const text = { type: "string" };
const object = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

/** 题目里只有座位号和牌，不写玩家的名字：名字是别人随便填的，不能混进给 AI 的指令 */
function table(game) {
  const { murderer, means, clue } = game.solution;
  const seat = (id) => game.players.findIndex((s) => s.id === id) + 1;
  const wrong = game.log.map((l) => `玩家 ${seat(l.target)} 的「${l.means}」和「${l.clue}」`);
  return `真相：凶手是玩家 ${seat(murderer)}，手段是「${means}」，线索是「${clue}」。

桌上所有人的牌，大家都看得到：
${game.players.map((s, i) => `玩家 ${i + 1}：手段 ${s.means.join("、")}；线索 ${s.clues.join("、")}`).join("\n")}
${wrong.length ? `\n已经有人指认过，都不对：${wrong.join("；")}。\n` : ""}`;
}

const GOAL = `你全程不能说话，只能在提示板上选词。调查员要靠这些词，从桌上找出真正的那张手段牌和那张线索牌。

怎么选才有用：
- 每个词都应该让人想到真正的手段牌或线索牌，同时尽量不像桌上其他的牌。很多牌都符合的词没有用。
- 站在调查员的角度想：看到这个词，最先想到桌上哪张牌？会想到错的牌，就换一个词。
- 手段和线索都要照顾到，不要只提示其中一个。`;

/** 第 1 轮：6 块板各放一个标记 */
export function markTask(game) {
  const options = (i) => (i === PLACE ? PLACES.flatMap((p) => p.options) : game.boards[i].options);
  return {
    prompt: `${table(game)}
提示板，每块只能选一个词：
${game.boards.map((b, i) => `- ${b.title}：${options(i).join("、")}`).join("\n")}

${GOAL}
- 放的先后就是编号，大家会觉得越早放的越重要。最能说明问题的先放；怎么选都不贴切的板最后放，选最不误导人的词。

给出全部 ${game.boards.length} 块板，按放下的先后排列。board 写板名，word 写选的词，why 用一句话说明想让大家联想到什么，20 字以内。`,
    schema: object({ marks: { type: "array", items: object({ board: text, word: text, why: text }) } }),
    read({ marks }) {
      const moves = marks.map(({ board: title, word, why }) => {
        const board = game.boards.findIndex((b) => b.title === title);
        const place = board === PLACE ? PLACES.findIndex((p) => p.options.includes(word)) : null;
        const option = (board === PLACE ? PLACES[place] : game.boards[board])?.options.indexOf(word) ?? -1;
        if (option < 0) throw new Error(`没有这个选项：${title} ${word}`);
        return { board, place, option, why };
      });
      if (new Set(moves.map((m) => m.board)).size !== game.boards.length || moves.length !== game.boards.length) throw new Error("没有放满每块板");
      return moves;
    },
  };
}

/** 第 2、3 轮：给新加的提示板选词 */
export function addTask(game) {
  const board = game.boards.length - 1;
  const { title, options } = game.boards[board];
  const placed = game.boards.slice(0, board).sort((a, b) => a.no - b.no);
  return {
    prompt: `${table(game)}
提示板上已经放好的标记：
${placed.map((b) => `- ${b.no} 号 ${b.title}：${b.options[b.pick]}`).join("\n")}

现在加一块新的提示板「${title}」：${options.join("、")}

${GOAL}

从新提示板里选一个词写在 word。前面的标记都还在，先想想调查员看了它们还会在哪几张牌之间犹豫，再选最能把这些牌分开的词。why 用一句话说明想让大家联想到什么，20 字以内。`,
    schema: object({ word: text, why: text }),
    read({ word, why }) {
      const option = options.indexOf(word);
      if (option < 0) throw new Error(`没有这个选项：${title} ${word}`);
      return [{ board, option, why }];
    },
  };
}

// ---------- 调用命令行工具 ----------

// 只把登录、网络要用的环境变量传下去，不让外层环境影响回答
const KEEP = /^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|LANG|LC_\w+|XDG_\w+|(https?|all|no)_proxy|SSL_CERT_\w+|NODE_EXTRA_CA_CERTS|CODEX_HOME|OPENAI_\w+|CLAUDE_CONFIG_DIR|ANTHROPIC_\w+)$/i;

class ToolError extends Error {}

function run(cmd, args, input, { signal, timeout = TIMEOUT } = {}) {
  return new Promise((resolve, reject) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => KEEP.test(k)));
    const child = spawn(cmd, args, { cwd: scratch(), env, signal, timeout, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (d) => { out += d; });
    child.stdin.on("error", () => {}); // 进程没起来时写入会报错，原因由下面的 error 给出
    child.on("error", (e) => reject(new ToolError(`没能启动，${e.code}`)));
    child.on("close", (code, sig) => (code === 0 ? resolve(out) : reject(new ToolError(sig ? "太久没有回答" : `出错退出，代码 ${code}。先确认它已经登录`))));
    child.stdin.end(input); // 题目里有真相，走标准输入，不出现在进程列表里
  });
}

let dir;
/** 空目录，让工具在里面运行。服务开久了，系统可能把它清掉，没了就再建一个。 */
const scratch = () => {
  if (!dir || !existsSync(dir)) dir = mkdtempSync(join(tmpdir(), "crime-scene-"));
  return dir;
};

/** 两个工具都不保存会话、不加载个人配置，也不能动文件 */
const TOOLS = {
  claude: async (prompt, schema, opts) => JSON.parse(await run("claude", ["-p", "--safe-mode", "--no-session-persistence", "--tools", "",
    "--model", "sonnet", "--effort", "low", "--system-prompt", ROLE, "--output-format", "json", "--json-schema", JSON.stringify(schema)], prompt, opts)).structured_output,
  codex: async (prompt, schema, opts) => {
    const file = join(scratch(), `${Object.keys(schema.properties).join("-")}.json`);
    writeFileSync(file, JSON.stringify(schema));
    return JSON.parse(await run("codex", ["exec", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules",
      "--sandbox", "read-only", "-c", 'model_reasoning_effort="low"', "-c", "project_doc_max_bytes=0", "--output-schema", file, "-"], `${ROLE}\n\n${prompt}`, opts));
  },
};

/** 这台电脑上能用的工具，按优先顺序。AI_HOST 填 claude 或 codex 时只用那一个，填 off 时都不用。 */
export async function findTools(want = process.env.AI_HOST) {
  const names = Object.keys(TOOLS).filter((n) => !want || n === want);
  const found = await Promise.all(names.map((n) => run(n, ["--version"], "", { timeout: 10_000 }).then(() => true, () => false)));
  return names.filter((_, i) => found[i]);
}

// ---------- 主持 ----------

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 轮到主持人放标记时自动去做。每次牌局有变化后调用 poke，重复调用没有影响。 */
export class AiHost {
  constructor(game, onChange, { tools = TOOLS, pace = PACE } = {}) {
    Object.assign(this, { game, onChange, tools, pace, names: [], job: null });
  }

  use(names) {
    this.names = names;
    this.game.aiReady = names.length > 0;
    this.onChange();
  }

  poke() {
    const { game, job } = this;
    const due = game.aiHosting && game.phase === "investigate" && game.placing && !game.aiStuck;
    if (job && (!due || job.solution !== game.solution)) this.stop();
    if (due && !this.job) {
      this.work().catch((e) => {
        console.error("AI 主持人出错：", e);
        this.giveUp();
      });
    }
  }

  /** 停下来，等玩家按重试或结束本局 */
  giveUp() {
    this.game.aiStuck = true;
    this.stop();
    this.onChange();
  }

  stop() {
    this.job?.abort.abort();
    this.job = null;
  }

  async work() {
    const { game } = this;
    const job = { solution: game.solution, abort: new AbortController() };
    this.job = job;
    const moves = await this.ask(game.round > 1 ? addTask(game) : markTask(game), job.abort.signal);
    if (this.job !== job) return; // 等答案时这一局已经结束
    if (!moves) return this.giveUp();
    for (const [i, move] of moves.entries()) {
      if (i) await sleep(this.pace);
      if (this.job !== job) return;
      const refused = game.mark(game.people.get(AI), move);
      if (refused) throw new Error(refused);
      const b = game.boards[move.board];
      game.whys.push({ no: b.no, title: b.title, word: b.options[b.pick], why: move.why });
      this.onChange();
    }
    if (this.job === job) this.job = null;
  }

  /** 依次试每个工具；只有一个时再试一次。都不行时返回 null。日志里不写答案，免得泄露真相。 */
  async ask({ prompt, schema, read }, signal) {
    for (const name of this.names.length > 1 ? this.names : [...this.names, ...this.names]) {
      try {
        return read(await this.tools[name](prompt, schema, { signal }));
      } catch (e) {
        if (signal.aborted) return null;
        console.error(`AI 主持人（${name}）：${e instanceof ToolError ? e.message : "给出的答案不能用"}`);
      }
    }
    return null;
  }
}
