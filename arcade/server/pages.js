// 平台自己的几个页面。没有构建步骤，直接在服务器上拼 HTML。
import { readFileSync } from "node:fs";
import qrcode from "qrcode-generator";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
class Html { constructor(text) { this.text = text; } }
const put = (v) => (v === null || v === undefined || v === false ? "" : Array.isArray(v) ? v.map(put).join("")
  : v instanceof Html ? v.text : String(v).replace(/[&<>"]/g, (c) => ESC[c]));
/** 模板里填进来的内容默认转义，只有 html`` 自己的结果原样输出 */
const html = (parts, ...values) => new Html(parts.reduce((all, part, i) => all + put(values[i - 1]) + part));

const MANY = 7; // 筛选人数时，最后一档表示“这么多人以上”
const PHONE = "手机";
const LOGO = new Html(readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8"));
const icon = (d) => html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PLAY = icon("M7 4.2c0-1 1.1-1.6 2-1.1l12 7.8c.8.5.8 1.7 0 2.2L9 20.9c-.9.5-2-.1-2-1.1z");
const GROUP = icon("M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2.2-7 5.2V21h14v-2.800c0-3-3-5.200-7-5.200zm7.500-2.200a3.500 3.500 0 1 0-1.900-6.500 6 6 0 0 1 0 5.900c.6.4 1.200.6 1.900.6zm1.300 2.300c1.300 1.200 2.200 2.900 2.200 5.100V21h2v-2.800c0-2.500-1.700-4.400-4.200-5.100z");
const FIND = icon("M10.500 3a7.500 7.500 0 1 0 4.600 13.400l4.300 4.300 1.400-1.400-4.300-4.300A7.500 7.500 0 0 0 10.500 3zm0 2a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11z");

const art = (g, name) => `/store/${g.id}/${name}?v=${g.print}`;
const crowd = ([min, max]) => (min === max ? `${min} 人` : `${min}–${max} 人`);
const fits = ([min, max], n) => (n === MANY ? max >= n : min <= n && n <= max);
const onPhone = (g) => g.meta.devices.includes(PHONE);

function qr(text) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  return new Html(code.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace("<svg", '<svg role="img" aria-label="二维码"'));
}

const tagsOf = (hub) => {
  const count = new Map();
  for (const g of hub.list) for (const t of g.meta.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
};

/** now 是当前所在的分类，"" 表示首页 */
const shell = (site, { title, body, tags = [], now, q = "", extra }) => `<!doctype html>\n${html`<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f5f5f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#040406" media="(prefers-color-scheme: dark)">
<meta name="format-detection" content="telephone=no">
${extra}
<title>${title}</title>
<link rel="icon" href="/assets/icon.svg?v=${site.version}" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/icon.png?v=${site.version}">
<link rel="stylesheet" href="/assets/style.css?v=${site.version}">
<script type="module" src="/assets/app.js?v=${site.version}"></script>
</head>
<body>
<header class="bar"><div>
  <a class="logo" href="/">${LOGO}botplay</a>
  <nav aria-label="分类"><span>游戏分类</span><a href="/" ${now === "" && html`aria-current="page"`}>游戏大厅</a>${tags.map((t) => html`<a href="/?c=${encodeURIComponent(t)}" ${now === t && html`aria-current="page"`}>${t}</a>`)}</nav>
  <form action="/" role="search">${FIND}<input type="search" name="q" value="${q}" placeholder="搜游戏" aria-label="搜游戏" autocomplete="off" enterkeyhint="search"></form>
  <p class="total" data-total hidden></p>
</div></header>
${body}
<footer>
  <p>连着同一个 Wi-Fi 就能玩，不用安装，也不用注册。</p>
  ${site.fixed && html`<p>想收藏的话，用这个地址：<b>${site.fixed}</b>。IP 换了它也不变。</p>`}
</footer>
</body>
</html>`.text}`;

/** 谁在玩。人数由页面里的脚本接着更新 */
const live = (g) => html`<span class="live" data-live="${g.id}" ${!g.online && html`hidden`}>${g.online} 人在玩</span>`;

/** 要键盘鼠标的游戏，在手机上不给开始按钮，换成一句说明 */
const start = (g, kind, label) => html`<a class="${kind}${!onPhone(g) && " desk"}" href="/${g.id}/" aria-label="开始玩${g.meta.name}">${label}</a>${!onPhone(g) && html`<span class="nophone">要用电脑玩</span>`}`;

const tile = (g) => html`<li class="tile" data-game="${g.id}">
  <a class="face" href="/info/${g.id}"><img src="${art(g, "wide.webp")}" alt="" width="1280" height="720"><b>${g.meta.name}</b></a>
  ${start(g, "quick", PLAY)}
  <p class="stats"><span>${GROUP}${crowd(g.meta.players)}</span>${!onPhone(g) && html`<span>限电脑</span>`}${live(g)}</p>
  <p class="slogan">${g.meta.slogan}</p>
</li>`;

/** 地址太长时，只在斜杠后面换行 */
const share = (title, address, text) => html`<section class="share">
  <a href="http://${address}">${qr(`http://${address}`)}</a>
  <div><h2>${title}</h2><p>${text}</p><b>${address.split("/").map((part, i) => html`${i > 0 && html`/<wbr>`}<span>${part}</span>`)}</b></div>
</section>`;

// ---------- 首页 ----------

export function home(site, hub, params) {
  const games = hub.list;
  const c = params.get("c") ?? "", q = (params.get("q") ?? "").trim().slice(0, 30), n = Math.min(MANY, Math.max(0, Math.floor(+params.get("n")) || 0));
  const text = (g) => [g.meta.name, g.meta.slogan, g.meta.intro, ...g.meta.tags].join(" ").toLowerCase();
  const shown = games.filter((g) => (!c || g.meta.tags.includes(c)) && (!n || fits(g.meta.players, n)) && text(g).includes(q.toLowerCase()));
  const link = (k) => { const p = new URLSearchParams(Object.entries({ c, q, n: k || "" }).filter(([, v]) => v)).toString(); return p ? `/?${p}` : "/"; };
  const best = games.filter((g) => hub.plays[g.id]).sort((a, b) => hub.plays[b.id] - hub.plays[a.id]).slice(0, 5);
  const busy = games.some((g) => g.online);
  return shell(site, {
    title: q ? `搜「${q}」- botplay` : c ? `${c} - botplay` : "botplay，同一个 Wi-Fi 打开就能玩",
    q, tags: tagsOf(hub), now: q ? null : c,
    body: html`<main>
  <div class="intro">
    <p class="label">GAME LOBBY</p>
    <h1>${q ? `搜「${q}」` : c || "今天几个人玩？"}</h1>
  </div>
  <div class="pills" role="group" aria-label="几个人玩">${[...Array(MANY + 1).keys()].map((k) => html`<a href="${link(k)}" ${k === n && html`aria-current="true"`}>${k === 0 ? "不限人数" : k === MANY ? `${k} 人以上` : `${k} 人`}</a>`)}</div>
  <section class="now" data-now ${!busy && html`hidden`}><h2>正在玩</h2><ul>${games.map((g) => html`<li data-row="${g.id}" ${!g.online && html`hidden`}>
    <a href="/info/${g.id}"><img src="${art(g, "icon.webp")}" alt="" width="512" height="512"><span><b>${g.meta.name}</b>${live(g)}</span></a>${start(g, "join", "加入")}</li>`)}</ul></section>
  <section><h2>${n ? (n === MANY ? `${n} 人以上能玩的` : `${n} 个人能玩的`) : "全部游戏"} <small>${shown.length}</small></h2>
    ${shown.length ? html`<ul class="tiles">${shown.map(tile)}</ul>` : html`<p class="none">没有找到合适的游戏。<a href="/">看看全部</a></p>`}
  </section>
  <div class="split">
    ${best.length > 1 && html`<section class="best"><h2>玩得最多</h2><ol>${best.map((g) => html`<li><a href="/info/${g.id}"><img src="${art(g, "icon.webp")}" alt="" width="512" height="512" loading="lazy"><b>${g.meta.name}</b><span>玩过 ${hub.plays[g.id]} 次</span></a></li>`)}</ol></section>`}
    ${share("叫人一起玩", site.address, "连同一个 Wi-Fi，手机扫码，电脑输入网址：")}
  </div>
</main>`,
  });
}

// ---------- 介绍页 ----------

export function info(site, hub, g) {
  const m = g.meta, others = hub.list.filter((x) => x !== g), pictures = ["wide.webp", ...g.shots];
  const rows = [["在玩", html`<span data-online="${g.id}">${g.online}</span> 人`], ["玩过", `${hub.plays[g.id] ?? 0} 次`], ["人数", crowd(m.players)],
    ["设备", m.devices.join("、")], ["类型", m.tags.join("、")], ["上架", m.added]].filter(([, v]) => v);
  return shell(site, {
    title: `${m.name} - botplay`, tags: tagsOf(hub),
    body: html`<main class="game" data-game="${g.id}">
  <div class="top">
    <div class="gallery"><div data-slides tabindex="0" aria-label="${m.name}的画面">${pictures.map((f, i) => html`<img src="${art(g, f)}" alt="" width="1280" height="720" ${i > 0 && html`loading="lazy"`}>`)}</div>
      ${pictures.length > 1 && html`<button type="button" data-step="-1" aria-label="上一张">${icon("M15.500 4.500 8 12l7.500 7.500")}</button><button type="button" data-step="1" aria-label="下一张">${icon("M8.500 4.500 16 12l-7.500 7.500")}</button><p data-count>1 / ${pictures.length}</p>`}</div>
    <div class="head"><p class="label">GAME INFO</p><h1>${m.name}</h1><p>${m.slogan}</p>${live(g)}${start(g, "play", html`${PLAY}开始游戏`)}</div>
  </div>
  <dl>${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
  <div class="about">
    <div><section><h2>介绍</h2><p>${m.intro}</p></section>
    ${m.howto.length > 0 && html`<section class="howto"><h2>玩法</h2>${m.howto.map(([title, text]) => html`<h3>${title}</h3><p>${text}</p>`)}</section>`}</div>
    ${share(onPhone(g) ? "扫码直接进" : "在电脑上打开", `${site.address}/${g.id}`, onPhone(g) ? "连同一个 Wi-Fi，手机扫码，电脑输入网址：" : "连同一个 Wi-Fi 或网线，电脑输入网址：")}
  </div>
  ${others.length > 0 && html`<section><h2>别的游戏</h2><ul class="tiles">${others.map(tile)}</ul></section>`}
</main>`,
  });
}

// ---------- 打不开的时候 ----------

const note = (site, title, text, extra) => shell(site, {
  title: `${title} - botplay`, extra,
  body: html`<main class="note"><h1>${title}</h1><p>${text}</p><a class="join" href="/">回首页</a></main>`,
});
export const missing = (site) => note(site, "这一页不存在", "地址可能写错了，也可能这个游戏已经下架。");
export const waiting = (site, g) => note(site, `${g.meta.name}正在启动`, "一般几秒就好，这一页会自动进入游戏。", html`<meta http-equiv="refresh" content="2">`);
