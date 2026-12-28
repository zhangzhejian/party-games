// 棋盘上的图画：掐丝珐琅风格，深色夜海、金线勾边、珐琅色块。标准版的地形和棋子在 art-classic.js。
// 地形只在换地图时画一次，所以直接拼 SVG 字符串。
import { isLand, seaBeside, seeded } from "./shared/board.js";
import { PIPS } from "./shared/rules.js";
import { CLASSIC } from "./art-classic.js";
import { COLORS, GOLD, INK, K, U, at, beam, chip, enamel, glyph, half, move, rock, solid, wire } from "./brush.js";

export { COLORS, U, at };

const CORNERS = [[0, -1], [0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]];
const hex = (s = 1, dy = 0) => `M${CORNERS.map(([x, y]) => `${(x * U * s).toFixed(1)} ${(y * U * K * s + dy).toFixed(1)}`).join("L")}Z`;

/** 雾屿版的每种地形：亮、中、暗、侧壁 */
const PAINT = {
  wood: ["#58a578", "#2c7a59", "#1c5a42", "#143a2c"],
  shell: ["#f3d29d", "#dca968", "#b9793b", "#6f4a26"],
  oil: ["#c9cc5c", "#98a636", "#6d7c25", "#434d1a"],
  fish: ["#5fae7c", "#3c8a66", "#2a6a50", "#1e463a"],
  glass: ["#a3b1f2", "#6b7bd0", "#4552a2", "#2a3269"],
  reef: ["#8b96a3", "#616d7a", "#434d59", "#272e37"],
};

// ---------- 地形上的小物件。原点都在底部中央 ----------

const tree = (x, y, s, fill) => `<g ${move(x, y, s)}><path d="M-3-3h6v9h-6z" fill="#5b3d22"/>${
  enamel("M0-48C9-35 16-21 15-9 14 0 7 3 0 3S-14 0-15-9C-16-21-9-35 0-48Z", fill)}${
  wire("M0-36V2M0-22l7-7M0-22l-7-7M0-9l9-8M0-9l-9-8", 1.4, 0.75)}</g>`;

const shell = (x, y, s, r, fill) => `<g ${move(x, y, s, r)}>${
  enamel("M-7 15h14l-3-8h-8z", fill)}${
  enamel("M0 11C-7 9-23-3-21-14-18-24-8-27 0-27S18-24 21-14C23-3 7 9 0 11Z", fill)}${
  wire("M0 9L-15-18M0 9L-5-26M0 9L5-26M0 9L15-18", 1.5)}</g>`;

const blossom = (x, y, s) => {
  const petals = [0, 72, 144, 216, 288].map((a) => {
    const t = ((a - 90) * Math.PI) / 180;
    return `<circle cx="${(Math.cos(t) * 7).toFixed(1)}" cy="${(Math.sin(t) * 7).toFixed(1)}" r="6.2" fill="#d5402f" stroke="${GOLD}" stroke-width="1.5"/>`;
  }).join("");
  return `<g ${move(x, y, s)}>${petals}<circle r="4.4" fill="#ffd977"/></g>`;
};
const bush = (x, y, s, blooms) => `<g ${move(x, y, s)}>${
  enamel("M-21 2C-30-4-26-18-15-17-12-28 9-29 13-18 25-19 29-4 20 2Z", "#3f6b2e")}${
  wire("M-13-6q5-7 9 0M4-8q5-7 9 0", 1.4, 0.7)}${blooms.map(([a, b]) => blossom(a, b, 0.78)).join("")}</g>`;

const koi = (x, y, s, r, fill) => `<g ${move(x, y, s, r)}>${
  enamel("M-20 0C-28-9-35-10-37-9-34-3-34 3-37 9-35 10-28 9-20 0Z", fill, 1.6)}${
  enamel("M24 0C18-11-4-13-22 0-4 13 18 11 24 0Z", fill, 1.8)}${
  wire("M-2-7q5 7 0 14M8-7q5 7 0 14", 1.3, 0.8)}<circle cx="17" cy="-3" r="1.9" fill="${INK}"/></g>`;
