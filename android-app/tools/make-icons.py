# -*- coding: utf-8 -*-
"""从序字卡正式图标生成全套 Android 启动器图标。

Android 8+ 桌面图标走 adaptive icon：mipmap-anydpi-v26/ic_launcher.xml
指向 ic_launcher_foreground + 一个纯色 background，**不是** ic_launcher.png。
只换 ic_launcher.png 在高版本系统上根本看不见变化——这就是「换了图标没生效」的根因。

这里三样一起生成：
  - ic_launcher.png / ic_launcher_round.png  （legacy，低版本与部分启动器用）
  - ic_launcher_foreground.png              （adaptive 前景，来自 maskable 版）
  - ic_launcher_background.xml              （adaptive 背景，纯色，由脚本写出）
"""
import os
from PIL import Image, ImageDraw

ROOT = r"C:\Users\Administrator\Desktop\序字卡"
RES = os.path.join(ROOT, "android-app", "android", "app", "src", "main", "res")

SRC_FULL = os.path.join(ROOT, "icon-512.png")
SRC_MASK = os.path.join(ROOT, "icon-maskable-512.png")

# 密度 -> legacy 边长(dp 换算) / adaptive 前景边长(108dp)
DENS = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}

full = Image.open(SRC_FULL).convert("RGBA")
mask = Image.open(SRC_MASK).convert("RGBA")

for density, (legacy_px, fg_px) in DENS.items():
    out = os.path.join(RES, "mipmap-" + density)
    os.makedirs(out, exist_ok=True)

    small = full.resize((legacy_px, legacy_px), Image.LANCZOS)
    small.save(os.path.join(out, "ic_launcher.png"))

    # 圆形版：把同一张图裁进圆里，外面透明
    circle = Image.new("L", (legacy_px * 4, legacy_px * 4), 0)
    ImageDraw.Draw(circle).ellipse((0, 0, legacy_px * 4 - 1, legacy_px * 4 - 1), fill=255)
    circle = circle.resize((legacy_px, legacy_px), Image.LANCZOS)
    rounded = small.copy()
    rounded.putalpha(circle)
    rounded.save(os.path.join(out, "ic_launcher_round.png"))

    # adaptive 前景：maskable 版已经留好安全区，直接放大
    fg = mask.resize((fg_px, fg_px), Image.LANCZOS)
    fg.save(os.path.join(out, "ic_launcher_foreground.png"))

    print(density, legacy_px, fg_px)

# adaptive 背景：从满幅图标四边取主色；取不到就落回冰蓝
def main_color(im):
    w, h = im.size
    pts = [im.getpixel((w // 2, 4)), im.getpixel((w // 2, h - 5)),
           im.getpixel((4, h // 2)), im.getpixel((w - 5, h // 2))]
    best = max(pts, key=lambda p: p[3] if len(p) > 3 else 0)
    return best[:3] if len(best) >= 3 else (90, 160, 214)

r, g, b = main_color(full)
bg = os.path.join(RES, "drawable", "ic_launcher_background.xml")
with open(bg, "w", encoding="utf-8") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n')
    f.write('<shape xmlns:android="http://schemas.android.com/apk/res/android">\n')
    f.write('    <solid android:color="#%02X%02X%02X" />\n' % (r, g, b))
    f.write('</shape>\n')
print("background #%02X%02X%02X" % (r, g, b))
