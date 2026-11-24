# -*- coding: utf-8 -*-
"""把新拍的四张图处理成网页可用的轻量 JPG（沿用 prepare_art.py 的口径）。

输入：assets/_src/{pen,wax,card,fiber}.jpg
输出：assets/{pen,wax,card,fiber}.jpg

四张本来就在同一张米白桌面、同一束光下拍的，所以这里只做三件事：
  1. 轻微降饱和 + 叠一点纸白，让四张的色温更贴；
  2. 缩到宽 1200（fiber 是底纹，缩到 1000 就够）；
  3. 转 progressive JPEG，单张控制在 300KB 以内。
"""
from pathlib import Path
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / '_src'
DST = ROOT / 'assets'
NAMES = ('pen', 'wax', 'card', 'fiber')
WARM = (250, 248, 244)
MAXW = {'fiber': 1000}


def prepare(name):
    src = SRC / (name + '.jpg')
    if not src.exists():
        print('skip (missing):', src)
        return
    im = Image.open(src).convert('RGB')
    im = ImageEnhance.Color(im).enhance(0.94)
    im = ImageEnhance.Contrast(im).enhance(0.99)
    im = Image.blend(im, Image.new('RGB', im.size, WARM), 0.035)
    maxw = MAXW.get(name, 1200)
    if im.width > maxw:
        im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
    out = DST / (name + '.jpg')
    im.save(out, 'JPEG', quality=82, optimize=True, progressive=True)
    print('%-8s %s  %.1f KB' % (name, im.size, out.stat().st_size / 1024))


if __name__ == '__main__':
    DST.mkdir(parents=True, exist_ok=True)
    for n in NAMES:
        prepare(n)
