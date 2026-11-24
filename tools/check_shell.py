# -*- coding: utf-8 -*-
"""校验 sw.js 的 SHELL 清单：每一项在磁盘上都存在吗？
（留死链＝装壳时 addAll 整批失败，SW 直接不装）
"""
import re
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
m = re.search(r'const SHELL = \[(.*?)\];', src, re.S)
items = re.findall(r"'([^']+)'", m.group(1))

bad = []
for it in items:
    p = it[2:] if it.startswith('./') else it
    if p == '':
        continue
    if not os.path.exists(os.path.join(ROOT, p)):
        bad.append(it)

print('SHELL 共 %d 项' % len(items))
print('缺失：%s' % (', '.join(bad) if bad else '无'))
