# -*- coding: utf-8 -*-
"""把公版原图拼成一张联系表（contact sheet），方便肉眼挑。
输出：assets/winter/_src/_contact.jpg
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'winter', '_src')
OUT = os.path.join(SRC, '_contact.jpg')

files = sorted(f for f in os.listdir(SRC) if f.lower().endswith(('.jpg', '.jpeg')))
TW, TH = 300, 210
COLS = 5
rows = (len(files) + COLS - 1) // COLS
sheet = Image.new('RGB', (COLS * TW, rows * (TH + 22)), (250, 249, 246))
d = ImageDraw.Draw(sheet)

for i, f in enumerate(files):
    try:
        im = Image.open(os.path.join(SRC, f)).convert('RGB')
    except Exception as e:
        print('skip', f, e)
        continue
    im.thumbnail((TW - 8, TH - 8), Image.LANCZOS)
    x = (i % COLS) * TW + (TW - im.width) // 2
    y = (i // COLS) * (TH + 22) + (TH - im.height) // 2
    sheet.paste(im, (x, y))
    d.text(((i % COLS) * TW + 4, (i // COLS) * (TH + 22) + TH + 4),
           '%d %s' % (i, f.replace('met-', '').replace('.jpg', '')[:30]),
           fill=(40, 40, 40))

sheet.save(OUT, 'JPEG', quality=88)
print('联系表：', OUT, sheet.size, '共', len(files), '张')
for i, f in enumerate(files):
    print('  %2d  %s' % (i, f))