const lotus = (x, y, s, r) => `<g ${move(x, y, s, r)}>${
  enamel("M0 0L13-7A15 11 0 1 0 14 3Z", "#2f7a4f", 1.6)}${wire("M0 0L-11 5M0 0L-12-5M0 0L0-10M0 0L3 10", 1.2, 0.7)}</g>`;

const crystal = (x, y, s, h, r = 0) => `<g ${move(x, y, s, r)}><path d="M-10 0V${-h}L0 ${-h - 14}L10 ${-h}V0L0 6Z" fill="#8fa3f5"/><path d="M0 6V${-h + 3}L10 ${-h}V0Z" fill="#5767bd"/><path d="M-10 ${-h}L0 ${-h - 14}L10 ${-h}L0 ${-h + 3}Z" fill="#e6ecff"/>${
  wire(`M-10 0V${-h}L0 ${-h - 14}L10 ${-h}V0L0 6ZM-10 ${-h}L0 ${-h + 3}L10 ${-h}M0 ${-h + 3}V6`, 1.8)}</g>`;
const peak = (x, y, s, fill) => `<g ${move(x, y, s)}>${enamel("M-30 4C-22-6-14-34-3-46Q0-49 3-46C14-34 22-6 30 4Z", fill)}${
  wire("M-19 3C-13-8-8-24 0-33 8-24 13-8 19 3M-9 3C-6-5-3-14 0-19 3-14 6-5 9 3", 1.5, 0.75)}</g>`;

const cloud = (x, y, s, o = 1) => `<g ${move(x, y, s)} opacity="${o}"><path d="M-40 10C-56 9-55-10-40-9-41-25-17-29-12-15-4-28 18-23 17-8 30-13 42 0 33 9 28 13-34 12-40 10Z" fill="#dfe9ee" stroke="${GOLD}" stroke-width="2"/>${
  wire("M-33 2q-6-9 3-10 8 1 5 8-5 4-6-2M-3 0Q-12-11-2-15 9-15 8-5 4 1-1-6M22 3q-4-7 3-7 6 2 2 6", 1.7)}</g>`;

// ---------- 雾屿版的六种地形 ----------

const DECOR = {
  wood(rng) {
    const greens = ["#2f8a61", "#247253", "#3f9a6c"];
    return [[-6, -48, 0.62], [22, -44, 0.7], [-30, -36, 0.78], [50, -22, 0.85], [-58, -14, 0.9], [62, 16, 0.9], [-46, 22, 0.95], [40, 40, 0.92], [-20, 54, 0.9], [14, 66, 0.72]]
      .map(([x, y, s]) => tree(x + rng() * 8 - 4, y + rng() * 6 - 3, s * (0.92 + rng() * 0.2), greens[Math.floor(rng() * 3)])).join("");
  },
  shell(rng) {
    const ripples = [-46, -14, 22, 52].map((y) => {
      const w = half(y) - 10;
      return wire(`M${-w} ${y}Q${-w / 2} ${y - 9} 0 ${y}T${w} ${y}`, 1.6, 0.45);
    }).join("");
    const tints = ["#df6a55", "#fff4e2", "#c94b3d", "#fff4e2"];
    const spot = (x, y, s) => shell(x + rng() * 6 - 3, y + rng() * 6 - 3, s, rng() * 70 - 35, tints[Math.floor(rng() * 4)]);
    return ripples + spot(-48, -14, 0.92) + spot(26, -46, 0.72) + spot(54, 14, 0.95) + spot(-32, 44, 0.78) + spot(20, 58, 0.62);
  },
  oil(rng) {
    const rows = [-52, -30, -6, 20, 46].map((y) => {
      const w = half(y) - 8;
      return wire(`M${-w} ${y + 8}Q0 ${y - 12} ${w} ${y + 8}`, 1.8, 0.5);
    }).join("");
    const b = (x, y, s) => bush(x + rng() * 6 - 3, y, s, rng() < 0.5 ? [[-8, -12], [10, -8]] : [[-10, -7], [6, -15]]);
    return rows + b(-4, -46, 0.72) + b(-52, -10, 0.86) + b(54, -4, 0.86) + b(-34, 44, 0.86) + b(34, 48, 0.8);
  },
  fish(rng) {
    const flip = rng() < 0.5 ? -1 : 1;
    return `<ellipse cy="2" rx="69" ry="58" fill="url(#pond)" stroke="${GOLD}" stroke-width="2.4"/>${
      wire("M-52-12q8-6 16 0t16 0M22-34q7-5 14 0t14 0M16 40q8-6 16 0t16 0M-44 32q7-5 14 0", 1.6, 0.6)}<g transform="scale(${flip} 1)">${
      koi(-34, -32, 0.86, -28, "#f4f1e4")}${koi(43, 27, 0.92, 142, "#ef6a3a")}${lotus(49, -18, 0.95, 10)}${lotus(-51, 10, 0.82, 200)}${lotus(-24, 45, 0.7, 60)}</g>`;
  },
  glass(rng) {
    const j = () => rng() * 6 - 3;
    return peak(-34 + j(), -18, 0.94, "#5564b8") + peak(34 + j(), -14, 1.05, "#6374c9") + peak(0, -36, 0.8, "#7c8ce0")
      + crystal(-62, 26, 1.05, 27, -9) + crystal(-42, 38, 0.86, 17, 8) + crystal(62, 30, 1.05, 24, 9) + crystal(43, 42, 0.8, 15, -7)
      + crystal(-13 + j(), 66, 0.72, 14, -7) + crystal(7 + j(), 72, 0.86, 21, 5);
  },
  reef: () => rock(-40, 6, 1.05, "#4d5966") + rock(42, -14, 0.92, "#5a6674") + rock(8, 48, 1.15, "#4a5562") + rock(-4, -34, 0.8, "#66737f")
    + cloud(-14, 18, 0.95, 0.92) + cloud(30, -34, 0.62, 0.8) + cloud(26, 44, 0.6, 0.85),
};

