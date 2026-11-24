# -*- coding: utf-8 -*-
"""把 AI 生成的原始静物图处理成网页可用的轻量 JPG。

用法：python tools/prepare_art.py
输入：assets/_src/{letters,hours,cards,cassette}.png
输出：assets/{letters,hours,cards,cassette}.jpg

做三件事：
  1. 去水印 —— 默认裁掉底部 8.5%（生成图右下角固定带 "AI生成" 水印）；
     构图太散的图改用 CROP 里的主体居中框，同样避开水印。
  2. 轻微降饱和 + 叠一层纸白，把四张的色温拉到同一套纸系；
     偏黄的图用 TONE 里的中性白多叠一点。
  3. 缩到宽 1200 并转 progressive JPEG，单张控制在 200KB 以内。
"""
from pathlib import Path
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / '_src'
DST = ROOT / 'assets'
NAMES = ('letters', 'hours', 'cards', 'cassette')
WARM = (250, 248, 244)
NEUTRAL = (250, 249, 247)

# 原图构图太散（主体小、四周杂物多）时，先收紧到 1200x731 的主体居中框。
# 两版重做的图都按原图 1536x1024 的真实像素取框（别用缩略图坐标换算）：
#   cassette v2 磁带中心约 (770,517) → (168,152)-(1368,883)
#   hours    v2 怀表中心约 (767,523) → (168,158)-(1368,889)
# 两框的下边界都小于 944，右下角水印在框外。
CROP = {
    'cassette': (168, 152, 1368, 883),
    'hours': (168, 158, 1368, 889),
}
# 单张色温修正：这两张偏暖黄，叠中性白拉回 letters/cards 的纸色。
TONE = {
    'cassette': (NEUTRAL, 0.09),
    'hours': (NEUTRAL, 0.07),
}


def prepare(name):
    src = SRC / (name + '.png')
    if not src.exists():
        print('skip (missing):', src)
        return
    im = Image.open(src).convert('RGB')
    w, h = im.size
    im = im.crop(CROP[name]) if name in CROP else im.crop((0, 0, w, int(h * 0.915)))
    im = ImageEnhance.Color(im).enhance(0.90)        # 收敛到中性纸色
    im = ImageEnhance.Contrast(im).enhance(0.97)
    tone, alpha = TONE.get(name, (WARM, 0.055))
    im = Image.blend(im, Image.new('RGB', im.size, tone), alpha)
    if im.width > 1200:
        im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
    out = DST / (name + '.jpg')
    im.save(out, 'JPEG', quality=84, optimize=True, progressive=True)
    print('%-10s %s  %.1f KB' % (name, im.size, out.stat().st_size / 1024))


if __name__ == '__main__':
    DST.mkdir(parents=True, exist_ok=True)
    for n in NAMES:
        prepare(n)
