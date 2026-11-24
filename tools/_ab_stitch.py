"""把 _shots/ab/ 里的 before/after 拼成左右对照图。
   用法：python tools/_ab_stitch.py"""
import json, os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AB = os.path.join(ROOT, '_shots', 'ab')
shots = json.load(open(os.path.join(AB, 'shots.json'), encoding='utf-8'))

by_page = {}
for s in shots:
    by_page.setdefault(s['page'], {})[s['mode']] = s['file']

PAD, LABEL_H, GAP = 16, 34, 18
BG = (232, 233, 234)

for page, modes in by_page.items():
    if 'before' not in modes or 'after' not in modes:
        continue
    a = Image.open(modes['before']).convert('RGB')
    b = Image.open(modes['after']).convert('RGB')
    w = a.width + b.width + GAP + PAD * 2
    h = max(a.height, b.height) + LABEL_H + PAD * 2
    out = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(out)
    # 标题条
    d.text((PAD, 9), '改前（今天之前）', fill=(70, 70, 70))
    d.text((PAD + a.width + GAP, 9), '改后（现在）', fill=(30, 30, 30))
    out.paste(a, (PAD, LABEL_H + PAD))
    out.paste(b, (PAD + a.width + GAP, LABEL_H + PAD))
    # 分隔线
    d.line([(PAD + a.width + GAP // 2, 0), (PAD + a.width + GAP // 2, h)], fill=(200, 200, 200))
    p = os.path.join(AB, page + '_对照.png')
    out.save(p)
    print('拼好：' + p)
