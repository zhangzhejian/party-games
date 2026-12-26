# /// script
# dependencies = ["pillow", "numpy", "scipy"]
# ///
"""把 tools/sheets 里的插画大图切成板块，统一色调，存成 public/art/tiles-N.webp（3 列 2 行，每块 512 像素）。
用法：node tools/shapes.mjs > shapes.json && uv run tools/tiles.py shapes.json
顺带核对画出来的道路和规则用的几何形状有没有错位。
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from guide import COLS, GAP, ROWS, SHIELD, SIZE, draw_shield

OUT, S = 512, 4
ROOT = Path(__file__).resolve().parent.parent
GRASS, GROUND = np.array([148, 180, 52.0]), np.array([222, 175, 104.0])  # 各张大图的草地和城里的空地，都调到这两种颜色


def edges(img, x, y):
    """大图里这一块真正的四边。留白和画面之间的分界可能差一两个像素"""
    ink = np.asarray(img.convert("RGB")).min(axis=2) < 225
    find = lambda line: next(i for i, v in enumerate(line) if v > 0.6)
    mid = slice(SIZE // 4, SIZE * 3 // 4)
    a, b = x - 8, y - 8
    left = a + find(ink[y:y + SIZE][mid, a:a + 24].mean(axis=0))
    top = b + find(ink[b:b + 24, x:x + SIZE][:, mid].mean(axis=1))
    a, b = x + SIZE + 8, y + SIZE + 8
    right = a - find(ink[y:y + SIZE][mid, a - 24:a][:, ::-1].mean(axis=0))
    bottom = b - find(ink[b - 24:b, x:x + SIZE][:, mid][::-1].mean(axis=1))
    return left, top, right, bottom


def match(rgb, where, sample, target):
    """把 where 这一带的颜色按比例调到目标色。sample 是用来量现状的像素"""
    now = np.median(rgb[sample], axis=0)
    gain = np.clip(target / now, 0.8, 1.25)
    return rgb * (1 + where[..., None] * (gain - 1))


def check(rgb, art):
    """量一量道路在块边上的位置，和几何形状差多少（单位：块宽的百分之一）"""
    bright = rgb.min(axis=2)
    found = []
    for line in art["roads"]:
        for x, y in (line[0], line[-1]):
            if min(x, y, 1 - x, 1 - y) > 0.001:
                continue
            k = int((x if y in (0, 1) else y) * OUT)
            strip = {(True, False): bright[8:20].mean(axis=0), (True, True): bright[-20:-8].mean(axis=0),
                     (False, False): bright[:, 8:20].mean(axis=1), (False, True): bright[:, -20:-8].mean(axis=1)}[(y in (0, 1), max(x, y) == 1)]
            on = [i for i in range(k - 60, k + 60) if strip[i] > 150]
            found.append((sum(on) / len(on) - k) / OUT * 100)
    return max(map(abs, found), default=0)


def main():
    data = json.loads(Path(sys.argv[1]).read_text())
    res, per = data["RES"], COLS * ROWS
    grid = lambda v: ndimage.zoom(np.array(v).reshape(res, res), OUT / res, order=1)
    worst = []
    for sheet in range(len(data["arts"]) // per):
        img = Image.open(ROOT / f"tools/sheets/tiles-{sheet + 1}.webp").convert("RGB")
        page = Image.new("RGB", (COLS * OUT, ROWS * OUT))
        for k in range(per):
            art = data["arts"][sheet * per + k]
            x, y = 20 + k % COLS * (SIZE + GAP), 16 + k // COLS * (SIZE + GAP)
            box = edges(img, x, y)
            rgb = np.asarray(img.resize((OUT, OUT), Image.LANCZOS, box=(box[0] + 1.5, box[1] + 1.5, box[2] - 1.5, box[3] - 1.5))).astype(np.float32)
            worst.append((check(rgb, art), art["id"], [round(b - g) for b, g in zip(box, (x, y, x + SIZE, y + SIZE))]))
            city, road = grid(art["city"]), grid(art["road"])
            soft = lambda d: ndimage.gaussian_filter((d > 0).astype(np.float32), 3)
            field = (city < -0.05) & (road < -0.05) & (rgb[..., 1] > rgb[..., 0]) & (rgb.min(axis=2) > 20)
            if field.sum() > 2000:
                rgb = match(rgb, np.clip(1 - soft(city + 0.01) - soft(road), 0, 1), field, GRASS)
            hue = (rgb[..., 0] > rgb[..., 1] * 1.08) & (rgb[..., 0] > 190) & (rgb[..., 1] > 140) & (city > 0.05)
            if hue.sum() > 1500:
                rgb = match(rgb, soft(city), hue, GROUND)
            tile = Image.fromarray(np.clip(rgb, 0, 255).round().astype(np.uint8))
            if art["shields"]:  # 盾徽关系到计分，用统一的矢量图盖上去，保证每块都清楚
                sx, sy = SHIELD[art["shape"]]
                patch = tile.crop((int((sx - 0.1) * OUT), int((sy - 0.1) * OUT), int((sx + 0.1) * OUT), int((sy + 0.12) * OUT)))
                big = patch.resize((patch.width * S, patch.height * S), Image.LANCZOS)
                draw_shield(ImageDraw.Draw(big), 0.1 * OUT * S, 0.1 * OUT * S, 0.066 * OUT * S)
                tile.paste(big.resize(patch.size, Image.LANCZOS), (int((sx - 0.1) * OUT), int((sy - 0.1) * OUT)))
            page.paste(tile, (k % COLS * OUT, k // COLS * OUT))
        page.save(ROOT / f"public/art/tiles-{sheet + 1}.webp", quality=86, method=6)
    worst.sort(reverse=True)
    print("道路在块边上的偏差，最大的几块：", [(f"{o:.1f}%", i) for o, i, _ in worst[:5]])
    print("块边偏移（像素）：", sorted({tuple(b) for *_, b in worst}))


main()
