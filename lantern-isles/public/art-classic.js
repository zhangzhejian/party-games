// 标准版的图画：森林、丘陵、麦田、牧场、矿山、沙漠，木头棋子和强盗。
import { COLORS, GOLD, INK, beam, chip, enamel, glyph, half, move, rock, solid, wire } from "./brush.js";

const BARK = "#7a5218"; // 金线在麦田和沙漠上看不清，改用深褐色描线

/** 每种地形：亮、中、暗、侧壁 */
const paint = {
  wood: ["#4f9d64", "#2b7447", "#1a5131", "#113521"],
  shell: ["#eba477", "#cc6b40", "#974425", "#5c2815"],
  oil: ["#ffe690", "#efc348", "#c48d24", "#74500f"],
  fish: ["#d0ec8b", "#9acf5a", "#67a23b", "#3b6524"],
  glass: ["#ccd2dd", "#949eb0", "#626d80", "#394151"],
  reef: ["#f8edca", "#e8d29c", "#c6a86b", "#7d653a"],
};

// ---------- 地形上的小物件。原点都在底部中央 ----------

const line = (d, w = 2, o = 1) => `<path d="${d}" fill="none" stroke="${BARK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"/>`;
const shape = (d, fill, w = 2) => `<path d="${d}" fill="${fill}" stroke="${BARK}" stroke-width="${w}" stroke-linejoin="round"/>`;

const pine = (x, y, s, fill) => `<g ${move(x, y, s)}><path d="M-3-4h6v10h-6z" fill="#5b3d22"/>${
  enamel("M0-50L10-34H5.5L14-19H8L18-3Q0 3-18-3L-8-19H-14L-5.5-34H-10Z", fill)}<path d="M0-50L10-34H5.5L14-19H8L18-3Q9 0 0 0Z" fill="#0c2616" opacity=".28"/></g>`;
const mound = (x, y, s, fill) => `<g ${move(x, y, s)}>${enamel("M-38 8C-33-13-18-26 0-26S33-13 38 8Z", fill)}${wire("M-25 1C-20-11-10-17 1-17M-10 3C-5-5 5-8 14-5", 1.5, 0.65)}</g>`;
const bricks = (x, y, s) => `<g ${move(x, y, s)}>${[[-28, -9], [-9, -9], [10, -9], [-19, -19], [0, -19], [-9, -29]].map(([a, b], i) =>
  `<rect x="${a}" y="${b}" width="18" height="9.4" rx="1.5" fill="${["#e2734a", "#c9532c", "#f08a5e"][i % 3]}" stroke="#fbe3c0" stroke-width="1.7"/>`).join("")}</g>`;

/** 一捆麦子：麦穗向上散开，腰上扎一圈 */
const sheaf = (x, y, s) => `<g ${move(x, y, s)}>${[-36, 36, -18, 18, 0].map((a) =>
  `<g transform="rotate(${a})">${line("M0 0V-24", 2.2)}<path d="M0-46C6-40 6-28 0-22-6-28-6-40 0-46Z" fill="#fff0a8" stroke="${BARK}" stroke-width="1.8"/>${line("M0-40V-26M-4-37L0-33 4-37M-4.4-31L0-27 4.4-31", 1.1, 0.7)}</g>`).join("")}${
  shape("M-4-3L-13 15Q0 20 13 15L4-3Z", "#e7ac34", 1.8)}${line("M-3 3L-6 15M0 3V16M3 3L6 15", 1.1, 0.7)}<path d="M-6.5-5h13v5.5h-13z" fill="#c0452c" stroke="${BARK}" stroke-width="1.4"/></g>`;

const sheep = (x, y, s, flip) => `<g ${move(x, y, s)}><g transform="scale(${flip} 1)"><ellipse cy="14" rx="20" ry="4" fill="#2f5a1c" opacity=".35"/><path d="M-10 4V13M-3 5V14M6 5V14M12 4V13" stroke="#3a3638" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M-15 6C-24 6-25-5-17-7-20-16-8-21-3-16 2-23 14-21 15-13 24-13 24 0 16 2 12 8-10 9-15 6Z" fill="#fffdf6" stroke="#7d6a4e" stroke-width="2" stroke-linejoin="round"/><path d="M-10-5q4-5 8 0M1-8q4-5 8 0M-3 1q4-4 8 0" fill="none" stroke="#cfc2a8" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M14-15C21-20 31-14 29-7 27 0 17 0 15-6Z" fill="#3a3638" stroke="#2a2628" stroke-width="1.4"/><circle cx="24" cy="-10" r="1.7" fill="#fff"/></g></g>`;
const tuft = (x, y, s = 1) => `<path ${move(x, y, s)} d="M-6 3Q-5-4-10-8M0 3V-10M6 3Q5-4 10-8" fill="none" stroke="#3f7a22" stroke-width="2.4" stroke-linecap="round"/>`;

