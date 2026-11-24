# -*- coding: utf-8 -*-
"""下载候选雪景照片（公版），并拼一张预览表供肉眼挑。

为什么只要照片：古画当背景纹理的死穴是题字、落款、纸边、木刻框——
放大到屏幕上就是一堆看不懂的墨迹（用户原话：「背景图片莫名其妙」）。
照片没有这些问题。
"""
import json
import os
import ssl
import socket
import time
import urllib.request
from PIL import Image, ImageDraw

socket.setdefaulttimeout(60)
CTX = ssl.create_default_context()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'winter', '_src')
OUT = os.path.join(ROOT, '_shots')


def fetch(u, path):
    for i in range(3):
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'xuzika-design-research/1.0'})
            raw = urllib.request.urlopen(req, timeout=60, context=CTX).read()
            if len(raw) < 5000:
                raise IOError('too small: %d' % len(raw))
            with open(path, 'wb') as f:
                f.write(raw)
            return len(raw)
        except Exception as e:
            print('   retry', i, str(e)[:60])
            time.sleep(1.5 * (i + 1))
    return 0


def main():
    with open(os.path.join(OUT, '_snow_candidates.json'), encoding='utf-8') as f:
        cands = json.load(f)
    os.makedirs(SRC, exist_ok=True)
    picked = []
    for src, oid, title, author, date, url, page in cands:
        ext = '.jpg'
        name = 'photo-%s-%s%s' % (src.lower(), oid, ext)
        path = os.path.join(SRC, name)
        if not os.path.exists(path):
            n = fetch(url, path)
            if not n:
                print('  FAIL', oid)
                continue
            print('  ok %-42s %.1f KB' % (name, n / 1024))
            time.sleep(0.6)
        try:
            im = Image.open(path).convert('RGB')
        except Exception as e:
            print('  BAD', name, e)
            continue
        picked.append((name, title, author, date, page, im))

    # 预览表
    TW, TH = 300, 210
    COLS = 4
    rows = (len(picked) + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * TW, rows * (TH + 24)), (246, 246, 244))
    d = ImageDraw.Draw(sheet)
    for i, (name, title, author, date, page, im) in enumerate(picked):
        t = im.copy()
        t.thumbnail((TW - 8, TH - 8), Image.LANCZOS)
        x = (i % COLS) * TW + (TW - t.width) // 2
        y = (i // COLS) * (TH + 24) + (TH - t.height) // 2
        sheet.paste(t, (x, y))
        d.text(((i % COLS) * TW + 4, (i // COLS) * (TH + 24) + TH + 4),
               '%d %s' % (i, name.replace('photo-', '').replace('.jpg', '')[:28]),
               fill=(30, 30, 30))
    sheet.save(os.path.join(OUT, '_snow_preview.jpg'), 'JPEG', quality=90)
    print('\n共 %d 件，预览：_shots/_snow_preview.jpg' % len(picked))
    with open(os.path.join(OUT, '_snow_picked.json'), 'w', encoding='utf-8') as f:
        json.dump([{'file': n, 'title': t, 'author': a, 'date': dt, 'page': p}
                   for n, t, a, dt, p, _ in picked], f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
