// 导出每幅插画的折线、站位和距离场，画底图和切插画时用。用法：node tools/shapes.mjs > shapes.json
import { ARTS } from "../shared/tiles.js";
import { ROAD } from "../shared/shape.js";
import { RES, areasOf } from "../shared/areas.js";

const round = (a) => Array.from(a, (v) => +v.toFixed(4));
const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
console.log(JSON.stringify({ ROAD, RES, arts: ARTS.map((type, i) => {
  const { shape, stands, city, road } = areasOf(i);
  return {
    id: type.id, shape: type.shape, look: i - type.art, shields: type.shields, stands,
    kinds: type.regions.map((r) => r.kind), sides: type.regions.map((r) => r.sides ?? []),
    cities: shape.cities.map(({ walls, ring }) => ({ walls, ring: ring ? Array.from({ length: ring.length / 5 }, (_, k) => [ring[k * 5], ring[k * 5 + 1]]) : corners })),
    roads: shape.roads.map((r) => r.line), monastery: shape.monastery, hub: shape.hub, gate: shape.gate,
    city: round(city), road: round(road),
  };
}) }));
