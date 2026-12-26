// 两种玩法共用的笔触：坐标换算、金线、珐琅色块、棋子轮廓、小图标的底子
export const U = 100; // 六边形边长对应的 SVG 单位
export const K = 0.86; // 纵向压扁一点，像斜着看桌面
export const GOLD = "#dcb563";
export const INK = "#13212c";

export const at = (p) => ({ x: p.x * U, y: p.y * U * K });
export const move = (x, y, s = 1, r = 0) => `transform="translate(${x.toFixed(1)} ${y.toFixed(1)})${r ? ` rotate(${r.toFixed(0)})` : ""}${s === 1 ? "" : ` scale(${s.toFixed(2)})`}"`;

/** 高度 y 处，地块内侧的半宽 */
export const half = (y) => {
  const t = Math.abs(y) / (U * K * 0.92);
  return t <= 0.5 ? 79 : Math.max(0, 79 * 2 * (1 - t));
};

/** 金线 */
export const wire = (d, w = 1.8, o = 1) => `<path d="${d}" fill="none" stroke="${GOLD}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ""}/>`;
/** 金线勾边的色块 */
export const enamel = (d, fill, w = 2) => `<path d="${d}" fill="${fill}" stroke="${GOLD}" stroke-width="${w}" stroke-linejoin="round"/>`;

export const rock = (x, y, s, fill) => `<g ${move(x, y, s)}>${enamel("M-22 4C-26-8-16-22-4-23 8-26 22-14 23 4Z", fill)}${wire("M-10-14q8-4 13 2M-15-3q9-6 17 0", 1.4, 0.6)}</g>`;

// ---------- 棋子 ----------

/** 六位玩家的颜色：亮面、暗面、名字 */
export const COLORS = [
  { main: "#e5432d", dark: "#8f1f12", name: "朱砂" },
  { main: "#f6b91f", dark: "#a06b06", name: "藤黄" },
  { main: "#f4f6f5", dark: "#8c9aa3", name: "月白" },
  { main: "#a05be8", dark: "#58279a", name: "紫藤" },
  { main: "#2fa4ff", dark: "#0f5aa0", name: "天青" },
  { main: "#ff8fb8", dark: "#b2406e", name: "桃夭" },
];

/** 深色勾边的色块 */
export const solid = (d, fill, w = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;

/** 从 a 到 b 的一段路，路面是玩家的颜色 */
export function beam(c, a, b, planks) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), gap = 17 / d;
  const p = (t) => `${(a.x + (b.x - a.x) * t).toFixed(1)} ${(a.y + (b.y - a.y) * t).toFixed(1)}`;
  const line = `M${p(gap)}L${p(1 - gap)}`;
  return `<path d="${line}" transform="translate(0 5)" stroke="#07121b" stroke-width="20" stroke-linecap="round" opacity=".45"/><path d="${line}" stroke="${INK}" stroke-width="21" stroke-linecap="round"/><path d="${line}" stroke="${COLORS[c].main}" stroke-width="14.5" stroke-linecap="round"/>${
    planks ? `<path d="${line}" stroke="${COLORS[c].dark}" stroke-width="14.5" stroke-dasharray="2.6 9" opacity=".75"/>` : `<path d="${line}" transform="translate(0 -3)" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".45"/>`}`;
}

// ---------- 小图标 ----------

export const glyph = (id, body) => `<symbol id="${id}" viewBox="0 0 32 32">${body}</symbol>`;
/** 资源图标：彩色方块上的白色图案 */
export const chip = (kind, color, body) => glyph(`r-${kind}`, `<rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="${color}" stroke="${GOLD}" stroke-width="2"/><g fill="#fff8e6" stroke="#fff8e6" stroke-linejoin="round" stroke-linecap="round">${body}</g>`);
