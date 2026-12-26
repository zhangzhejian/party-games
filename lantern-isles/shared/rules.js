// 资源、造价、卡牌等规则常量。服务端和浏览器共用。
// 两种玩法共用一套引擎，资源、棋子、卡牌的内部编号也相同（取自雾屿版），差别都写在 MODES 里。

export const RES = ["wood", "shell", "oil", "fish", "glass"];

/** 每个点数在 36 种掷法里占几种 */
export const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export const STOCK = { bridge: 15, hut: 5, tower: 4 };
export const MIN_SEATS = 2;
export const MAX_SEATS = 6;
export const TARGETS = [8, 10, 12];
export const HAND_LIMIT = 7; // 掷出 7 时，手牌超过这个数的人丢掉一半
export const LONG_MIN = 5; // 「最长」称号至少要连续几段
export const WATCH_MIN = 3; // 「最多」称号至少要打出几张
export const TITLE_POINTS = 2;

/** 名称、造价和规则数字。成对的数：4 人以内用第一个，5 到 6 人用第二个 */
export const MODES = {
  // 标准版：照官方基础版规则书，5 到 6 人的数量照官方扩展
  classic: {
    name: "标准版",
    res: { wood: "木头", shell: "砖头", oil: "麦子", fish: "羊毛", glass: "石头" },
    tile: { wood: "森林", shell: "丘陵", oil: "麦田", fish: "牧场", glass: "矿山", reef: "沙漠" },
    piece: { bridge: "道路", hut: "村庄", tower: "城市", card: "发展卡" },
    cost: {
      bridge: { wood: 1, shell: 1 },
      hut: { wood: 1, shell: 1, oil: 1, fish: 1 },
      tower: { oil: 2, glass: 3 },
      card: { oil: 1, fish: 1, glass: 1 },
    },
    cards: {
      horn: { name: "士兵", count: [14, 20], text: "把强盗移到另一块地，再从那块地旁边的一位玩家手里随机拿 1 份资源。" },
      wind: { name: "修路", count: [2, 3], text: "免费修 2 条路。" },
      tide: { name: "丰收", count: [2, 3], text: "从银行任选 2 份资源。" },
      fair: { name: "垄断", count: [2, 3], text: "说出一种资源，其他玩家把手里的这种资源全部交给你。" },
      relic: { name: "胜利点", count: [5, 5], text: "值 1 分。不用打出，别人看不到。" },
    },
    titles: { longest: "最长道路", watch: "最大军队" },
    whale: "强盗", bank: "银行", port: "港口", score: "分",
    supply: [19, 24], // 银行里每种资源一共几份，发完就没有了
    fair: Infinity, // 「垄断」从每位玩家手里最多拿几份
    flies: 0, // 几只萤火虫换 1 份资源；0 是没有萤火虫
    lit: 0, // 几座灯围住一块地，雾鲸就进不去；0 是没有这条规则
  },
  // 雾屿版：自创的变体
  isles: {
    name: "雾屿版",
    res: { wood: "船木", shell: "贝砖", oil: "灯油", fish: "鲜鱼", glass: "琉璃" },
    tile: { wood: "杉林", shell: "贝滩", oil: "茶坡", fish: "鱼塘", glass: "晶崖", reef: "雾礁", shoal: "浅滩" },
    piece: { bridge: "栈桥", hut: "灯屋", tower: "灯塔", card: "灯语卡" },
    cost: {
      bridge: { wood: 1, shell: 1 },
      hut: { wood: 1, shell: 1, oil: 1, fish: 1 },
      tower: { oil: 2, fish: 1, glass: 2 },
      card: { oil: 1, fish: 1, glass: 1 },
    },
    cards: {
      horn: { name: "雾号", count: [12, 16], text: "把雾鲸赶到另一块地，再从那块地旁边的一位玩家手里随机拿 1 份资源。" },
      wind: { name: "顺风", count: [3, 4], text: "免费搭 2 座栈桥。" },
      tide: { name: "潮信", count: [3, 4], text: "从仓库任选 2 份资源。" },
      fair: { name: "集市", count: [3, 4], text: "说出一种资源，其他玩家每人交给你最多 2 份。" },
      relic: { name: "古灯", count: [4, 5], text: "值 1 点灯火。不用打出，别人看不到。" },
    },
    titles: { longest: "长桥", watch: "守望" },
    whale: "雾鲸", bank: "仓库", port: "商船", score: "点灯火",
    supply: [Infinity, Infinity],
    fair: 2,
    flies: 3,
    lit: 3,
  },
};
export const rulesOf = (map) => MODES[map.mode] ?? MODES.isles;

export const none = () => ({ wood: 0, shell: 0, oil: 0, fish: 0, glass: 0 });
export const total = (bag) => RES.reduce((n, r) => n + (bag[r] ?? 0), 0);
export const covers = (have, need) => RES.every((r) => have[r] >= (need[r] ?? 0));
/** 还差哪些资源；什么都不差时返回空对象 */
export const lacking = (have, need) =>
  Object.fromEntries(RES.filter((r) => (need[r] ?? 0) > have[r]).map((r) => [r, need[r] - have[r]]));