const shoal = (rng) => wire("M-54-22q9-7 18 0t18 0 18 0M6 4q9-7 18 0t18 0M-46 34q9-7 18 0t18 0M4 50q8-6 16 0", 2, 0.5)
  + rock(-30 + rng() * 12, 14, 0.5, "#557585") + rock(34, -22 + rng() * 10, 0.42, "#4b6a7a") + (rng() < 0.6 ? lotus(22, 34, 0.7, 20) : rock(18, 36, 0.34, "#557585"));

/** 点数牌：白瓷圆牌，下面的点越多越容易掷到 */
function token(n) {
  const hot = n === 6 || n === 8, ink = hot ? "#c02f1d" : "#22303b", dots = PIPS[n];
  const pips = Array.from({ length: dots }, (_, i) => `<circle cx="${(i - (dots - 1) / 2) * 7.4}" cy="16" r="2.7" fill="${ink}"/>`).join("");
  return `<ellipse cy="5" rx="31" ry="30" fill="#0a1620" opacity=".4"/><circle r="30" fill="#f8f2e2" stroke="${GOLD}" stroke-width="3.6"/><text y="8" class="num" fill="${ink}">${n}</text>${pips}`;
}

const TILT = -14; // 点数牌比地块中心略高，给下方顶点的灯塔留位置

