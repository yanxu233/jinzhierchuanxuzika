# -*- coding: utf-8 -*-
"""序字卡 · 冬季素材（art/）的取件与剪影生成脚本。

来历：Openclipart（CC0 1.0 / Public Domain）的雪花与暖屋器物。
这个脚本只做两件事：
  1. 把原件搬到 assets/winter/art/（顺手洗掉 XML 声明与外部 DTD——不洗的话，
     CSS mask-image 引用它们时浏览器会去解析那个 DTD，离线时整页渲染被拖住）；
  2. 生成 -ink.svg 剪影版（所有填色描边压成 currentColor）。

用法：python -u tools/bring_winter_art.py
     （源在言字卡仓的 img/winter/svg/；换源改 SRC 即可）
逐件来源与授权见 assets/winter/README.md。
"""
import os
import re
import shutil

SRC = r'C:\Users\Administrator\Desktop\字卡网站\言字卡\img\winter\svg'
DST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   'assets', 'winter', 'art')

# 主站真用得上的几件（雪花的遮罩 + 屋里的器物备用）
PICK = ['fireplace-brick', 'fireplace-line', 'candle-dish', 'lantern-wall',
        'mug-tea', 'yarn-needles', 'cat-yarn', 'pine-snowy', 'chair-arm',
        'snowflake-ornate', 'snowflake-geo', 'snowflake-geo3']


def mono(body):
    """把所有颜色压成 currentColor；none 原样保留。"""
    def fix(m):
        attr, val = m.group(1), m.group(2)
        if val.strip().lower() in ('none', 'transparent', 'inherit'):
            return m.group(0)
        return '%s="currentColor"' % attr
    body = re.sub(r'\b(fill|stroke)\s*=\s*"([^"]*)"', fix, body)
    body = re.sub(r'style="([^"]*)"',
                  lambda mm: re.sub(r'(fill|stroke)\s*:\s*(?!none)([^;"]+)',
                                    r'\1:currentColor', mm.group(0)), body)
    return body


def main():
    os.makedirs(DST, exist_ok=True)
    for name in PICK:
        src = os.path.join(SRC, name + '.svg')
        if not os.path.exists(src):
            print('  ! 缺 ' + name)
            continue
        s = open(src, encoding='utf-8').read()
        shutil.copyfile(src, os.path.join(DST, name + '.svg'))
        m = re.search(r'(<svg\b[\s\S]*?>)([\s\S]*)(</svg>)', s)
        if m:
            head, body = m.group(1), m.group(2)
            head = re.sub(r'\s(width|height)\s*="[^"]*"', '', head)
            open(os.path.join(DST, name + '-ink.svg'), 'w', encoding='utf-8').write(
                head + mono(body) + '</svg>')
        print('  ok ' + name)
    print('共 %d 件 → %s' % (len(os.listdir(DST)), DST))


if __name__ == '__main__':
    main()
