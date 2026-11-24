# -*- coding: utf-8 -*-
"""把公版**实拍雪景照片**洗成能当背景纹理的干净冷调。

为什么改用照片（2026-11-17）：
  古画当背景纹理的死穴是题字、落款、纸边、木刻框——
  放大到屏幕上就是一堆看不懂的墨迹（用户原话：「背景图片莫名其妙，而且很杂」）。
  照片天然没有这些问题。

洗法：
  1. 去饱和到近乎黑白（照片原是银盐调的暖褐）；
  2. 提亮 + 压对比（当纹理工，不当插画）；
  3. 裁成需要的构图；
  4. 转 WebP。

⚠ 铁律：洗完必须「看不出这是一张照片」。
  背景的职责是暗示天与地，不是让人看照片。
"""
import os
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'winter', '_src')
DST = os.path.join(ROOT, 'assets', 'winter')

# (输出名, 原图, 裁切比例(上,左,下,右), 宽, 饱和, 亮度, 对比, 锐度)
JOBS = [
    # 远方的地平线：雪原上那排树线，横构图。
    # 这是唯一还保留的「有内容的背景」——它没有题字，构图也干净。
    ('horizon-snow.webp', 'photo-cma-157126.jpg', (0.18, 0.00, 0.86, 1.00), 1400, 0.16, 1.10, 0.84, 0.7),
    # 窗外的树：竖构图，光从枝子间透过来。
    ('trees-snow.webp', 'photo-cma-154698.jpg', (0.00, 0.00, 1.00, 1.00), 700, 0.14, 1.12, 0.82, 0.7),
    # 地上的雪原与溪：竖构图，压到最淡。
    ('field-snow.webp', 'photo-cma-149904.jpg', (0.10, 0.00, 0.94, 1.00), 700, 0.14, 1.10, 0.84, 0.7),
]


def crop_ratio(im, box):
    w, h = im.size
    return im.crop((int(box[1] * w), int(box[0] * h),
                    int(box[3] * w), int(box[2] * h)))


def main():
    os.makedirs(DST, exist_ok=True)
    for name, src, box, maxw, sat, bri, con, sharp in JOBS:
        p = os.path.join(SRC, src)
        if not os.path.exists(p):
            print('  ! 缺原图，跳过：', src)
            continue
        im = Image.open(p).convert('RGB')
        im = crop_ratio(im, box)
        im = ImageEnhance.Color(im).enhance(sat)
        im = ImageEnhance.Brightness(im).enhance(bri)
        im = ImageEnhance.Contrast(im).enhance(con)
        if sharp and sharp != 1:
            im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=60, threshold=3))
        if im.width > maxw:
            im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
        out = os.path.join(DST, name)
        im.save(out, 'WEBP', quality=80, method=6)
        print('  %-22s <- %-30s %s  %.1f KB' % (
            name, src, str(im.size), os.path.getsize(out) / 1024))


if __name__ == '__main__':
    main()