/** 一座山：右半边背光，山顶积雪 */
const crag = (x, y, s, fill) => `<g ${move(x, y, s)}>${enamel("M-40 10L-17-29-8-19 6-46 40 10Z", fill)}<path d="M6-46L40 10H8L0-14Z" fill="#1d2430" opacity=".28"/>
  <path d="M6-46L-4-27 1-29 5-23 11-29 17-27Z" fill="#fff"/><path d="M-17-29L-24-17-18-20-13-16-10-21Z" fill="#fff"/>${wire("M-26 4L-15-14M-8 4L1-10M22 4L14-10", 1.5, 0.6)}</g>`;
const ore = (x, y, s) => `<g ${move(x, y, s)}>${enamel("M-15 6L-17-5-8-14 4-13 14-6 15 4 6 9Z", "#6f7b92")}<path d="M-17-5L-6-3 4-13M-6-3L-2 8M-6-3L14-6" fill="none" stroke="#dfe6f2" stroke-width="1.5" stroke-linejoin="round" opacity=".85"/></g>`;

const cactus = (x, y, s) => {
  const d = "M0 12V-27M0-2H-11V-15M0-9H11V-22", stroke = (color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g ${move(x, y, s)}><ellipse cy="14" rx="15" ry="4" fill="#8a6c34" opacity=".45"/>${stroke(BARK, 12)}${stroke("#4f9d58", 8.4)}${stroke("#8fd08a", 1.8)}</g>`;
};

const decor = {
  wood(rng) {
    const greens = ["#2f9159", "#267a4d", "#43a567"];
    return [[-6, -46, 0.62], [22, -44, 0.7], [-32, -34, 0.78], [50, -22, 0.84], [-60, -12, 0.88], [62, 16, 0.88], [-46, 24, 0.92], [42, 42, 0.92], [-22, 56, 0.9], [14, 68, 0.76]]
      .map(([x, y, s]) => pine(x + rng() * 8 - 4, y + rng() * 6 - 3, s * (0.92 + rng() * 0.2), greens[Math.floor(rng() * 3)])).join("");
  },
  shell(rng) {
    const j = () => rng() * 6 - 3;
    return mound(-24 + j(), -38, 0.72, "#d9825a") + mound(30 + j(), -34, 0.82, "#c9683f") + mound(-50, 12 + j(), 0.72, "#b95a34") + mound(56, 14 + j(), 0.7, "#d07a50")
      + bricks(-26 + j(), 58, 0.98) + bricks(30 + j(), 62, 0.82);
  },
  oil(rng) {
    const rows = [-54, -32, -8, 18, 44, 66].map((y) => {
      const w = half(y) - 9;
      return line(`M${-w} ${y + 6}Q0 ${y - 8} ${w} ${y + 6}`, 2, 0.4);
    }).join("");
    const s = (x, y, k) => sheaf(x + rng() * 6 - 3, y, k);
    return rows + s(2, -40, 0.62) + s(-52, 2, 0.82) + s(54, 4, 0.82) + s(-26, 58, 0.86) + s(28, 60, 0.86);
  },
  fish(rng) {
    const flip = () => (rng() < 0.5 ? -1 : 1), j = () => rng() * 8 - 4;
    return tuft(-8, -56, 0.9) + tuft(-64, -18) + tuft(66, 26) + tuft(4, 34) + tuft(-46, 48, 0.9) + tuft(56, -28, 0.9)
      + sheep(-34 + j(), -36, 0.78, flip()) + sheep(36 + j(), -42, 0.7, flip()) + sheep(-54 + j(), 14, 0.86, flip()) + sheep(52 + j(), 4, 0.84, flip()) + sheep(-14 + j(), 56, 0.92, flip()) + sheep(34 + j(), 50, 0.72, flip());
  },
  glass(rng) {
    const j = () => rng() * 6 - 3;
    return crag(-34 + j(), -24, 0.86, "#8b95a8") + crag(32 + j(), -22, 0.96, "#7c879c") + crag(-52, 24 + j(), 0.7, "#98a2b4") + crag(54, 28 + j(), 0.66, "#8893a8")
      + ore(-18 + j(), 58, 0.96) + ore(22 + j(), 62, 0.82) + ore(2, 40, 0.6);
  },
  reef: () => [[-46, 34], [-22, 58], [10, 52], [46, 40], [66, 30]].map(([y, w]) => line(`M${-w} ${y}q${w * 0.5}-13 ${w} 0t${w}-2`, 2.2, 0.45)).join("")
    + cactus(-48, -8, 0.95) + cactus(34, 46, 1.05) + rock(-22, 54, 0.62, "#c9a566") + rock(48, -26, 0.5, "#d2b277"),
};

// ---------- 棋子：整个都是玩家的颜色 ----------

/** 村庄：一间小木屋 */
const hut = (c) => {
  const { main, dark } = COLORS[c];
  return `<ellipse cx="3" cy="9" rx="31" ry="9" fill="#07121b" opacity=".45"/>${solid("M8 12L27 4V-19L8-11Z", dark)}${solid("M-9-35L10-43 27-19 8-11Z", dark)}${solid("M-26 12V-11L-9-35 8-11V12Z", main)}
    <path d="M-22-12L-9-30" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".5"/><path d="M-15 12V-3h12v15z" fill="${INK}" opacity=".72"/>`;
};

/** 城市：带塔楼的大房子，塔顶插一面旗 */
const tower = (c) => {
  const { main, dark } = COLORS[c];
  return `<ellipse cx="2" cy="11" rx="39" ry="11" fill="#07121b" opacity=".45"/>${solid("M21 14L37 7V-15L21-8Z", dark)}${solid("M6-24L22-31 37-15 21-8Z", dark)}${solid("M-9 14V-8L6-24 21-8V14Z", main)}
    <path d="M1 14V0h11v14z" fill="${INK}" opacity=".72"/><path d="M-21-54V-74" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>${solid("M-20-74L-3-68-20-61Z", "#ffe08a", 2.4)}
    ${solid("M-10 14L-2 10V-39L-10-35Z", dark)}${solid("M-21-56L-13-60-2-39-10-35Z", dark)}${solid("M-33 14V-35L-21-56-10-35V14Z", main)}
    <path d="M-29-35L-21-50" stroke="#fff" stroke-width="3.2" stroke-linecap="round" opacity=".5"/><path d="M-26-30h9v11h-9zM-26-10h9v11h-9z" fill="${INK}" opacity=".72"/>`;
};

/** 强盗：裹着斗篷、背着口袋的人 */
const ROBBER = `<ellipse cx="2" cy="4" rx="30" ry="8" fill="#07121b" opacity=".5"/>
  ${solid("M10-34C28-38 37-22 32-9 28 0 12-1 9-8Z", "#c79a55", 2.8)}<path d="M13-33q4 3 9 1" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  ${solid("M-24 3C-23-24-14-39 0-40 14-39 21-24 22 3Q-1 9-24 3Z", "#3b4252", 3)}<path d="M0-38C12-36 19-22 20 2Q10 6 2 6Z" fill="#1d222d" opacity=".55"/>
  ${solid("M-15-36C-18-57-8-66 2-67 14-64 18-52 14-36 6-30-8-30-15-36Z", "#4c566b", 3)}<path d="M-9-39C-11-52-4-57 1-57S12-52 10-39C5-35-4-35-9-39Z" fill="#10141c"/>
  <circle cx="-3.5" cy="-46" r="2.7" fill="#ffe08a"/><circle cx="5.5" cy="-46" r="2.7" fill="#ffe08a"/><path d="M-19-2C-16-20-10-30-3-33" fill="none" stroke="${GOLD}" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>`;

// ---------- 小图标 ----------

const icons = {
  "r-wood": chip("wood", "#2b7447", `<circle cx="16" cy="10.5" r="5" stroke-width="1"/><circle cx="16" cy="10.5" r="2.3" fill="none" stroke="#2b7447" stroke-width="1.7"/><circle cx="10.2" cy="20.6" r="5" stroke-width="1"/><circle cx="10.2" cy="20.6" r="2.3" fill="none" stroke="#2b7447" stroke-width="1.7"/><circle cx="21.8" cy="20.6" r="5" stroke-width="1"/><circle cx="21.8" cy="20.6" r="2.3" fill="none" stroke="#2b7447" stroke-width="1.7"/>`),
  "r-shell": chip("shell", "#c9532c", `<path d="M6.5 8h8.7v4.6H6.5zM17.2 8h8.3v4.6h-8.3zM6.5 14.5h4.2v4.6H6.5zM12.7 14.5h8.6v4.6h-8.6zM23.3 14.5h2.2v4.6h-2.2zM6.5 21h8.7v4.6H6.5zM17.2 21h8.3v4.6h-8.3z" stroke-width=".6"/>`),
  "r-oil": chip("oil", "#d59a1f", `<path d="M16 27.5V10" fill="none" stroke-width="1.9"/><path d="M16 11C13.2 8.5 13.6 6 16 4.3 18.4 6 18.8 8.5 16 11zM15.3 16.2C11 16 9.3 13.7 9.6 10.3 13 10.7 15.2 12.5 15.3 16.2zM16.7 16.2C21 16 22.7 13.7 22.4 10.3 19 10.7 16.8 12.5 16.7 16.2zM15.3 22.2C11 22 9.3 19.7 9.6 16.3 13 16.7 15.2 18.5 15.3 22.2zM16.7 22.2C21 22 22.7 19.7 22.4 16.3 19 16.7 16.8 18.5 16.7 22.2z" stroke-width=".5"/>`),
  "r-fish": chip("fish", "#63a336", `<path d="M10.5 20v5M14 21v4M18 21v4" fill="none" stroke-width="2.3"/><path d="M8.3 21C4.5 21 4.3 16.3 7.4 15.5 6.4 11.6 11.2 9.8 13.2 12 15 9.2 20 10 20.3 13.3 23.8 13.6 23.6 19.6 20 20.3 18 22 10.5 22 8.3 21z" stroke-width=".8"/><path d="M19.5 11.5C22.6 9.2 27.4 11.8 26.6 15 25.8 17.9 21.4 17.7 20 15.4z" fill="#2f3a24" stroke="#2f3a24" stroke-width=".8"/><circle cx="24" cy="13.5" r="1" stroke="none"/>`),
  "r-glass": chip("glass", "#6c778c", `<path d="M5.5 21L8 13l6.5-5.5L22 9l4.5 7.5L25 23l-9 2.5z" stroke-width="1"/><path d="M8 13l7 2.5L22 9M15 15.5L16 25.5M15 15.5l11.5 1" fill="none" stroke="#6c778c" stroke-width="1.7"/>`),
  "i-hut": glyph("i-hut", `<path d="M16 4L3.5 15.5H7V27h18V15.5h3.5z" fill="currentColor"/><path d="M13 27v-7h6v7z" fill="#13212c" opacity=".75"/>`),
  "i-tower": glyph("i-tower", `<path d="M3.5 28V11.5L9.5 4l6 7.5V15l6-5 7 6.5V28z" fill="currentColor"/><path d="M7.5 13h4v4h-4zM7.5 20h4v4h-4zM19.5 28v-6.5h4.5V28z" fill="#13212c" opacity=".75"/>`),
  "i-bridge": glyph("i-bridge", `<path d="M3 22L25 6l4 4L7 27z" fill="currentColor"/>`),
  "i-card": glyph("i-card", `<rect x="7" y="3.5" width="18" height="25" rx="3" fill="currentColor"/><path d="M16 9.5l2 4.3 4.7.6-3.5 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.5-3.2 4.7-.6z" fill="#ffd45e" stroke="#13212c" stroke-width="1.2" stroke-linejoin="round"/>`),
  "i-horn": glyph("i-horn", `<path d="M16 3l11 3.5V15c0 7-5 11.5-11 14C10 26.5 5 22 5 15V6.5z" fill="currentColor"/><path d="M16 7.5v12M11.5 18h9M16 19.5V23" fill="none" stroke="#13212c" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>`),
  "i-flame": glyph("i-flame", `<path d="M16 3l3.9 8.4 9.2 1.1-6.8 6.3 1.8 9.1L16 23.4l-8.1 4.5 1.8-9.1-6.8-6.3 9.2-1.1z" fill="currentColor"/>`),
};

export const CLASSIC = {
  paint, decor, dusk: false, icons,
  kit: { hut, tower, bridge: (c, a, b) => beam(c, a, b, false), whale: ROBBER, perch: { x: 43, y: 30, s: 1.12 }, glow: false },
};
