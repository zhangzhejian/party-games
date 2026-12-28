// 棋盘：地形、棋子、可以点的位置，以及拖动和缩放
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState } from "./lib/htm.js";
import { COLORS, U, at, defs, frame, kitOf, ships, terrain, tokens } from "./art.js";
import { seatOf } from "./play.js";

const raw = (svg, props = {}) => html`<g ...${props} dangerouslySetInnerHTML=${{ __html: svg }} />`;
const shift = ({ x, y }) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
const HEX = [[0, -1], [0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]]
  .map(([x, y]) => `${(x * U * 0.9).toFixed(1)},${(y * U * 0.86 * 0.9).toFixed(1)}`).join(" ");

/** 拖动、滚轮、双指缩放。返回要绑定的事件和当前变换 */
function useCamera(box) {
  const [cam, setCam] = useState({ x: 0, y: 0, k: 1 });
  const touches = useRef(new Map()), last = useRef(null), touch = useRef(false), dragging = useRef(false);

  const zoom = (k, cx, cy) => setCam((c) => {
    const next = Math.min(4, Math.max(1, c.k * k)), r = box.current.getBoundingClientRect();
    if (next === 1) return { x: 0, y: 0, k: 1 };
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2, f = next / c.k;
    return { k: next, x: px - (px - c.x) * f, y: py - (py - c.y) * f };
  });

  useEffect(() => {
    const el = box.current;
    const wheel = (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const grip = () => {
    const p = [...touches.current.values()];
    const x = p.reduce((n, q) => n + q.x, 0) / p.length, y = p.reduce((n, q) => n + q.y, 0) / p.length;
    return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, n: p.length };
  };
  const events = {
    onPointerDown(e) {
      touch.current = e.pointerType !== "mouse";
      if (!touches.current.size) dragging.current = false;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last.current = grip();
    },
    onPointerMove(e) {
      if (!touches.current.has(e.pointerId)) return;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = grip(), o = last.current;
      if (!dragging.current && Math.hypot(g.x - o.x, g.y - o.y) < 7 && Math.abs(g.d - o.d) < 7) return;
      if (!dragging.current) { dragging.current = true; box.current.setPointerCapture(e.pointerId); }
      if (g.d && o.d) zoom(g.d / o.d, g.x, g.y);
      setCam((c) => ({ ...c, x: c.x + g.x - o.x, y: c.y + g.y - o.y }));
      last.current = g;
    },
    onPointerUp: end, onPointerCancel: end,
    // 拖动结束时浏览器还会补一次点击，不能当成落子
    onClickCapture(e) { if (dragging.current) { e.stopPropagation(); dragging.current = false; } },
  };
  function end(e) {
    touches.current.delete(e.pointerId);
    if (touches.current.size) last.current = grip();
  }
  const moved = cam.k !== 1 || Math.hypot(cam.x, cam.y) > 4;
  return { cam, events, touch, moved, reset: () => setCam({ x: 0, y: 0, k: 1 }) };
}

/** 可以落子的一个位置。鼠标点一下就落；触屏先点出预览，再点一次确认 */
function Spot({ kind, id, topo, kit, color, chosen, onTap }) {
  const tap = () => onTap(kind, id);
  const cls = `spot on-${kind}${chosen ? " chosen" : ""}`;
  if (kind === "bridge") {
    const a = at(topo.verts[topo.edges[id].a]), b = at(topo.verts[topo.edges[id].b]);
    const line = (t) => `M${a.x + (b.x - a.x) * t} ${a.y + (b.y - a.y) * t}L${b.x - (b.x - a.x) * t} ${b.y - (b.y - a.y) * t}`;
    return html`<g class=${cls} data-spot=${`bridge-${id}`} onClick=${tap}>
      <path class="hit" d=${line(0.12)} /><path class="mark-under" d=${line(0.24)} /><path class="mark" d=${line(0.24)} />
      ${raw(kit.bridge(color, a, b), { class: "ghost" })}
    </g>`;
  }
  if (kind === "whale") {
    return html`<g class=${cls} data-spot=${`whale-${id}`} transform=${shift(at(topo.tiles[id]))} onClick=${tap}>
      <polygon class="mark" points=${HEX} />
      <g class="ghost" transform=${`${shift(kit.perch)} scale(${kit.perch.s})`} dangerouslySetInnerHTML=${{ __html: kit.whale }} />
    </g>`;
  }
  return html`<g class=${cls} data-spot=${`${kind}-${id}`} transform=${shift(at(topo.verts[id]))} onClick=${tap}>
    <circle class="hit" r="36" /><circle class="mark-under" r="17" /><circle class="mark" r="17" />
    ${raw(kit[kind](color), { class: "ghost" })}
  </g>`;
}

/** spots 是 { 种类: [编号] }，为空就只是看；onPick(种类, 编号) 在确认后调用 */
export function Board({ map, topo, game, spots, color, onPick }) {
  const box = useRef(null);
  const { cam, events, touch, moved, reset } = useCamera(box);
  const [chosen, setChosen] = useState(null);
  const [x, y, w, h] = useMemo(() => frame(map, topo), [topo]);
  const land = useMemo(() => terrain(map, topo), [topo]);
  const marks = useMemo(() => ships(map, topo) + tokens(map, topo), [topo]);
  const open = Object.entries(spots ?? {}).flatMap(([kind, list]) => list.map((id) => ({ kind, id, key: `${kind}-${id}` })));
  const layout = open.map((s) => s.key).join();
  // 必须赶在下一次点击之前清掉，用 useEffect 会晚几毫秒，把刚点的第一下也清掉
  useLayoutEffect(() => setChosen(null), [layout]);
  useLayoutEffect(reset, [topo]);

  const onTap = (kind, id) => {
    const key = `${kind}-${id}`;
    if (touch.current && chosen !== key) return setChosen(key);
    setChosen(null);
    onPick(kind, id);
  };

  const kit = kitOf(map), { perch } = kit;
  const sum = game?.rolled ? game.rolled[0] + game.rolled[1] : 0;
  const tint = (id) => seatOf(id).color;
  const huts = [...(game?.huts ?? [])].sort((a, b) => topo.verts[a[0]].y - topo.verts[b[0]].y);
  const den = game && at(topo.tiles[game.whale]);
  // 分层叠放：会动的单独成层，动画时不用重画整张地图
  const layer = (name, body) => html`<svg class=${name} viewBox=${`${x} ${y} ${w} ${h}`}>${body}</svg>`;
  const marksFor = (list) => list.length > 0 && layer("spots", list.map((s) =>
    html`<${Spot} ...${s} topo=${topo} kit=${kit} color=${color} chosen=${chosen === s.key} onTap=${onTap} />`));

  return html`<div class=${`board${chosen ? " choosing" : ""}`} ref=${box} ...${events}>
    <div class="camera" role="img" aria-label="地图" style=${{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` }}>
      ${layer("land", html`${raw(defs(map))}
        ${raw(land)}
        ${kit.glow && html`<g class="glows">${huts.map(([v, , big]) => {
          const p = at(topo.verts[v]);
          return html`<circle key=${v} cx=${p.x} cy=${p.y - 14} r=${big ? 215 : 145} fill="url(#glow)" />`;
        })}</g>`}
        ${game?.lit.map((i) => html`<polygon key=${`lit${i}`} class="lit" transform=${shift(at(topo.tiles[i]))} points=${HEX} />`)}
        ${raw(marks)}`)}
      ${marksFor(open.filter((s) => s.kind === "bridge"))}
      ${layer("props", html`${sum > 0 && sum !== 7 && map.tiles.map((t, i) => t.n === sum && html`<circle key=${`hot${i}-${game.count}`}
          class=${i === game.whale ? "rolled fogged" : "rolled"} cx=${at(topo.tiles[i]).x} cy=${at(topo.tiles[i]).y - 14} r="34" />`)}
        ${game?.bridges.map(([e, id]) => html`<g key=${`b${e}`}>${
          raw(kit.bridge(tint(id), at(topo.verts[topo.edges[e].a]), at(topo.verts[topo.edges[e].b])))}</g>`)}
        ${huts.map(([v, id, big]) => html`<g key=${`h${v}${big}`} transform=${shift(at(topo.verts[v]))}>
          <g class="pop" dangerouslySetInnerHTML=${{ __html: (big ? kit.tower : kit.hut)(tint(id)) }} /></g>`)}`)}
      ${den && layer(kit.glow ? "sky" : "den", html`<g class="whale" style=${{ transform: `translate(${den.x + perch.x}px, ${den.y + perch.y}px)` }}>
        <g transform=${`scale(${perch.s})`} dangerouslySetInnerHTML=${{ __html: kit.whale }} /></g>`)}
      ${marksFor(open.filter((s) => s.kind !== "bridge"))}
    </div>
    ${moved && html`<button class="tool recenter" onClick=${reset}>复位</button>`}
    ${chosen && html`<p class="confirm">再点一次确认</p>`}
  </div>`;
}

export const swatch = (c) => ({ "--c": COLORS[c].main, "--d": COLORS[c].dark });
