"""裁剪字体：汉字留国标一级字和界面用到的字，其余由系统宋体补上。用法：
uv run --python 3.12 --with fonttools --with brotli tools/fonts.py NotoSerifSC.ttf UncialAntiqua.ttf Cinzel.ttf
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/art"
source = "".join(p.read_text() for d in ("public", "shared", "server") for p in (ROOT / d).glob("*.*s"))
level1 = "".join(bytes([hi, lo]).decode("gb2312", "ignore") for hi in range(0xB0, 0xD8) for lo in range(0xA1, 0xFF))
latin = "".join(map(chr, range(0x20, 0x7F)))
punctuation = "，。、；：？！…—·「」『』（）《》“”‘’＋－×％"


def cut(path, name, text, axes=None):
    font = TTFont(path)
    options = subset.Options(layout_features=["kern", "liga", "palt", "halt"], notdef_outline=True)
    tool = subset.Subsetter(options)
    tool.populate(text=text)
    tool.subset(font)
    if axes:
        instantiateVariableFont(font, axes, inplace=True)
    for record in font["name"].names:  # 开源许可要求：改过的字体不能沿用保留的原名
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = f"Trimmed-{name}"
    font.flavor = "woff2"
    font.save(OUT / f"{name}.woff2")
    print(f"{name}.woff2 {(OUT / f'{name}.woff2').stat().st_size / 1024:.0f} KB")


song, uncial, cinzel = sys.argv[1:]
cut(uncial, "uncial", latin)
cut(cinzel, "cinzel", "0123456789+-/", {"wght": 700})
cut(song, "song", level1 + latin + punctuation + "".join(re.findall(r"[\u4e00-\u9fff]", source)), {"wght": (500, 900)})
