# /// script
# dependencies = ["pillow", "numpy"]
# ///
"""画插画的底图：道路、城墙、房子、树各在哪，交给图像工具照着重绘。
用法：node tools/shapes.mjs > shapes.json && uv run tools/guide.py shapes.json 输出目录
重绘用的提示词在 tools/prompt.txt。画好的大图存成 tools/sheets/tiles-N.webp，再运行 tools/tiles.py。
每张底图 1536x1024，3 列 2 行共 6 块，按 ARTS 的顺序排。
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SIZE, GAP, COLS, ROWS, S = 488, 16, 3, 2, 3  # S：先画大几倍再缩小，边缘才平滑
GRASS, GROUND, ROAD, INK, WALL = "#93b944", "#dcb26a", "#f6efdc", "#6f5a3c", "#8a6a43"
ROOF, PLASTER, STONE, TREE, HAY = "#d9622b", "#f0e2c0", "#cbb68f", "#4d7a26", "#e2b93c"
# 盾徽放在城里靠角的空地上
SHIELD = {"cityFull": (0.17, 0.17), "cityThree": (0.83, 0.17), "cityCorner": (0.83, 0.18), "cityTunnel": (0.17, 0.5), "cityThreeRoad": (0.17, 0.17), "cityCornerRoad": (0.83, 0.18)}


MIDDLE = [(0.5, 0), (1, 0.5), (0.5, 1), (0, 0.5)]


def to_segment(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy or 1)))
    return math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)


class Tile:
    def __init__(self, data, index):
        self.art, self.res, self.half = data["arts"][index], data["RES"], data["ROAD"]
        self.rnd = random.Random(index * 31 + 5)
        self.n = SIZE * S
        self.img = Image.new("RGB", (self.n, self.n), GRASS)
        self.pen = ImageDraw.Draw(self.img)
        grid = lambda k: np.array(self.art[k]).reshape(self.res, self.res)
        self.city, self.road = grid("city"), grid("road")
        self.stands = [p for p, k in zip(self.art["stands"], self.art["kinds"]) if k in ("city", "field")]
        self.shield = SHIELD[self.art["shape"]] if self.art["shields"] else None

    def at(self, grid, x, y):
        c = lambda v: max(0, min(self.res - 1, int(v * self.res)))
        return grid[c(y), c(x)]

    def poly(self, points, fill, line=2):
        p = [(x * self.n, y * self.n) for x, y in points]
        self.pen.polygon(p, fill=fill)
        if line:
            self.pen.line([*p, p[0]], fill=INK, width=line * S // 2, joint="curve")

    def stroke(self, points, width, fill):
        p, w = [(x * self.n, y * self.n) for x, y in points], width * self.n
        self.pen.line(p, fill=fill, width=int(w), joint="curve")
        for x, y in p:
            self.pen.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=fill)

    def dot(self, x, y, r, fill, line=INK):
        n = self.n
        self.pen.ellipse([(x - r) * n, (y - r) * n, (x + r) * n, (y + r) * n], fill=fill, outline=line, width=S)

    def house(self, x, y, s, flip=False):
        """(x, y) 是墙脚正中，s 是半宽。山墙朝着看的人，屋顶往一侧伸"""
        f = -1 if flip else 1
        p = lambda dx, dy: (x + f * dx * s, y + dy * s)
        self.poly([p(-0.1, -1.1), p(1.1, -1.1), p(1.1, 0), p(-0.1, 0)], PLASTER)
        self.poly([p(-1.0, 0), p(-1.0, -1.0), p(-0.55, -1.75), p(-0.1, -1.0), p(-0.1, 0)], PLASTER)
        self.poly([p(-0.55, -1.85), p(0.75, -1.85), p(1.25, -0.95), p(0.0, -0.95)], ROOF)

    def tower(self, x, y, s):
        self.poly([(x - s, y - 2.0 * s), (x + s, y - 2.0 * s), (x + s, y + 0.4 * s), (x - s, y + 0.4 * s)], STONE)
        self.poly([(x - 1.35 * s, y - 1.9 * s), (x, y - 4.0 * s), (x + 1.35 * s, y - 1.9 * s)], ROOF)

    def church(self, x, y, s, flip=False):
        f = -1 if flip else 1
        p = lambda dx, dy: (x + f * dx * s, y + dy * s)
        self.poly([p(-0.4, 0), p(-0.4, -1.0), p(1.6, -1.0), p(1.6, 0)], STONE)
        self.poly([p(-0.4, -1.8), p(1.3, -1.8), p(1.8, -0.9), p(-0.4, -0.9)], ROOF)
        self.poly([p(-1.1, 0.1), p(-1.1, -2.2), p(-0.3, -2.2), p(-0.3, 0.1)], STONE)
        self.poly([p(-1.25, -2.1), p(-0.7, -3.4), p(-0.15, -2.1)], ROOF)

    def abbey(self, x, y, flip):
        f = -1 if flip else 1
        p = lambda dx, dy: (x + f * dx, y + dy)
        self.poly([p(-0.21, -0.06), p(0.21, -0.06), p(0.21, 0.17), p(-0.21, 0.17)], STONE)  # 院墙
        self.poly([p(0.03, 0.03), p(0.18, 0.03), p(0.18, 0.14), p(0.03, 0.14)], TREE)  # 园子
        self.church(x - f * 0.05, y + 0.05, 0.115, flip)
        self.house(x - f * 0.12, y + 0.15, 0.06, not flip)

    def scatter(self, count, spacing, ok, tries=4000):
        spots = []
        for _ in range(tries):
            if len(spots) >= count:
                break
            x, y = self.rnd.random(), self.rnd.random()
            if ok(x, y) and all(math.hypot(x - a, (y - b) * 1.15) > spacing for a, b in spots):
                spots.append((x, y))
        return spots

    def far(self, x, y, points, r):
        return all(math.hypot(x - a, y - b) > r for a, b in points)

    def draw(self):
        art = self.art
        for line in art["roads"]:
            self.stroke(line, self.half * 2 + 0.014, INK)
        for line in art["roads"]:
            self.stroke(line, self.half * 2, ROAD)
        for city in art["cities"]:
            self.poly(city["ring"], GROUND, 0)
            for wall in city["walls"]:
                self.stroke(wall, 0.054, WALL)
        things = []  # (脚下的 y, 画法)，从远到近画
        put = lambda y, f, *a: things.append((y, f, a))

        big = (self.city > 0).mean() > 0.4
        squares = [p for p, k in zip(art["stands"], art["kinds"]) if k == "city"]
        # 街道：从广场通到每条城市边的正中，拼起来时和邻块的街道对得上
        streets = [(p, MIDDLE[side]) for p, k, sides in zip(art["stands"], art["kinds"], art["sides"]) if k == "city" for side in sides]
        lane = lambda x, y: min((to_segment(x, y, *s) for s in streets), default=9)
        keep = [self.shield] if self.shield else []
        chapel = []
        if big:
            inside = lambda x, y: self.at(self.city, x, y) > 0.17 and 0.32 < y < 0.86 and 0.24 < x < 0.76 and self.far(x, y, squares, 0.2) and lane(x, y - 0.05) > 0.12 and self.far(x, y, keep, 0.28)
            chapel = self.scatter(1, 1, inside)
            for x, y in chapel:
                put(y, self.church, x, y, 0.068, self.rnd.random() < 0.5)
        # 房子在街道之间成片紧挨；靠近块边留出空地，两块拼起来才不会有切断的房子
        within = lambda x, y: all(self.at(self.city, x + dx, max(0, y + dy)) > 0.03 for dx, dy in ((-0.06, 0), (0.06, 0), (-0.05, -0.09), (0.05, -0.09)))
        twin = art["shape"] == "cityBeside"  # 两座城市在右上角挨得很近，那里不盖房子
        ok = lambda x, y: (within(x, y) and self.at(self.road, x, y) < -0.05 and not (twin and math.hypot(1 - x, y) < 0.36)
                           and 0.12 < x < 0.88 and 0.15 < y < 0.90 and self.far(x, y - 0.04, squares, 0.13 if big else 0.075) and lane(x, y - 0.045) > (0.085 if big else 0.06)
                           and self.far(x, y - 0.05, keep, 0.15) and self.far(x, y - 0.03, chapel, 0.13))
        for x, y in self.scatter(48, 0.092, ok, 9000):
            put(y, self.house, x, y, self.rnd.uniform(0.050, 0.061), self.rnd.random() < 0.5)
        for city in art["cities"]:
            for wall in city["walls"]:
                long = sum(math.dist(a, b) for a, b in zip(wall, wall[1:]))
                for t in (0.2, 0.8) if long < 1.25 else (0.17, 0.5, 0.83):
                    x, y = wall[round(t * (len(wall) - 1))]
                    if not art["gate"] or math.dist((x, y), art["gate"]) > 0.15:
                        put(y + 0.01, self.tower, x, y + 0.01, 0.034)
        if art["gate"]:
            x, y = art["gate"]
            def gate():
                self.poly([(x - 0.08, y - 0.13), (x + 0.08, y - 0.13), (x + 0.08, y + 0.025), (x - 0.08, y + 0.025)], STONE)
                self.poly([(x - 0.095, y - 0.12), (x - 0.06, y - 0.19), (x + 0.06, y - 0.19), (x + 0.095, y - 0.12)], ROOF)
                self.dot(x, y - 0.015, 0.035, "#3b2c1c")
                self.poly([(x - 0.035, y - 0.015), (x + 0.035, y - 0.015), (x + 0.035, y + 0.025), (x - 0.035, y + 0.025)], "#3b2c1c", 0)
            put(y + 0.02, gate)
        if art["hub"]:
            x, y = art["hub"]
            put(y - 0.05, self.dot, x, y, 0.028, STONE)
            north = any(line[0][1] == 0 for line in art["roads"])
            for dx, dy, r in ((-0.115, -0.055, 0.052), (0.115, -0.05, 0.05), (-0.115, 0.145, 0.05), (0.12, 0.15, 0.052), *(() if north else ((0.0, -0.075, 0.056),))):
                put(y + dy, self.house, x + dx, y + dy, r, dx < 0)
        if art["monastery"]:
            put(art["monastery"][1] + 0.17, self.abbey, *art["monastery"], art["look"] % 2 == 1)

        away = [art["monastery"]] if art["monastery"] else []
        open_ = lambda r: lambda x, y: (self.at(self.city, x, y) < -0.05 - r and self.at(self.road, x, y) < -0.04 - r and min(x, y, 1 - x, 1 - y) > 0.07 + r
                                        and self.far(x, y, self.stands, 0.17) and self.far(x, y, away, 0.31) and self.far(x, y, special, 0.17))
        special = []
        kind = {"road": [None, "farm", "hay", "farm"], "bend": [None, "farm", None, "hay"], "city": [None, "farm", "hay"], "cityFacing": [None, "hay"], "cityRoadLeft": [None, "farm"]}.get(art["shape"])
        if kind and kind[art["look"]]:
            special = self.scatter(1, 1, open_(0.06))
            for x, y in special:
                if kind[art["look"]] == "farm":
                    put(y, self.house, x, y + 0.03, 0.062, self.rnd.random() < 0.5)
                else:
                    for dx, dy in ((-0.03, 0), (0.035, 0.012), (0.0, 0.035)):
                        put(y + dy, self.poly, [(x + dx - 0.028, y + dy), (x + dx, y + dy - 0.055), (x + dx + 0.028, y + dy)], HAY)
        for x, y in self.scatter(self.rnd.randint(3, 5), 0.16, open_(0.035)):
            r = self.rnd.uniform(0.022, 0.042)
            put(y, self.dot, x, y, r, TREE)
        for _, f, a in sorted(things, key=lambda t: t[0]):
            f(*a)
        if self.shield:
            draw_shield(self.pen, self.shield[0] * self.n, self.shield[1] * self.n, 0.062 * self.n)
        return self.img.resize((SIZE, SIZE), Image.LANCZOS)


def draw_shield(pen, x, y, r):
    """蓝白四分的盾徽。底图和成品都用它"""
    arc = [(math.cos(t * math.pi / 2) ** 0.75, 0.1 + 1.15 * math.sin(t * math.pi / 2)) for t in (0.25, 0.5, 0.75, 0.9)]
    outline = [(-1, -1.05), (1, -1.05), (1, 0.1), *arc, (0, 1.28), *((-px, py) for px, py in reversed(arc)), (-1, 0.1)]
    at = lambda points, k=1: [(x + px * r * k, y + py * r * k) for px, py in points]
    pen.polygon(at(outline, 1.16), fill="#2c2115")
    pen.polygon(at(outline), fill="#f6eed8")
    lower = [(-1, 0), (-1, 0.1), *((-px, py) for px, py in arc), (0, 1.28), (0, 0)]
    pen.polygon(at([(0, -1.05), (1, -1.05), (1, 0), (0, 0)], 0.86), fill="#2a56a4")
    pen.polygon(at(lower, 0.86), fill="#2a56a4")
    w = max(1, round(r * 0.07))
    pen.line(at([(0, -1.0), (0, 1.2)], 0.9), fill="#2c2115", width=w)
    pen.line(at([(-1, 0), (1, 0)], 0.9), fill="#2c2115", width=w)


if __name__ == "__main__":
    data, out = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    per, count = COLS * ROWS, len(data["arts"])
    for sheet in range(math.ceil(count / per)):
        page = Image.new("RGB", (1536, 1024), "#ffffff")
        for k in range(min(per, count - sheet * per)):
            page.paste(Tile(data, sheet * per + k).draw(), (20 + k % COLS * (SIZE + GAP), 16 + k // COLS * (SIZE + GAP)))
        page.save(out / f"guide-{sheet + 1}.png")
    print(count, "幅，", math.ceil(count / per), "张底图")