/** 整张地图不会变的部分 */
export function terrain(map, topo) {
  const rng = seeded(`decor ${map.code}`), { paint, decor, dusk } = sceneOf(map);
  const cells = map.tiles.map((t, i) => ({ t, i, ...at(topo.tiles[i]) }));
  const land = cells.filter((c) => isLand(c.t));
  const all = (s) => cells.map((c) => `<path ${move(c.x, c.y)} d="${hex(s)}"/>`).join("");

  // 岛屿周围由浅到深的一圈水色
  const halo = [[92, "#1b5670", 0.45], [54, "#25788b", 0.45], [22, "#3aa0a6", 0.5]]
    .map(([w, c, o]) => `<g opacity="${o}" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round">${all(1)}</g>`).join("");

  const shoals = cells.filter((c) => !isLand(c.t)).map((c) =>
    `<g ${move(c.x, c.y)}><path d="${hex(0.96)}" fill="url(#k-shoal)" stroke="${GOLD}" stroke-opacity=".45" stroke-width="2" stroke-dasharray="5 7"/>${shoal(rng)}</g>`).join("");

  const walls = land.map((c) => {
    const [, , low, left, right] = [0, 0, ...[3, 4, 2].map((k) => CORNERS[k].map((v, j) => v * U * (j ? K : 1)))];
    const [bx, by] = low, [lx, ly] = left, [rx, ry] = right, h = 24;
    return `<g ${move(c.x, c.y)}><path d="M${lx} ${ly}L${bx} ${by}L${rx} ${ry}V${ry + h}L${bx} ${by + h}L${lx} ${ly + h}Z" fill="${paint[c.t.kind][3]}"/>${
      wire(`M${lx} ${ly + h}L${bx} ${by + h}L${rx} ${ry + h}`, 2.4, 0.8)}${wire(`M${lx} ${ly + h * 0.55}L${bx} ${by + h * 0.55}L${rx} ${ry + h * 0.55}`, 1.2, 0.4)}</g>`;
  }).join("");
  const ground = `<g fill="#2b2a26">${land.map((c) => `<path ${move(c.x, c.y)} d="${hex(1.01)}"/>`).join("")}</g>`;
  const tops = land.map((c) => `<g ${move(c.x, c.y)}><path d="${hex(0.925)}" fill="url(#k-${c.t.kind})" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/>${decor[c.t.kind](rng)}</g>`).join("");

  // 罩在岛上的一层夜色；灯亮起来的地方会被灯光重新照亮
  return `${halo}${shoals}${walls}${ground}${tops}${dusk ? `<g class="dusk">${all(1.01)}</g>` : ""}`;
}

export const tokens = (map, topo) => map.tiles.map((t, i) => {
  if (!t.n) return "";
  const { x, y } = at(topo.tiles[i]);
  return `<g ${move(x, y + TILT)} data-token="${i}">${token(t.n)}</g>`;
}).join("");

/** 商船停在哪：岸边那条边的靠海一侧 */
const berths = (map, topo) => map.ships.map(({ edge, kind }) => {
  const e = topo.edges[edge], a = at(topo.verts[e.a]), b = at(topo.verts[e.b]);
  const sea = at(seaBeside(map.tiles, topo, edge)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  return { kind, a, b, x: mx + (sea.x - mx) * 0.86, y: my + (sea.y - my) * 0.86 + 12 };
});

/** 刚好装下整张地图、棋子和商船的取景框：[左, 上, 宽, 高] */
export function frame(map, topo) {
  const boxes = [
    ...topo.verts.map(at).map(({ x, y }) => [x - 36, y - 80, x + 36, y + 44]),
    ...berths(map, topo).map(({ x, y }) => [x - 56, y - 72, x + 56, y + 42]),
  ];
  const [left, top] = [0, 1].map((i) => Math.min(...boxes.map((b) => b[i])));
  const [right, bottom] = [2, 3].map((i) => Math.max(...boxes.map((b) => b[i])));
  return [left, top, right - left, bottom - top];
}

/** 停在岸边的商船，帆上画着它收什么、按什么汇率换 */
export function ships(map, topo) {
  const { paint } = sceneOf(map);
  return berths(map, topo).map(({ kind, a, b, x, y }) => {
    const rope = (v) => `M${v.x.toFixed(1)} ${v.y.toFixed(1)}L${x.toFixed(1)} ${(y + 14).toFixed(1)}`;
    const post = (v) => `<circle cx="${v.x.toFixed(1)}" cy="${v.y.toFixed(1)}" r="9" fill="#6b4726" stroke="${GOLD}" stroke-width="2.4"/>`;
    const any = kind === "any";
    return `<g><path d="${rope(a)}${rope(b)}" stroke="#e9d3a0" stroke-width="3.4" stroke-dasharray="7 6" fill="none" opacity=".85"/>${post(a)}${post(b)}<g ${move(x, y)}>
      <ellipse cy="27" rx="48" ry="10" fill="#061522" opacity=".45"/>
      ${enamel("M-50 6C-39 28-21 32 0 32S39 28 50 6C32 14-32 14-50 6Z", "#7c4a28", 2.6)}${wire("M-40 17C-22 25 22 25 40 17", 1.5, 0.7)}
      <path d="M0 10V-64" stroke="#4a2d18" stroke-width="5" stroke-linecap="round"/>
      ${enamel("M-36-60C-14-66 14-66 36-60 41-40 40-14 34 3 12-3-12-3-34 3-40-14-41-40-36-60Z", any ? "#f3e6c6" : paint[kind][2], 2.8)}
      ${any ? "" : `<use href="${symbol(`r-${kind}`, map.mode)}" x="-18" y="-61" width="36" height="36"/>`}
      <text y="${any ? -20 : -5}" class="rate${any ? " any" : ""}">${any ? "3:1" : "2:1"}</text></g></g>`;
  }).join("");
}

/** 渐变等公用定义 */
export const defs = (map) => `${Object.entries(sceneOf(map).paint).map(([k, [hi, mid, lo]]) =>
  `<radialGradient id="k-${k}" cx=".5" cy=".4" r=".68"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></radialGradient>`).join("")}
<radialGradient id="k-shoal"><stop offset="0" stop-color="#4fb3b6" stop-opacity=".75"/><stop offset="1" stop-color="#2b8292" stop-opacity=".55"/></radialGradient>
<radialGradient id="pond" cx=".5" cy=".4" r=".65"><stop offset="0" stop-color="#7fe0dc"/><stop offset=".6" stop-color="#33a9b4"/><stop offset="1" stop-color="#1c7a8c"/></radialGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffd884" stop-opacity=".85"/><stop offset=".35" stop-color="#ffb84d" stop-opacity=".38"/><stop offset="1" stop-color="#ff9d2e" stop-opacity="0"/></radialGradient>`;

// ---------- 棋子 ----------

/** 灯屋：飞檐小屋，窗里透光 */
const hut = (c) => `<g transform="scale(.92)"><ellipse cy="5" rx="26" ry="9" fill="#07121b" opacity=".5"/>${
  solid("M-17-22V2L0 9L17 2V-22Z", "#f6e7c4")}${solid("M0 9V-20H17V2Z", "#dcc391")}<circle cx="-7" cy="-7" r="6.5" fill="#ffd45e" stroke="${INK}" stroke-width="2"/><path d="M6 5V-12L12-13V2.5Z" fill="#5a3a20"/>${
  solid("M-31-17C-19-22-9-34-2-47Q0-50 2-47C9-34 19-22 31-17 21-12 9-14 0-11-9-14-21-12-31-17Z", COLORS[c].main)}<path d="M2-47C9-34 19-22 31-17 21-12 9-14 0-11Z" fill="${COLORS[c].dark}" opacity=".55"/></g>`;

/** 灯塔：三层飞檐，顶上一盏大灯 */
const tower = (c) => {
  const eave = (y, w) => solid(`M${-w} ${y}C${-w * 0.62} ${y - 4} ${-w * 0.45} ${y - 10} ${-w * 0.4} ${y - 15}H${w * 0.4}C${w * 0.45} ${y - 10} ${w * 0.62} ${y - 4} ${w} ${y}C${w * 0.6} ${y + 5} ${w * 0.3} ${y + 3} 0 ${y + 6}C${-w * 0.3} ${y + 3} ${-w * 0.6} ${y + 5} ${-w} ${y}Z`, COLORS[c].main)
    + `<path d="M0 ${y + 6}V${y - 14}H${w * 0.4}C${w * 0.45} ${y - 10} ${w * 0.62} ${y - 4} ${w} ${y}C${w * 0.6} ${y + 5} ${w * 0.3} ${y + 3} 0 ${y + 6}Z" fill="${COLORS[c].dark}" opacity=".5"/>`;
  return `<g transform="scale(.84)"><ellipse cy="6" rx="31" ry="11" fill="#07121b" opacity=".5"/>${
    solid("M-20-24V3L0 11L20 3V-24Z", "#f6e7c4")}${solid("M0 11V-22H20V3Z", "#dcc391")}<path d="M-13 3V-10Q-9-15-5-10V6Z" fill="#5a3a20"/>${eave(-18, 34)}${
    solid("M-14-50V-32H14V-50Z", "#f6e7c4", 2.6)}<path d="M-8-35V-45H8V-35Z" fill="#ffd45e"/>${eave(-46, 27)}
    <circle cy="-70" r="12.5" fill="#ffe28a" stroke="${INK}" stroke-width="3"/><circle cy="-70" r="6" fill="#fffbe6"/>${solid("M-15-79C-8-82-3-86 0-93 3-86 8-82 15-79Z", COLORS[c].main, 2.6)}</g>`;
};

/** 雾鲸：半透明的大鲸，裹着祥云 */
const WHALE = `<g opacity=".9">${cloud(-66, 28, 0.8, 0.85)}${cloud(70, 24, 0.7, 0.8)}</g>
  <path d="M-66-14C-65-44-30-58 6-53 36-49 56-34 63-17 72-21 81-34 95-35 96-21 87-10 76-6 88-1 94 10 91 22 77 20 66 9 60 1 44 16 10 23-24 18-52 13-66 1-66-14Z" fill="#d9e8f2" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
  <path d="M-64-8C-46 4-8 8 34-2 28 14-2 20-24 18-52 13-63 3-64-8Z" fill="#9dbbd0"/>
  ${wire("M-52 2q22 8 44 6M-40 9q16 5 30 4M-30-44Q4-54 34-38", 2)}<circle cx="-42" cy="-20" r="5" fill="${INK}"/><circle cx="-43.5" cy="-21.5" r="1.6" fill="#fff"/>
  <path d="M-4 6C-2 20 10 30 24 30 24 18 16 6 8 3Z" fill="#c3d8e6" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
  ${wire("M-18-58C-20-72-34-76-40-68M-18-58C-16-74 0-80 8-70", 3)}`;

const ISLES = {
  paint: PAINT, decor: DECOR, dusk: true,
  kit: { hut, tower, bridge: (c, a, b) => beam(c, a, b, true), whale: WHALE, perch: { x: 0, y: -52, s: 0.78 }, glow: true },
};
/** 这张地图用哪一套画。kit 是棋子：perch 是雾鲸或强盗相对地块中心站在哪、多大 */
const sceneOf = (map) => (map.mode === "classic" ? CLASSIC : ISLES);
export const kitOf = (map) => sceneOf(map).kit;

// ---------- 小图标 ----------

/** 整页共用的图标表 */
export const SPRITE = [
  chip("wood", "#2c7a59", `<circle cx="16" cy="10.5" r="5" stroke-width="1"/><circle cx="16" cy="10.5" r="2.3" fill="none" stroke="#2c7a59" stroke-width="1.7"/><circle cx="10.2" cy="20.6" r="5" stroke-width="1"/><circle cx="10.2" cy="20.6" r="2.3" fill="none" stroke="#2c7a59" stroke-width="1.7"/><circle cx="21.8" cy="20.6" r="5" stroke-width="1"/><circle cx="21.8" cy="20.6" r="2.3" fill="none" stroke="#2c7a59" stroke-width="1.7"/>`),
  chip("shell", "#dca968", `<path d="M16 24.5C11 23 5.5 17 6.8 12.4 8 8.3 12 7 16 7s8 1.3 9.2 5.4C26.5 17 21 23 16 24.5z" stroke-width="1"/><path d="M12.5 25.5h7" fill="none" stroke-width="2.6"/><path d="M16 22L10 11.5M16 22L14 9M16 22L18 9M16 22L22 11.5" fill="none" stroke="#b9793b" stroke-width="1.5"/>`),
  chip("oil", "#98a636", `<path d="M16 6c4 5.5 7.5 9 7.5 13.2A7.5 7.3 0 0 1 8.5 19.2C8.5 15 12 11.5 16 6z" stroke-width="1"/><path d="M12.2 19.5a4 4 0 0 0 3.3 3.7" fill="none" stroke="#98a636" stroke-width="2"/>`),
  chip("fish", "#2a9fb0", `<path d="M26 16c-3-5-9.5-6.8-15-2.2L6 9.5c.8 4.4.8 8.6 0 13l5-4.3C16.5 22.8 23 21 26 16z" stroke-width="1"/><circle cx="21" cy="14.8" r="1.4" fill="#2a9fb0" stroke="none"/><path d="M16.5 12.5q2 3.5 0 7" fill="none" stroke="#2a9fb0" stroke-width="1.5"/>`),
  chip("glass", "#6b7bd0", `<path d="M16 5.5l7 6.5-7 14.5L9 12z" stroke-width="1"/><path d="M9 12h14M16 26L12.8 12 16 6l3.2 6z" fill="none" stroke="#6b7bd0" stroke-width="1.5"/>`),
  glyph("i-hut", `<path d="M7 15v11h18V15M3 16C9 14 13 10 16 4c3 6 7 10 13 12-4 2-9 1-13 1s-9 1-13-1z" fill="currentColor"/><circle cx="16" cy="21.5" r="2.8" fill="#ffd45e"/>`),
  glyph("i-tower", `<path d="M9 29V19h14v10zM5 20c4-1 6-3 7-6h8c1 3 3 5 7 6-7 2-15 2-22 0zM11 14V9h10v5zM10 8c3-1 5-3 6-6 1 3 3 5 6 6z" fill="currentColor"/><circle cx="16" cy="11.5" r="1.9" fill="#ffd45e"/>`),
  glyph("i-bridge", `<path d="M3 22L25 6l4 4L7 27z" fill="currentColor"/><path d="M9 17.5l4 5M14 14l4 5M19 10l4 5" stroke="#13212c" stroke-width="1.8" opacity=".55"/>`),
  glyph("i-card", `<rect x="7" y="3.5" width="18" height="25" rx="3" fill="currentColor"/><path d="M16 9c3 3 4.5 5 4.5 7.5a4.5 4.5 0 0 1-9 0C11.5 14 13 12 16 9zM12 24h8" fill="#ffd45e" stroke="#13212c" stroke-width="1.3" stroke-linejoin="round"/>`),
  glyph("i-hand", `<rect x="4" y="8" width="14" height="19" rx="2.5" fill="currentColor" opacity=".55" transform="rotate(-9 11 17)"/><rect x="12" y="6" width="14" height="19" rx="2.5" fill="currentColor" transform="rotate(8 19 15)"/>`),
  glyph("i-fly", `<circle cx="16" cy="21" r="7.5" fill="#d8f55a" opacity=".35"/><ellipse cx="16" cy="21" rx="4" ry="5.5" fill="#e6ff6b"/><path d="M16 15C9 13 5 8 7 5c4-1 8 4 9 9 1-5 5-10 9-9 2 3-2 8-9 10z" fill="currentColor" opacity=".9"/><circle cx="16" cy="13.5" r="2.8" fill="currentColor"/>`),
  glyph("i-horn", `<path d="M4 13v6l5 .8V12.2zM10.5 12L25 5.5v21L10.5 20zM26.5 11q4 5 0 10z" fill="currentColor"/>`),
  glyph("i-flame", `<path d="M16 3c1 5 7.5 8.5 7.5 15.5a7.5 7.5 0 0 1-15 0c0-3 1.5-5 3-6.5 0 2 1 3 2 3.5C13 11 14 6 16 3z" fill="currentColor"/>`),
  glyph("i-long", `<path d="M2 21q4-6 9-6t10-5q3-2 9-1v5q-5-1-8 1.5Q17 20 12 20q-4 0-7 5z" fill="currentColor"/>`),
  glyph("i-trade", `<path d="M5 11h16V6l7 7.5-7 6V15H5zM27 21H11v-4l-7 6.5L11 30v-4.5h16z" fill="currentColor"/>`),
  glyph("i-sound", `<path d="M4 12v8h5l8 6V6L9 12z" fill="currentColor"/><path d="M21 11q4 5 0 10M24.5 7.5q7 8.5 0 17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`),
  glyph("i-mute", `<path d="M4 12v8h5l8 6V6L9 12z" fill="currentColor"/><path d="M21 12l8 8M29 12l-8 8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`),
  glyph("i-bot", `<path d="M15 3h2v4h-2zM7 8h18a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3z" fill="currentColor"/><circle cx="11.5" cy="16" r="2.5" fill="#13212c"/><circle cx="20.5" cy="16" r="2.5" fill="#13212c"/><path d="M11 21.5h10" stroke="#13212c" stroke-width="2" stroke-linecap="round"/>`),
  ...Object.entries(CLASSIC.icons).map(([id, body]) => body.replace(`id="${id}"`, `id="${id}-classic"`)),
].join("");

/** 图标的引用地址。标准版有自己的一套，没有单独画的就用公用的 */
export const symbol = (id, mode) => (mode === "classic" && CLASSIC.icons[id] ? `#${id}-classic` : `#${id}`);
